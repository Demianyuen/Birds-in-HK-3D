/**
 * Birds in HK · shared-sky relay (Cloudflare Worker + one Durable Object per zone room).
 *
 *   GET  /sky/<zone>/<room>   WebSocket: poses, who is here, lines said nearby
 *   POST /say/<zone>/<room>   from the website's API only (RELAY_SECRET): a filtered line to show
 *   GET  /count/<zone>/<room> from the website's API only (RELAY_SECRET): how many birds are in the room
 *
 * Messages that arrive are billed at 20 per request and messages sent out are free,
 * so one bird flying at 4 poses a second costs about 0.2 requests a second.
 */
import { DurableObject } from 'cloudflare:workers';
import { MAX_ROOMS } from '../../src/openWorld/zones';
import { MAX_SOCKETS, MAX_SOCKETS_PER_NETWORK, onClose, onMessage, onOpen, say, steady, type Peer, type PeerState } from './roomLogic';

interface Env {
  SKY_ROOM: DurableObjectNamespace<SkyRoom>;
  /** Comma-separated origins allowed to open sockets, e.g. "https://birds-in-hk-3d.vercel.app". */
  ALLOWED_ORIGINS: string;
  /** Shared with the website's API (a Worker secret, never in the page). */
  RELAY_SECRET?: string;
}

const ZONE_PATTERN = /^(court|c-?\d{1,2}_-?\d{1,2})$/;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const match = /^\/(sky|say|count)\/([^/]+)\/(\d{1,2})$/.exec(url.pathname);
    if (!match) return new Response('Birds in HK sky relay', { status: url.pathname === '/' ? 200 : 404 });
    const [, kind, zone, roomText] = match;
    const room = Number(roomText);
    if (!ZONE_PATTERN.test(zone) || room < 1 || room > MAX_ROOMS) return new Response('Unknown room', { status: 404 });
    const stub = env.SKY_ROOM.get(env.SKY_ROOM.idFromName(`${zone}:${room}`));

    if (kind === 'sky') {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      const origin = request.headers.get('Origin') ?? '';
      const allowed = env.ALLOWED_ORIGINS.split(',').map(item => item.trim()).filter(Boolean);
      if (!allowed.includes(origin)) return new Response('Origin not allowed', { status: 403 });
      return stub.fetch(request);
    }

    // A line break or space picked up when the secret was pasted (either side) must not make it differ.
    const secret = env.RELAY_SECRET?.trim();
    if (!secret || request.headers.get('x-relay-secret')?.trim() !== secret) {
      return new Response('Not allowed', { status: 403 });
    }
    if (kind === 'count') {
      if (request.method !== 'GET') return new Response('Not allowed', { status: 405 });
      return stub.fetch(new Request(request.url, { method: 'GET', headers: { 'x-count': '1' } }));
    }
    if (request.method !== 'POST') return new Response('Not allowed', { status: 405 });
    return stub.fetch(request);
  },
};

export class SkyRoom extends DurableObject<Env> {
  private readonly meters = new WeakMap<WebSocket, { second: number; count: number }>();

  public async fetch(request: Request): Promise<Response> {
    if (request.headers.get('x-count') === '1') {
      const peers = this.peers();
      return Response.json({ birds: peers.filter(peer => peer.state()).length, sockets: peers.length });
    }
    if (request.method === 'POST') {
      const line = (await request.json().catch(() => null)) as Parameters<typeof say>[0] | null;
      const sent = line ? say(line, this.peers()) : false;
      return new Response(null, { status: sent ? 204 : 422 });
    }
    // The tag only counts sockets of one network while they are open; it is never sent or stored elsewhere.
    const network = (request.headers.get('CF-Connecting-IP') ?? 'unknown').slice(0, 64);
    if (this.ctx.getWebSockets(network).length >= MAX_SOCKETS_PER_NETWORK || this.ctx.getWebSockets().length >= MAX_SOCKETS) {
      return new Response('Too many connections', { status: 429 });
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    // Hibernation: the room sleeps between messages and is not billed for waiting.
    this.ctx.acceptWebSocket(server, [network]);
    onOpen(peerOf(server), this.peers());
    return new Response(null, { status: 101, webSocket: client });
  }

  public async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const now = Date.now();
    const meter = this.meters.get(socket) ?? { second: 0, count: 0 };
    this.meters.set(socket, meter);
    if (!steady(meter, now)) {
      onClose(peerOf(socket), this.peers().filter(peer => peer.socket !== socket));
      socket.serializeAttachment(null);
      socket.close(4008, 'too many messages');
      return;
    }
    onMessage(peerOf(socket), message, this.peers(), now);
  }

  public async webSocketClose(socket: WebSocket): Promise<void> {
    onClose(peerOf(socket), this.peers().filter(peer => peer.socket !== socket));
  }

  public async webSocketError(socket: WebSocket): Promise<void> {
    onClose(peerOf(socket), this.peers().filter(peer => peer.socket !== socket));
  }

  private peers(): Array<Peer & { socket: WebSocket }> {
    return this.ctx.getWebSockets().map(peerOf);
  }
}

function peerOf(socket: WebSocket): Peer & { socket: WebSocket } {
  return {
    socket,
    send: data => {
      try {
        socket.send(data);
      } catch {
        // closing: nothing to deliver
      }
    },
    close: (code, reason) => socket.close(code, reason),
    state: () => (socket.deserializeAttachment() as PeerState | null) ?? null,
    setState: state => socket.serializeAttachment(state),
  };
}
