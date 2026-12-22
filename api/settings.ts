import type { ServerResponse } from 'node:http';
import { readQuiet } from './_lib/quiet.js';
import { countRows, rest, sendError, sendJson, supabaseConfig, type ApiRequest, type SupabaseConfig } from './_lib/openWorld.js';

export interface PublicStats { people: number; flowers: number; words: number }

let cachedStats: { stats: PublicStats; at: number } | null = null;
const STATS_MS = 60_000;

const PAGE = 1_000;
const MOST_PAGES = 30;

/** Every visible flower's sender, a page at a time: the database hands out at most 1,000 rows per question. */
async function readSenders(config: SupabaseConfig): Promise<Array<{ sender_hash?: string }>> {
  const all: Array<{ sender_hash?: string }> = [];
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const response = await rest(config, `memorial_flowers?select=sender_hash&hidden=eq.false&order=id.asc&limit=${PAGE}&offset=${page * PAGE}`);
    const rows = await response.json() as Array<{ sender_hash?: string }>;
    all.push(...rows);
    if (rows.length < PAGE) break;
  }
  return all;
}

/** How many have come: distinct visitors who laid a flower, flowers, and flowers that carry words. */
async function readStats(config: SupabaseConfig, now = Date.now()): Promise<PublicStats | null> {
  if (cachedStats && now - cachedStats.at < STATS_MS) return cachedStats.stats;
  try {
    const [rows, words] = await Promise.all([
      readSenders(config),
      countRows(config, 'memorial_flowers', 'hidden=eq.false&message_status=in.(pending,approved)'),
    ]);
    // The sender hash may carry the flower kind after a colon (see flowerKinds.ts): count the visitor only.
    const people = new Set(rows.map(row => (row.sender_hash ?? '').split(':')[0]).filter(Boolean)).size;
    const stats = { people, flowers: rows.length, words };
    cachedStats = { stats, at: now };
    return stats;
  } catch {
    return cachedStats?.stats ?? null;
  }
}

/** GET /api/settings → { quiet, stats } — whether visitors' words are shown right now, and how many have come. */
export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  try {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      sendJson(res, 405, { error: 'Method not allowed.' });
      return;
    }
    const config = supabaseConfig();
    const [quiet, stats] = await Promise.all([readQuiet(config), readStats(config)]);
    sendJson(res, 200, { quiet, stats }, 15);
  } catch (error) {
    sendError(res, error);
  }
}
