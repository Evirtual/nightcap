(() => {
const E = Engine, R = E.RULES;
const KEY = 'nightcap21', START = 5000;
const TEST = new URLSearchParams(location.search).has('test');
const RM = matchMedia('(prefers-reduced-motion: reduce)');
const $ = id => document.getElementById(id);
// written only when it is different: the same words written again are laid out and drawn again
const say = (e, t) => { if (e.textContent !== t) e.textContent = t; };
const r2 = x => Math.round(x * 100) / 100;
const NF = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });   // made once: toLocaleString builds one per call, every frame of a count-up
const fmt = x => NF.format(r2(x));
const sfmt = x => x > 0.004 ? '+' + fmt(x) : x < -0.004 ? '\u2212' + fmt(-x) : fmt(0);
const rng = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 2 ** 32; };

// ---------- state + storage ----------
let S = { credit: START, stake: 0, lastBet: 0, lastNet: null, mute: false, theme: 'midnight', back: 'lattice', moon: { n: 0, min: null }, shoe: null, round: null };
// this visit's rounds, shown in the Menu and not saved; seen is what the player has seen of them while a result is still being dealt out
let visit = { rounds: 0, won: 0, lost: 0, push: 0, moons: 0, net: 0 }, seen = visit;
let busy = false, pendingPay = 0, revealing = false, saveFailed = false, fast = false, note = '';
function load() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch {}
  if (!s || typeof s.credit !== 'number' || !isFinite(s.credit)) return;
  S = { ...S, ...s };
  S.credit = Math.max(0, r2(S.credit));   // a credit is never below zero
  S.stake = Math.max(0, +S.stake || 0);
  if (S.stake > Math.min(R.max, S.credit)) S.stake = 0;   // a bet the credit can't cover could never be dealt
  const r = S.round;
  if (!r) return;
  // a damaged hand must not stop the game from starting: every card a real card, every hand with a bet, the turn on a hand that exists
  const card = c => typeof c === 'string' && /^[A2-9TJQK][SHDC]$/.test(c), cards = a => Array.isArray(a) && a.length > 0 && a.every(card);
  const ok = Array.isArray(r.hands) && r.hands.length && r.hands.every(h => h && cards(h.cards) && +h.bet > 0) &&
    cards(r.dealer) && r.dealer.length >= 2 && Number.isInteger(r.active) && r.active >= 0 && r.active < r.hands.length &&
    ['insurance', 'player', 'done'].includes(r.phase) && S.shoe && Array.isArray(S.shoe.cards);
  if (ok) { r.shoe = S.shoe; if (r.phase !== 'done') note = 'Hand restored after reload'; }
  else {
    if (r.phase !== 'done' && +r.staked > 0) { S.credit = r2(S.credit + +r.staked); note = `Saved hand was damaged: stake of ${fmt(+r.staked)} returned`; }
    S.round = null;
  }
  if (S.round && S.round.phase === 'done' && !S.round.credited) creditRound(S.round);
}
function save() {
  try {
    const o = { v: 1, credit: S.credit, stake: S.stake, lastBet: S.lastBet, lastNet: S.lastNet, mute: S.mute, theme: S.theme, back: S.back, card: S.card, moon: S.moon, shoe: S.shoe,
      round: S.round ? { ...S.round, shoe: undefined } : null };
    localStorage.setItem(KEY, JSON.stringify(o));
    saveFailed = false;
  } catch { saveFailed = true; }
}
load();

// ---------- sound ----------
const SND = { card1: 'card-place-1', card2: 'card-place-2', shuffle: 'card-fan-1', chip: 'chips-handle-1', bj: 'jingles_STEEL02' };
let AC = null, flipflop = 0;
const BUF = {};
// An ordinary win: a soft, high three-note chime (G5, C6, E6), each note ringing into the next.
// Nearly pure tones with a rounded start and no buzz, because it is heard many times a session.
// Made here rather than from a clip, so it shares no instrument with the steel-drum run of a blackjack.
function winChime(ac) {
  const sr = 22050, len = 1.1, buf = ac.createBuffer(1, Math.round(sr * len), sr), x = buf.getChannelData(0);
  for (const [t0, f, level] of [[0, 783.99, .8], [.1, 1046.5, .8], [.2, 1318.51, 1]]) {
    for (let i = Math.round(t0 * sr); i < x.length; i++) {
      const t = i / sr - t0, w = 2 * Math.PI * f * t;
      const env = level * Math.sin(Math.PI / 2 * Math.min(1, Math.max(0, t) / .015)) * Math.exp(-5 * t) * Math.min(1, (len - t0 - t) / .1);
      x[i] += env * (Math.sin(w) + .1 * Math.exp(-6 * t) * Math.sin(2 * w));
    }
  }
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < x.length; i++) x[i] /= peak;
  return buf;
}
// quiet as soon as the game is out of sight: another tab, another app, the screen off
document.addEventListener('visibilitychange', () => { if (AC) document.hidden ? AC.suspend() : AC.resume(); });

function audioInit() {
  if (AC) { if (AC.state === 'suspended') AC.resume().catch(() => {}); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    for (const [k, f] of Object.entries(SND))
      fetch('sounds/' + f + '.ogg').then(r => r.arrayBuffer()).then(b => AC.decodeAudioData(b)).then(d => { BUF[k] = d; }).catch(() => {});
    setTimeout(() => { BUF.win = winChime(AC); }, 0);   // after the tap has been handled
  } catch { AC = null; }
}
function play(k, vol = 1) {
  if (S.mute || !AC || !BUF[k]) return;
  try {
    const s = AC.createBufferSource(), g = AC.createGain();
    s.buffer = BUF[k]; g.gain.value = vol; s.connect(g).connect(AC.destination); s.start();
  } catch {}
}
const cardSound = () => play((flipflop ^= 1) ? 'card1' : 'card2', .8);
addEventListener('pointerdown', audioInit);
addEventListener('keydown', audioInit);

// ---------- what moves ----------
// The state is right, and saved, before anything moves: what moves only shows how it came about. All of it stands in one list,
// so a tap can bring it to its end at once.
const calm = () => fast || RM.matches;
let jobs = [];
function later(ms, f, anim) {
  const j = { at: performance.now() + ms, f, anim };
  j.t = setTimeout(() => { jobs.splice(jobs.indexOf(j), 1); f && f(); }, ms);
  jobs.push(j);
}
function skip() {
  const js = jobs.sort((a, b) => a.at - b.at);
  jobs = [];
  for (const j of js) { clearTimeout(j.t); if (j.anim) j.anim.finish(); if (j.f) j.f(); }
}
const EASE = 'cubic-bezier(.25,.7,.3,1)';
function move(el, frames, ms, delay = 0, then = null, easing = EASE) {
  later(delay + ms, then, el.animate(frames, { duration: ms, delay, easing, fill: 'both' }));
}
// after the end nothing is held by an animation: the element stands where its own styles put it
const settle = el => { for (const a of el.getAnimations()) a.cancel(); };
const zoomOf = el => el.getBoundingClientRect().width / el.offsetWidth || 1;
const FLY = document.createElement('div');
FLY.id = 'fly'; FLY.setAttribute('aria-hidden', 'true');
document.body.append(FLY);
// where a chip lies: the middle of its lower edge and its width, in screen pixels
const spot = (el, w) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom, w: w || r.width }; };

// ---------- chips ----------
const VALUES = [1000, 500, 100, 25, 5, 1];
// one drawing for all chips, seen from above at a slight angle: its top a little oval, its near side, its shadow
function chipArt(c, edge) {
  const X = 50, Y = 44, RX = 47, RY = 42.3, H = 7.5, at = (a, k = 1, dy = 0) => `${(X + RX * k * Math.cos(a)).toFixed(1)} ${(Y + RY * k * Math.sin(a) + dy).toFixed(1)}`;
  let top = '', side = '';
  for (let i = 0; i < 8; i++) {
    const a = (i + .22) * Math.PI / 4, b = a + .44;
    top += `<path d="M${at(a)}A${RX} ${RY} 0 0 1 ${at(b)}L${at(b, .77)}A${RX * .77} ${RY * .77} 0 0 0 ${at(a, .77)}Z"/>`;
    if (Math.sin(a) > .05 && Math.sin(b) > .05) side += `<path d="M${at(a)}A${RX} ${RY} 0 0 1 ${at(b)}L${at(b, 1, H)}A${RX} ${RY} 0 0 0 ${at(a, 1, H)}Z"/>`;
  }
  const oval = (k, more) => `<ellipse cx="${X}" cy="${Y}" rx="${RX * k}" ry="${RY * k}" ${more}/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><radialGradient id="s"><stop offset=".8" stop-color="#000" stop-opacity=".6"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient><linearGradient id="l" x1=".2" y1="0" x2=".8" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient></defs>`
    + `<ellipse cx="51.5" cy="54.5" rx="48.5" ry="45" fill="url(#s)"/><path d="M3 44V${Y + H}A${RX} ${RY} 0 0 0 97 ${Y + H}V44Z" fill="${c}"/><g fill="${edge}">${side}</g><path d="M3 44V${Y + H}A${RX} ${RY} 0 0 0 97 ${Y + H}V44A${RX} ${RY} 0 0 1 3 44Z" fill="#000" opacity=".38"/>`
    + oval(1, `fill="${c}"`) + `<g fill="${edge}">${top}</g>` + oval(1, 'fill="url(#l)"') + oval(.985, 'fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.2"')
    + oval(.66, 'fill="none" stroke="#000" stroke-opacity=".22" stroke-width="1.6"') + oval(.64, 'fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1"') + '</svg>';
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
for (const [v, c, edge] of [[1, '#e9e4da', '#8f9bb3'], [5, '#d63a4a', '#fff'], [25, '#2f9e62', '#fff'], [100, '#2a3247', '#fff'], [500, '#7a4bd1', '#fff'], [1000, '#f2b53a', '#1d2333']])
  document.querySelectorAll('.chips .c' + v).forEach(b => b.style.setProperty('--art', `var(--chip${v})`)), document.documentElement.style.setProperty('--chip' + v, chipArt(c, edge));
// the fewest chips that make an amount, the biggest first: [[value, how many], ...]
function chipsFor(v) {
  const out = []; let rest = Math.round(v * 100);
  for (const c of VALUES) { const k = Math.floor(rest / (c * 100)); if (k) { out.push([c, k]); rest -= k * c * 100; } }
  if (rest > 0) out.push([0, 1]);   // cents left over: a plain white chip without a number
  return out;
}
// a stack: at most six chips of it are drawn (its amount, or its count, is written beside it)
function pileEl(vals, num) {
  const p = document.createElement('span');
  p.className = 'pile'; p.style.setProperty('--h', vals.length);
  p.innerHTML = vals.map((c, i) => `<span class="chip c${c || 1}" style="--j:${i};--art:var(--chip${c || 1})">${num && i === vals.length - 1 && c ? (c === 1000 ? '1K' : c) : ''}</span>`).join('');
  return p;
}
// a bet in play is one stack, the biggest chips at the bottom
const stackOf = v => pileEl(chipsFor(v).flatMap(([c, k]) => Array(Math.min(k, 6)).fill(c)).slice(0, 6));
// a stack travels from one place to another and is gone when it gets there: `then` shows what stands there from now on
function flyPile(pile, from, to, ms, delay, then) {
  const g = pile.cloneNode(true);
  g.style.visibility = ''; g.style.setProperty('--cs', to.w + 'px'); if (pile.closest('.many')) g.style.setProperty('--ps', .05);   // as flat as it stands there
  g.style.left = to.x - to.w / 2 + 'px'; g.style.bottom = viewH - to.y + 'px'; g.style.transformOrigin = '50% 100%';
  FLY.append(g);
  const dx = from.x - to.x, dy = from.y - to.y, k = from.w / to.w;
  if (delay) { g.style.visibility = 'hidden'; later(delay, () => { g.style.visibility = ''; }); }
  move(g, [{ transform: `translate(${dx}px,${dy}px) scale(${k})` }, { transform: `translate(${dx * .45}px,${dy * .45 - 10}px) scale(${(k + 1) / 2 + .06})`, offset: .5 }, { transform: 'none' }], ms, delay, () => { g.remove(); then && then(); }, 'ease-in-out');
}
const purse = () => spot($('vCredit'), 26);                       // your chips off the table: the credit
const bank = () => { const r = $('table').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 16, w: 18 }; };   // the dealer's

// ---------- cards on the table ----------
const SUIT = { S: '\u2660', H: '\u2665', D: '\u2666', C: '\u2663' };
const SUITNAME = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
const RNAME = { A: 'Ace', T: '10', J: 'Jack', Q: 'Queen', K: 'King' };
function paint(s, code) {
  const r = code[0] === 'T' ? '10' : code[0], u = SUIT[code[1]];
  s.classList.toggle('red', code[1] === 'H' || code[1] === 'D');
  s.classList.toggle('court', 'JQK'.includes(code[0]));
  s.querySelector('.face').innerHTML = `<span class="ix">${r}<i>${u}</i></span><span class="pip">${'JQK'.includes(code[0]) ? r : u}</span><span class="ix b">${r}<i>${u}</i></span>`;
  s.setAttribute('aria-label', `${RNAME[code[0]] || code[0]} of ${SUITNAME[code[1]]}`);
  s.dataset.code = code;
}
function slotEl(code, i) {
  const s = document.createElement('div');
  s.className = 'slot';
  s.style.setProperty('--i', i);
  s.innerHTML = '<div class="card"><div class="face"></div><div class="back"></div></div>';
  if (code) paint(s, code); else { s.classList.add('down'); s.dataset.code = ''; s.setAttribute('aria-label', 'face-down card'); }
  return s;
}
function handEl(id) {
  const h = document.createElement('div');
  h.className = 'hand'; h.dataset.id = id;
  h.innerHTML = '<div class="cards"></div><div class="hinfo"><b class="tot"></b><span class="bets" aria-hidden="true"></span><span class="badge"></span><span class="hbet"></span></div>';
  return h;
}
function spotEl() {
  const s = document.createElement('div');
  s.className = 'spot';
  s.innerHTML = '<div class="ring"><span>BET</span></div><b class="amt"></b>';
  return s;
}
// The bet as real chips: chips of one value in one stack, the stacks side by side, the value printed on each stack's top chip
// like the chips you pick from. Chips still on their way there (coming) aren't in it yet, nor in the amount under it; the panel at the bottom always says the whole bet.
let coming = 0;
function updateSpot() {
  const sp = $('hands').querySelector('.spot');
  if (!sp) return;
  const there = Math.max(0, r2(S.stake - coming));   // what lies there: chips on their way are counted when they land
  say(sp.querySelector('.amt'), there ? fmt(there) : '');
  const ring = sp.querySelector('.ring'), piles = chipsFor(there), key = piles.map(p => p.join('x')).join(',');
  if (ring.dataset.key === key) return;
  ring.dataset.key = key;
  if (!piles.length) { ring.innerHTML = '<span>BET</span>'; return; }
  const row = document.createElement('div');
  row.className = 'row'; row.style.setProperty('--k', piles.length <= 4 ? .56 : .46);
  for (const [c, k] of piles) {
    const p = pileEl(Array(Math.min(k, 6)).fill(c), true);   // a taller stack shows six chips and its count
    p.dataset.v = c; p.setAttribute('aria-label', `${k} \u00d7 ${c || 'change'}`);
    if (k > 6) p.insertAdjacentHTML('beforeend', `<b class="pk">\u00d7${k}</b>`);
    row.append(p);
  }
  ring.replaceChildren(row);
}
// chips go from the row you pick from to the bet place, and back
function chipsIn(v) {
  look($('hands'));
  if (calm()) return updateSpot();
  updateSpot();
  const ring = $('hands').querySelector('.ring'), w = ring.offsetHeight * zoomOf(ring) * .58;
  for (const [c, k] of chipsFor(v)) {
    const own = ring.querySelector(`.pile[data-v="${c}"]`), b = document.querySelector(`.chips .c${c || 1}`), sum = r2(c ? c * k : v % 1);
    const to = own ? spot(own) : { ...spot(ring, w), y: ring.getBoundingClientRect().bottom - w * .3 };
    if (own) to.y -= (own.children.length - 1) * to.w * .075;
    coming = r2(coming + sum);
    flyPile(pileEl(Array(Math.min(k, 6)).fill(c), true), spot(b), to, 210, 0, () => { coming = r2(coming - sum); updateSpot(); });
  }
  updateSpot();
}
function chipsBack() {
  if (calm()) return;
  for (const p of $('hands').querySelectorAll('.ring .pile')) flyPile(p, spot(p), spot(document.querySelector(`.chips .c${p.dataset.v === '0' ? 1 : p.dataset.v}`)), 210, 0);
}

// card size: one number from the screen, so phone and desktop both fill without scrolling
const FULL = matchMedia('(max-width:600px) and (orientation:portrait)');   // an upright phone: the Menu fills the screen (css/fit.css)
const SIDE = matchMedia('(orientation:landscape) and (max-height:720px)');   // table on the right, buttons on the left (css/fit.css)
// Measuring makes the browser work out the whole layout when something changed before it. So on the way of a tap everything is measured
// first and changed after that, and only what is different is written.
const put = (e, k, v) => { v = String(v); if (e.style.getPropertyValue(k) !== v) e.style.setProperty(k, v); };
let viewH = innerHeight;
const fitted = new Map();   // for each kind of table: the card width that fitted, so the next one starts from there
function layout() {
  const app = $('app'), root = document.documentElement, side = SIDE.matches, cs = getComputedStyle(app);
  const ts = $('textsize').getBoundingClientRect().height / 100 || 1;   // the phone's text size (css/app.css says what it is for)
  if (root.style.getPropertyValue('--ts') !== String(ts)) { root.style.setProperty('--ts', ts); root.style.setProperty('--tb', Math.max(1, ts)); }
  // the height between the phone's bars (all of it when there are none): the short-screen rules in the css go by that
  const gap = parseFloat(getComputedStyle(root).getPropertyValue('--safe-gap')) || 0, zoom = app.getBoundingClientRect().width / app.offsetWidth || 1;
  viewH = innerHeight;
  const free = viewH - (parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) - 2 * gap) * zoom;
  for (const h of [540, 620, 700]) root.classList.toggle('h' + h, free <= h + .5);
  // where it would be too small to read, or your hands need the room, the line about 17s and insurance goes (the Menu has it)
  const hs = [...$('hands').querySelectorAll('.hand')], n = hs.length, arc = $('arc');
  const shorter = on => { if (arc.classList.contains('short') === on) return; arc.classList.toggle('short', on); arc.setAttribute('viewBox', on ? '0 0 360 46' : '0 0 360 74'); };
  // several hands keep off the table's sides, so this comes before measuring. On a narrow phone two hands are drawn like three: the amount under the chips
  const T = $('table'), W = T.offsetWidth, box = $('hands'), many = n > 2 || n === 2 && W < 310 + 120 * Math.max(0, (parseFloat(root.style.getPropertyValue('--ts')) || 1) - 1);   // (large text needs the second line sooner)
  box.classList.toggle('multi', n > 1); box.classList.toggle('many', many);
  const H = app.clientHeight, inner = box.clientWidth;
  const big = innerWidth >= 900 && innerHeight >= 700;   // desktop: a wider table and bigger cards
  let cw = Math.round(Math.max(40, Math.min(W * 0.202, H * (side ? 0.184 : big ? 0.1 : free <= 700.5 ? 0.088 : 0.092), side && innerWidth >= 1000 ? 138 : 120)));
  const D = $('dCards'), k = D.children.length;
  const gapH = parseFloat(getComputedStyle(box).columnGap) || 0, rimX = Math.max(free <= 540.5 ? 22 : 32, Math.min(H * (side ? 0.085 : 0.075), !side && free <= 540.5 ? 24 : 100));   // (a very short phone: a flatter table, or its curve pushes the hands up and the buttons down)
  const tcs = getComputedStyle(T), rim = parseFloat(tcs.borderBottomWidth), low = parseFloat(tcs.paddingBottom);
  put(T, '--curve', rimX + 'px');   // on the table, not the page: a changed value is worked out anew for everything below it
  const key = [W, H, n, k > 0, free, ts, !!S.round && S.round.phase === 'insurance', document.fonts?.status].join();
  const had = fitted.get(key);
  if (had) cw = had.cw;
  // these two are set on their own boxes: a value on the table is worked out anew for everything on it
  put($('dealer'), 'padding-top', had ? had.air : '0px');
  shorter(n > 2 || free <= 745 || !!had && had.short);
  let lift = 0;
  // everything on the table for cards of one width
  const place = () => {
    put(T, '--cw', cw + 'px');
    const sw = Math.max(34, Math.min(cw * .8, 92));
    put(T, '--sw', sw + 'px');
    put(D, '--k', Math.max(k, 1));
    put(D, '--step', (k > 1 ? Math.min(cw * 0.62, (inner - 2 * sw - 26 - cw) / (k - 1)) : 0) + 'px');   // clear of the shoe and the tray
    // the frame round a hand leaves the same room on all sides, in proportion to the cards (--hp). Three or four share the table's width:
    // each is wide enough for two cards from the start, so the others stay put when it gets its second one
    const share = n ? (inner - gapH * (n - 1)) / n : 0, pcw = many ? Math.floor(Math.min(cw * (n > 2 ? .78 : .92), share / 1.5)) : cw, room = Math.max(H < 340 ? 4 : side || free <= 620.5 ? 6 : 8, cw * .08), hp = many ? Math.max(4, pcw * .1) : room;
    put($('player'), '--ph', room + 'px');
    put(box, '--pcw', pcw + 'px'); put(box, '--hp', hp + 'px');
    // a double: its two stacks stand side by side and never touch, so they are as small as that takes (--c2). Where they would be too small
    // to read (four hands on a very narrow phone) both bets are one stack, over the doubled amount
    if (n > 1) {
      const most = c => Math.max(...hs.map(h => h.querySelector(c).offsetWidth)), tw = most('.tot'), bs = Math.max(many ? 17 : 20, cw * .36), cg = pcw < 45 ? 2 : 4;
      const hw = many ? Math.min(share, Math.max(pcw * 1.36 + 2 * hp, tw + cg + 2.14 * Math.min(bs, 20) + 6)) : 0, c2 = Math.min(bs, (many ? hw - 6 - tw - cg : share - 2 * hp - tw - 12 - most('.hbet') * 1.08) / 2.14);
      put(box, '--hw', hw + 'px'); put(box, '--share', share + 'px'); put(box, '--cg', cg + 'px'); put(box, '--c2', c2 + 'px');
      box.classList.toggle('onestack', c2 < 13);
    } else box.classList.remove('onestack');
    const avail = n > 1 ? share - 2 * hp : n ? inner - 2 * hp - 2 : 0;
    let half = n > 2 ? 0 : cw * .8;
    for (const h of hs) {
      const C = h.querySelector('.cards'), kk = C.children.length, last = C.lastElementChild;
      const want = pcw * (n > 1 ? 0.36 : Math.min(0.5, (side ? H < 400 : free <= 700.5) ? 2.4 / Math.max(1, kk - 1) : 1));   // on a short screen six cards or more lie closer: a wide hand stands higher on the round table
      // a double lies across the hand where there is room for it
      const across = kk === 3 && last.dataset.dbl && (avail - pcw * 1.4) / 2 >= pcw * .27;
      if (last) last.classList.toggle('across', !!across);
      const step = kk > 1 ? Math.max(many ? 2 : 4, Math.min(want, (avail - pcw * (across ? 1.4 : 1)) / (kk - 1))) : 0;
      put(C, '--k', Math.max(kk, 1));
      put(C, '--step', step + 'px');
      put(C, '--across', across ? 1 : 0);
    }
    if (n) half = Math.max(half, (hs[n - 1].offsetLeft + hs[n - 1].offsetWidth - hs[0].offsetLeft) / 2);
    // the table is round at your side: hands that reach far out stand higher, so that the gold line round a hand (2px) stays 7px clear of the table's own (1.5px)
    const x = Math.min(1, Math.max(0, half - 2) / (T.clientWidth / 2));   // (its corners are round)
    lift = +Math.max(0, (rimX - rim) * (1 - Math.sqrt(1 - x * x)) + (!many ? 10.5 : side ? 10 : free <= 540.5 ? 10.5 : free <= 620.5 ? 13 : 23.5) - low).toFixed(1);   // three or four results hang lower than their hands (on a short screen they are tucked in, css/fit.css)
    put($('player'), 'margin-bottom', lift + 'px');
  };
  place();
  // still taller than the screen (the dealer takes room): smaller cards, until it fits
  // (on its side the screen itself never overflows: there your cards would run over the table's lower edge)
  // upright, the last box is measured against the room above the phone's bar: a screen that is a little too tall runs into the padding
  // there, under the bar, and scrollHeight doesn't count that
  const box0 = side ? T : app, last = $(side ? 'player' : 'panel');
  const over = () => { const r = box0.getBoundingClientRect(), z = zoomOf(box0), c = getComputedStyle(box0);
    return (last.getBoundingClientRect().bottom - r.bottom) / z + parseFloat(c.paddingBottom) + parseFloat(c.borderBottomWidth) + (side ? lift + Math.max(0, box.offsetHeight - $('player').offsetHeight) : 0); };   // (hands that are taller than their place stick out of it, up and down)
  let short = !!had && had.short;
  if (n > 1 && !short && over() > 0.5) shorter(short = true);
  let fits = !!had;
  for (let i = 0, o; i < 12 && (o = over()) > 0.5 && cw > 40; i++) {
    if (fits) { fits = false; put($('dealer'), 'padding-top', '0px'); continue; }
    cw = Math.max(40, Math.min(cw - 1, Math.floor(cw - o / 3.4))); place(); }
  // the felt left over in the middle: about a third of it goes above the dealer's cards, the moons and the print keep the rest
  if (!fits) {
    const m = T.querySelector('.mid'), c = getComputedStyle(m), parts = [...m.children].filter(e => e.offsetHeight);
    const spare = m.clientHeight - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom) - parts.reduce((s, e) => s + e.offsetHeight, 0) - parseFloat(c.rowGap) * (parts.length - 1);
    const air = +Math.max(0, Math.min(spare * .35, cw * .15)).toFixed(1) + 'px';
    put($('dealer'), 'padding-top', air);
    if (fitted.size > 40) fitted.clear();
    fitted.set(key, { cw, short, air });
  }
  fitAll();
}
// ---------- the pack new cards come from (#shoe) and the pile of used ones (#tray) ----------
$('shoe').innerHTML = '<i class="deck"></i>';
$('tray').innerHTML = '<i class="deck"></i><i class="loose"></i><i class="loose"></i>';   // the top card, and two that stick out from under it
const deckAt = id => $(id).querySelector('.deck').getBoundingClientRect();
let sweeping = 0;
function renderShoe() {
  const sh = S.round ? S.round.shoe : S.shoe, all = R.decks * 52, dealt = sh ? sh.pos : 0;
  const out = document.querySelectorAll('#dCards .slot,#hands .slot').length + sweeping, gone = Math.max(0, dealt - out) / all;
  $('shoe').style.setProperty('--n', (1 - dealt / all).toFixed(3));
  $('tray').style.setProperty('--n', gone.toFixed(3));
  $('tray').querySelector('.deck').hidden = !gone;
}
// a card leaves the top of the pack face down, slides over the felt and turns over where it stays. Returns the moment it lies, in ms.
// r: its place, z: its zoom, m: the pack's place
function dealIn(s, t, up, { r, z }, m) {
  const k = m.width / r.width;
  const dx = (m.left + m.width / 2 - r.left - r.width / 2) / z, dy = (m.top + m.height / 2 - r.top - r.height / 2) / z, from = `translate(${dx}px,${dy}px) scale(${k})`;
  s.style.visibility = 'hidden';
  later(t, () => { s.style.visibility = ''; look(s); cardSound(); });
  move(s, [{ transform: from }, { transform: 'none' }], 250, t, () => settle(s));
  if (up) { const c = s.firstChild; move(c, [{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(180deg)', offset: .5 }, { transform: 'rotateY(0deg)' }], 350, t, () => settle(c), 'ease-out'); }
  return t + (up ? 350 : 250);
}
// a new shoe: the used cards go from the pile back onto the pack
function reshuffle() {
  if (!played) return;
  const [g, a, n] = played, b = deckAt('shoe'), x = a.left + a.width / 2, y = a.top + a.height / 2;   // the pile lies askew: only its middle is measured
  g.style.cssText = `--sw:${b.width / .67}px;--n:${n};width:${b.width}px;height:${b.height}px;left:${x - b.width / 2}px;top:${y - b.height / 2}px`;
  FLY.append(g); look($('shoe'));
  move(g, [{ transform: 'none' }, { transform: `translate(${b.left + b.width / 2 - x}px,${b.top + b.height / 2 - y}px)` }], 240, 0, () => g.remove(), 'ease-in-out');
}
// the dealer sweeps the old cards, face down, onto the pile; the next round doesn't wait for it
function sweep() {
  const old = [...document.querySelectorAll('#dCards .slot,#hands .slot')];
  if (!old.length || calm()) return;
  const m = deckAt('tray'), w = deckAt('shoe').width, tx = m.left + m.width / 2, ty = m.top + m.height / 2;
  const at = old.map(s => s.getBoundingClientRect());   // nothing moves on them any more: skip() came first
  old.forEach((s, i) => {
    const r = at[i], k = w / r.width, down = s.classList.contains('down'), c = s.firstChild;
    s.style.cssText = `--w:${r.width}px;left:${r.left}px;top:${r.top}px;margin:0`;
    s.removeAttribute('aria-label'); FLY.append(s); sweeping++;
    move(s, [{ transform: 'none' }, { transform: `translate(${tx - r.left - r.width / 2}px,${ty - r.top - r.height / 2}px) rotate(${(i % 3 - 1) * 5}deg) scale(${k})` }], 230, i * 9, () => { s.remove(); sweeping--; renderShoe(); }, 'ease-in-out');
    if (!down) move(c, [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(180deg)' }], 150, i * 9);
  });
}
const liveCodes = C => [...C.children].filter(s => s.dataset.live && s.dataset.code).map(s => s.dataset.code);
// '7/17' while a choice is open; once the round is over a hand just counts as its best total
function setTot(b, codes, settled) {
  if (!codes.length) { say(b, ''); b.className = 'tot'; return; }
  say(b, settled ? String(E.total(codes).total) : E.label(codes));
  b.className = 'tot' + (E.total(codes).total > 21 ? ' bust' : '');
}
const RES = { blackjack: 'Blackjack', win: 'Win', push: 'Push', lose: 'Lose', bust: 'Bust' };
// the parts of a hand's line move over to their new places instead of jumping there
function shift(box, change) {
  if (calm()) return change();
  const parts = [...box.children].map(e => [e, e.getBoundingClientRect().left]);
  change();
  for (const [e, x] of parts) { const r = e.getBoundingClientRect(), d = x - r.left; if (r.width && x && Math.abs(d) > .5 && !e.classList.contains('badge')) move(e, [{ transform: `translateX(${d}px)` }, { transform: 'none' }], 160, 0, () => settle(e)); }
}
function refreshInfo(final) {
  const st = S.round, settled = !!(final && st && st.phase === 'done');
  setTot($('dTot'), liveCodes($('dCards')), settled);
  [...$('hands').querySelectorAll('.hand')].forEach((he, i) => {
    const h = st && st.hands[i];
    setTot(he.querySelector('.tot'), liveCodes(he.querySelector('.cards')), settled);
    if (!final || !h) return;
    he.classList.toggle('active', st.phase === 'player' && st.active === i);
    const b = he.querySelector('.badge');
    if (st.phase === 'done' && h.result) shift(he.querySelector('.hinfo'), () => {
      const multi = st.hands.length > 1;
      const net = sfmt(h.payout - h.bet);
      b.innerHTML = multi ? `${RES[h.result]} <small>${net}</small>` : `${RES[h.result]} ${net}`;
      b.className = 'badge show ' + h.result;
    }); else b.className = 'badge';
  });
}

// ---------- the dealer's face ----------
// the poker robots' face, drawn bigger; its mood follows the round: watching, drawing, winning, paying out
const DFACE = `<svg viewBox="0 0 52 44">
  <path d="M3 48Q3 38.5 13 36.5L21 34.5H31L39 36.5Q49 38.5 49 48Z" fill="#2b2338" stroke="#00000080"/><path d="M20.5 34.5L26 44L31.5 34.5Z" fill="#e9e4da"/><rect x="21.5" y="31" width="9" height="5" rx="1.5" fill="#17121f"/>
  <path class="bow" d="M19.5 33.6l6.5 2.4 6.5-2.4v5.6l-6.5-2.4-6.5 2.4z"/>
  <g class="head"><g transform="translate(4 0)">
  <line class="f ant" x1="22" y1="4.5" x2="22" y2="1.6" style="stroke-width:1.6"/><circle class="fill ant" cx="22" cy="1.6" r="1.7"/>
  <rect x="1" y="4.5" width="42" height="28.5" rx="8" fill="#241c30" stroke="#00000080"/><path d="M4 10Q4.5 6 9 5.7H35Q39.5 6 40 10" fill="none" stroke="#fff" stroke-opacity=".16"/>
  <rect class="scr" x="5" y="8" width="34" height="21" rx="5"/><rect class="glow" x="5" y="8" width="34" height="21" rx="5"/>
  <g class="m m-idle"><g class="look"><g class="eyes"><circle class="fill" cx="15" cy="16.5" r="2.5"/><circle class="fill" cx="29" cy="16.5" r="2.5"/></g></g><path class="f" d="M17 23.2Q22 26 27 23.2"/></g>
  <g class="m m-think"><g class="look"><g class="eyes"><circle class="fill" cx="15" cy="16" r="2.3"/><circle class="fill" cx="29" cy="16" r="2.3"/></g></g><path class="f" d="M18 24H26"/></g>
  <g class="m m-happy"><path class="f" d="M12.3 17.5Q15 13.8 17.7 17.5M26.3 17.5Q29 13.8 31.7 17.5"/><path class="f fill" d="M15.5 21.5Q22 29 28.5 21.5Z"/></g>
  <g class="m m-sad"><path class="f" d="M12.3 17L17.3 14.6M31.7 17L26.7 14.6"/><path class="f" d="M17 26Q22 22 27 26"/></g>
  <g class="m m-meh"><path class="f" d="M12.5 17H17.5M26.5 17H31.5"/><path class="f" d="M18.5 24.5H25.5"/></g>
  <g class="m m-shock"><circle class="f" cx="15" cy="16.3" r="3.1"/><circle class="f" cx="29" cy="16.3" r="3.1"/><ellipse class="f" cx="22" cy="24.4" rx="2.2" ry="2.6"/></g>
  <g class="m m-bold"><path class="f" d="M12 13.6L17.6 15.2M32 13.6L26.4 15.2"/><g class="look"><g class="eyes"><rect class="fill" x="12.6" y="16.3" width="5" height="2.6" rx="1.2"/><rect class="fill" x="26.4" y="16.3" width="5" height="2.6" rx="1.2"/></g></g><path class="f" d="M17.5 23.5Q22 26.5 26.5 23"/></g>
  </g></g>
</svg>`;
function dealerMood() {
  const st = S.round;
  if (!st) return 'idle';
  if (st.phase === 'insurance' || st.phase === 'player') return 'idle';
  if (st.phase === 'dealer' || (revealing && st.phase === 'done')) return 'think';
  if (st.dealerBlackjack) return 'bold';
  if (st.hands.some(h => h.result === 'blackjack') && st.net > 0) return 'shock';
  return st.net > 0.004 ? 'sad' : st.net < -0.004 ? 'happy' : 'meh';
}
// the dealer's eyes follow what happens on the table, and what you touch, then look at you again
let lookT = 0;
function look(at) {
  const d = $('dav');
  if (calm() || !d) return;
  const f = d.getBoundingClientRect(), r = at.getBoundingClientRect ? at.getBoundingClientRect() : at, x = r.left + (r.width || 0) / 2 - f.left - f.width / 2, y = r.top + (r.height || 0) / 2 - f.top - f.height * .4, l = Math.hypot(x, y) || 1;
  d.style.setProperty('--ex', (x / l * 3.6).toFixed(1) + 'px'); d.style.setProperty('--ey', (y / l * 2.4).toFixed(1) + 'px');
  clearTimeout(lookT); lookT = setTimeout(() => { d.style.removeProperty('--ex'); d.style.removeProperty('--ey'); }, 900);
}
// while nothing happens: a blink every 4.6 s, and every third time a small tilt of the head. Started from here, so that no animation runs in the svg in between
let beats = 0;
setInterval(() => {
  const d = $('dav');
  if (document.hidden || calm() || $('app').matches('.rest')) return;
  d.classList.add('blink'); setTimeout(() => d.classList.remove('blink'), 300);
  if (++beats % 3 === 0) { d.style.setProperty('--tilt', beats % 2 ? '4deg' : '-4deg'); setTimeout(() => d.style.removeProperty('--tilt'), 1100); }
}, 4600);
function renderDealer() {
  const d = $('dav');
  if (!d.firstChild) d.innerHTML = DFACE;
  const m = dealerMood();
  if (d.dataset.mood !== m) d.dataset.mood = m;
}
// Bring the table in line with S.round. With anim, new cards are dealt one after another and chips are put down;
// returns how long that takes in ms.
let played = null;   // the cards in the tray when DEAL was pressed: a new shoe takes them back
let onSpot = [];   // the stacks that lay on the bet place when DEAL was pressed, and where
function renderTable(anim, wait = 0) {
  renderDealer();
  const st = S.round, sp = anim && !calm(), D = $('dCards'), H = $('hands');
  if (!st) {
    D.replaceChildren(); $('ins').hidden = true;
    if (!H.querySelector('.spot')) H.replaceChildren(spotEl());
    updateSpot(); refreshInfo(true); layout(); renderShoe();
    return 0;
  }
  const wasBet = sp ? [...H.querySelectorAll('.pile,.tot')].map(e => [e, e.getBoundingClientRect()]) : [];
  const was = sp ? new Map([...D.children, ...H.querySelectorAll('.slot')].map(s => [s, s.getBoundingClientRect()])) : null;
  H.querySelector('.spot')?.remove();
  const initial = D.children.length === 0, holeDown = st.phase !== 'done';
  const dNew = []; let flip = null;
  st.dealer.forEach((c, i) => {
    const want = i === 1 && (holeDown || (initial && sp)) ? '' : c;
    const s = D.children[i];
    if (s && s.dataset.code === want) return;
    if (s && s.dataset.code === '' && i === 1 && !holeDown) { flip = { s, code: c }; return; }
    const ns = slotEl(want, i);
    if (s) s.replaceWith(ns); else D.append(ns);
    dNew.push(ns);
    if (i === 1 && !want && !holeDown) flip = { s: ns, code: c };
  });
  while (D.children.length > st.dealer.length) D.lastChild.remove();

  const pNew = [], bNew = [], landed = new Map(), els = [...H.querySelectorAll('.hand')], byId = new Map(els.map(h => [h.dataset.id, h]));
  // a split: the second card itself goes over to the new hand
  st.hands.forEach((h, hi) => {
    if (byId.has(String(h.id))) return;
    const he = handEl(h.id), from = h.fromSplit && hi && byId.get(String(st.hands[hi - 1].id));
    if (from) { const c = from.querySelector('.cards').children[1]; if (c && c.dataset.code === h.cards[0]) { c.style.setProperty('--i', 0); he.querySelector('.cards').append(c); } }
    byId.set(String(h.id), he);
  });
  st.hands.forEach((h, hi) => {
    const he = byId.get(String(h.id));
    // move a hand only when it is out of place: re-inserting a node replays what moves in it
    if (H.children[hi] !== he) H.insertBefore(he, H.children[hi] || null);
    const C = he.querySelector('.cards');
    h.cards.forEach((c, i) => {
      const s = C.children[i];
      if (s && s.dataset.code === c) return;
      const ns = slotEl(c, i);
      if (h.doubled && i === 2) ns.dataset.dbl = 1;
      if (s) s.replaceWith(ns); else C.append(ns);
      pNew.push(ns);
    });
    while (C.children.length > h.cards.length) C.lastChild.remove();
    const amt = he.querySelector('.hbet'), bet = fmt(h.bet), more = sp && amt.textContent !== bet;
    if (!more) say(amt, bet);
    else if (!amt.textContent) { amt.textContent = bet; amt.style.visibility = 'hidden'; }   // it shows when its chips land; a double shows the first bet until then
    // the bet: one stack, a second one beside it for a double. A round that is over and paid has none
    const B = he.querySelector('.bets'), want = holeDown || anim ? h.doubled ? 2 : 1 : 0;
    while (B.children.length > want) B.lastChild.remove();
    while (B.children.length < want) { const p = stackOf(h.doubled ? h.bet / 2 : h.bet); B.append(p); bNew.push(p); if (more) landed.set(p, () => { amt.textContent = bet; amt.style.visibility = ''; if (st.hands.length > 1) fit(amt); }); }
  });
  for (const he of [...H.children]) if (!st.hands.some(h => String(h.id) === he.dataset.id)) he.remove();
  // insurance: half the bet on its line
  const I = $('ins'), hadIns = !I.hidden;
  I.hidden = !st.insurance || (!holeDown && !anim);
  if (!I.hidden && !hadIns && holeDown && !anim) { I.replaceChildren(document.createElement('b')); insLabel(st); }   // a reload in the middle of the hand: its chips are gone already
  else if (!I.hidden && !hadIns) { const p = stackOf(st.insurance), b = document.createElement('b'); b.textContent = fmt(st.insurance); I.replaceChildren(p, b); bNew.push(p);
    if (sp) { I.style.visibility = 'hidden'; landed.set(p, () => { I.style.visibility = ''; }); } }
  layout();

  if (!sp) {
    if (flip) { paint(flip.s, flip.code); flip.s.classList.remove('down'); }
    for (const s of [...D.children, ...H.querySelectorAll('.slot')]) s.dataset.live = 1;
    refreshInfo(false); renderShoe();
    return 0;
  }
  // what was there already moves over to its new place
  const place = new Map([...D.children, ...H.querySelectorAll('.slot')].map(s => { const r = s.getBoundingClientRect(); return [s, { r, z: r.width / s.offsetWidth || 1 }]; }));
  const shoe = deckAt('shoe'), bAt = bNew.map(p => spot(p)), mine = bNew.length ? purse() : null;
  let t = wait;
  for (const [s, a] of was) {
    if (!place.has(s)) continue;
    s.dataset.live = 1;
    const { r: b, z } = place.get(s), dx = (a.left - b.left) / z, dy = (a.top - b.top) / z, k = a.width / b.width;
    if (Math.abs(dx) + Math.abs(dy) > .5 || Math.abs(k - 1) > .01) move(s, [{ transform: `translate(${dx}px,${dy}px) scale(${k})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], 180, 0, () => settle(s));
  }
  // a double: the first stack makes room for the second
  for (const [e, a] of wasBet) {
    if (!bNew.some(p => p.previousElementSibling && p.parentNode.parentNode.contains(e) && p !== e)) continue;
    const b = e.getBoundingClientRect(), z = b.width / e.offsetWidth || 1, dx = (a.left - b.left) / z, dy = (a.bottom - b.bottom) / z, k = e.className === 'pile' ? a.width / b.width : 1;
    if (Math.abs(dx) + Math.abs(dy) > .5 || Math.abs(k - 1) > .01) move(e, [{ transform: `translate(${dx}px,${dy}px) scale(${k})`, transformOrigin: '0 100%' }, { transform: 'none', transformOrigin: '0 100%' }], 180, 0, () => settle(e));
  }
  // chips: from the bet place when a round begins, later from your credit
  for (const [i, p] of bNew.entries()) {
    const to = bAt[i], show = () => { p.style.visibility = ''; landed.get(p)?.(); };
    p.style.visibility = 'hidden';
    if (onSpot.length) onSpot.splice(0).forEach(([q, from], i) => flyPile(q, from, to, 220, 0, i ? null : show));
    else flyPile(p, mine, to, 230, 0, () => { show(); play('chip', .5); });
  }
  let order = [...pNew, ...dNew];
  if (initial && pNew.length >= 2 && dNew.length >= 2) order = [pNew[0], dNew[0], pNew[1], dNew[1], ...pNew.slice(2), ...dNew.slice(2)];
  // the hidden card turns over before the dealer draws
  if (flip) { const at = order.findIndex(s => D.contains(s) && [...D.children].indexOf(s) >= 2); order.splice(at < 0 ? order.length : at, 0, flip); }
  let end = 0;
  for (const s of order) {
    if (s.code) {
      const { s: c, code } = s, inner = c.firstChild;
      t = Math.max(t + 60, end);
      later(t, () => { paint(c, code); c.classList.remove('down'); look(c); play('card2', .7); });
      move(inner, [{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(90deg) translateZ(10px)', offset: .5 }, { transform: 'rotateY(0deg)' }], 320, t, () => { settle(inner); lies(c); }, 'ease-in-out');
      end = t + 320; t = end + 40;
      continue;
    }
    const up = s.dataset.code !== '';
    end = dealIn(s, t, up, place.get(s), shoe);
    later(end, () => lies(s));
    t += 290;
  }
  refreshInfo(false); renderShoe();
  return Math.max(end, bNew.length ? 230 : 0) + 30;
}
// a card lies on the table: from now on it counts
function lies(s) {
  s.dataset.live = 1;
  refreshInfo(false);
  const st = S.round, he = s.closest('.hand');
  if (!st || !s.dataset.code) return;
  if (!he) { if (revealing && st.dealer.length > 2) setMsg(`Dealer has ${$('dTot').textContent}`); return; }
  const cards = he.querySelectorAll('.slot').length;
  if (st.hands.length > 1) setMsg(`Hand ${st.hands.findIndex(h => String(h.id) === he.dataset.id) + 1} of ${st.hands.length}: ${he.querySelector('.tot').textContent}`);
  else if (cards > 2) setMsg(`You have ${he.querySelector('.tot').textContent}`);
}
// what the insurance came to, on its line
function insLabel(st) {
  const b = $('ins').querySelector('b'), net = r2(st.insurancePaid - st.insurance);
  b.textContent = `Insurance ${sfmt(net)}`; b.className = net > 0 ? 'win' : 'lose';
}
// lost chips go to the dealer, after `wait` ms
function collect(box, wait = 60) {
  const own = [...box.querySelectorAll('.pile')];
  if (!own.length) return;
  if (calm()) return own.forEach(p => p.remove());
  for (const p of own) { flyPile(p, spot(p), bank(), 260, wait); later(wait, () => { p.style.visibility = 'hidden'; }); }
  later(wait + 270, () => shift(box.closest('.hinfo') || box, () => own.forEach(p => p.remove())));
}
// a finished round in chips: lost bets go to the dealer; a win is paid beside its bet, then both go to you. `paid` when your chips have arrived
function payOut(st, paid) {
  const hands = [...$('hands').querySelectorAll('.hand')], I = $('ins');
  const clear = () => { for (const h of hands) h.querySelector('.bets').replaceChildren(); };
  if (st.insurance) insLabel(st);
  if (calm()) { clear(); I.querySelector('.pile')?.remove(); return paid(); }
  let any = false;
  const one = (box, back, win, before) => {
    if (!back) return collect(box);
    const own = [...box.querySelectorAll('.pile')];
    any = true;
    if (win > 0.004) {
      const w = stackOf(win), q = own.length > 1 ? own.pop() : null; w.style.visibility = 'hidden';
      if (q) flyPile(q, spot(q), spot(own[0]), 120, 0);   // a double that wins: its two stacks go together, the win stands beside them
      shift(box.closest('.hinfo') || box, () => { q?.remove(); before ? box.insertBefore(w, before) : box.append(w); });
      own.push(w);
      later(1, () => flyPile(w, bank(), spot(w), 240, 0, () => { w.style.visibility = ''; play('chip', .35); }));
    }
    later(480, () => { const to = purse(); for (const p of own) { flyPile(p, spot(p), to, 230, 0); p.style.visibility = 'hidden'; } });
    later(715, () => shift(box.closest('.hinfo') || box, () => own.forEach(p => p.remove())));
  };
  st.hands.forEach((h, i) => { if (hands[i]) one(hands[i].querySelector('.bets'), h.payout > 0, h.payout - h.bet); });
  if (st.insurance) one(I, st.insurancePaid > 0, st.insurancePaid - st.insurance, I.querySelector('b'));
  later(any ? 720 : 340, paid);
}

// ---------- text ----------
function setMsg(text, tone = '', now = true) {   // now = false: layout() follows and fits it
  const m = $('msg');
  m.className = tone;
  say(m.firstElementChild, text);
  if (now) fitMsg();
}
// a text that is wider than its room gets smaller letters, down to `min` px. The room is its own box, or `room` where the box grows with the text
const fit = (t, room = 0, min = 8) => fits([[t, room, min]]);
// several at once: all are measured together, and only those that are too wide are worked on
function fits(list) {
  for (const [t] of list) if (t.style.fontSize) t.style.fontSize = '';
  const wide = ([t, room]) => room ? [Math.max(t.offsetWidth, t.scrollWidth), room] : [t.scrollWidth, t.clientWidth];
  for (const x of list.filter(x => { const [w, r] = wide(x); return w - r > .5; })) {
    const [t, , min] = x;
    let fs = parseFloat(getComputedStyle(t).fontSize), [w, r] = wide(x), first = true;
    while (w - r > .5 && fs > min) {
      // the first step goes nearly all the way (never too far), the rest is found in halves of a pixel
      fs = Math.max(min, fs - .5 * (first ? Math.max(1, Math.floor(fs * (1 - r / w) * 2)) : 1)); first = false;
      t.style.fontSize = fs + 'px'; [w, r] = wide(x);
    }
  }
}
const msgFit = () => { const m = $('msg'); return [m.firstElementChild, m.clientWidth - 2 * parseFloat(getComputedStyle(m).paddingLeft), 8]; };
const fitMsg = () => fits([msgFit()]);
const numberFits = () => [...['vCredit', 'vBet', 'vRes'].map(id => [$(id), 0, 8]),
  // a result is never wider than its hand; under a single hand it stays where the round table still has room
  ...[...document.querySelectorAll('#hands .badge.show')].map(b => [b, b.closest('.multi') ? b.parentElement.offsetWidth + 2 : $('hands').clientWidth * .56, 8])];
const fitNumbers = () => fits(numberFits());
const fitAll = () => fits([...[...document.querySelectorAll('#hands.multi .hbet')].map(b => [b, 0, 8]), ...numberFits(), msgFit()]);
function message() {
  renderDealer();
  const st = S.round;
  if (note) { const n = note; note = ''; return setMsg(n, 'gold'); }
  if (saveFailed) return setMsg('Can\u2019t save on this device: a reload will lose progress', 'lose');
  if (!st) {
    if (S.credit < R.min && !S.stake) return setMsg('Out of credit', 'lose');
    return setMsg(S.stake ? `Bet ${fmt(S.stake)}: press DEAL` : 'Place your bet');
  }
  if (st.phase === 'insurance') return setMsg(E.isBlackjack(st.hands[0].cards) ? 'Blackjack! Dealer has an Ace. Even money?' : 'Dealer shows an Ace. Insurance?', 'gold');
  if (st.phase === 'player') {
    const h = st.hands[st.active], v = E.label(h.cards);
    if (st.hands.length > 1) return setMsg(`Hand ${st.active + 1} of ${st.hands.length}: ${v}`);
    if (st.peeked && h.cards.length === 2) return setMsg(`No dealer Blackjack. You have ${v}`);
    return setMsg(`You have ${v}`);
  }
  // round over
  const d = E.total(st.dealer).total, hs = st.hands;
  let text;
  if (hs.length === 1) {
    const h = hs[0], p = E.total(h.cards).total;
    text = {
      blackjack: 'Blackjack! Pays 3 to 2',
      win: d > 21 ? `Dealer busts with ${d}${st.insurance ? '' : '. You win'}` : `You win, ${p} to ${d}`,
      push: st.dealerBlackjack ? `Both have Blackjack${st.insurance ? '' : ': push'}` : `Push, ${p} to ${d}`,
      lose: st.dealerBlackjack ? 'Dealer has Blackjack' : `Dealer wins, ${d} to ${p}`,
      bust: `Bust with ${p}`
    }[h.result];
  } else {
    const c = r => hs.filter(h => h.result === r || (r === 'win' && h.result === 'blackjack') || (r === 'lose' && h.result === 'bust')).length;
    text = [`Dealer ${d > 21 ? 'busts' : d}`, c('win') && `${c('win')} won`, c('push') && `${c('push')} push`, c('lose') && `${c('lose')} lost`].filter(Boolean).join(' \u00b7 ');
  }
  if (st.insurance) text += st.insurancePaid ? ' \u00b7 insurance pays' : ' \u00b7 insurance lost';
  text += ` \u00b7 ${sfmt(st.net)}`;
  if (st.moonFull) text += ` \u00b7 Full moon ${sfmt(st.moonBonus)}`;
  const all = st.net + (st.moonBonus || 0);
  setMsg(text, st.moonFull ? 'gold' : all > 0.004 ? 'win' : all < -0.004 ? 'lose' : 'gold');
}

// ---------- controls + panel ----------
const chips = [...document.querySelectorAll('.chip')];
const maxBet = () => Math.min(R.max, S.credit);
function show(id, on) { const e = $(id), was = !e.classList.contains('off'); e.classList.toggle('off', !on); e.inert = !on; if (on !== was) wake(e, on); }
// the pictures on the buttons move once when the buttons appear; hidden, they are made ready for the next time
function wake(box, on) { for (const b of box.querySelectorAll('.act')) if (b.querySelector('.ic')) { b.classList.remove('tap'); b.classList.toggle('wake', on); } }
document.addEventListener('pointerdown', ev => { const b = ev.target.closest && ev.target.closest('#playCtl .act'); if (b && !b.disabled) { b.classList.remove('wake', 'tap'); void b.offsetWidth; b.classList.add('tap'); } });
function renderUI(now = true) {   // now = false: layout() follows and fits the numbers
  const st = S.round, ph = st && st.phase !== 'done' ? st.phase : 'bet';
  const broke = ph === 'bet' && !S.stake && S.credit < R.min, still = busy && !$('playCtl').classList.contains('off');   // still: your turn goes on
  show('betCtl', ph === 'bet' && !broke); show('playCtl', ph === 'player'); show('insCtl', ph === 'insurance'); show('brokeCtl', broke);
  if (broke) $('brokeAsk').textContent = `Credit ${fmt(S.credit)} is below the ${fmt(R.min)} minimum bet. Credits are free.`;
  const max = maxBet();
  chips.forEach(b => { b.disabled = busy || S.stake + +b.dataset.v > max + 1e-9; });
  $('clear').disabled = busy || !S.stake;
  const rb = $('rebet');
  if (S.stake > 0) { say(rb, '\u00d72'); rb.dataset.mode = 'x2'; rb.disabled = busy || S.stake * 2 > max + 1e-9; rb.title = 'Double the bet'; }
  else { say(rb, 'Rebet'); rb.dataset.mode = 'rebet'; rb.disabled = busy || !S.lastBet || S.lastBet > max + 1e-9; rb.title = S.lastBet ? `Bet ${fmt(S.lastBet)} again` : 'No bet to repeat yet'; }
  $('deal').disabled = busy || S.stake < R.min;
  // while the cards of your move are on their way the buttons stay as they are: dimmed and lit again they would blink at every press
  if (ph === 'player' && !still) {
    $('hit').disabled = $('std').disabled = busy;
    $('dbl').disabled = busy || !E.canDouble(st, S.credit);
    $('spl').disabled = busy || !E.canSplit(st, S.credit);
    const h = st.hands[st.active];
    $('dbl').title = E.canDouble(st) && S.credit < h.bet ? `Needs ${fmt(h.bet)} credit` : '';
    $('spl').title = E.canSplit(st) && S.credit < h.bet ? `Needs ${fmt(h.bet)} credit` : '';
  }
  if (ph === 'insurance') {
    const c = E.insuranceCost(st);
    $('insYes').innerHTML = `Yes \u00b7 ${fmt(c)}<small>Y</small>`;
    $('insYes').disabled = busy || S.credit < c;
    $('insNo').disabled = busy;
    // with Blackjack, insurance is "even money": it fixes the result at +bet whatever the dealer holds
    $('insAsk').textContent = S.credit < c ? `Insurance costs ${fmt(c)}: not enough credit`
      : E.isBlackjack(st.hands[0].cards) ? `Even money: insurance locks in +${fmt(st.bet)}. Without it: +${fmt(st.bet * 1.5)}, or a push if the dealer has Blackjack`
      : `Insurance costs ${fmt(c)} and pays 2 to 1 if the dealer has Blackjack`;
  }
  say($('vCredit'), fmt(S.credit - pendingPay));
  say($('vBet'), fmt(st ? st.staked : S.stake));
  const res = $('vRes');
  const hideRes = (st && st.phase !== 'done') || revealing || S.lastNet == null;
  say(res, hideRes ? '\u2014' : sfmt(S.lastNet));
  res.className = hideRes ? '' : S.lastNet > 0.004 ? 'pos' : S.lastNet < -0.004 ? 'neg' : '';
  updateSpot();
  renderMoon();
  if (now) fitNumbers();
}
function renderMoon() {
  const st = S.round, m = S.moon || { n: 0 }, done = st && st.phase === 'done' && st.credited;
  // while a result is still being dealt out, show the meter as it was; a full moon stays lit until the next deal
  const n = revealing ? st.moonBefore : done && st.moonFull ? 5 : m.n;
  const box = $('moon'), was = +box.dataset.n || 0;
  box.dataset.n = n;
  box.classList.toggle('full', !revealing && !!(done && st.moonFull));
  [...box.querySelectorAll('.ph')].forEach((p, i) => { p.classList.toggle('on', i < n); p.classList.toggle('pop', i < n && i >= was && !RM.matches); });
  if (m.n === R.moonPhases - 1) coinsAhead();
  const pays = R.moonPays;
  let text;
  if (!revealing && done && st.moonFull) text = `Full moon! ${sfmt(st.moonBonus)}`;
  else if (n > 0 && m.min != null && !revealing) text = `${n} of 5 in a row \u00b7 full moon pays ${fmt(m.min * pays)}`;
  else text = `Win 5 rounds in a row: full moon pays ${pays}\u00d7`;
  box.setAttribute('aria-label', `Moon meter, ${n} of 5. ${text}`);
}
function renderMute() {
  const b = $('muteBtn');
  b.innerHTML = S.mute
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 9h4l5-4v14l-5-4h-4z" fill="currentColor" stroke="none"/><path id="muteX" stroke-width="2.8" d="M15.5 8.5l6.5 7m0-7l-6.5 7"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" stroke="none"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
  b.setAttribute('aria-label', S.mute ? 'Sound off' : 'Sound on');
  b.title = (S.mute ? 'Sound off' : 'Sound on') + ' (M)';
  b.setAttribute('aria-pressed', String(!S.mute));
  $('sndSwitch').setAttribute('aria-checked', String(!S.mute));
}

// ---------- actions ----------
let waiting = false;   // a win screen is about to open: no bet and no deal in that one frame
const inRound = () => S.round && (S.round.phase !== 'done' || waiting);
// after the next frame is on the screen
function soon(f) { if (fast) return f(); waiting = true; requestAnimationFrame(() => setTimeout(() => { waiting = false; f(); }, 0)); }
function clearTable(draw = true) {   // draw = false: new cards follow at once, so the empty table is not worked out
  if (!S.round || S.round.phase !== 'done') return;
  sweep(); S.shoe = S.round.shoe; S.round = null;
  if (draw) return void renderTable(false);
  $('dCards').replaceChildren(); $('hands').replaceChildren(); $('ins').hidden = true;
}
// the first card that moves makes the browser prepare its 3D drawing. That happens while the table rests, right after the start, with a card and a stack of chips nobody can see, so that the deal runs smoothly from its first frame
let warm = false;
function warmUp(ms) {
  if (warm || calm()) return;
  warm = true;
  setTimeout(() => {
    if (jobs.length) return;   // it moves already
    const s = slotEl('AS', 0), r = $('shoe').getBoundingClientRect();
    s.style.cssText = `--w:80px;left:${r.left}px;top:${r.top}px;opacity:.004`; s.removeAttribute('aria-label'); FLY.append(s);
    s.firstChild.animate([{ transform: 'rotateY(180deg)' }, { transform: 'none' }], 120);
    const p = stackOf(136); p.style.cssText += `--cs:26px;left:${r.left}px;top:${r.top}px;opacity:.004`; FLY.append(p);   // one chip of each common colour
    p.animate([{ transform: 'scale(.6)' }, { transform: 'none' }], 120);
    s.animate([{ transform: 'scale(.6)' }, { transform: 'none' }], 120).onfinish = () => { s.remove(); p.remove(); };
  }, ms);
}
function addChip(v) {
  if (busy || inRound()) return;
  if (S.stake + v > maxBet() + 1e-9) return;
  skip(); clearTable();
  S.stake = r2(S.stake + v); play('chip', .7);
  save(); chipsIn(v); renderUI(); message();
}
function clearBet() { if (busy || inRound() || !S.stake) return; skip(); chipsBack(); S.stake = 0; save(); renderUI(); message(); }
function rebetOrDouble() {
  if (busy || inRound()) return;
  const max = maxBet(), add = S.stake || S.lastBet;
  if (!add || S.stake + add > max + 1e-9) return;
  skip(); clearTable();
  S.stake = r2(S.stake + add); play('chip', .7);
  save(); chipsIn(add); renderUI(); message();
}
function deal() {
  if (busy || inRound()) return;
  skip();
  played = $('tray').querySelector('.deck'); played = played.hidden || calm() ? null : [played.cloneNode(), played.getBoundingClientRect(), $('tray').style.getPropertyValue('--n')];
  onSpot = calm() ? [] : [...$('hands').querySelectorAll('.ring .pile')].map(p => [p, spot(p)]);
  if (S.stake < R.min && S.lastBet && S.lastBet <= maxBet() + 1e-9) { clearTable(false); S.stake = S.lastBet; }
  const bet = S.stake;
  if (bet < R.min || bet > maxBet() + 1e-9) return;
  clearTable(false);
  S.credit = r2(S.credit - bet); S.lastBet = bet; S.stake = 0;
  S.round = E.deal(S.shoe, bet, rng);
  after('deal');
}
function insure(take) {
  const st = S.round;
  if (busy || !st || st.phase !== 'insurance') return;
  const c = E.insuranceCost(st);
  skip();
  if (take) { if (S.credit < c) return; S.credit = r2(S.credit - c); }
  E.insurance(st, take);
  after('ins');
}
function act(a) {
  const st = S.round;
  if (busy || !st || st.phase !== 'player') return;
  skip();
  const h = st.hands[st.active];
  if (a === 'double') { if (!E.canDouble(st, S.credit)) return; S.credit = r2(S.credit - h.bet); E.doubleDown(st); }
  else if (a === 'split') { if (!E.canSplit(st, S.credit)) return; S.credit = r2(S.credit - h.bet); E.split(st); }
  else E[a](st);
  after(a);
}
// pay a finished round once: its hands and insurance, then the moon meter. Returns what was paid.
function creditRound(st) {
  st.moonBefore = S.moon && S.moon.n > 0 ? S.moon.n : 0;
  const m = E.moonStep(S.moon, st);
  S.moon = m.meter; st.moonBonus = m.bonus; st.moonFull = m.full;
  seen = visit;
  const how = st.net > 0.004 ? 'won' : st.net < -0.004 ? 'lost' : 'push';
  visit = { ...visit, rounds: visit.rounds + 1, [how]: visit[how] + 1, moons: visit.moons + (m.full ? 1 : 0), net: r2(visit.net + st.net + m.bonus) };
  const pay = r2(st.paid + m.bonus);
  S.credit = r2(S.credit + pay); st.credited = true; S.lastNet = r2(st.net + m.bonus);
  return pay;
}
function after(kind) {
  const st = S.round;
  S.shoe = st.shoe;
  let shuffled = false;
  if (st.reshuffled) { st.reshuffled = false; shuffled = true; }
  if (st.phase === 'done' && !st.credited) { pendingPay = creditRound(st); revealing = true; }
  save();
  busy = true;
  renderUI(false);
  if (st.phase === 'done') for (const h of document.querySelectorAll('.hand.active')) h.classList.remove('active');   // your turn is over: the dealer plays
  if (kind === 'deal') setMsg(shuffled ? 'New shoe shuffled. Good luck!' : 'Good luck!', 'gold', false);
  if (shuffled) { play('shuffle'); reshuffle(); }
  const t = renderTable(true, shuffled && !calm() ? 130 : 0);
  later(t, () => {
    busy = false;
    const done = revealing; revealing = false;
    refreshInfo(true);
    // your credit goes up when the chips get there; it is saved already. A full moon covers the table, so nothing travels under it
    const arrived = () => { if (!pendingPay) return; pendingPay = 0; renderUI(); if ($('menu').open) { renderCreditMenu(); renderNow(); } };
    if (done) { if (st.moonFull) pendingPay = 0; payOut(st, arrived); if (st.moonFull) while (jobs.length) skip(); }
    else if (kind === 'ins' && st.insurance) { calm() ? insLabel(st) : later(250, () => insLabel(st)); collect($('ins'), 250); }   // no dealer Blackjack: insurance is settled now, before you play
    renderUI(); message();
    if ($('menu').open) { renderCreditMenu(); renderNow(); }   // it was opened while the cards were still moving
    if (done) {
      if (st.moonFull) soon(() => fullMoon({ title: 'Full moon!', line: '5 rounds in a row', amount: st.moonBonus, rc: '#ffe39a', coins: 60, ms: 1600,
        grad: 'linear-gradient(#ffffff,#fff3c4 45%,#ffd24a 80%,#b07a10)', shadow: 'drop-shadow(0 4px 0 #4a3204) drop-shadow(0 0 26px #ffe39aaa)',
        art: MOON_ART, sub: ['bonus added to your credit', `this round ${sfmt(st.net + st.moonBonus)} in all`], sound: () => play('bj', .9) }));
      else if (st.hands.some(h => h.result === 'blackjack')) play('bj', .8);
      else if (st.net > 0.004) { play('win', .28); }
    }
  });
}
// the full moon waits for an open Menu to close: it would start behind it, unseen
function fullMoon(o) {
  if (!$('menu').open) return celebrate(o);
  const st = S.round;
  $('menu').addEventListener('close', () => { if (S.round === st) celebrate(o); }, { once: true });   // not after a credit reset: the bonus is gone with it
}
// back to 5,000 free credits; never while a hand is in play, because its stake is already out of the credit
function doReset() {
  if (busy || inRound()) return false;
  skip();
  const before = S.credit;
  S.credit = START; S.stake = 0; S.lastNet = null; S.moon = { n: 0, min: null }; clearTable();
  save(); renderUI();
  setMsg(`Credit reset: ${fmt(before)} \u2192 ${fmt(START)}` + (saveFailed ? ' (not saved on this device)' : ''), 'gold');
  return true;
}
// a tap anywhere finishes what still moves. While cards are being dealt that is all it does; at any other time it also does what it was for
let eaten = false;
addEventListener('pointerdown', e => {
  eaten = busy;
  if (jobs.length && !e.target.closest('#menu,#cel,.top')) skip(); else eaten = false;
  if (!eaten) look({ left: e.clientX, top: e.clientY });
}, true);
addEventListener('click', e => { if (eaten && e.isTrusted) { e.stopPropagation(); e.preventDefault(); } eaten = false; }, true);
function resetCredit() { if (S.credit < R.min && !S.stake) doReset(); }   // the out-of-credit button
function renderCreditMenu(confirming = false) {
  const playing = inRound();
  $('credReset').hidden = confirming; $('credConfirm').hidden = !confirming;
  $('credReset').disabled = playing || busy;
  $('credNote').textContent = playing
    ? `Finish the hand first: ${fmt(S.round.staked)} is on the table.`
    : `You have ${fmt(S.credit - pendingPay)}. Credits are free; resetting sets them to ${fmt(START)} and clears the moon meter.`;
  $('credAsk').textContent = `Set your credit from ${fmt(S.credit)} to ${fmt(START)}?` + (S.stake ? ` Your bet of ${fmt(S.stake)} is cleared too.` : '');
}

// ---------- the Menu ----------
const tile = (v, name, cls = '') => `<div><b class="${cls}" style="--n:${String(v).length}">${v}</b><small>${name}</small></div>`;
const many = (n, one, more = one + 's') => n === 1 ? one : more;
const tone = x => x > 0.004 ? 'pos' : x < -0.004 ? 'neg' : '';
// the game as the table shows it: a result still being dealt out isn't given away here
function renderNow() {
  const st = S.round, done = st && st.phase === 'done' && !revealing, v = revealing ? seen : visit;
  const m = revealing ? st.moonBefore : done && st.moonFull ? R.moonPhases : S.moon ? S.moon.n : 0;
  $('nowWhat').textContent = revealing ? 'The dealer is playing' : !st ? 'Waiting for your bet' : done ? 'Round over' : st.phase === 'insurance' ? 'Insurance?'
    : st.hands.length > 1 ? `Your turn: hand ${st.active + 1} of ${st.hands.length}` : 'Your turn';
  const res = (!st || done) && S.lastNet != null ? S.lastNet : null;
  $('now').innerHTML = tile(fmt(S.credit - pendingPay), 'Credit') + tile(fmt(st ? st.staked : S.stake), st && !done ? 'On the table' : 'Bet')
    + tile(res == null ? '\u2014' : sfmt(res), 'Last result', res == null ? '' : tone(res)) + tile(`${m} of ${R.moonPhases}`, 'Moons lit');
  [...$('nowMoons').children].forEach((x, i) => x.classList.toggle('on', i < m));
  const left = R.moonPhases - m;
  $('nowMoon').textContent = m >= R.moonPhases ? 'Full moon! The meter starts again with your next round.'
    : m > 0 && !revealing && S.moon.min ? `${left} more ${many(left, 'win')} in a row for a full moon: up to ${fmt(S.moon.min * R.moonPays)}, less if you bet smaller.`
    : m > 0 ? `${left} more ${many(left, 'win')} in a row for a full moon.` : `${left} wins in a row make a full moon and pay a bonus.`;
  $('visit').innerHTML = tile(v.rounds, many(v.rounds, 'Round')) + tile(v.won, 'Won') + tile(v.lost, 'Lost') + tile(v.push, many(v.push, 'Push', 'Pushes')) + tile(v.moons, many(v.moons, 'Full moon'))
    + tile(sfmt(v.net), 'Result', tone(v.net));
}
const mtabs = [...document.querySelectorAll('.mtab')];
// the two cards of the Look tab exist only while it shows
const sample = on => $('sample').firstElementChild.replaceChildren(...on ? [slotEl('AS', 0), slotEl('', 1)] : []);
function showTab(id, focus) {
  sample(id === 'look');
  for (const b of mtabs) { const on = b.dataset.tab === id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; $('tab-' + b.dataset.tab).hidden = !on; if (on && focus) b.focus(); }
  document.querySelector('#menu .sheet').scrollTop = 0;
}
mtabs.forEach((b, i) => {
  b.onclick = () => showTab(b.dataset.tab);
  b.onkeydown = e => {
    const k = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: mtabs.length - 1 }[e.key];
    if (k == null) return;
    e.preventDefault(); showTab(mtabs[(k + mtabs.length) % mtabs.length].dataset.tab, true);
  };
});
$('getApp').hidden = !!window.Capacitor;   // the Android app doesn't offer itself

// ---------- wiring ----------
chips.forEach(b => b.addEventListener('click', () => addChip(+b.dataset.v)));
$('clear').onclick = clearBet;
$('rebet').onclick = rebetOrDouble;
$('deal').onclick = deal;
$('hit').onclick = () => act('hit');
$('std').onclick = () => act('stand');
$('dbl').onclick = () => act('double');
$('spl').onclick = () => act('split');
$('insYes').onclick = () => insure(true);
$('insNo').onclick = () => insure(false);
$('reset').onclick = resetCredit;
const THEMES = ['midnight', 'emerald', 'ruby', 'graphite'], BACKS = ['lattice', 'stripes', 'dots', 'moon'];
// the colour of the card backs, chosen apart from the table theme
const CARDS = ['purple', 'green', 'blue', 'red', 'grey'], CARD_OF = { emerald: 'green', midnight: 'blue', ruby: 'red', graphite: 'grey' };
// what moves in the game rests while something covers all of it: a win screen, or the Menu on an upright phone.
// Not at once: pausing in the same frame as the win screen opens made that frame longer
let restT = 0;
function cover() {
  clearTimeout(restT);
  if ($('cel') && !$('cel').hidden || $('menu').open && FULL.matches) restT = setTimeout(() => $('app').classList.add('rest'), 350);
  else $('app').classList.remove('rest');
}
// the phone's back gesture on the website goes one step back in the game: what is open owns one history entry, so back closes it
// and the page stays. The Android app asks for each step itself (app/native.js)
const backHere = () => !!(history.state && history.state.over);
function backStep() {
  if (window.Capacitor || backStep.leaving) return;
  const open = $('menu').open || !!$('cel') && !$('cel').hidden;
  if (open && !backHere()) history.pushState({ over: 1 }, '');
  else if (!open && backHere()) { backStep.leaving = true; history.back(); }   // closed another way, or left over from before a reload
}
addEventListener('popstate', () => {
  if (backStep.leaving || backHere()) { backStep.leaving = false; backStep(); return; }
  if ($('menu').open) { if (!askClosed()) $('menu').close(); } else if ($('cel') && !$('cel').hidden) $('cel').shut();
  backStep();
});
// the reset question is a step of its own: back and Escape close it first, then the Menu
function askClosed() {
  if (!$('credYes').getClientRects().length) return false;
  renderCreditMenu(); $('credReset').focus(); return true;
}
// the phone's status bar: the colour at the top of the page, darker while the Menu dims the page, black while a celebration covers it,
// so the two meet without a seam
function statusBar(c) {
  cover(); backStep();
  if (!c && $('cel') && !$('cel').hidden) c = '#000000';   // the Menu's close event can arrive after a celebration has opened
  if (!c) {
    const v = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim(), menu = $('menu').open;
    c = v(menu && FULL.matches ? '--rail' : '--glow');   // a Menu that fills the screen: its own colour is at the top
    if (menu && !FULL.matches) c = '#' + [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) / 3).toString(16).padStart(2, '0')).join('');   // under dialog::backdrop's #000a a third is left
  }
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', c);
}
function applyTheme() {
  if (!THEMES.includes(S.theme)) S.theme = 'midnight';
  document.documentElement.dataset.theme = S.theme;
  document.querySelectorAll('.theme[data-theme]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.theme === S.theme)));
  if (!BACKS.includes(S.back)) S.back = 'lattice';
  document.documentElement.dataset.back = S.back;
  if (!CARDS.includes(S.card)) S.card = CARD_OF[S.theme] || 'blue';   // before there was a choice the cards took the table's colour
  document.documentElement.dataset.card = S.card;
  document.querySelectorAll('.cardopt').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.card === S.card)));
  document.querySelectorAll('.backopt').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.back === S.back)));
  statusBar();
}
function setTheme(t) { if (!THEMES.includes(t)) return; S.theme = t; save(); applyTheme(); }
function setBack(p) { if (!BACKS.includes(p)) return; S.back = p; save(); applyTheme(); }
// iPhone Safari ignores user-scalable=no, so a pinch is stopped here
for (const g of ['gesturestart', 'gesturechange']) document.addEventListener(g, e => e.preventDefault(), { passive: false });
const toggleMute = () => { S.mute = !S.mute; save(); renderMute(); };
$('muteBtn').onclick = toggleMute;
$('sndSwitch').onclick = () => toggleMute();
$('menuBtn').onclick = () => { renderCreditMenu(); renderNow(); showTab('play'); $('menu').showModal(); mtabs[0].focus(); statusBar(); };   // the tab, not the scrolling sheet the browser would pick
$('menu').addEventListener('cancel', e => { if (e.target === $('menu') && askClosed()) e.preventDefault(); });
$('menu').addEventListener('close', () => { sample(false); statusBar(); });
FULL.addEventListener('change', () => statusBar());   // turned over while the Menu is open
$('credReset').onclick = () => { if (!inRound()) { renderCreditMenu(true); $('credYes').focus(); } };
$('credNo').onclick = () => renderCreditMenu();
$('credYes').onclick = () => { if (doReset()) $('menu').close(); else renderCreditMenu(); };
$('menuClose').onclick = () => $('menu').close();
$('menu').addEventListener('click', e => { if (e.target === $('menu')) $('menu').close(); });
document.querySelectorAll('.theme[data-theme]').forEach(b => b.addEventListener('click', () => setTheme(b.dataset.theme)));
document.querySelectorAll('.backopt').forEach(b => b.addEventListener('click', () => setBack(b.dataset.back)));
document.querySelectorAll('.cardopt').forEach(b => b.addEventListener('click', () => { if (!CARDS.includes(b.dataset.card)) return; S.card = b.dataset.card; save(); applyTheme(); }));
// a mouse click shouldn't leave focus on a button, so Space keeps meaning "deal"
document.addEventListener('pointerup', e => { const b = e.target.closest('button'); if (b && e.pointerType !== '') setTimeout(() => b.blur(), 0); });
addEventListener('keydown', e => {
  if ($('menu').open || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  const onButton = e.target.closest && e.target.closest('button');
  if (e.repeat && 'hsdpynm enter'.includes(k)) return e.preventDefault();   // one press, one move: a key held down doesn't draw card after card
  if (busy && ('hsdpyn '.includes(k) || k === 'enter' && !onButton)) { e.preventDefault(); return skip(); }
  if ((k === ' ' || k === 'enter')) { if (onButton) return; e.preventDefault(); return deal(); }
  const map = { h: () => act('hit'), s: () => act('stand'), d: () => act('double'), p: () => act('split'), y: () => insure(true), n: () => insure(false), m: toggleMute };
  if (map[k]) { e.preventDefault(); map[k](); }
});
addEventListener('resize', () => layout());
RM.addEventListener?.('change', () => layout());

applyTheme(); renderMute();
renderTable(false); refreshInfo(true); renderUI(); message(); warmUp(500);
document.fonts?.ready.then(layout);

// ---------- celebration: a full-screen moment for something big, in the style of the slot's big wins ----------
// celebrate({ title, line, amount, text, sub, art, rc, grad, shadow, coins, sound, quiet }) shows it; a tap closes it once the amount has landed.
// amount (a number) counts up as +x.xx with the clink of chips; or text is shown as it is. Static with reduced motion.
const cel = document.createElement('div');
cel.id = 'cel'; cel.hidden = true;
cel.setAttribute('role', 'dialog'); cel.setAttribute('aria-modal', 'true'); cel.setAttribute('aria-labelledby', 'celTitle'); cel.setAttribute('aria-describedby', 'celLine celAmt celSub');
cel.innerHTML = '<div class="rays" aria-hidden="true"></div><canvas aria-hidden="true"></canvas><div class="box"><div class="art" aria-hidden="true"></div><h2 id="celTitle"></h2><p id="celLine"></p><p id="celAmt"></p><p id="celSub"></p><p class="hint">Tap to continue</p></div>';
document.body.append(cel);
function celebrate(o) {
  const q = s => cel.querySelector(s), amt = q('#celAmt');
  cel.style.setProperty('--rc', o.rc);
  if (o.grad) cel.style.setProperty('--grad', o.grad); else cel.style.removeProperty('--grad');
  if (o.shadow) cel.style.setProperty('--tsh', o.shadow); else cel.style.removeProperty('--tsh');
  q('.art').innerHTML = o.art || '';
  q('#celTitle').textContent = o.title; q('#celLine').textContent = o.line || '';
  q('#celSub').replaceChildren(...(o.sub || []).map(t => Object.assign(document.createElement('span'), { textContent: t })));
  const final = o.amount != null ? '+' + fmt(o.amount) : o.text || '';
  cel.dataset.quiet = o.quiet ? '1' : '';
  cel.hidden = false; statusBar('#000000'); cel.classList.remove('in', 'pulse'); void cel.offsetWidth; if (!CEL_FAST()) cel.classList.add('in');   // tests see it settled
  // the title and the amount keep to one line (smaller if they must); the small lines may wrap, but balanced, so no word is left alone
  fit(q('#celTitle'), 0, 16); amt.textContent = final; fit(amt, 0, 16);
  celNoLone(q('#celLine')); q('#celSub').querySelectorAll('span').forEach(celNoLone);
  const calm = CEL_FAST() || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cv = q('canvas'), ctx = cv.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1);
  const W = cv.width = innerWidth * dpr, H = cv.height = innerHeight * dpr;
  const N = !o.coins || CEL_FAST() ? 0 : calm ? 12 : o.coins;
  const coins = Array.from({ length: N }, () => ({ x: Math.random() * W, y: calm ? Math.random() * H : -Math.random() * H * 1.2, vx: (Math.random() - .5) * 2 * dpr, vy: (2 + Math.random() * 4) * dpr, r: (8 + Math.random() * 8) * dpr, a: Math.random() * 6.28, va: .05 + Math.random() * .15 }));
  for (const c of coins) Object.assign(c, coinPic(c.r, dpr));
  let alive = true;
  let prevT = 0;
  const draw = now => {
    if (!alive) return;
    // moved by time: the same speed on a 60, 90 or 120 Hz screen, the one it has at 60 (a long stall counts as at most 3 frames)
    const dt = prevT && now ? Math.min(3, (now - prevT) / (1000 / 60)) : 1; prevT = now || 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
    for (const c of coins) {
      if (!calm) { c.vy += .12 * dpr * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.a += c.va * dt; if (c.y - c.r > H) { c.y = -c.r * 2; c.vy = (2 + Math.random() * 3) * dpr; c.x = Math.random() * W; } }
      ctx.setTransform(Math.abs(Math.cos(c.a)) * .9 + .1, 0, 0, 1, c.x, c.y); ctx.drawImage(c.sp, -c.h, -c.h, 2 * c.h, 2 * c.h);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (!calm) requestAnimationFrame(draw);
  };
  if (N) draw(); else ctx.clearRect(0, 0, W, H);
  let counting = o.amount > 0 && !calm, pos = 0, rate = 1 / (o.ms || 1800), last = 0, lastChip = 0, shownAt = 0;
  const landed = () => { counting = false; amt.textContent = final; shownAt = performance.now(); cel.classList.remove('pulse'); void cel.offsetWidth; cel.classList.add('pulse'); };
  const step = now => {
    if (!counting || !alive) return;
    pos = Math.min(1, pos + Math.max(0, now - last) * rate); last = now;
    amt.textContent = '+' + fmt(o.amount * (1 - Math.pow(1 - pos, 3)));
    if (now - lastChip > 200) { CEL_TICK(); lastChip = now; }
    if (pos < 1) requestAnimationFrame(step); else landed();
  };
  if (counting) { amt.textContent = '+' + fmt(0); setTimeout(() => { last = performance.now(); requestAnimationFrame(step); }, 450); }
  else landed();
  if (o.sound && !CEL_FAST()) setTimeout(o.sound, 120);
  return new Promise(done => {
    const tap = () => {
      if (counting) { rate = Math.max(rate, (1 - pos) / 600); return; }
      if (!CEL_FAST() && performance.now() - shownAt < 700) return;   // the result stays up a moment before a tap can close it
      cel.shut();
    };
    cel.shut = () => { alive = false; cel.hidden = true; statusBar(); cel.onclick = null; removeEventListener('keydown', key, true); done(); };
    const key = e => { if (e.key === 'Enter' || e.key === 'Escape' || e.key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); tap(); } };
    cel.onclick = tap; addEventListener('keydown', key, true);
  });
}
// a coin of the rain is drawn once for its size (to half a pixel), at twice the size, into a small canvas; a frame only copies those
const COINS = new Map();
function coinPic(r, dpr) {
  r = Math.round(r * 2) / 2;
  const key = r + '|' + dpr, had = COINS.get(key);
  if (had) return had;
  const SS = 2, sp = document.createElement('canvas'), x = sp.getContext('2d');
  sp.width = sp.height = Math.ceil(2 * (r + 2 * dpr) * SS);
  const h = sp.width / SS / 2, o = { sp, h };
  x.setTransform(SS, 0, 0, SS, h * SS, h * SS);
  const g = x.createRadialGradient(-r * .3, -r * .3, r * .1, 0, 0, r); g.addColorStop(0, '#fff6b8'); g.addColorStop(.5, '#ffc21a'); g.addColorStop(1, '#a85a00');
  x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, 6.283); x.fill(); x.strokeStyle = '#7a3f00'; x.lineWidth = 1.5 * dpr; x.stroke();
  x.beginPath(); x.arc(0, 0, r * .62, 0, 6.283); x.strokeStyle = '#ffe58a'; x.lineWidth = 1.2 * dpr; x.stroke();
  COINS.set(key, o);
  return o;
}
// four moons lit: the next win may be the full moon, so its coins are drawn now, one per idle moment
function coinsAhead() {
  if (coinsAhead.done) return;
  coinsAhead.done = true;
  const dpr = Math.min(2, devicePixelRatio || 1), idle = window.requestIdleCallback || setTimeout; let r = 8 * dpr;
  const go = () => { coinPic(r, dpr); r += .5; if (r <= 16 * dpr) idle(go); };
  idle(go);
}
// the words of an element, counted per line they sit on
function celRows(x) {
  const out = new Map(), tw = document.createTreeWalker(x, NodeFilter.SHOW_TEXT), rg = document.createRange();
  for (let n; (n = tw.nextNode());) for (const m of n.data.matchAll(/\S+/g)) {
    rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
    const top = Math.round(rg.getClientRects()[0]?.top / 4); out.set(top, (out.get(top) || 0) + 1);
  }
  return [...out.values()];
}
// a small line may wrap, but no word is left on a line alone: if one would be, the line gets a little smaller
function celNoLone(x) {
  x.style.fontSize = '';
  let fs = parseFloat(getComputedStyle(x).fontSize), k = 0;
  const bad = () => { const r = celRows(x), w = r.reduce((a, b) => a + b, 0); return w > 1 && r.some(n => n < 2); };
  while (bad() && fs > 9 && k++ < 40) { fs -= .5; x.style.fontSize = fs + 'px'; }
}
const CEL_FAST = () => fast, CEL_TICK = () => play('chip', .35);
const MOON_ART = '<svg viewBox="0 0 64 64"><defs><radialGradient id="cmG" cx="40%" cy="38%" r="65%"><stop offset="0" stop-color="#fffdf2"/><stop offset=".6" stop-color="#fff0bd"/><stop offset="1" stop-color="#e2b955"/></radialGradient></defs><circle cx="32" cy="32" r="24" fill="url(#cmG)"/><circle cx="24" cy="26" r="4.5" fill="#e8cf8a" opacity=".7"/><circle cx="38" cy="39" r="6" fill="#e8cf8a" opacity=".6"/><circle cx="40" cy="22" r="2.6" fill="#e8cf8a" opacity=".7"/><circle cx="26" cy="42" r="2.2" fill="#e8cf8a" opacity=".6"/><path d="M6 10l1.2 2.6 2.6 1.2-2.6 1.2L6 17.6l-1.2-2.6-2.6-1.2 2.6-1.2zM57 46l1 2 2 1-2 1-1 2-1-2-2-1 2-1z" fill="#fff3c4"/></svg>';
if (TEST) window.__bj = {
  celebrate, sounds: BUF,
  get S() { return S; }, get busy() { return busy; }, E, save, renderUI,
  set fast(v) { fast = v; },
  // put these cards next in the shoe (deal order: player, dealer up, player, dealer hole, then hits)
  stack(codes) {
    if (!inRound() && E.needsShuffle(S.shoe)) S.shoe = E.newShoe(rng);
    const sh = inRound() ? S.round.shoe : S.shoe;
    sh.cards.splice(sh.pos, codes.length, ...codes);
    save();
  }
};
try { if ('serviceWorker' in navigator && !TEST && !window.Capacitor &&   // the Android app has every file inside already
    (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) navigator.serviceWorker.register('sw.js').catch(() => {}); } catch {}
})();

showVersion(document.getElementById('ver'));
