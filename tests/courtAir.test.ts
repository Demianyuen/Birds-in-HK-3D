import { describe, expect, it } from 'vitest';
import { courtAir } from '../src/game/courtAir';

const clear = { near: 1_400, far: 8_500 };
const centre = { x: 18, z: 22 };

describe('air over the estate', () => {
  it('is the hour\'s own haze far away, high up, or with the photo ground', () => {
    expect(courtAir({ x: 900, y: 20, z: 0 }, centre, clear, true)).toEqual(clear);
    expect(courtAir({ x: 18, y: 260, z: 22 }, centre, clear, true)).toEqual(clear);
    expect(courtAir({ x: 18, y: 10, z: 22 }, centre, clear, false)).toEqual(clear);
  });

  it('thickens smoothly on the way in, never leaving the estate itself in fog', () => {
    let last = clear.near;
    for (let x = 700; x >= 0; x -= 5) {
      const { near, far } = courtAir({ x: centre.x + x, y: 12, z: centre.z }, centre, clear, true);
      expect(near).toBeLessThanOrEqual(last + 1e-9);
      expect(last - near).toBeLessThan(35);
      expect(far).toBeGreaterThan(near + 1_000);
      last = near;
    }
    expect(last).toBeGreaterThanOrEqual(140);
  });
});
