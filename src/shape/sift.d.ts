declare module 'splat.js/sift' {
  export function detectSift(
    gray: Float32Array,
    width: number,
    height: number,
    most: number,
    firstOctave: number,
    peakScale: number,
  ): { n: number; x: Float32Array; y: Float32Array; scale: Float32Array; angle: Float32Array; desc: Uint8Array };
}
