// From arcade-kit (the shared folder next to the games): edit it there, then run `npm run kit` in each game.
// Runs tests/ui.html in a real browser and exits with an error if any test fails or the page could not run.
// CI uses Playwright's Chromium. Locally:  npm i --no-save playwright-core  then  npm run test:ui
// (it drives your installed Microsoft Edge; set BROWSER_CHANNEL=chrome to use Chrome).
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const port = 5300 + Math.floor(Math.random() * 400);
const serve = fileURLToPath(new URL('./serve.mjs', import.meta.url));
const server = spawn(process.execPath, [serve, '.', String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { server.stdout.on('data', d => /serving/.test(d) && ok()); server.on('exit', fail); });

let pw;
try { pw = await import('playwright'); } catch { pw = await import('playwright-core'); }
const browser = await pw.chromium.launch(process.env.CI ? {} : { channel: process.env.BROWSER_CHANNEL || 'msedge' });
let code = 1;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${port}/tests/ui.html`);
  // every test page ends by writing its summary into #sum
  await page.waitForFunction(() => { const s = document.getElementById('sum'); return s && !/Running/i.test(s.textContent); }, null, { timeout: 300000, polling: 250 });
  const sum = (await page.textContent('#sum')).trim();
  const rows = await page.$$eval('#out tr', trs => trs.map(tr => tr.innerText.replace(/\s+/g, ' ').trim()));
  for (const r of rows) console.log((/^(FAIL|fail)/.test(r) ? '  x ' : '  - ') + r);
  const m = sum.match(/(\d+) \/ (\d+) passed/);
  const all = sum.match(/^All (\d+) passed/);
  // a run that tested nothing is not a pass
  const ok = !/fail|not run/i.test(sum) && (m ? m[1] === m[2] && +m[2] > 0 : !!all && +all[1] > 0);
  console.log(`\n${sum} in ${((Date.now() - t0) / 1000).toFixed(1)}s` + (errors.length ? `\ntest page errors: ${errors.join(' | ')}` : ''));
  code = ok ? 0 : 1;
} finally {
  await browser.close();
  server.kill();
}
process.exit(code);
