import { expect, it } from 'vitest';
import { freeAfterReading, repairShader } from './gpu';

it('removes the empty statement that Safari refuses before "continuing"', () => {
  expect(repairShader('loop {\n  if (a) { b += 1; }\n  ;\n  continuing { i += 1; }\n}')).toBe('loop {\n  if (a) { b += 1; }\n  continuing { i += 1; }\n}');
  expect(repairShader('loop { x += 1; ; ;\n continuing { i += 1; } }')).toBe('loop { x += 1;\n continuing { i += 1; } }');
});

it('leaves everything else alone', () => {
  const fine = 'loop { x += 1; continuing { i += 1; } }\nlet a = 1;;\nfor (;;) { discontinuing(); }';
  expect(repairShader(fine)).toBe(fine);
});

it('destroys buffers for reading results once they have been read, and no others', () => {
  const freed: string[] = [];
  const device = {
    createBuffer: ({ label, usage }: { label: string; usage: number }) => ({ usage, unmap: () => freed.push(`unmap ${label}`), destroy: () => freed.push(`destroy ${label}`) }),
  };
  freeAfterReading(device as never);
  device.createBuffer({ label: 'answer', usage: 0x1 | 0x8 }).unmap();
  device.createBuffer({ label: 'input', usage: 0x2 | 0x4 }).unmap();
  expect(freed).toEqual(['unmap answer', 'destroy answer', 'unmap input']);
});
