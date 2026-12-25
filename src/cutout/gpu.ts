// A graphics device for the outline model, with a repair for Safari.

/** What MediaPipe asks for when it makes its own device. */
const LIMITS = ['maxBufferSize', 'maxStorageBufferBindingSize', 'maxStorageBuffersPerShaderStage', 'maxComputeWorkgroupStorageSize', 'maxTextureDimension2D'] as const;
const FEATURES: GPUFeatureName[] = ['shader-f16', 'subgroups'];

export interface Graphics {
  device: GPUDevice;
  /** Rejects as soon as anything goes wrong on the graphics chip. Its answers cannot be trusted after that. */
  failure: Promise<never>;
  close(): void;
}

/** Null when this device has no usable graphics chip. */
export async function openGraphics(): Promise<Graphics | null> {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) return null;
  const device = await adapter.requestDevice({
    requiredFeatures: FEATURES.filter((name) => adapter.features.has(name)),
    requiredLimits: Object.fromEntries(LIMITS.map((name) => [name, adapter.limits[name]])),
  });
  const realCreate = device.createShaderModule.bind(device);
  device.createShaderModule = (descriptor) => realCreate({ ...descriptor, code: repairShader(descriptor.code) });
  freeAfterReading(device);

  let closed = false;
  const failure = new Promise<never>((_, reject) => {
    // MediaPipe carries on after either of these, and returns nonsense.
    device.addEventListener('uncapturederror', ({ error }) => reject(new Error(`Graphics error: ${error.message}`)));
    void device.lost.then(({ message }) => { if (!closed) reject(new Error(`The graphics chip stopped: ${message}`)); });
  });
  failure.catch(() => {}); // Whoever is waiting gets it. Nobody waiting is fine too.
  return {
    device,
    failure,
    close() {
      closed = true;
      device.destroy();
    },
  };
}

/** MAP_READ and COPY_DST: a buffer that brings results back from the graphics chip. */
const FOR_READING = 0x1 | 0x8;

/**
 * MediaPipe makes new buffers for the results of every picture, reads each one
 * once and forgets it. Safari only notices much later, which cost over half a
 * gigabyte in a scan of 60 pictures.
 */
export function freeAfterReading(device: GPUDevice): void {
  const create = device.createBuffer.bind(device);
  device.createBuffer = (descriptor) => {
    const buffer = create(descriptor);
    if (buffer.usage !== FOR_READING) return buffer;
    const unmap = buffer.unmap.bind(buffer);
    buffer.unmap = () => {
      unmap();
      buffer.destroy();
    };
    return buffer;
  };
}

/**
 * Safari 27 refuses an empty statement right before `continuing`, which MediaPipe
 * writes in one kind of layer. The layer is then skipped and every outline is
 * wrong, without an error. An empty statement does nothing, so it can go.
 */
export const repairShader = (code: string) => code.replace(/([{};])(?:\s*;)+(\s*continuing\b)/g, '$1$2');
