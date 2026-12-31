// Shows a shiny object with what it really mirrored. Every splat takes its colour from the four
// pictures that were taken from nearest to where the person looks from now, see shape/reflections.ts.
// Where nobody filmed from, it keeps its paint.

import * as THREE from 'three';
import { phoneLog } from '../phoneLog';
import { ROW, WORDS, type Reflections } from '../shape/paint/reflections';

const NEAREST = 4;
/** Degrees from the nearest picture: up to the first it is shown from pictures alone, and from the second on from its paint. */
const CLOSE = 12;
const FAR = 28;
/** So many degrees count as next to nothing. With less, the nearest picture takes over more suddenly. */
const SOFT = 4;

export interface Chosen {
  picture: number;
  weight: number;
}

/** The pictures taken from nearest to `eye`, as seen from the middle of the object, and how many degrees off the nearest is. A picture's weight ends where the next one after them begins, so that none ever jumps in or out. */
export function nearestTo(from: Float32Array, eye: ArrayLike<number>): { chosen: Chosen[]; off: number } {
  const far = Math.hypot(eye[0], eye[1], eye[2]);
  const all: { picture: number; off: number }[] = [];
  for (let i = 0; i < from.length; i += 3) {
    const cosine = (from[i] * eye[0] + from[i + 1] * eye[1] + from[i + 2] * eye[2]) / (Math.hypot(from[i], from[i + 1], from[i + 2]) * far);
    all.push({ picture: i / 3, off: THREE.MathUtils.radToDeg(Math.acos(Math.max(-1, Math.min(1, cosine)))) });
  }
  all.sort((a, b) => a.off - b.off);
  const end = all[NEAREST]?.off ?? Math.max(all.at(-1)!.off * 1.3, 5);
  const some = all.slice(0, NEAREST).map(({ picture, off }) => ({ picture, weight: (1 - off / end) / (off + SOFT) + 1e-9 }));
  const total = some.reduce((sum, { weight }) => sum + weight, 0);
  return { chosen: some.map(({ picture, weight }) => ({ picture, weight: weight / total })), off: all[0].off };
}

/** How much is shown from the pictures, when the nearest was taken from so many degrees away. */
export const shareFrom = (off: number): number => 1 - THREE.MathUtils.smoothstep(off, CLOSE, FAR);

/** Goes into Spark's own vertex shader, as the light does. */
const MIRROR = /* glsl */ `
uniform highp sampler2DArray pictures;
uniform highp usampler2D marks;
uniform float marked;
uniform mat4 toPicture[${NEAREST}];
uniform vec3 takenFrom[${NEAREST}];
uniform vec4 taken;
uniform vec4 weights;
uniform float mirrored;
uniform float lamps;

vec4 filmedAt(uint splat, vec3 facing, vec3 centre) {
  vec4 sum = vec4(0.0);
  uvec2 seen = texelFetch(marks, ivec2(int(splat) % ${ROW}, int(splat) / ${ROW}), 0).rg;
  for (int i = 0; i < ${NEAREST}; i++) {
    int picture = int(taken[i]);
    uint word = picture < 32 ? seen.x : seen.y;
    if (weights[i] <= 0.0 || (word >> uint(picture & 31) & 1u) == 0u) continue;
    vec3 spot = (toPicture[i] * vec4(centre, 1.0)).xyz;
    vec4 shown = textureLod(pictures, vec3(spot.xy / spot.z, float(picture)), 0.0);
    // What is seen slanted there is smeared.
    float trust = shown.a * smoothstep(0.2, 0.45, dot(normalize(takenFrom[i] - centre), facing));
    sum += vec4(shown.rgb, 1.0) * trust * weights[i];
  }
  return sum;
}
`;
const START = 'void main() {';
const PLACE = 'vRgba = rgba;';

/** Spark's shader, with the light or without, and the pictures in it. Null when a newer Spark has another one, and the object then keeps its paint. */
export function mirroring(vertexShader: string): string | null {
  if (![START, PLACE, 'renderToViewQuat', 'quatVec(', 'viewCenter', 'uint splatIndex'].every((part) => vertexShader.includes(part))) return null;
  const hasLamps = vertexShader.includes('vec3 litColour(');
  return vertexShader.replace(START, `${MIRROR}
vec3 mirroredIn(vec3 paint, uint splat, vec3 facing, vec3 centre) {
  vec4 filmed = filmedAt(splat, facing, centre);
  if (filmed.a <= 0.0) return paint;
  vec3 colour = filmed.rgb / filmed.a;
  ${hasLamps ? 'colour = mix(colour, litColour(colour, facing, centre), lamps);' : ''}
  return mix(paint, colour, min(1.0, filmed.a * 2.0) * mirrored);
}
${START}`).replace(PLACE, `if (mirrored > 0.0 && float(splatIndex) < marked) {
    vec3 facing = quatVec(renderToViewQuat, quatVec(quaternion, vec3(0.0, 0.0, 1.0)));
    if (dot(facing, viewCenter) > 0.0) facing = -facing;
    rgba.rgb = mirroredIn(rgba.rgb, splatIndex, facing, viewCenter);
  }
  ${PLACE}`);
}

export class Mirror {
  private readonly uniforms = {
    pictures: { value: null as THREE.DataArrayTexture | null },
    marks: { value: null as THREE.DataTexture | null },
    marked: { value: 0 },
    toPicture: { value: Array.from({ length: NEAREST }, () => new THREE.Matrix4()) },
    takenFrom: { value: Array.from({ length: NEAREST }, () => new THREE.Vector3()) },
    taken: { value: new THREE.Vector4() },
    weights: { value: new THREE.Vector4() },
    mirrored: { value: 0 },
    lamps: { value: 0 },
  };
  private readonly works: boolean = false;

  /** After the light, which is for the paint. `lamps` is how much of it falls on what was filmed as well, from 0 to 1. */
  constructor(material: THREE.ShaderMaterial, private readonly kept: Reflections, lamps: number) {
    const shader = mirroring(material.vertexShader);
    if (!shader) return;
    const { size, pictures, pixels, seen } = kept;
    const layers = new THREE.DataArrayTexture(pixels, size, size, pictures);
    layers.minFilter = layers.magFilter = THREE.LinearFilter;
    layers.needsUpdate = true;
    const splats = seen.length / WORDS;
    const marks = new THREE.DataTexture(seen, ROW, splats / ROW, THREE.RGIntegerFormat, THREE.UnsignedIntType);
    marks.internalFormat = 'RG32UI';
    marks.needsUpdate = true;
    Object.assign(this.uniforms.pictures, { value: layers });
    Object.assign(this.uniforms.marks, { value: marks });
    this.uniforms.marked.value = splats;
    this.uniforms.lamps.value = lamps;
    Object.assign(material.uniforms, this.uniforms);
    material.vertexShader = shader;
    material.needsUpdate = true;
    this.works = true;
  }

  /** Before every picture that is drawn. `object` is the mesh, in whose own space the pictures were taken. */
  lookFrom(camera: THREE.Camera, object: THREE.Object3D): void {
    if (!this.works) return;
    camera.updateMatrixWorld();
    object.updateMatrixWorld();
    const toObject = object.matrixWorld.clone().invert().multiply(camera.matrixWorld);
    const { from, cameras } = this.kept;
    const { chosen, off } = nearestTo(from, new THREE.Vector3().setFromMatrixPosition(toObject).toArray());
    const { toPicture, takenFrom, taken, weights, mirrored } = this.uniforms;
    const toCamera = toObject.clone().invert();
    weights.value.set(0, 0, 0, 0);
    chosen.forEach(({ picture, weight }, i) => {
      const [a, b, c, d, e, f, g, h, j, k, l, m] = cameras.subarray(picture * 12, picture * 12 + 12);
      toPicture.value[i].set(a, b, c, d, e, f, g, h, j, k, l, m, 0, 0, 0, 1).multiply(toObject);
      takenFrom.value[i].fromArray(from, picture * 3).applyMatrix4(toCamera);
      taken.value.setComponent(i, picture);
      weights.value.setComponent(i, weight);
    });
    mirrored.value = shareFrom(off);
  }

  dispose(): void {
    this.uniforms.pictures.value?.dispose();
    this.uniforms.marks.value?.dispose();
  }
}

/** Writes to the phone's log how fast it draws, so that it can be timed there. */
export class FrameTimes {
  private readonly apart: number[] = [];
  private inPage = 0;
  private last = 0;
  private began = 0;

  constructor(private readonly what: string, private readonly every = 180) {}

  /** `time` is what the browser says when it asks for a frame. */
  begin(time: number): void {
    if (this.last) this.apart.push(time - this.last);
    this.last = time;
    this.began = performance.now();
  }

  end(): void {
    this.inPage += performance.now() - this.began;
    if (this.apart.length < this.every) return;
    const sorted = this.apart.splice(0).sort((a, b) => a - b);
    const at = (share: number) => sorted[Math.floor(share * (sorted.length - 1))].toFixed(1);
    phoneLog(`${sorted.length} frames ${this.what}: ${at(0.5)} ms apart, one in twenty ${at(0.95)} or more, ${(this.inPage / sorted.length).toFixed(2)} ms of that in the page`);
    this.inPage = 0;
  }
}
