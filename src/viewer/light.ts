// Lights the object from the studio it hangs in. The colours of a scan have the light of the
// room taken out as far as possible, so by themselves they look flat, and nothing on them moves
// when the object turns. Every splat lies flat on the surface, so it knows which way that faces.

import * as THREE from 'three';
import { GLOSS_AT } from '../shape/spz';

/** Goes into Spark's own vertex shader, once for every splat: they are only a pixel or two wide. */
const LIGHT = /* glsl */ `
uniform mat3 viewToStudio;
uniform float gloss;
uniform float edge;
uniform bool daylight;

// The studio as a smooth surface sees it: a large soft lamp above on the left, a narrow one on the right, a dim floor.
float lampsAt(vec3 way, float soft) {
  float large = smoothstep(0.80 - soft, 0.92 + soft * 0.3, dot(way, normalize(vec3(-0.50, 0.78, 0.38))));
  float narrow = smoothstep(0.90 - soft, 0.97 + soft * 0.2, dot(way, normalize(vec3(0.88, 0.25, 0.40))));
  float sky = smoothstep(-0.2, 1.0, way.y);
  return 7.0 * large + 3.0 * narrow + 0.55 * sky;
}

vec3 litColour(vec3 colour, vec3 facing, vec3 centre) {
  vec3 outward = viewToStudio * facing;
  vec3 eye = viewToStudio * normalize(-centre);
  float key = max(0.0, dot(outward, normalize(vec3(-0.45, 0.70, 0.55))) * 0.8 + 0.2);
  float fill = 0.5 + 0.5 * outward.y;
  float day = 0.62 + 0.48 * key + 0.12 * fill;
  float slant = 1.0 - clamp(dot(outward, eye), 0.0, 1.0);
  float mirrored = 0.04 + 0.16 * pow(slant, 5.0);
  // Dull things show the lamps weak and wide.
  float shine = mix(0.12, 1.0, gloss) * mirrored * lampsAt(reflect(-eye, outward), mix(0.4, 0.1, gloss));
  // Something black would vanish on a black page, so there its edge catches light, as in a product photo. Light parts show by themselves.
  float dark = 1.0 - smoothstep(0.06, 0.30, dot(colour, vec3(0.30, 0.59, 0.11)));
  float above = smoothstep(-0.6, 0.8, outward.y + 0.35 * abs(outward.x));
  shine += edge * dark * pow(slant, 2.2) * (0.35 + 0.65 * above);
  vec3 lit = colour * day;
  // As light adds up: nothing gets brighter than white.
  return 1.0 - (1.0 - min(lit, 1.0)) * (1.0 - min(shine, 1.0));
}
`;
/** How bright the edge of something black gets, where 1 is white. */
const EDGE_LIGHT = 0.9;
const PLACE = 'vRgba = rgba;';

/** How shiny a file says that its object is, from 0 to 1. Null when it was not made here: its splats may lie in any way. */
export async function glossIn(bytes: ArrayBuffer): Promise<number | null> {
  const start = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  if (start[0] !== 0x1f || start[1] !== 0x8b) return null;
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  try {
    const { value } = await reader.read();
    return value && value[GLOSS_AT] ? (value[GLOSS_AT] - 1) / 254 : null;
  } catch {
    return null;
  } finally {
    void reader.cancel().catch(() => {});
  }
}

const START = 'void main() {';

/** Spark's shader with the light in it. Null when a newer Spark has another one, and the object then keeps its plain colours. */
export function lit(vertexShader: string): string | null {
  if (![START, PLACE, 'renderToViewQuat', 'quatVec(', 'viewCenter'].every((part) => vertexShader.includes(part))) return null;
  return vertexShader.replace(START, `${LIGHT}\n${START}`).replace(PLACE, `if (daylight) {
    vec3 facing = quatVec(renderToViewQuat, quatVec(quaternion, vec3(0.0, 0.0, 1.0)));
    // Tiles may lie face down, see FACE_DOWN in shape/tiles.ts.
    if (dot(facing, viewCenter) > 0.0) facing = -facing;
    rgba.rgb = litColour(rgba.rgb, facing, viewCenter);
  }
  ${PLACE}`);
}

export class Light {
  private readonly uniforms = { viewToStudio: { value: new THREE.Matrix3() }, gloss: { value: 0 }, edge: { value: 0 }, daylight: { value: false } };

  /** `onBlack` when nothing is behind the object. */
  constructor(material: THREE.ShaderMaterial, onBlack = false) {
    if (onBlack) this.uniforms.edge.value = EDGE_LIGHT;
    const shader = lit(material.vertexShader);
    if (!shader) return;
    Object.assign(material.uniforms, this.uniforms);
    material.vertexShader = shader;
    material.needsUpdate = true;
  }

  /** For an object this shiny. */
  turnOn(gloss: number): void {
    this.uniforms.gloss.value = gloss;
    this.uniforms.daylight.value = true;
  }

  /** `turn` is how the viewer looks into the studio, which stays where it is when the object turns. */
  lookFrom(turn: THREE.Quaternion): void {
    this.uniforms.viewToStudio.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(turn));
  }
}
