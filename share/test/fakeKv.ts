// Stands in for Cloudflare KV in tests: the same limits, and the same habit of being
// up to a minute behind. Each place in the world remembers for a minute what it read
// last, also that there was nothing. A list may be a minute old everywhere.

import type { KV } from '../worker/kv.ts';

const MB = 1024 * 1024;
const SEEN_FOR = 60_000;
export const FREE = { reads: 100_000, writes: 1000, deletes: 1000, lists: 1000, stored: 1_000_000_000 };

interface Entry {
  bytes: Uint8Array<ArrayBuffer>;
  metadata: unknown;
  expires: number;
}
type Entries = Map<string, Entry>;

export class FakeKv {
  entries: Entries = new Map();
  used = { reads: 0, writes: 0, deletes: 0, lists: 0 };
  /** Set to 60,000 for lists that are as old as they can be. */
  listDelay = 0;
  limits = { ...FREE };
  now: () => number;
  private readonly written = new Map<string, number>();
  private before: { at: number; entries: Entries }[] = [];

  constructor(now: () => number) {
    this.now = now;
  }

  /** The storage as one place in the world sees it. */
  place(): KV {
    const seen = new Map<string, { at: number; entry: Entry | undefined }>();
    const read = (key: string) => {
      const last = seen.get(key);
      const entry = last && this.now() - last.at < SEEN_FOR ? last.entry : this.entries.get(key);
      if (entry !== last?.entry || !last || this.now() - last.at >= SEEN_FOR) seen.set(key, { at: this.now(), entry });
      return entry && entry.expires > this.now() ? entry : undefined;
    };
    return {
      getWithMetadata: async (key: string) => {
        this.use('reads');
        const entry = read(key);
        // A web stream of its own per read, cut in pieces as the real one is.
        return entry ? { value: new Blob([entry.bytes]).stream(), metadata: structuredClone(entry.metadata) as never } : { value: null, metadata: null };
      },
      put: async (key, value, { expirationTtl, metadata }) => {
        const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : new Uint8Array(await new Blob([value as BlobPart]).arrayBuffer());
        if (key.length > 512) throw new Error('KV PUT failed: 414 UTF-8 encoded length exceeds key length limit of 512.');
        if (bytes.length > 25 * MB) throw new Error('KV PUT failed: 413 Value length exceeds limit of 26214400.');
        if (JSON.stringify(metadata ?? null).length > 1024) throw new Error('KV PUT failed: 413 Metadata length exceeds limit of 1024.');
        if (!Number.isInteger(expirationTtl) || expirationTtl < 60) throw new Error(`KV PUT failed: 400 Invalid expiration_ttl of ${expirationTtl}. Expiration TTL must be at least 60.`);
        if (this.now() - (this.written.get(key) ?? -Infinity) < 1000) throw new Error('KV PUT failed: 429 Too Many Requests');
        this.use('writes');
        if (this.stored() + bytes.length > this.limits.stored) throw new Error('KV PUT failed: storage limit');
        this.remember();
        const entry = { bytes, metadata: structuredClone(metadata), expires: this.now() + expirationTtl * 1000 };
        this.entries.set(key, entry);
        this.written.set(key, this.now());
        seen.set(key, { at: this.now(), entry });
      },
      delete: async (key) => {
        this.use('deletes');
        this.remember();
        this.entries.delete(key);
        seen.set(key, { at: this.now(), entry: undefined });
      },
      list: async ({ prefix, cursor }) => {
        this.use('lists');
        const names = [...this.seenInLists()].filter(([name, entry]) => name.startsWith(prefix) && entry.expires > this.now()).sort(([a], [b]) => (a < b ? -1 : 1));
        const from = Number(cursor ?? 0);
        const keys = names.slice(from, from + 1000).map(([name, { metadata }]) => ({ name, metadata: structuredClone(metadata) as never }));
        return from + 1000 < names.length ? { keys, list_complete: false, cursor: String(from + 1000) } : { keys, list_complete: true };
      },
    };
  }

  stored(): number {
    let sum = 0;
    for (const { bytes, expires } of this.entries.values()) if (expires > this.now()) sum += bytes.length;
    return sum;
  }

  private use(kind: keyof typeof this.used): void {
    if (this.used[kind] >= this.limits[kind]) throw new Error(`KV ${kind} limit exceeded for the day.`);
    this.used[kind]++;
  }

  private remember(): void {
    if (this.listDelay) this.before.push({ at: this.now(), entries: new Map(this.entries) });
  }

  private seenInLists(): Entries {
    this.before = this.before.filter(({ at }) => this.now() - at < this.listDelay);
    return this.before[0]?.entries ?? this.entries;
  }
}
