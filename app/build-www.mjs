// Copies the web game into www/ for the app, so there is one copy of the game to work on.
// Differences: the two fonts come from inside the app, the phone's back button works, and nothing needs the internet.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
const here = import.meta.dirname, root = path.join(here, '..'), out = path.join(here, 'www');
const git = c => execSync('git ' + c, { cwd: root }).toString().trim();
const put = (f, d) => { const p = path.join(out, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, d); };
const swap = (s, re, to, what) => { if (!re.test(s)) throw new Error('not found in index.html: ' + what); return s.replace(re, to); };
fs.rmSync(out, { recursive: true, force: true });

const files = JSON.parse(fs.readFileSync(path.join(root, 'precache.json'), 'utf8')).filter(f => f !== './' && !/webmanifest|icon-|privacy/.test(f));
for (const f of files) put(f, fs.readFileSync(path.join(root, f)));

// Older Android web views report the bars' sizes wrongly; the wrapper hands over the right ones under these names,
// with or without a fallback value written in the CSS, as in env(safe-area-inset-top,0px)
for (const f of files.filter(f => f.endsWith('.css'))) put(f, fs.readFileSync(path.join(root, f), 'utf8').replace(/env\(safe-area-inset-(top|right|bottom|left)(,[^)]*)?\)/g, (_, side, fb) => `var(--safe-area-inset-${side},env(safe-area-inset-${side}${fb || ',0px'}))`));

const font = (from, to) => put('fonts/' + to, fs.readFileSync(path.join(here, 'node_modules', from)));
font('@fontsource/bungee/files/bungee-latin-400-normal.woff2', 'bungee.woff2'); font('@fontsource/bungee/LICENSE', 'bungee-LICENSE.txt');
font('@fontsource-variable/rubik/files/rubik-latin-wght-normal.woff2', 'rubik.woff2'); font('@fontsource-variable/rubik/LICENSE', 'rubik-LICENSE.txt');
put('css/native.css', `@font-face{font-family:Bungee;src:url(../fonts/bungee.woff2) format('woff2');font-display:block}
@font-face{font-family:Rubik;font-weight:300 900;src:url(../fonts/rubik.woff2) format('woff2');font-display:block}
`);
put('js/native.js', fs.readFileSync(path.join(here, 'native.js')));

let h = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
h = swap(h, /<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com">\s*<link href="https:\/\/fonts\.googleapis\.com[^>]*>/, '<link rel="stylesheet" href="css/native.css">\n<script src="js/native.js"></script>', 'the Google Fonts links');
h = swap(h, /<link rel="manifest"[^>]*>\s*<link rel="icon"[^>]*>\s*<link rel="apple-touch-icon"[^>]*>\s*/, '', 'the manifest and icon links');
h = h.replace(/<meta (property="og:|name="twitter:)[^>]*>\s*/g, '');
if (/<(script|link)[^>]+https?:/.test(h)) throw new Error('index.html still loads something from the internet');
put('index.html', h);

// The version shown in the menu: the app's own number, and the commit of the game inside it
const name = fs.readFileSync(path.join(here, 'android/app/build.gradle'), 'utf8').match(/versionName "([^"]+)"/)[1];
const changed = git('status --porcelain') ? ', changed since' : '';
put('version.json', JSON.stringify({ commit: `${name} (${git('rev-parse --short HEAD')}${changed})`, date: new Date().toISOString() }));
console.log(`www: ${files.length} game files, version ${name}`);
