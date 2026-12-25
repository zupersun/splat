/** The picture's brightness curve: straight, then a soft shoulder instead of hard clipping, then sRGB. */
export const CURVE_GLSL = /* glsl */ `
  vec3 curve(vec3 c) {
    c = mix(c, .6 + .4 * (1. - exp(-(c - .6) / .4)), step(.6, c));
    return mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
  }`;
export const curve = (c) => {
  if (c > 0.6) c = 0.6 + 0.4 * (1 - Math.exp(-(c - 0.6) / 0.4));
  return c < 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
};

/** `channels` is 1 (grey) or 4 (RGBA). Written by hand because a canvas cannot save grey, or colour under low alpha. */
export async function png(pixels, width, height, channels) {
  const row = width * channels, raw = new Uint8Array((row + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (row + 1)] = 1; // Each byte is stored as the difference from the one to its left.
    for (let x = 0; x < row; x++) raw[y * (row + 1) + 1 + x] = pixels[y * row + x] - (x >= channels ? pixels[y * row + x - channels] : 0);
  }
  const packed = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const table = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  const chunk = (type, data) => {
    const out = new Uint8Array(12 + data.length), view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    out.set([...type].map((c) => c.charCodeAt(0)), 4);
    out.set(data, 8);
    let crc = ~0;
    for (let i = 4; i < 8 + data.length; i++) crc = table[(crc ^ out[i]) & 255] ^ (crc >>> 8);
    view.setUint32(8 + data.length, ~crc);
    return out;
  };
  const head = new Uint8Array(13), view = new DataView(head.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  head.set([8, channels === 1 ? 0 : 6, 0, 0, 0], 8);
  return new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', packed), chunk('IEND', new Uint8Array(0))], { type: 'image/png' });
}

export const base64 = (blob) => new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result.slice(r.result.indexOf(',') + 1)); r.readAsDataURL(blob); });
