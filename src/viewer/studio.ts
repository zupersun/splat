// The empty studio around the object: a dark backdrop with a soft light behind the
// object, and a floor that catches some light and the object's shadow. It is one flat
// shape covering the screen, so it costs a few sums per pixel and no textures.

import * as THREE from 'three';
import { FLOOR } from './framing';
import type { Shadow } from './shadow';

const vertexShader = /* glsl */ `
  uniform mat3 turn;
  uniform vec2 slope;
  varying vec3 ray;
  void main() {
    ray = turn * vec3(position.xy * slope, -1.0);
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 eye;
  uniform vec3 spread;
  uniform float gap;
  varying vec3 ray;

  // The edges match the page's own background, so the bars around the browser blend in.
  const vec3 DARK = vec3(0.063, 0.075, 0.071);
  const vec3 LIGHT = vec3(1.0, 0.96, 0.98);

  float noise(vec2 at) {
    return fract(sin(dot(at, vec2(12.9898, 78.233))) * 43758.5453);
  }

  void main() {
    vec3 direction = normalize(ray);

    // The light on the backdrop: brightest where a ray passes closest to a lamp behind the object.
    vec3 toLamp = vec3(0.0, 0.5, -3.0) - eye;
    float missed = length(toLamp - direction * dot(toLamp, direction));
    float light = 0.11 * exp(-missed * missed / 6.0);

    if (direction.y < 0.0) {
      vec2 floorAt = eye.xz + direction.xz * ((-${FLOOR.toFixed(3)} - eye.y) / direction.y);
      float pool = 0.185 * exp(-dot(floorAt, floorAt) / 3.2);
      // Closer to the floor, the shadow is darker and sharper.
      vec3 s = spread + vec3(1.0, 0.0, 1.0) * (0.03 + 0.12 * gap * gap);
      float across = (s.z * floorAt.x * floorAt.x - 2.0 * s.y * floorAt.x * floorAt.y + s.x * floorAt.y * floorAt.y)
        / (s.x * s.z - s.y * s.y);
      float shadow = mix(0.95, 0.6, clamp(gap, 0.0, 1.0)) * exp(-0.5 * across);
      light = (light + pool) * (1.0 - shadow);
    }

    // A dark gradient shows stripes on most screens unless it is roughened a little.
    float grain = (noise(gl_FragCoord.xy) + noise(gl_FragCoord.yx + 17.0) - 1.0) / 255.0;
    gl_FragColor = vec4(DARK + LIGHT * light + grain, 1.0);
  }
`;

export class Studio extends THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  constructor() {
    const geometry = new THREE.BufferGeometry();
    // One triangle twice the size of the screen covers it without a seam.
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const uniforms = {
      turn: { value: new THREE.Matrix3() },
      slope: { value: new THREE.Vector2() },
      eye: { value: new THREE.Vector3() },
      spread: { value: new THREE.Vector3() },
      gap: { value: 0 },
    };
    super(geometry, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false }));
    this.frustumCulled = false;
  }

  /** `turn` and `eye` are how the viewer stands in the studio, `slope` half the view's size one unit away. */
  show(turn: THREE.Quaternion, eye: THREE.Vector3, slope: THREE.Vector2, shadow: Shadow, hover: number): void {
    const { uniforms } = this.material;
    uniforms.turn.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(turn));
    uniforms.slope.value.copy(slope);
    uniforms.eye.value.copy(eye);
    uniforms.spread.value.set(shadow.xx, shadow.xz, shadow.zz);
    uniforms.gap.value = Math.max(0, FLOOR - shadow.reach + hover);
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
