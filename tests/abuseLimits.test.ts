import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import chat from '../api/chat';
import flowers from '../api/flowers';
import moderate from '../api/moderate';
import report from '../api/report';
import settings from '../api/settings';
import { forgetQuiet } from '../api/_lib/quiet';
import { idForVoice } from '../src/openWorld/voice';
import { IDLE_SECONDS, MAX_MESSAGES_PER_SECOND, onMessage, steady, type Peer, type PeerState } from '../relay/src/roomLogic';
import { ROOM_CAP } from '../src/openWorld/zones';

/** A small stand-in for the database: enough of its filters to see what the limits really leave behind. */
type Row = Record<string, unknown> & { id: number; created_at: string };
let tables: Record<string, Row[]>;
let nextId: number;

function matches(row: Row, key: string, rule: string): boolean {
  const value = String(row[key] ?? '');
  if (rule.startsWith('eq.')) return value === rule.slice(3);
  if (rule.startsWith('gte.')) return value >= rule.slice(4);
  if (rule.startsWith('like.')) return new RegExp(`^${rule.slice(5).replace(/[.+?^${}()|[\]\\/]/g, '\\$&').replace(/\*/g, '.*')}$`).test(value);
  return true;
}

async function database(address: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(address);
  await Promise.resolve();
  const table = (tables[url.pathname.split('/').pop()!] ??= []);
  const found = (): Row[] => table.filter(row => [...url.searchParams].every(([key, rule]) => ['select', 'order', 'limit', 'offset'].includes(key) || matches(row, key, rule)));
  if (init.method === 'POST') {
    const body = JSON.parse(String(init.body)) as Record<string, unknown> | Array<Record<string, unknown>>;
    const added = (Array.isArray(body) ? body : [body]).map(row => ({ hidden: false, ...row, id: nextId++, created_at: new Date().toISOString() }) as Row);
    table.push(...added);
    return new Response(JSON.stringify(added), { status: 201 });
  }
  if (init.method === 'DELETE') {
    const gone = new Set(found());
    tables[url.pathname.split('/').pop()!] = table.filter(row => !gone.has(row));
    return new Response(null, { status: 204 });
  }
  const rows = found();
  if ((init.headers as Record<string, string>)?.Prefer === 'count=exact') return new Response('[]', { status: 206, headers: { 'content-range': `0-0/${rows.length}` } });
  const from = Number(url.searchParams.get('offset') ?? 0);
  return new Response(JSON.stringify(rows.slice(from, from + Number(url.searchParams.get('limit') ?? 1_000))), { status: 200 });
}

type Handler = (req: never, res: never) => Promise<void>;
async function call(handler: Handler, method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: Record<string, unknown> }> {
  const stream = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(stream, { method, url, headers: { 'x-forwarded-for': '203.0.113.9', ...headers }, socket: {} });
  return new Promise(resolve => {
    const res = { statusCode: 200, setHeader: () => undefined, end: (text: string) => resolve({ status: res.statusCode, body: JSON.parse(text || '{}') as Record<string, unknown> }) };
    void handler(stream as never, res as never);
  });
}

beforeEach(() => {
  forgetQuiet();
  tables = {};
  nextId = 1;
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key';
  process.env.MODERATOR_TOKEN = 'moderator-token-0123456789';
  vi.stubGlobal('fetch', vi.fn(database));
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const key of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'MODERATOR_TOKEN']) delete process.env[key];
});

describe('limits hold when many requests arrive at once', () => {
  it('keeps three flowers of twelve sent together', async () => {
    const flower = { name: '', message: '', kind: 'white-rose', x: 0, y: 5, z: 0 };
    const answers = await Promise.all(Array.from({ length: 12 }, () => call(flowers, 'POST', '/api/flowers', flower)));
    expect(answers.filter(answer => answer.status === 201)).toHaveLength(3);
    expect(tables.memorial_flowers).toHaveLength(3);
  });

  it('does not call a stored flower a failure when the second look cannot be made', async () => {
    vi.stubGlobal('fetch', vi.fn(async (address: string, init: RequestInit = {}) => (address.includes('order=created_at.asc')
      ? new Response('down', { status: 503 }) : database(address, init))));
    const answer = await call(flowers, 'POST', '/api/flowers', { name: '', message: '', kind: 'white-rose', x: 0, y: 5, z: 0 });
    expect(answer.status).toBe(201);
    expect(tables.memorial_flowers).toHaveLength(1);
  });

  it('keeps one line of ten sent together', async () => {
    const answers = await Promise.all(Array.from({ length: 10 }, () => call(chat, 'POST', '/api/chat', { name: '', body: '願你們安息', x: 0, z: 0 })));
    expect(answers.filter(answer => answer.status === 201)).toHaveLength(1);
    expect(tables.memorial_chat).toHaveLength(1);
  });

  it('counts feedback in the database, not only in one server\'s memory', async () => {
    const send = async (fresh: Handler): Promise<number> => (await call(fresh, 'POST', '/api/report', { kind: 'feedback', body: '很有心意' })).status;
    const statuses: number[] = [];
    for (let index = 0; index < 5; index += 1) {
      vi.resetModules(); // a new server each time
      statuses.push(await send((await import('../api/report')).default as Handler));
    }
    expect(statuses).toEqual([201, 201, 201, 429, 429]);
    void report;
  });

  it('pauses sign-in after ten wrong passwords, for that network only', async () => {
    const wrong = { authorization: 'Bearer not-the-right-password' };
    for (let index = 0; index < 10; index += 1) expect((await call(moderate, 'POST', '/api/moderate?login=1', {}, wrong)).status).toBe(401);
    const right = { authorization: 'Bearer moderator-token-0123456789' };
    expect((await call(moderate, 'POST', '/api/moderate?login=1', {}, right)).status).toBe(429);
    expect((await call(moderate, 'POST', '/api/moderate?login=1', {}, { ...right, 'x-forwarded-for': '198.51.100.7' })).status).toBe(200);
    expect(JSON.stringify(tables)).not.toContain('not-the-right-password');
  });
});

describe('whose words', () => {
  const voice = '0123456789abcdef0123456789abcdef';
  it('stores the speaker only with the key the id is made from', async () => {
    const speaker = await idForVoice(voice);
    await call(chat, 'POST', '/api/chat', { body: '願你們安息', speaker, voice });
    await call(chat, 'POST', '/api/chat', { body: '願你們安息', speaker, voice: voice.replace('0', '1') }, { 'x-forwarded-for': '198.51.100.7' });
    await call(chat, 'POST', '/api/chat', { body: '願你們安息', speaker }, { 'x-forwarded-for': '198.51.100.8' });
    expect(tables.memorial_chat.map(row => row.speaker)).toEqual([speaker, undefined, undefined]);
    expect(JSON.stringify(tables)).not.toContain(voice); // the key is never kept
  });
});

describe('visitor count', () => {
  it('counts a visitor once, whichever flowers they laid', async () => {
    tables.memorial_flowers = ['abc', 'abc~white-rose', 'abc~ginger-lily', 'def'].map((sender_hash, index) => ({ id: index + 1, created_at: 't', hidden: false, sender_hash }));
    expect((await call(settings, 'GET', '/api/settings')).body.stats).toMatchObject({ people: 2, flowers: 4 });
  });
});

describe('relay rooms under pressure', () => {
  function peer(sent: string[] = []): Peer & { closed: number } {
    let state: PeerState | null = null;
    return { closed: 0, send: data => { sent.push(data); }, close(code) { this.closed = code; }, state: () => state, setState: next => { state = next; } };
  }
  const hello = (index: number): string => JSON.stringify({ t: 'hello', id: `bird-${String(index).padStart(4, '0')}`, name: '甲' });

  it('gives the place of a silent bird to a new one, only when the room is full', () => {
    const peers = Array.from({ length: ROOM_CAP + 1 }, () => peer());
    for (let index = 0; index < ROOM_CAP; index += 1) onMessage(peers[index], hello(index), peers, 0);
    const later = (IDLE_SECONDS + 5) * 1_000;
    for (let index = 1; index < ROOM_CAP; index += 1) onMessage(peers[index], JSON.stringify({ t: 'pose', p: [1, 2, 3], q: [0, 0, 0, 1] }), peers, later);
    onMessage(peers[ROOM_CAP], hello(ROOM_CAP), peers, later);
    expect(peers[0].closed).toBe(4002);
    expect(peers[ROOM_CAP].state()).not.toBeNull();
    expect(peers.filter(item => item.closed)).toHaveLength(1);
  });

  it('stops a socket that sends far more than a visitor could', () => {
    const meter = { second: 0, count: 0 };
    for (let index = 0; index < MAX_MESSAGES_PER_SECOND; index += 1) expect(steady(meter, 5_000)).toBe(true);
    expect(steady(meter, 5_000)).toBe(false);
    expect(steady(meter, 6_000)).toBe(true);
  });
});
