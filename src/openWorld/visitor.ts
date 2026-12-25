import { idForVoice, newVoice, VOICE_PATTERN } from './voice';
import { checkMessage, checkName, isFlowerKind, rejectReasonText, type FlowerKind } from './contentRules';

/** What the visitor brings into the world from the landing page. */
export interface Visitor {
  /** Stable per-browser id for live presence (not an identity). */
  id: string;
  name: string;
  message: string;
  kind: FlowerKind;
  /** True once their flower is laid (one per visit). */
  placed: boolean;
}

const NAME_KEY = 'birds-in-hk:name';
const ID_KEY = 'birds-in-hk:visitor-id';
const VOICE_KEY = 'birds-in-hk:visitor-key';

/** This browser's id and the key it is made from, ready long before anyone finishes the first page. */
let own: { id: string; voice: string } | null = null;
export const ownIdentityReady: Promise<void> = prepareIdentity();

async function prepareIdentity(): Promise<void> {
  try {
    const kept = recall(VOICE_KEY);
    const voice = kept && VOICE_PATTERN.test(kept) ? kept : newVoice();
    const id = await idForVoice(voice);
    remember(VOICE_KEY, voice);
    remember(ID_KEY, id);
    own = { id, voice };
  } catch {
    // No secure crypto here: the visitor still flies, but words are not shown over the bird for others.
  }
}

/** Sent only to our own API, with a line said in the world. */
export function ownVoice(): string {
  return own?.voice ?? '';
}

export const FLOWER_LABELS: Readonly<Record<FlowerKind, string>> = Object.freeze({
  'white-chrysanthemum': '白菊',
  'white-rose': '白玫瑰',
  'white-carnation': '白康乃馨',
  'ginger-lily': '姜花',
  'white-lotus': '白蓮',
  'white-orchid': '白蝴蝶蘭',
  'yellow-chrysanthemum': '黃菊',
  lily: '白百合',
  lantern: '紙燈',
});

/** Validates the landing-page form; returns the visitor or a message to show. */
export function readVisitorForm(name: unknown, message: unknown, kind: unknown): { visitor?: Visitor; error?: string } {
  const checkedName = checkName(name);
  if (!checkedName.ok) return { error: `名字：${rejectReasonText(checkedName.reason)}` };
  const checkedMessage = checkMessage(message);
  if (!checkedMessage.ok) return { error: `留言：${rejectReasonText(checkedMessage.reason)}` };
  if (!isFlowerKind(kind)) return { error: '請選擇一種花。' };
  return {
    visitor: {
      id: visitorId(),
      name: checkedName.text,
      message: checkedMessage.text,
      kind,
      placed: false,
    },
  };
}

/**
 * Names are not kept between visits: every visit starts with an empty name box (a shared or
 * family computer should not show the last person's name). Clears a name kept by earlier versions.
 */
export function forgetName(): void {
  try { localStorage.removeItem(NAME_KEY); } catch { /* storage blocked */ }
}

function visitorId(): string {
  if (own) return own.id;
  const existing = recall(ID_KEY);
  if (existing && /^[a-z0-9-]{8,40}$/.test(existing)) return existing;
  const id = globalThis.crypto?.randomUUID?.() ?? `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  remember(ID_KEY, id);
  return id;
}

// localStorage is a per-browser convenience only; it can be unavailable.
function remember(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* private mode, blocked storage */ }
}

function recall(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
