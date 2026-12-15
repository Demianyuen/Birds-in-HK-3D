import { Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { MEMORIAL_PLAZA } from '../src/openWorld/contentRules';
import { FLOWER_RING, MemorialPlaza } from '../src/wangFuk/MemorialPlaza';
import { breath, lightPositions, REMEMBERED, STILL_WATER, StillWater } from '../src/wangFuk/StillWater';

describe('still water', () => {
  it('holds one light for each of the 168, spread evenly under the water', () => {
    const spots = lightPositions();
    expect(spots).toHaveLength(168);
    expect(REMEMBERED).toBe(168);
    let closest = Infinity;
    for (const [index, spot] of spots.entries()) {
      expect(Math.hypot(spot.x, spot.z)).toBeLessThan(STILL_WATER.radius - 0.3);
      for (const other of spots.slice(index + 1)) closest = Math.min(closest, Math.hypot(spot.x - other.x, spot.z - other.z));
    }
    // No two lights crowd each other.
    expect(closest).toBeGreaterThan(0.3);
  });

  it('sits inside the darker ring where flowers gather, and the water stands above the paving', () => {
    expect(STILL_WATER.radius).toBeLessThan(FLOWER_RING.inner);
    expect(STILL_WATER.gutter).toBeLessThan(FLOWER_RING.inner);
    expect(STILL_WATER.surface).toBeGreaterThan(0.12);
    expect(STILL_WATER.floor).toBeLessThan(STILL_WATER.surface);
  });

  it('lets each light breathe slowly without ever going out', () => {
    for (let index = 0; index < REMEMBERED; index += 17) {
      for (let second = 0; second < 60; second += 3) {
        const value = breath(index, second);
        expect(value).toBeGreaterThanOrEqual(0.72);
        expect(value).toBeLessThanOrEqual(1);
      }
    }
    // Not in step with one another.
    expect(breath(0, 10)).not.toBeCloseTo(breath(1, 10), 3);
  });

  it('is part of the square, and a flower laid in the middle comes to rest on the water', () => {
    const plaza = new MemorialPlaza();
    expect(plaza.group.children).toContain(plaza.water.group);
    plaza.group.updateMatrixWorld(true);
    const ray = new Raycaster(new Vector3(MEMORIAL_PLAZA.x + 0.4, 3, MEMORIAL_PLAZA.z - 0.6), new Vector3(0, -1, 0));
    const hit = ray.intersectObjects([plaza.group], true)[0];
    expect(hit).toBeDefined();
    expect(hit.object.name).toBe('water');
    expect(hit.point.y).toBeCloseTo(STILL_WATER.surface, 3);
    plaza.dispose();
  });

  it('does not draw the world a second time when told not to (phones)', () => {
    const water = new StillWater(MEMORIAL_PLAZA, false);
    water.update(1 / 60, new Vector3(MEMORIAL_PLAZA.x, 2, MEMORIAL_PLAZA.z + 6));
    expect(water.group.getObjectByName('water mirror')).toBeUndefined();
    water.dispose();
  });
});
