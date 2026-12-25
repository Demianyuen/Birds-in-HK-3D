import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { besideWater, SEAT_TO, seatView, SeatedCamera } from '../src/game/stillMoment';
import { MEMORIAL_PLAZA } from '../src/openWorld/contentRules';
import { STILL_WATER } from '../src/wangFuk/StillWater';

const centre = MEMORIAL_PLAZA;
const seat = { x: centre.x + 5.5, y: 7, z: centre.z };

describe('sitting by the still water', () => {
  it('is offered beside the water only: not in the air, in the middle of it, or far off', () => {
    expect(besideWater(null, centre)).toBe(false);
    expect(besideWater({ x: centre.x, z: centre.z }, centre)).toBe(false);
    expect(besideWater({ x: centre.x + STILL_WATER.gutter, z: centre.z }, centre)).toBe(true);
    expect(besideWater(seat, centre)).toBe(true);
    expect(besideWater({ x: centre.x + SEAT_TO + 0.5, z: centre.z }, centre)).toBe(false);
  });

  it('looks across the water from behind the bird, whichever side it sits on, and hardly moves', () => {
    for (let step = 0; step < 12; step += 1) {
      const angle = (step / 12) * Math.PI * 2;
      const at = { x: centre.x + Math.cos(angle) * 6, y: 7, z: centre.z + Math.sin(angle) * 6 };
      const first = seatView(at, centre, 0);
      for (let seconds = 0; seconds < 200; seconds += 7) {
        const { eye, look } = seatView(at, centre, seconds);
        expect(Math.hypot(eye.x - centre.x, eye.z - centre.z)).toBeGreaterThan(8);
        expect(Math.hypot(eye.x - centre.x, eye.z - centre.z)).toBeLessThan(9.2);
        expect(eye.y).toBeGreaterThan(at.y + STILL_WATER.surface);
        expect(eye.distanceTo(first.eye)).toBeLessThan(0.5);
        expect(Math.hypot(look.x - centre.x, look.z - centre.z)).toBeLessThan(STILL_WATER.radius);
      }
    }
  });

  it('keeps the bird in view on a tall phone screen', () => {
    const camera = new PerspectiveCamera(61, 0.46);
    camera.position.set(seat.x + 3, 8, seat.z + 1);
    const seated = new SeatedCamera(camera);
    for (let frame = 0; frame < 60 * 90; frame += 1) {
      seated.update(camera, seat, centre, 1 / 60);
      if (frame < 600 || frame % 60 !== 0) continue;
      camera.updateMatrixWorld();
      const at = camera.position.clone().set(seat.x, seat.y + 0.1, seat.z).project(camera);
      expect(Math.abs(at.x)).toBeLessThan(0.8);
      expect(Math.abs(at.y)).toBeLessThan(0.8);
    }
  });

  it('does not move at all for those who ask for less motion', () => {
    expect(seatView(seat, centre, 20, true)).toEqual(seatView(seat, centre, 0, true));
  });

  it('settles smoothly from wherever the camera was, and looks aside only a little', () => {
    const camera = new PerspectiveCamera(61, 1.8);
    camera.position.set(seat.x + 9, 12, seat.z + 6);
    camera.lookAt(seat.x, 7, seat.z);
    const seated = new SeatedCamera(camera);
    let last = camera.position.clone();
    for (let frame = 0; frame < 600; frame += 1) {
      seated.update(camera, seat, centre, 1 / 60);
      expect(camera.position.distanceTo(last)).toBeLessThan(0.3);
      last = camera.position.clone();
    }
    expect(camera.position.distanceTo(seatView(seat, centre, 10).eye)).toBeLessThan(0.1);
    const ahead = camera.getWorldDirection(camera.position.clone());
    seated.lookTowards(50, 0);
    for (let frame = 0; frame < 600; frame += 1) seated.update(camera, seat, centre, 1 / 60);
    const aside = camera.getWorldDirection(camera.position.clone());
    expect(ahead.angleTo(aside)).toBeGreaterThan(0.5);
    expect(ahead.angleTo(aside)).toBeLessThan(1.1);
  });
});
