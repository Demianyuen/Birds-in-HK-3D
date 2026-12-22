const sessionId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const evidenceSchema = 6;
/** Only the development and preview servers on this computer collect these; the live site has nowhere to put them. */
const collected = ['localhost', '127.0.0.1', '[::1]'].includes(globalThis.location?.hostname ?? '');

export function reportRuntimeEvent(type: string, details: Record<string, unknown> = {}): void {
  if (!collected) return;
  const payload = {
    sessionId,
    evidenceSchema,
    type,
    clientTime: new Date().toISOString(),
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    details,
  };
  void fetch('/__runtime-event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {
    // Runtime evidence must never interrupt the game.
  });
}

export async function captureRuntimeFrame(canvas: HTMLCanvasElement): Promise<boolean> {
  if (!collected) return false;
  try {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return false;
    const response = await fetch('/__runtime-frame', {
      method: 'POST',
      headers: {
        'Content-Type': 'image/png',
        'X-Runtime-Session': sessionId,
      },
      body: blob,
    });
    return response.ok;
  } catch {
    return false;
  }
}
