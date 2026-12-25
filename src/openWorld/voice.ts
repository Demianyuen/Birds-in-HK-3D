/**
 * Whose words are whose. Everyone nearby knows a bird's id, so the id alone must not be enough to
 * speak as that bird. The id is made from a key that stays in this browser; the key goes only to the
 * website's own API, with the words, and the API checks that it makes the same id.
 */
const PREFIX = 'b-';
export const VOICE_PATTERN = /^[0-9a-f]{32}$/;

/** The part of a SHA-256 (hex) that is a bird's id. */
export function idFromDigest(hex: string): string {
  return `${PREFIX}${hex.slice(0, 32)}`;
}

export async function idForVoice(voice: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`birds-in-hk:${voice}`));
  return idFromDigest([...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join(''));
}

export function newVoice(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
