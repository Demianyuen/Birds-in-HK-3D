import { Raycaster, Vector3, type Object3D } from 'three';
import { Grove, scatterTrees } from './grove';
import {
  BLOCK_RADIUS, fitBlock, planToWorld, probeDirections, STOREYS, STOREY_HEIGHT, type BlockFit, type ProfileSample,
} from './plan';
import { ROOF_CAP_HEIGHT, type WangFukCourt } from './WangFukCourt';
import { MEMORIAL_OPEN_RADIUS, MEMORIAL_PLAZA } from '../openWorld/contentRules';

export interface CourtMarker {
  block: string;
  x: number;
  z: number;
}

export interface CourtWorld {
  /** Surfaces to measure against (the aerial photo mesh). */
  roots: () => Object3D[];
  /** Height of the smooth terrain model at x, z. */
  terrain: (x: number, z: number) => number;
  /** False where a tree cannot stand (water). */
  /** Computers stand more trees, further out; phones keep to a light count. */
  manyTrees?: boolean;
  canGrowTree?: (x: number, z: number) => boolean;
  /** Level ground laid out here (the estate grounds), if any: trees stand on it. */
  surface?: (x: number, z: number) => number | null;
}

export interface CourtMetrics {
  placed: number;
  total: number;
  attempts: number;
  trees: number;
  fits: Array<{ block: string; error: number; rays: number; yawDegrees: number; height: number }>;
}

/** Fits worse than this (mean metres of error per ray) are not trusted and nothing is drawn. */
const MAX_FIT_ERROR = 1.4;
const MIN_HITS = 40;
/** Quick tries per tower while the photo mesh is still sharpening; after these a tower is retried slowly, never given up. */
const QUICK_ATTEMPTS = 8;
const SLOW_RETRY_SECONDS = 3;
/** Measuring rays cast per frame: a whole tower at once (72 rays against the photo mesh) made the flight stutter on arrival. */
const RAYS_PER_FRAME = 6;
/**
 * Where the eight towers stand, fitted to the outer walls of the official CSDI
 * building models (23 Dec 2026, 120 rays a tower, mean error 1.0-1.4 m; every tower
 * turned about 47 degrees, roofs at 97.6 m). Measuring them afresh in the photo mesh on
 * each visit put them metres apart from one visit to the next while the map was coarse.
 */
const radians = (degrees: number): number => (degrees * Math.PI) / 180;
export const KNOWN_POSES: Readonly<Record<string, { x: number; z: number; yaw: number; baseY: number; height: number }>> = {
  A: { x: -50.5, z: -19.6, yaw: radians(46.9), baseY: 6.8, height: 87.3 },
  B: { x: -46.1, z: 17.1, yaw: radians(46.1), baseY: 6.8, height: 87.3 },
  C: { x: -19.8, z: 41.4, yaw: radians(47.5), baseY: 6.8, height: 87.3 },
  D: { x: 16.7, z: 43.2, yaw: radians(46.9), baseY: 6.8, height: 87.3 },
  E: { x: 43.1, z: 67.7, yaw: radians(47.1), baseY: 6.8, height: 87.3 },
  F: { x: 85.7, z: 63.9, yaw: radians(47), baseY: 6.8, height: 87.3 },
  G: { x: 83.5, z: 25.9, yaw: radians(46.1), baseY: 6.8, height: 87.3 },
  H: { x: 81.5, z: -14.3, yaw: radians(46.6), baseY: 6.8, height: 87.3 },
};
/** Trees off the laid-out grounds follow the terrain model only this far from the towers' level (it is rough there). */
const TREE_RISE = 0.8;
const TREE_SINK = 1.5;
/** Only measure towers the bird is near enough for the photo mesh to be detailed there (m). */
const MEASURE_RANGE = 700;
const MEASURE_INTERVAL = 0.35;
const DEFAULT_BODY_HEIGHT = STOREYS * STOREY_HEIGHT;

/**
 * Measures each tower in the aerial photo mesh (where its walls are, how it is
 * turned, how tall) and, only when the measurement is convincing, stands a
 * hand-built Wang Fuk Court block there and cuts the photo tower away. Nothing
 * is drawn for a block that cannot be measured, so nothing is ever misplaced.
 */
export class CourtPlacer {
  private readonly raycaster = new Raycaster();
  private readonly attempts = new Map<string, number>();
  private readonly fits = new Map<string, BlockFit & { height: number }>();
  private clock = 0;
  private lastAttempt = -10;
  private treesStarted = false;
  private groundOffset = 0;
  private treeLevel = 0;
  private totalAttempts = 0;
  private readonly retryAt = new Map<string, number>();
  /** The tower being measured, a few rays each frame. */
  private job: { marker: CourtMarker; tries: number; terrain: number; directions: Array<{ dx: number; dz: number }>; samples: ProfileSample[] } | null = null;

  public constructor(
    private readonly court: WangFukCourt,
    private readonly grove: Grove,
    private readonly markers: readonly CourtMarker[],
    private readonly world: CourtWorld,
    private readonly onPlaced: () => void = () => undefined,
  ) {}

  public get metrics(): CourtMetrics {
    return {
      placed: this.court.count,
      total: this.markers.length,
      attempts: this.totalAttempts,
      trees: this.grove.size,
      fits: [...this.fits.entries()].map(([block, fit]) => ({
        block, error: Number(fit.error.toFixed(2)), rays: fit.rays, yawDegrees: Number(((fit.yaw * 180) / Math.PI).toFixed(1)), height: Number(fit.height.toFixed(1)),
      })),
    };
  }

  public update(deltaSeconds: number, bird: Vector3, ready: boolean): void {
    this.clock += deltaSeconds;
    if (this.treesStarted) {
      this.grove.update((x, z) => this.world.surface?.(x, z)
        ?? Math.min(this.treeLevel + TREE_RISE, Math.max(this.treeLevel - TREE_SINK, this.world.terrain(x, z) + this.groundOffset)));
    }
    // Towers whose place is known need no measuring: one a frame, whatever the map shows yet.
    const known = this.markers.find(marker => !this.court.has(marker.block) && this.isKnown(marker));
    if (known) {
      this.placeKnown(known);
      return;
    }
    if (!ready || this.markers.length === 0 || this.court.count >= this.markers.length) {
      this.job = null;
      return;
    }
    if (this.job) {
      this.continueJob();
      return;
    }
    if (this.clock - this.lastAttempt < MEASURE_INTERVAL) return;
    const next = this.markers
      .filter(marker => !this.court.has(marker.block) && (this.retryAt.get(marker.block) ?? 0) <= this.clock)
      .map(marker => ({ marker, tries: this.attempts.get(marker.block) ?? 0, distance: Math.hypot(marker.x - bird.x, marker.z - bird.z) }))
      .filter(item => item.distance < MEASURE_RANGE)
      // Fewest tries first, so one tower that is hard to measure never holds the others back.
      .sort((a, b) => a.tries - b.tries || a.distance - b.distance)[0];
    if (!next) return;
    this.lastAttempt = this.clock;
    const tries = next.tries + 1;
    this.attempts.set(next.marker.block, tries);
    if (tries >= QUICK_ATTEMPTS) this.retryAt.set(next.marker.block, this.clock + SLOW_RETRY_SECONDS);
    this.totalAttempts += 1;
    this.job = { marker: next.marker, tries, terrain: this.world.terrain(next.marker.x, next.marker.z), directions: probeDirections(72), samples: [] };
  }

  /** A few more rays of the tower in hand; when all are in, fit it and stand the block. */
  private continueJob(): void {
    const job = this.job;
    if (!job) return;
    const roots = this.world.roots();
    if (roots.length === 0 || this.court.has(job.marker.block)) {
      this.job = null;
      return;
    }
    const origin = new Vector3(job.marker.x, job.terrain + 45, job.marker.z);
    for (let cast = 0; cast < RAYS_PER_FRAME && job.samples.length < job.directions.length; cast += 1) {
      const { dx, dz } = job.directions[job.samples.length];
      this.raycaster.set(origin, new Vector3(dx, 0, dz));
      this.raycaster.near = 0.5;
      this.raycaster.far = 24;
      const hit = this.raycaster.intersectObjects(roots, true)[0];
      job.samples.push({ dx, dz, distance: hit ? hit.distance : null });
    }
    if (job.samples.length < job.directions.length) return;
    this.job = null;
    this.lastAttempt = this.clock;
    this.finishBlock(job.marker, job.tries, job.terrain, job.samples, roots);
  }

  private isKnown(marker: CourtMarker): boolean {
    const known = KNOWN_POSES[marker.block];
    return known !== undefined && Math.hypot(known.x - marker.x, known.z - marker.z) <= 12;
  }

  private placeKnown(marker: CourtMarker): void {
    const known = KNOWN_POSES[marker.block];
    this.fits.set(marker.block, { x: known.x, z: known.z, yaw: known.yaw, error: 0, rays: 0, height: known.height });
    this.court.place(marker.block, known, known.baseY, known.height);
    if (!this.treesStarted) this.startTrees(known.baseY - this.world.terrain(marker.x, marker.z), known.baseY);
    this.onPlaced();
  }

  private finishBlock(marker: CourtMarker, tries: number, terrain: number, samples: ProfileSample[], roots: Object3D[]): boolean {
    if (samples.filter(sample => sample.distance !== null).length < MIN_HITS) return false;
    const fit = fitBlock(marker.x, marker.z, samples);
    // The longer a tower resists, the looser the fit that is accepted (the photo mesh may never sharpen on a slow line).
    const allowed = MAX_FIT_ERROR + Math.min(0.6, Math.max(0, tries - QUICK_ATTEMPTS) * 0.05);
    if (!fit || fit.error > allowed) return false;

    // Ground beside the tower: the lowest of several downward rays (canopy and cars sit higher).
    const reach = BLOCK_RADIUS + 7;
    let ground = Infinity;
    for (const [ox, oz] of [[reach, 0], [-reach, 0], [0, reach], [0, -reach], [reach * 0.7, reach * 0.7], [-reach * 0.7, -reach * 0.7]] as const) {
      const [wx, wz] = planToWorld(fit, [ox, oz]);
      const hit = this.castDown(wx, wz, terrain + 160, roots);
      if (hit !== null) ground = Math.min(ground, hit);
    }
    const baseY = Number.isFinite(ground) && Math.abs(ground - terrain) < 14 ? ground : terrain;
    const roof = this.castDown(fit.x, fit.z, baseY + 220, roots);
    let body = DEFAULT_BODY_HEIGHT;
    if (roof !== null) {
      const measured = roof - baseY - ROOF_CAP_HEIGHT;
      if (measured > 60 && measured < 110) body = measured;
    }
    this.fits.set(marker.block, { ...fit, height: body });
    this.court.place(marker.block, fit, baseY, body);
    if (!this.treesStarted) this.startTrees(baseY - terrain, baseY);
    this.onPlaced();
    return true;
  }

  private castDown(x: number, z: number, fromY: number, roots: Object3D[]): number | null {
    this.raycaster.set(new Vector3(x, fromY, z), new Vector3(0, -1, 0));
    this.raycaster.near = 0;
    this.raycaster.far = 400;
    const hit = this.raycaster.intersectObjects(roots, true)[0];
    return hit ? hit.point.y : null;
  }

  private startTrees(offset: number, level: number): void {
    this.treesStarted = true;
    this.treeLevel = level;
    this.groundOffset = offset;
    const circle = BLOCK_RADIUS + 4;
    const spots = scatterTrees(this.markers.map(marker => ({ x: marker.x, z: marker.z, yaw: 0 })), {
      radius: this.world.manyTrees ? 225 : 150,
      count: this.world.manyTrees ? 400 : 170,
      wallClearance: 0,
      allowed: (x, z) => Math.hypot(x - MEMORIAL_PLAZA.x, z - MEMORIAL_PLAZA.z) > MEMORIAL_OPEN_RADIUS
        && this.markers.every(marker => Math.hypot(x - marker.x, z - marker.z) > circle)
        && (this.world.canGrowTree ? this.world.canGrowTree(x, z) : true),
    });
    this.grove.add(spots);
  }
}
