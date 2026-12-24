/** How quickly the bird answers: three steps, kept in this browser only. */
const KEY = 'birds-in-hk-steer-pace';

export const STEER_PACES = [
  { id: 'gentle', label: '轉向：慢', pace: 0.65 },
  { id: 'standard', label: '轉向：中', pace: 1 },
  { id: 'quick', label: '轉向：快', pace: 1.6 },
] as const;
export type SteerPace = (typeof STEER_PACES)[number];

export function readSteerPace(): SteerPace {
  try {
    const saved = globalThis.localStorage?.getItem(KEY);
    return STEER_PACES.find(item => item.id === saved) ?? STEER_PACES[1];
  } catch {
    return STEER_PACES[1];
  }
}

export function nextSteerPace(current: SteerPace): SteerPace {
  const next = STEER_PACES[(STEER_PACES.indexOf(current) + 1) % STEER_PACES.length];
  try {
    globalThis.localStorage?.setItem(KEY, next.id);
  } catch {
    // Private windows may refuse storage; the choice then lasts for this visit.
  }
  return next;
}
