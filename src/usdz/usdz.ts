// Writes a painted mesh as a .usdz, which iPhones, iPads and Macs open with a
// tap. It is a zip without compression, the model first, and every file in it
// starting at a multiple of 64 bytes: https://openusd.org/release/spec_usdz.html

import { zipSync, type Zippable } from 'fflate';
import type { Unfolded } from './unfold';

/** The longest side in metres, for looking at it on a table. A scan does not tell how large the object really is. */
const LONGEST = 0.15;
const PICTURE = 'colours.jpg';

export function usdzOf(mesh: Unfolded, jpeg: Uint8Array): Uint8Array<ArrayBuffer> {
  const files: [string, Uint8Array][] = [['object.usda', new TextEncoder().encode(modelOf(mesh))], [PICTURE, jpeg]];
  const zip: Zippable = {};
  let at = 0;
  for (const [name, bytes] of files) {
    // A file starts after a header of 30 bytes, its name, and an extra field that fills the gap.
    const start = at + 30 + name.length + 4;
    const gap = (64 - (start % 64)) % 64;
    zip[name] = [bytes, { level: 0, extra: { 0x1986: new Uint8Array(gap) } }];
    at = start + gap + bytes.length;
  }
  // Without a time of its own a zip says when it was made, and nobody was told that the file does.
  return zipSync(zip, { level: 0, mtime: new Date(1980, 0, 1) }) as Uint8Array<ArrayBuffer>;
}

/** The colours glow by themselves. They already hold the light of the room, and must not be lit twice. */
function modelOf({ at, spot, quads, size }: Unfolded): string {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < at.length; i++) {
    low[i % 3] = Math.min(low[i % 3], at[i]);
    high[i % 3] = Math.max(high[i % 3], at[i]);
  }
  const scale = LONGEST / Math.max(...high.map((v, k) => v - low[k]));
  // It stands on the ground, in the middle.
  const from = [(low[0] + high[0]) / 2, low[1], (low[2] + high[2]) / 2];
  const list = (count: number, of: (i: number) => string) => Array.from({ length: count }, (_, i) => of(i)).join(',');
  const short = (v: number) => String(Number(v.toFixed(6)));
  const place = (i: number) => `(${[0, 1, 2].map((k) => short((at[i * 3 + k] - from[k]) * scale)).join(',')})`;
  const corners = at.length / 3;
  return `#usda 1.0
(
    defaultPrim = "Object"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "Object" (
    assetInfo = { string name = "Object" }
    kind = "component"
)
{
    def Mesh "Surface" (
        prepend apiSchemas = ["MaterialBindingAPI"]
    )
    {
        float3[] extent = [(${low.map((v, k) => short((v - from[k]) * scale)).join(',')}), (${high.map((v, k) => short((v - from[k]) * scale)).join(',')})]
        int[] faceVertexCounts = [${list(quads.length / 4, () => '4')}]
        int[] faceVertexIndices = [${quads.join(',')}]
        rel material:binding = </Object/Paint>
        point3f[] points = [${list(corners, place)}]
        texCoord2f[] primvars:st = [${list(corners, (i) => `(${short(spot[i * 2] / size)},${short(1 - spot[i * 2 + 1] / size)})`)}] (
            interpolation = "vertex"
        )
        uniform bool doubleSided = 1
        uniform token subdivisionScheme = "none"
    }

    def Material "Paint"
    {
        token outputs:surface.connect = </Object/Paint/Surface.outputs:surface>

        def Shader "Surface"
        {
            uniform token info:id = "UsdPreviewSurface"
            color3f inputs:diffuseColor = (0, 0, 0)
            color3f inputs:emissiveColor.connect = </Object/Paint/Colours.outputs:rgb>
            float inputs:metallic = 0
            float inputs:roughness = 1
            token outputs:surface
        }

        def Shader "Colours"
        {
            uniform token info:id = "UsdUVTexture"
            asset inputs:file = @${PICTURE}@
            token inputs:sourceColorSpace = "sRGB"
            float2 inputs:st.connect = </Object/Paint/Places.outputs:result>
            token inputs:wrapS = "clamp"
            token inputs:wrapT = "clamp"
            float3 outputs:rgb
        }

        def Shader "Places"
        {
            uniform token info:id = "UsdPrimvarReader_float2"
            string inputs:varname = "st"
            float2 outputs:result
        }
    }
}
`;
}
