import {
  AdditiveBlending, BackSide, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh,
  MeshStandardMaterial, PlaneGeometry, RingGeometry, ShaderMaterial, Vector3, type Material, type Object3D,
} from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

/** One light for each of those who died. */
export const REMEMBERED = 168;

/** The still-water memorial at the middle of the square (metres, relative to the square's centre and the paving). */
export const STILL_WATER = Object.freeze({
  /** Edge of the basin; the darker flower ring begins just outside (4.2 m). */
  radius: 3.9,
  /**
   * The water, brimming level with the basin's edge: low, so a bird standing
   * on the paving (about 0.3 m tall) can look over the edge into it.
   */
  surface: 0.3,
  /** The dark stone floor the lights are set into. */
  floor: 0.15,
  /** The slot at the foot of the basin that takes the water away. */
  gutter: 4.15,
  /** The lights lie within this radius. */
  lightsWithin: 3.45,
});

/** The square's paving stands this high above the grounds (see plazaGeometry). */
const PAVING = 0.12;
/** The mirror is drawn only this close: beyond it the cheaper surface (sky light only) is used. */
const MIRROR_DISTANCE = 90;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/**
 * Where each light lies: spread evenly over the floor (sunflower order, so no
 * rows and no first or last), the first ones near the middle.
 */
export function lightPositions(count = REMEMBERED, within = STILL_WATER.lightsWithin): Array<{ x: number; z: number }> {
  return Array.from({ length: count }, (_, index) => {
    const r = within * Math.sqrt((index + 0.5) / count);
    const angle = index * GOLDEN_ANGLE;
    return { x: Math.cos(angle) * r, z: Math.sin(angle) * r };
  });
}

/** How bright a light is at a moment: each breathes slowly in its own time, never going out. */
export function breath(index: number, seconds: number): number {
  const seed = fraction(Math.sin(index * 12.9898 + 4.1414) * 43758.5453);
  const period = 14 + seed * 11;
  const phase = fraction(seed * 7.31) * Math.PI * 2;
  return 0.72 + 0.28 * (0.5 + 0.5 * Math.sin((seconds / period) * Math.PI * 2 + phase));
}

/**
 * Still water: a low round basin of dark stone, brim full, the water slipping
 * over its edge into a slot at its foot. Under the water, 168 small lights are set
 * into the floor, one for each of those who died, without names. Looking down from
 * the air the lights show through; standing at the edge, the water is a mirror of
 * the sky, the towers, and whoever is looking into it.
 */
export class StillWater {
  public readonly group = new Group();
  private readonly materials: Material[] = [];
  private readonly lights: InstancedMesh;
  private readonly halos: InstancedMesh;
  private readonly calm: Mesh;
  private readonly sheet: Mesh;
  private mirror: Reflector | null = null;
  private readonly centre = new Vector3();
  private readonly colour = new Color();
  private readonly warm = new Color('#ffd9a3');
  private readonly matrix = new Matrix4();
  private readonly flowTime = { value: 0 };
  /** Halos grow (and dim) with distance, so the lights still read from the air. */
  private readonly haloSpread = { value: 1 };
  private elapsed = 0;

  /** `mirror`: draw a true reflection when close (computers only; it draws the world a second time). */
  public constructor(centre: { x: number; z: number }, private readonly mirrorWanted = true) {
    this.group.name = 'Still water';
    this.group.position.set(centre.x, 0, centre.z);

    const stone = new MeshStandardMaterial({ color: '#2a2c2f', roughness: 0.32, metalness: 0 });
    const floor = new MeshStandardMaterial({ color: '#141619', roughness: 0.6, metalness: 0 });
    const gutter = new MeshStandardMaterial({ color: '#0f1113', roughness: 0.2, metalness: 0 });
    this.materials.push(stone, floor, gutter);

    // The basin: its outer wall from the paving up to the water, the inner wall and floor under the water.
    const height = STILL_WATER.surface - 0.01 - PAVING;
    const wall = new Mesh(new CylinderGeometry(STILL_WATER.radius, STILL_WATER.radius, height, 96, 1, true), stone);
    wall.position.y = PAVING + height / 2;
    wall.name = 'basin wall';
    // Stops a little under the water, so its top edge never flickers against the surface.
    const insideHeight = STILL_WATER.surface - 0.03 - STILL_WATER.floor;
    const inside = new Mesh(new CylinderGeometry(STILL_WATER.radius - 0.02, STILL_WATER.radius - 0.02, insideHeight, 96, 1, true), floor);
    inside.material = floor.clone();
    (inside.material as MeshStandardMaterial).side = BackSide;
    this.materials.push(inside.material as Material);
    inside.position.y = STILL_WATER.floor + insideHeight / 2;
    const bed = new Mesh(new CircleGeometry(STILL_WATER.radius, 96), floor);
    bed.rotation.x = -Math.PI / 2;
    bed.position.y = STILL_WATER.floor;
    bed.name = 'basin floor';
    const slot = new Mesh(new RingGeometry(STILL_WATER.radius, STILL_WATER.gutter, 96, 1), gutter);
    slot.rotation.x = -Math.PI / 2;
    slot.position.y = PAVING + 0.005;
    slot.name = 'gutter';
    for (const mesh of [wall, inside, bed, slot]) mesh.receiveShadow = true;
    wall.castShadow = true;
    this.group.add(wall, inside, bed, slot);

    // The thin sheet of water running down the outer wall.
    const sheetMaterial = overflowMaterial(this.flowTime);
    this.materials.push(sheetMaterial);
    this.sheet = new Mesh(new CylinderGeometry(STILL_WATER.radius + 0.006, STILL_WATER.radius + 0.006, height + 0.01, 96, 1, true), sheetMaterial);
    this.sheet.position.y = PAVING + height / 2;
    this.sheet.renderOrder = 3;
    this.sheet.name = 'overflow';
    this.group.add(this.sheet);

    // The lights, set into the floor.
    const spots = lightPositions();
    const core = new CircleGeometry(0.05, 12);
    core.rotateX(-Math.PI / 2);
    const coreMaterial = new ShaderMaterial({
      uniforms: { uSpread: { value: 1 } },
      vertexShader: GLOW_VERTEX, fragmentShader: CORE_FRAGMENT, transparent: true, blending: AdditiveBlending, depthWrite: false,
    });
    const halo = new PlaneGeometry(0.8, 0.8);
    halo.rotateX(-Math.PI / 2);
    const haloMaterial = new ShaderMaterial({
      uniforms: { uSpread: this.haloSpread },
      vertexShader: GLOW_VERTEX, fragmentShader: HALO_FRAGMENT, transparent: true, blending: AdditiveBlending, depthWrite: false,
    });
    this.materials.push(coreMaterial, haloMaterial);
    this.lights = new InstancedMesh(core, coreMaterial, spots.length);
    this.halos = new InstancedMesh(halo, haloMaterial, spots.length);
    spots.forEach((spot, index) => {
      this.matrix.makeTranslation(spot.x, STILL_WATER.floor + 0.004, spot.z);
      this.lights.setMatrixAt(index, this.matrix);
      this.matrix.makeTranslation(spot.x, STILL_WATER.floor + 0.006, spot.z);
      this.halos.setMatrixAt(index, this.matrix);
    });
    this.lights.name = `${REMEMBERED} lights`;
    this.halos.name = 'light halos';
    this.lights.renderOrder = 1;
    this.halos.renderOrder = 1;
    this.group.add(this.lights, this.halos);
    this.breathe(0);

    // The water. From afar (and on phones): a dark surface that takes the sky's light.
    const calmMaterial = new MeshStandardMaterial({
      color: '#0b1014', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.58, envMapIntensity: 1.4, depthWrite: false,
    });
    this.materials.push(calmMaterial);
    this.calm = new Mesh(waterGeometry(), calmMaterial);
    this.calm.position.y = STILL_WATER.surface;
    this.calm.renderOrder = 2;
    this.calm.name = 'water';
    this.group.add(this.calm);

    // Only the water and the stone are surfaces to stand on: lights, halos and the running sheet are not.
    for (const decoration of [this.lights, this.halos, this.sheet]) decoration.raycast = noHit;
  }

  /** The water's surface relative to the grounds (for standing on it and for floating flowers). */
  public static get surfaceHeight(): number {
    return STILL_WATER.surface;
  }

  /** Per frame: the lights breathe, the water runs over the edge, and the mirror is used only when close. */
  public update(deltaSeconds: number, camera?: Vector3): void {
    this.elapsed += deltaSeconds;
    this.flowTime.value = this.elapsed;
    this.breathe(this.elapsed);
    if (!camera || !this.group.parent) return;
    this.group.getWorldPosition(this.centre);
    const distance = Math.hypot(camera.x - this.centre.x, camera.y - this.centre.y, camera.z - this.centre.z);
    this.haloSpread.value = Math.min(2.6, Math.max(1, distance / 22));
    const near = distance < MIRROR_DISTANCE;
    if (near && this.mirrorWanted && !this.mirror) this.mirror = this.makeMirror();
    if (this.mirror) {
      this.mirror.visible = near;
      (this.mirror.material as ShaderMaterial).uniforms.uTime.value = this.elapsed;
    }
    this.calm.visible = !(near && this.mirror);
  }

  public dispose(): void {
    this.group.traverse(object => {
      if ((object as Mesh).isMesh) (object as Mesh).geometry.dispose();
    });
    for (const material of this.materials) material.dispose();
    this.mirror?.dispose();
  }

  private breathe(seconds: number): void {
    for (let index = 0; index < REMEMBERED; index += 1) {
      const strength = breath(index, seconds);
      this.lights.setColorAt(index, this.colour.copy(this.warm).multiplyScalar(strength));
      this.halos.setColorAt(index, this.colour.copy(this.warm).multiplyScalar(strength * 0.9));
    }
    if (this.lights.instanceColor) this.lights.instanceColor.needsUpdate = true;
    if (this.halos.instanceColor) this.halos.instanceColor.needsUpdate = true;
  }

  private makeMirror(): Reflector {
    // A Reflector mirrors in its own plane (local x, y, facing +z): lay the mesh down, not its geometry.
    const mirror = new Reflector(new CircleGeometry(STILL_WATER.radius, 96), {
      textureWidth: 512, textureHeight: 512, clipBias: 0.002, multisample: 0, shader: STILL_WATER_SHADER,
    });
    const material = mirror.material as ShaderMaterial;
    material.transparent = true;
    material.uniforms.uRadius.value = STILL_WATER.radius;
    mirror.rotation.x = -Math.PI / 2;
    mirror.position.y = STILL_WATER.surface;
    mirror.renderOrder = 2;
    mirror.name = 'water mirror';
    this.group.add(mirror);
    return mirror;
  }
}

function noHit(): void {
  // not something to stand on
}

function fraction(value: number): number {
  return value - Math.floor(value);
}

function waterGeometry(): CircleGeometry {
  const geometry = new CircleGeometry(STILL_WATER.radius, 96);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

const GLOW_VERTEX = /* glsl */ `
uniform float uSpread;
varying vec2 vUv;
varying vec3 vColour;
void main() {
  vUv = uv;
  vColour = instanceColor / uSpread;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position * uSpread, 1.0);
}`;

const CORE_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vColour;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.35, d);
  gl_FragColor = vec4(vColour * 1.25 * a, a);
}`;

const HALO_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vColour;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float a = pow(max(0.0, 1.0 - d), 2.2) * 0.7;
  gl_FragColor = vec4(vColour * a, a);
}`;

/** A film of water on the outer wall: fine streaks running down, brightest at the lip where it rolls over. */
function overflowMaterial(time: { value: number }): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uTime: time },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        // uv.x goes round the wall, uv.y from the foot (0) to the lip (1).
        float streak = noise(vec2(vUv.x * 380.0, vUv.y * 3.0 + uTime * 0.9));
        streak = smoothstep(0.55, 1.0, streak);
        float lip = smoothstep(0.86, 1.0, vUv.y);
        float a = 0.05 + streak * 0.08 + lip * 0.16;
        gl_FragColor = vec4(vec3(0.78, 0.84, 0.88) * a, a);
      }`,
  });
}

/**
 * The mirror: a true reflection, stronger at a glance than looking straight down
 * (so from the air the lights below show through), barely stirred by the water
 * spreading outwards, with a thin bright edge where it meets the stone.
 */
const STILL_WATER_SHADER = {
  name: 'StillWaterShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uTime: { value: 0 },
    uRadius: { value: 3.9 },
    uDeep: { value: new Color('#0a0f13') },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vMirrorUv;
    varying vec3 vWorld;
    varying vec2 vLocal;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
      vMirrorUv = textureMatrix * vec4(position, 1.0);
      vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
      vLocal = position.xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uRadius;
    uniform vec3 uDeep;
    varying vec4 vMirrorUv;
    varying vec3 vWorld;
    varying vec2 vLocal;
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      vec3 toEye = normalize(cameraPosition - vWorld);
      float facing = clamp(toEye.y, 0.0, 1.0);
      float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
      float r = length(vLocal);
      vec2 outward = r > 0.001 ? vLocal / r : vec2(0.0);
      // The water spreads slowly outward from the middle; almost still.
      vec2 stir = outward * sin(r * 7.0 - uTime * 0.55) * 0.0022
        + vec2(sin(vLocal.y * 2.3 + uTime * 0.31), cos(vLocal.x * 2.1 - uTime * 0.27)) * 0.0010;
      vec4 uv = vMirrorUv;
      uv.xy += stir * uv.w;
      vec3 reflected = texture2DProj(tDiffuse, uv).rgb;
      float mirror = 0.38 + 0.62 * fresnel;
      vec3 colour = mix(uDeep, reflected, mirror);
      colour += vec3(0.05) * smoothstep(uRadius - 0.18, uRadius, r);
      float alpha = mix(0.5, 1.0, fresnel);
      gl_FragColor = vec4(colour, alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

/** For checking: the meshes a bird or a flower can rest on. */
export function standingSurfaces(water: StillWater): Object3D[] {
  return water.group.children.filter(child => child.raycast !== noHit);
}
