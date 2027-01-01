// `npm run count`: how many scans were filmed and objects built on the published site. It asks the database in the
// Cloudflare account that `wrangler` is signed in to. With --local it asks the one of `wrangler dev`.
import { execFileSync } from 'node:child_process';

const where = process.argv.includes('--local') ? '--local' : '--remote';
const query = `SELECT what, SUM(number) AS total, SUM(CASE WHEN day = date('now') THEN number ELSE 0 END) AS today FROM totals GROUP BY what`;
let answer;
try {
  answer = execFileSync('npx', ['wrangler@4.177.0', 'd1', 'execute', 'splat-totals', where, '--json', '--command', query], { encoding: 'utf8', stdio: ['inherit', 'pipe', 'pipe'] });
} catch ({ stdout, stderr }) {
  console.error(`The totals could not be read. Has the site been published with \`npm run deploy\`?\n\n${stdout}${stderr}`);
  process.exit(1);
}
const rows = JSON.parse(answer)[0].results;
for (const [what, name] of [['scans', 'Scans filmed'], ['objects', 'Objects built']]) {
  const { total, today } = rows.find((row) => row.what === what) ?? { total: 0, today: 0 };
  console.log(`${name}: ${total} (${today} today, in UTC)`);
}
