// Used only by phone.sh: serves the finished build and stores what
// src/phoneLog.ts sends from the phone: log lines in phone.log, and test scans
// in test-scans/. Git ignores both.
import { appendFile, createWriteStream, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';

const LONGEST_LOG = 200_000;
const LARGEST_SCAN = 300_000_000;
const ALL_SCANS = 3_000_000_000;

/** The headers that the published site gets, for each part of it. */
const rules = readFileSync('dist-phone/_headers', 'utf8').split(/^(?=\/)/m).filter((part) => part.startsWith('/')).map((part) => ({
  start: part.slice(0, part.search(/\*|\n/)),
  headers: Array.from(part.matchAll(/^ +([\w-]+): (.+)$/gm), ([, name, value]) => [name, value]),
}));

function addHeaders({ url }, response, next) {
  for (const { start, headers } of rules) if (url.startsWith(start)) for (const [name, value] of headers) response.setHeader(name, value);
  next();
}

/** Only the page itself may write here. Any website open on this Mac could otherwise post to it. */
function fromOurPage({ method, headers }) {
  const { origin, host } = headers;
  return method === 'POST' && URL.canParse(origin) && new URL(origin).host === host;
}

/** Passes the request on, or fails once it is longer than allowed. */
async function* atMost(limit, request) {
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new Error('Too large');
    yield chunk;
  }
}

function answer(response, status) {
  response.statusCode = status;
  response.end();
}

async function saveScan(request, response) {
  if (!fromOurPage(request)) return answer(response, 403);
  mkdirSync('test-scans', { recursive: true });
  const kept = readdirSync('test-scans').reduce((sum, name) => sum + statSync(`test-scans/${name}`).size, 0);
  if (kept > ALL_SCANS) return answer(response, 507);
  const path = `test-scans/${new Date().toISOString().replace(/[:.]/g, '-')}.zip`;
  try {
    await pipeline(atMost(LARGEST_SCAN, request), createWriteStream(path));
    answer(response, 200);
  } catch {
    rmSync(path, { force: true });
    answer(response, 500);
  }
}

async function saveLog(request, response) {
  if (!fromOurPage(request)) return answer(response, 403);
  try {
    const chunks = [];
    for await (const chunk of atMost(LONGEST_LOG, request)) chunks.push(chunk);
    const time = new Date().toLocaleTimeString('en-GB');
    // Control characters could make the terminal do things when the log is read.
    const lines = Buffer.concat(chunks).toString().split('\n').map((line) => `${time} ${line.replace(/\p{Cc}/gu, ' ')}\n`);
    appendFile('phone.log', lines.join(''), (error) => answer(response, error ? 500 : 200));
  } catch {
    answer(response, 413);
  }
}

export default {
  build: { outDir: 'dist-phone' },
  preview: { allowedHosts: ['.ts.net'] },
  plugins: [
    {
      name: 'phone-testing',
      configurePreviewServer({ middlewares }) {
        middlewares.use(addHeaders);
        middlewares.use('/__scan', saveScan);
        middlewares.use('/__log', saveLog);
      },
    },
  ],
};
