// From arcade-kit (the shared folder next to the games): edit it there, then run `npm run kit` in each game.
// Writes precache.json: the files sw.js keeps for offline play. `--check` fails (for CI) if the list is out of date.
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';

const list = dir => existsSync(dir) ? readdirSync(dir).sort() : [];
const files = ['./', 'index.html', 'manifest.webmanifest',
  ...list('.').filter(f => f.endsWith('.png')),
  ...list('css').filter(f => f.endsWith('.css')).map(f => 'css/' + f),
  ...list('js').filter(f => f.endsWith('.js')).map(f => 'js/' + f),
  ...list('sounds').filter(f => f.endsWith('.ogg')).map(f => 'sounds/' + f)];
const text = JSON.stringify(files, null, 1) + '\n';
if (process.argv.includes('--check')) {
  const now = existsSync('precache.json') ? readFileSync('precache.json', 'utf8') : '';
  if (now !== text) { console.error('precache.json is out of date: run  node tools/precache.mjs'); process.exit(1); }
  console.log(`precache.json lists all ${files.length} files`);
} else {
  writeFileSync('precache.json', text);
  console.log(`precache.json: ${files.length} files`);
}
