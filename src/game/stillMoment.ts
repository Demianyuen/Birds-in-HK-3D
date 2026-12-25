import { Vector3, type PerspectiveCamera } from 'three';

/** How far from the middle of the water a bird can sit down beside it (m): from the shallow edge of the basin to just inside the benches. */
export const SEAT_FROM = 2.4;
export const SEAT_TO = 9.5;

export function besideWater(ground: { x: number; z: number } | null, centre: { x: number; z: number }): boolean {
  if (!ground) return false;
  const away = Math.hypot(ground.x - centre.x, ground.z - centre.z);
  return away >= SEAT_FROM && away <= SEAT_TO;
}

export interface SeatView { eye: Vector3; look: Vector3 }

/**
 * Where the visitor sees from while sitting: a little behind and above the bird, over its shoulder, across the
 * water to the towers. The view moves less than a breath, and comes back; `still` keeps it from moving at all.
 * On a narrow screen (`width` below 1) the bird sits nearer the middle, so it stays in view.
 */
export function seatView(ground: { x: number; y: number; z: number }, centre: { x: number; z: number }, seconds: number, still = false, width = 1): SeatView {
  const outward = new Vector3(ground.x - centre.x, 0, ground.z - centre.z).normalize();
  const aside = new Vector3(-outward.z, 0, outward.x);
  const sway = still ? 0 : Math.sin((seconds / 80) * Math.PI * 2) * 0.35 * width;
  const rise = still ? 0 : Math.sin((seconds / 47) * Math.PI * 2) * 0.06;
  return {
    eye: new Vector3(ground.x, ground.y + 1.05 + rise, ground.z).addScaledVector(outward, 2.6).addScaledVector(aside, 0.75 * width + sway),
    look: new Vector3(centre.x, ground.y + 0.6, centre.z).addScaledVector(outward, -2),
  };
}

/** The furthest a visitor can look aside or up while sitting (rad). */
const LOOK_ASIDE = 0.9;
const LOOK_UP = 0.55;
const LOOK_DOWN = 0.3;

/** The camera of a still moment: settles slowly into the seat, then hardly moves. */
export class SeatedCamera {
  private seconds = 0;
  private readonly look = new Vector3();
  private aside = 0;
  private up = 0;
  private readonly asked = { x: 0, y: 0 };

  public constructor(camera: PerspectiveCamera, private readonly still = false) {
    camera.getWorldDirection(this.look).multiplyScalar(7).add(camera.position);
  }

  /** Looking around gently: −1…1 each way, right and down positive. */
  public lookTowards(x: number, y: number): void {
    this.asked.x = Math.max(-1, Math.min(1, x));
    this.asked.y = Math.max(-1, Math.min(1, y));
  }

  public update(camera: PerspectiveCamera, ground: { x: number; y: number; z: number }, centre: { x: number; z: number }, deltaSeconds: number): void {
    this.seconds += deltaSeconds;
    const view = seatView(ground, centre, this.seconds, this.still, Math.min(1, camera.aspect / 1.4));
    const settle = 1 - Math.exp(-1.3 * deltaSeconds);
    const turn = 1 - Math.exp(-1.8 * deltaSeconds);
    this.aside += (this.asked.x * LOOK_ASIDE - this.aside) * turn;
    this.up += (-this.asked.y * (this.asked.y < 0 ? LOOK_UP : LOOK_DOWN) - this.up) * turn;
    camera.position.lerp(view.eye, settle);
    this.look.lerp(view.look, settle);
    const direction = this.look.clone().sub(camera.position);
    const level = Math.hypot(direction.x, direction.z);
    const pitch = Math.atan2(direction.y, level) + this.up;
    const yaw = Math.atan2(direction.x, -direction.z) + this.aside;
    camera.lookAt(
      camera.position.x + Math.sin(yaw) * Math.cos(pitch),
      camera.position.y + Math.sin(pitch),
      camera.position.z - Math.cos(yaw) * Math.cos(pitch),
    );
  }
}
