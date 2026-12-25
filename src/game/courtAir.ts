export interface Haze { near: number; far: number }

/** Low over the estate the air is a little thicker: distance softens, and the eye stays with what is close. */
const STILL_AIR: Haze = { near: 140, far: 2_600 };
const CLOSE = 260;
const AWAY = 620;
const LOW = 45;
const HIGH = 190;

/** The haze for where the camera is: thick low over the estate, the hour's own haze elsewhere, no visible step between. */
export function courtAir(camera: { x: number; y: number; z: number }, centre: { x: number; z: number }, clear: Haze, on: boolean): Haze {
  if (!on) return clear;
  const near = 1 - ramp(Math.hypot(camera.x - centre.x, camera.z - centre.z), CLOSE, AWAY);
  const low = 1 - ramp(camera.y, LOW, HIGH);
  const amount = near * low;
  return { near: clear.near + (Math.min(STILL_AIR.near, clear.near) - clear.near) * amount, far: clear.far + (Math.min(STILL_AIR.far, clear.far) - clear.far) * amount };
}

function ramp(value: number, from: number, to: number): number {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}
