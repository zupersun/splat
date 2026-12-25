// What is stored, and under which names. An object, its picture and a report about it
// are three values, and all of them expire by themselves.

import { goneAt, LIFETIME } from './ids.ts';
import type { KV } from './kv.ts';

/** Kept next to the object. Listing all objects gives these without reading any object. */
export interface About {
  /** Bytes of the object and its picture together. */
  size: number;
  /** When it was shared, in milliseconds. */
  made: number;
  /** A code for the sharer's address that changes every day, see limits.ts. */
  who: string;
  /** Where the object is first seen from. */
  view?: number[];
  /** How much smaller the picture shows it than the viewer, see FITS in src/viewer/framing.ts. */
  fit?: number;
  /** Deleted. The rest stays until it expires, so that the link can say so and the day's limits still count it. */
  gone?: true;
}

export interface Listed extends About {
  id: string;
}

/** Cloudflare's shortest, in seconds. */
const SHORTEST_LIFE = 60;

export class Objects {
  private readonly kv: KV;

  constructor(kv: KV) {
    this.kv = kv;
  }

  async open(id: string): Promise<{ about: About; body: ReadableStream<Uint8Array> } | null> {
    const { value, metadata } = await this.kv.getWithMetadata<About>(`object/${id}`, 'stream');
    return value && metadata ? { about: metadata, body: value } : null;
  }

  /** Reads what is known about an object, and not the object. */
  async about(id: string): Promise<About | null> {
    const found = await this.open(id);
    void found?.body.cancel().catch(() => {});
    return found?.about ?? null;
  }

  async poster(id: string): Promise<ReadableStream<Uint8Array> | null> {
    return (await this.kv.getWithMetadata(`poster/${id}`, 'stream')).value;
  }

  async save(id: string, object: Uint8Array, poster: Uint8Array, about: About): Promise<void> {
    const expirationTtl = LIFETIME / 1000;
    // The object comes last, because a link works from the moment that it is there.
    await this.kv.put(`poster/${id}`, poster, { expirationTtl });
    await this.kv.put(`object/${id}`, object, { expirationTtl, metadata: about });
  }

  async remove(id: string, about: About, now: number): Promise<void> {
    const metadata: About = { size: 0, made: about.made, who: about.who, gone: true };
    const expirationTtl = Math.max(SHORTEST_LIFE, Math.ceil((goneAt(id) - now) / 1000));
    try {
      await this.kv.put(`object/${id}`, '', { expirationTtl, metadata });
    } catch {
      // Writes may be used up for today. Deletions are counted apart, and matter more than a good explanation.
      await this.kv.delete(`object/${id}`);
    }
    await this.kv.delete(`poster/${id}`);
  }

  async list(): Promise<Listed[]> {
    const found = await this.names<About>('object/');
    return found.flatMap(({ name, metadata }) => (metadata ? [{ ...metadata, id: name.slice('object/'.length) }] : []));
  }

  /** One value per object, however often it is reported. */
  async report(id: string, now: number): Promise<void> {
    const { value } = await this.kv.getWithMetadata(`report/${id}`, 'stream');
    if (value) return;
    await this.kv.put(`report/${id}`, '1', { expirationTtl: Math.max(SHORTEST_LIFE, Math.ceil((goneAt(id) - now) / 1000)) });
  }

  async reported(): Promise<string[]> {
    return (await this.names('report/')).map(({ name }) => name.slice('report/'.length));
  }

  private async names<Metadata>(prefix: string) {
    const found: { name: string; metadata?: Metadata }[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.kv.list<Metadata>({ prefix, cursor });
      found.push(...page.keys);
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    return found;
  }
}
