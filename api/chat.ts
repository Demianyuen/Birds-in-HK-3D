import { createHash } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import { idFromDigest, VOICE_PATTERN } from '../src/openWorld/voice.js';
import { ANONYMOUS_NAME, checkChat, checkName, rejectReasonText } from '../src/openWorld/contentRules.js';
import { readQuiet, readSpeechLive } from './_lib/quiet.js';
import {
  ApiError,
  countRows,
  isoSecondsAgo,
  readJson,
  rest,
  senderHash,
  sendError,
  sendJson,
  supabaseConfig,
  takeBack,
  withinLimit,
  type ApiRequest,
} from './_lib/openWorld.js';

/** One line every 3 seconds and 20 lines in 10 minutes per visitor. */
const BURST_SECONDS = 3;
const WINDOW_SECONDS = 600;
const WINDOW_LIMIT = 20;

/**
 * POST /api/chat { name, body, x, z } → filtered, rate-limited, then stored (refused while the quiet switch is on).
 * Held by default: others see it only after a moderator shares it. With live speech switched on,
 * other players receive it at once through Supabase Realtime. Lines are kept for
 * one day so moderators can review and hide them.
 */
export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  try {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      throw new ApiError(405, 'Method not allowed.');
    }
    const config = supabaseConfig();
    const body = await readJson(req);
    const name = checkName(body.name);
    if (!name.ok) throw new ApiError(422, `名字：${rejectReasonText(name.reason)}`);
    const line = checkChat(body.body);
    if (!line.ok) throw new ApiError(422, rejectReasonText(line.reason));
    if (await readQuiet(config)) throw new ApiError(423, '這段時間，大家安靜地留下花朵。');
    const x = typeof body.x === 'number' && Number.isFinite(body.x) ? Math.max(-5_000, Math.min(5_000, body.x)) : 0;
    const z = typeof body.z === 'number' && Number.isFinite(body.z) ? Math.max(-5_000, Math.min(5_000, body.z)) : 0;
    // Which bird said it, so others can show the line over that bird. Not an identity.
    // Everyone nearby knows a bird's id, so the words count as that bird's only with the key the id is made from.
    const speaker = typeof body.speaker === 'string' && speaksAs(body.voice, body.speaker) ? body.speaker : '';

    const sender = senderHash(req);
    const [burst, windowCount] = await Promise.all([
      countRows(config, 'memorial_chat', `sender_hash=eq.${sender}&created_at=gte.${encodeURIComponent(isoSecondsAgo(BURST_SECONDS))}`),
      countRows(config, 'memorial_chat', `sender_hash=eq.${sender}&created_at=gte.${encodeURIComponent(isoSecondsAgo(WINDOW_SECONDS))}`),
    ]);
    if (burst > 0) throw new ApiError(429, '請慢慢說，稍等一會再發送。');
    if (windowCount >= WINDOW_LIMIT) throw new ApiError(429, '你已經說了很多，請休息一下再發送。');

    // Held (the default): stored unseen until a moderator shares it; the speaker still sees it over their own bird.
    const live = await readSpeechLive(config);
    const row = { name: name.text || ANONYMOUS_NAME, body: line.text, x, z, sender_hash: sender, hidden: !live };
    let stored: Response;
    try {
      stored = await rest(config, 'memorial_chat?select=id', { method: 'POST', headers: { Prefer: 'return=representation' }, body: speaker ? { ...row, speaker } : row });
    } catch (error) {
      // A database without the speaker column (migration 0002 not run yet) still takes the line.
      if (!speaker) throw error;
      stored = await rest(config, 'memorial_chat?select=id', { method: 'POST', headers: { Prefer: 'return=representation' }, body: row });
    }
    const [kept] = (await stored.json()) as Array<{ id: number } | undefined>;
    const mine = (seconds: number): string => `sender_hash=eq.${sender}&created_at=gte.${encodeURIComponent(isoSecondsAgo(seconds))}`;
    const [burstOk, windowOk] = await Promise.all([
      withinLimit(config, 'memorial_chat', mine(BURST_SECONDS), kept?.id, 1),
      withinLimit(config, 'memorial_chat', mine(WINDOW_SECONDS), kept?.id, WINDOW_LIMIT),
    ]);
    if (kept && (!burstOk || !windowOk)) {
      await takeBack(config, 'memorial_chat', kept.id);
      throw new ApiError(429, '請慢慢說，稍等一會再發送。');
    }
    if (live) await tellTheSky(body.zone, body.room, { speaker, name: name.text || ANONYMOUS_NAME, body: line.text, x, z });
    sendJson(res, 201, { ok: true, held: !live });
  } catch (error) {
    sendError(res, error);
  }
}

/**
 * With our own sky relay (relay/), the filtered line is shown over the speaker's bird
 * to everyone in their zone room. Best effort: the line is already stored either way.
 */
async function tellTheSky(zone: unknown, room: unknown, line: { speaker: string; name: string; body: string; x: number; z: number }): Promise<void> {
  const base = process.env.SKY_RELAY_HTTP_URL;
  // A line break or space picked up when the secret was pasted must not make it differ.
  const secret = process.env.SKY_RELAY_SECRET?.trim();
  if (!base || !secret || !line.speaker) return;
  if (typeof zone !== 'string' || !/^(court|c-?\d{1,2}_-?\d{1,2})$/.test(zone)) return;
  if (typeof room !== 'number' || !Number.isInteger(room) || room < 1 || room > 12) return;
  try {
    await fetch(`${base.replace(/\/+$/, '')}/say/${zone}/${room}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-relay-secret': secret },
      body: JSON.stringify(line),
      signal: AbortSignal.timeout(2_000),
    });
  } catch {
    // the relay is down or slow: the line is still stored
  }
}

/** Whether this key is the one the bird's id was made from. */
function speaksAs(voice: unknown, id: string): boolean {
  if (typeof voice !== 'string' || !VOICE_PATTERN.test(voice)) return false;
  return idFromDigest(createHash('sha256').update(`birds-in-hk:${voice}`).digest('hex')) === id;
}
