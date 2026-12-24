import { describe, expect, it } from 'vitest';
import { BirdController } from '../src/game/BirdController';

const FRAME = 1 / 60;
function heading(bird: BirdController): number {
  return (bird as unknown as { yaw: number }).yaw * 180 / Math.PI;
}
function flying(pace = 1): BirdController {
  const bird = new BirdController();
  bird.setBirdProfile('spotted');
  bird.restoreSessionPose({ id: 'p', name: 'p', position: [0, 200, 0], quaternion: [0, 0, 0, 1], perched: false });
  bird.setEnabled(true);
  bird.setSteerPace(pace);
  return bird;
}
function turned(bird: BirdController, seconds: number): number {
  const from = heading(bird);
  for (let t = 0; t < seconds; t += FRAME) bird.update(FRAME, null);
  return Math.abs(heading(bird) - from);
}

describe('calm steering', () => {
  it('leans into a turn instead of snapping round', () => {
    const bird = flying();
    bird.setSteerAxes(1, 0);
    expect(turned(bird, 0.2)).toBeLessThan(4);
    turned(bird, 1.5);
    const settled = turned(bird, 1);
    expect(settled).toBeGreaterThan(30);
    expect(settled).toBeLessThan(45);
  });

  it('flies a flick of a locked mouse over the next moments', () => {
    const bird = flying();
    bird.steer(-300, 0);
    expect(turned(bird, FRAME)).toBeLessThan(3);
    expect(turned(bird, 1.5)).toBeGreaterThan(15);
  });

  it('can be made slower or quicker', () => {
    const [slow, standard, quick] = [0.65, 1, 1.6].map(pace => {
      const bird = flying(pace);
      bird.setSteerAxes(1, 0);
      return turned(bird, 2);
    });
    expect(slow).toBeLessThan(standard);
    expect(standard).toBeLessThan(quick);
  });
});
