import { Group, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { MEMORIAL_PLAZA } from '../src/openWorld/contentRules';
import { getFlightRegion } from '../src/game/regions';
import { wangFukLocalMarkers } from '../src/game/wangFukLocations';
import { CourtPlacer, KNOWN_POSES } from '../src/wangFuk/CourtPlacer';
import { distanceToBlock, type Grove } from '../src/wangFuk/grove';
import type { WangFukCourt } from '../src/wangFuk/WangFukCourt';

const region = getFlightRegion('tai-po');
const markers = wangFukLocalMarkers(region.latitude, region.longitude)
  .map(marker => ({ block: marker.block, x: marker.position.x, z: marker.position.z }));

describe('the eight towers', () => {
  it('stand at once where the official buildings are, with no map to measure and from any distance', () => {
    const placed = new Set<string>();
    const court = { get count() { return placed.size; }, has: (block: string) => placed.has(block), place: (block: string) => placed.add(block) };
    let height: ((x: number, z: number) => number) | null = null;
    const grove = { size: 0, add: () => undefined, update: (at: (x: number, z: number) => number) => { height = at; } };
    // A terrain model as rough as the real one there: -3 to +19 m.
    const placer = new CourtPlacer(court as unknown as WangFukCourt, grove as unknown as Grove, markers, {
      roots: () => [new Group()], terrain: x => (x > 0 ? 19 : -3), surface: () => null,
    });
    for (let frame = 0; frame < 9; frame += 1) placer.update(1 / 60, new Vector3(5_000, 100, 5_000), false);
    expect([...placed].sort()).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
    // No tree hangs in the air or sinks out of sight.
    for (const x of [-90, 90]) {
      expect(height!(x, 0)).toBeGreaterThan(5);
      expect(height!(x, 0)).toBeLessThan(8);
    }
  });

  it('keep clear of the memorial square and of one another', () => {
    const poses = Object.values(KNOWN_POSES);
    expect(poses).toHaveLength(8);
    for (const pose of poses) {
      expect(distanceToBlock(pose, MEMORIAL_PLAZA.x, MEMORIAL_PLAZA.z)).toBeGreaterThan(MEMORIAL_PLAZA.radius);
      for (const other of poses) if (other !== pose) expect(Math.hypot(pose.x - other.x, pose.z - other.z)).toBeGreaterThan(28);
    }
  });
});
