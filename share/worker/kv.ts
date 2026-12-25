// The part of Cloudflare's KV that is used here, described by hand so that nothing has to be installed.
// https://developers.cloudflare.com/kv/api/

export interface Stored<Value, Metadata> {
  value: Value | null;
  metadata: Metadata | null;
}

export interface KV {
  getWithMetadata<Metadata>(key: string, type: 'stream'): Promise<Stored<ReadableStream<Uint8Array>, Metadata>>;
  put(key: string, value: string | ArrayBuffer | ArrayBufferView, options: { expirationTtl: number; metadata?: unknown }): Promise<void>;
  delete(key: string): Promise<void>;
  list<Metadata>(options: { prefix: string; cursor?: string }): Promise<{
    keys: { name: string; metadata?: Metadata }[];
    list_complete: boolean;
    cursor?: string;
  }>;
}
