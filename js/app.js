(() => {
const E = Engine, R = E.RULES;
const KEY = 'nightcap21', START = 5000;
const TEST = new URLSearchParams(location.search).has('test');
const RM = matchMedia('(prefers-reduced-motion: reduce)');
const $ = id => document.getElementById(id);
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
  // a card is dealt once: drop the animation when it ends so nothing can replay it
  s.addEventListener('animationend', () => s.classList.remove('in', 'sl'));
  s.style.setProperty('--i', i);
  s.innerHTML = '<div class="card"><div class="face"></div><div class="back"></div></div>';
  if (code) paint(s, code); else { s.classList.add('down'); s.dataset.code = ''; s.setAttribute('aria-label', 'face-down card'); }
  return s;
}
function handEl(id) {
  const h = document.createElement('div');
  h.className = 'hand'; h.dataset.id = id;
  h.innerHTML = '<div class="cards"></div><div class="hinfo"><b class="tot"></b><span class="hbet"></span></div><div class="badge"></div>';
  return h;
}
function spotEl() {
  const s = document.createElement('div');
  s.className = 'spot';
  s.innerHTML = '<div class="ring"><span>BET</span></div><b class="amt"></b>';
  return s;
}
function updateSpot() {
  const sp = $('hands').querySelector('.spot');
  if (!sp) return;
  const ring = sp.querySelector('.ring'), v = S.stake;
  // the bet as real chips: the fewest that make it, chips of one value in one stack, the stacks side by side,
  // the value printed on each stack's top chip like the chips you pick from
  const piles = []; let rest = Math.round(v * 100);
  for (const c of [1000, 500, 100, 25, 5, 1]) { const k = Math.floor(rest / (c * 100)); if (k) { piles.push([c, k]); rest -= k * c * 100; } }
  if (rest > 0) piles.push([0, 1]);   // cents left over: a plain white chip without a number
  const key = piles.map(p => p.join('x')).join(',');
  if (ring.dataset.key === key) return void (sp.querySelector('.amt').textContent = v ? fmt(v) : '');
  ring.dataset.key = key;
  const n = piles.length;
  ring.innerHTML = n ? `<div class="row" style="--k:${n <= 4 ? .56 : .46}">` + piles.map(([c, k]) => {
    const shown = Math.min(k, 6);   // a taller stack shows six chips and its count
    return `<span class="pile" style="--h:${shown}" aria-label="${k} \u00d7 ${c || 'change'}">` + Array.from({ length: shown }, (_, i) =>
      `<span class="chip c${c || 1}" style="--j:${i}">${i === shown - 1 && c ? (c === 1000 ? '1K' : c) : ''}</span>`).join('')
      + (k > 6 ? `<b class="pk">\u00d7${k}</b>` : '') + '</span>';
  }).join('') + '</div>' : '<span>BET</span>';
  sp.querySelector('.amt').textContent = v ? fmt(v) : '';
}

// card size: one number from the screen, so phone and desktop both fill without scrolling
const FULL = matchMedia('(max-width:600px) and (orientation:portrait)');   // an upright phone: the Menu fills the screen (css/fit.css)
const SIDE = matchMedia('(orientation:landscape) and (max-height:720px)');   // table on the right, buttons on the left (css/fit.css)
function layout() {
  const app = $('app'), root = document.documentElement, side = SIDE.matches, cs = getComputedStyle(app);
  const ts = $('textsize').getBoundingClientRect().height / 100 || 1;   // the phone's text size (css/app.css says what it is for)
  root.style.setProperty('--ts', ts); root.style.setProperty('--tb', Math.max(1, ts));
  // the height between the phone's bars (all of it when there are none): the short-screen rules in the css go by that
  const gap = parseFloat(getComputedStyle(root).getPropertyValue('--safe-gap')) || 0, zoom = app.getBoundingClientRect().width / app.offsetWidth || 1;
  const free = innerHeight - (parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) - 2 * gap) * zoom;
  for (const h of [540, 620, 700]) root.classList.toggle('h' + h, free <= h + .5);
  const W = side ? $('table').clientWidth : app.clientWidth - 20, H = app.clientHeight;
  const big = innerWidth >= 900 && innerHeight >= 700;   // desktop: a wider table and bigger cards
  let cw = Math.round(Math.max(40, Math.min(W * 0.22, H * (side ? 0.2 : big ? 0.108 : free <= 700.5 ? 0.095 : 0.1), 130)));
  document.documentElement.style.setProperty('--cw', cw + 'px');
  // still taller than the screen (the dealer's face takes room): smaller cards, until it fits
  // (on its side the screen itself never overflows: there your cards would run over the table's lower edge)
  // upright, the last box is measured against the room above the phone's bar: a screen that is a little too tall runs into the padding
  // there, under the bar, and scrollHeight doesn't count that
  const T = $('table'), box0 = side ? T : app, last = $(side ? 'player' : 'panel');
  const over = () => { const r = box0.getBoundingClientRect(), z = r.width / box0.offsetWidth || 1; return (last.getBoundingClientRect().bottom - r.bottom) / z + parseFloat(getComputedStyle(box0).paddingBottom); };
  for (let k = 0, o; k < 12 && (o = over()) > 0.5 && cw > 40; k++) {
    cw = Math.max(40, Math.floor(cw - o / 2.6 - 1));
    document.documentElement.style.setProperty('--cw', cw + 'px');
  }
  const D = $('dCards'), k = D.children.length;
  D.style.setProperty('--k', Math.max(k, 1));
  D.style.setProperty('--step', (k > 1 ? Math.min(cw * 0.62, (W - 20 - cw) / (k - 1)) : 0) + 'px');
  const box = $('hands'), hs = [...box.querySelectorAll('.hand')], n = hs.length;
  box.classList.toggle('multi', n > 1);
  const pcw = n >= 3 ? Math.round(cw * 0.78) : cw;
  box.style.setProperty('--pcw', pcw + 'px');
  const avail = n ? (box.clientWidth - 8 * (n - 1)) / n - 4 : 0;
  for (const h of hs) {
    const C = h.querySelector('.cards'), kk = C.children.length;
    const step = kk > 1 ? Math.max(4, Math.min(pcw * (n > 1 ? 0.36 : 0.5), (avail - pcw) / (kk - 1))) : 0;
    C.style.setProperty('--k', Math.max(kk, 1));
    C.style.setProperty('--step', step + 'px');
  }
  fitAll();
}
function setFly(s) {
  const r = s.getBoundingClientRect();
  s.style.setProperty('--fx', (innerWidth * 0.8 - r.left) + 'px');
  s.style.setProperty('--fy', (-r.top - r.height * 1.2) + 'px');
}
const liveCodes = C => [...C.children].filter(s => s.dataset.live && s.dataset.code).map(s => s.dataset.code);
// '7/17' while a choice is open; once the round is over a hand just counts as its best total
function setTot(b, codes, settled) {
  if (!codes.length) { b.textContent = ''; b.className = 'tot'; return; }
  b.textContent = settled ? String(E.total(codes).total) : E.label(codes);
  b.className = 'tot' + (E.total(codes).total > 21 ? ' bust' : '');
}
const RES = { blackjack: 'Blackjack', win: 'Win', push: 'Push', lose: 'Lose', bust: 'Bust' };
function refreshInfo(final) {
  const st = S.round, settled = !!(final && st && st.phase === 'done');
  setTot($('dTot'), liveCodes($('dCards')), settled);
  [...$('hands').querySelectorAll('.hand')].forEach((he, i) => {
    const h = st && st.hands[i];
    setTot(he.querySelector('.tot'), liveCodes(he.querySelector('.cards')), settled);
    if (!final || !h) return;
    he.classList.toggle('active', st.phase === 'player' && st.active === i);
    const b = he.querySelector('.badge');
    if (st.phase === 'done' && h.result) {
      const multi = st.hands.length > 1;
      const net = sfmt(h.payout - h.bet);
      b.innerHTML = multi ? `${RES[h.result]} <small>${net}</small>` : `${RES[h.result]} ${net}`;
      b.className = 'badge show ' + h.result;
    } else b.className = 'badge';
  });
}

// Bring the table in line with S.round. With anim, new cards are dealt one after another;
// returns how long that takes in ms.
// ---------- the dealer's face ----------
// the poker robots' face, drawn bigger; its mood follows the round: watching, drawing, winning, paying out
const DFACE = `<svg viewBox="0 0 44 38">
  <line class="f ant" x1="22" y1="4.5" x2="22" y2="1.6" style="stroke-width:1.6"/><circle class="fill ant" cx="22" cy="1.6" r="1.7"/>
  <rect class="body" x="1" y="4.5" width="42" height="33" rx="8" fill="#241c30" stroke="#00000080"/>
  <rect class="scr" x="5" y="8" width="34" height="21" rx="5"/><rect class="glow" x="5" y="8" width="34" height="21" rx="5"/>
  <path class="bow" d="M16.5 31.2l5.5 2.3 5.5-2.3v4.6l-5.5-2.3-5.5 2.3z"/>
  <g class="m m-idle"><g class="eyes"><circle class="fill" cx="15" cy="16.5" r="2.5"/><circle class="fill" cx="29" cy="16.5" r="2.5"/></g><path class="f" d="M17 23.2Q22 26 27 23.2"/></g>
  <g class="m m-think"><g class="look"><circle class="fill" cx="15" cy="16" r="2.3"/><circle class="fill" cx="29" cy="16" r="2.3"/></g><path class="f" d="M18 24H26"/></g>
  <g class="m m-happy"><path class="f" d="M12.3 17.5Q15 13.8 17.7 17.5M26.3 17.5Q29 13.8 31.7 17.5"/><path class="f fill" d="M15.5 21.5Q22 29 28.5 21.5Z"/></g>
  <g class="m m-sad"><path class="f" d="M12.5 15.2L17.5 17.4M31.5 15.2L26.5 17.4"/><path class="f" d="M17 26Q22 22 27 26"/></g>
  <g class="m m-meh"><path class="f" d="M12.5 17H17.5M26.5 17H31.5"/><path class="f" d="M18.5 24.5H25.5"/></g>
  <g class="m m-shock"><circle class="f" cx="15" cy="16.3" r="3.1"/><circle class="f" cx="29" cy="16.3" r="3.1"/><ellipse class="f" cx="22" cy="24.4" rx="2.2" ry="2.6"/></g>
  <g class="m m-bold"><path class="f" d="M12 13.6L17.6 15.2M32 13.6L26.4 15.2"/><g class="eyes"><rect class="fill" x="12.6" y="16.3" width="5" height="2.6" rx="1.2"/><rect class="fill" x="26.4" y="16.3" width="5" height="2.6" rx="1.2"/></g><path class="f" d="M17.5 23.5Q22 26.5 26.5 23"/></g>
</svg>`;
function dealerMood() {
  const st = S.round;
  if (!st) return 'idle';
  if (st.phase === 'insurance' || st.phase === 'player') return 'idle';
  if (st.phase === 'dealer' || (revealing && st.phase === 'done')) return 'think';
  if (st.dealerBlackjack) return 'bold';
  if (st.hands.some(h => E.isBlackjack(h.cards)) && st.net > 0) return 'shock';
  return st.net > 0.004 ? 'sad' : st.net < -0.004 ? 'happy' : 'meh';
}
// the blink: .276 s of every 4.6 s (css), started from here so that no animation runs in the svg between blinks
setInterval(() => { const d = $('dav'); if (!d || document.hidden || $('app').matches('.rest')) return; d.classList.add('blink'); setTimeout(() => d.classList.remove('blink'), 300); }, 4600);
function renderDealer() {
  const d = $('dav'); if (!d) return;
  if (!d.firstChild) d.innerHTML = DFACE;
  const m = dealerMood();
  if (d.dataset.mood !== m) d.dataset.mood = m;
}
function renderTable(anim) {
  renderDealer();
  const st = S.round, sp = anim && !RM.matches && !fast;
  const D = $('dCards'), H = $('hands');
  if (!st) {
    D.replaceChildren();
    if (!H.querySelector('.spot')) H.replaceChildren(spotEl());
    updateSpot(); refreshInfo(true); layout();
    return 0;
  }
  H.querySelector('.spot')?.remove();
  const initial = D.children.length === 0;
  const holeDown = st.phase !== 'done';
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

  const pNew = [];
  const byId = new Map([...H.querySelectorAll('.hand')].map(h => [h.dataset.id, h]));
  const keep = new Set();
  st.hands.forEach((h, hi) => {
    let he = byId.get(String(h.id));
    const fresh = !he;
    if (fresh) he = handEl(h.id);
    // move a hand only when it is out of place: re-inserting a node replays its cards' deal animation
    if (H.children[hi] !== he) H.insertBefore(he, H.children[hi] || null);
    keep.add(he);
    const C = he.querySelector('.cards');
    h.cards.forEach((c, i) => {
      const s = C.children[i];
      if (s && s.dataset.code === c) return;
      const ns = slotEl(c, i);
      if (s) s.replaceWith(ns); else C.append(ns);
      pNew.push({ s: ns, slide: fresh && h.fromSplit && i === 0 && !initial });
    });
    while (C.children.length > h.cards.length) C.lastChild.remove();
    he.querySelector('.hbet').textContent = fmt(h.bet);
  });
  byId.forEach(he => { if (!keep.has(he)) he.remove(); });
  layout();

  let order;
  if (initial && pNew.length >= 2 && dNew.length >= 2) order = [pNew[0], { s: dNew[0] }, pNew[1], { s: dNew[1] }, ...pNew.slice(2), ...dNew.slice(2).map(s => ({ s }))];
  else order = [...pNew, ...dNew.map(s => ({ s }))];
  // hole card turns over before the dealer draws
  if (flip) { const at = order.findIndex(o => o.s && D.contains(o.s) && [...D.children].indexOf(o.s) >= 2); order.splice(at < 0 ? order.length : at, 0, { flip }); }

  let t = 0;
  for (const o of order) {
    if (o.flip) {
      const { s, code } = o.flip;
      const go = () => { paint(s, code); s.classList.remove('down'); s.dataset.live = 1; refreshInfo(false); if (sp) play('card2', .7); };
      if (sp) { t += 120; setTimeout(go, t); t += 480; } else go();
      continue;
    }
    const s = o.s;
    if (sp) {
      s.style.setProperty('--d', t + 'ms');
      setFly(s);
      s.classList.add(o.slide ? 'sl' : 'in');
      setTimeout(() => { s.dataset.live = 1; refreshInfo(false); cardSound(); }, t + 180);
      t += 300;
    } else s.dataset.live = 1;
  }
  // a card kept from before is already live
  for (const s of [...D.children, ...H.querySelectorAll('.slot')]) if (!order.some(o => o.s === s || (o.flip && o.flip.s === s))) s.dataset.live = 1;
  refreshInfo(false);
  return sp ? t + 220 : 0;
}

// ---------- text ----------
function setMsg(text, tone = '') {
  const m = $('msg');
  m.className = tone;
  m.firstElementChild.textContent = text;
  fit(m.firstElementChild, m, 16);
}
function fit(inner, box, base) {
  inner.style.fontSize = base ? base + 'px' : '';
  let fs = parseFloat(getComputedStyle(inner).fontSize), n = 0;
  const room = box.clientWidth - (parseFloat(getComputedStyle(box).paddingLeft) || 0) * 2;
  while (inner.scrollWidth > room + .5 && fs > 8 && n++ < 60) { fs -= .5; inner.style.fontSize = fs + 'px'; }
}
function fitAll() {
  for (const id of ['vCredit', 'vBet', 'vRes']) { const b = $(id); fitVal(b); }
  for (const b of document.querySelectorAll('#hands.multi .hbet')) fitVal(b);
  // a split hand's badge is never wider than its hand
  for (const b of document.querySelectorAll('#hands.multi .badge.show')) {
    b.style.fontSize = '';
    let fs = parseFloat(getComputedStyle(b).fontSize);
    while (b.offsetWidth > b.parentElement.offsetWidth + 2 && fs > 8) { fs -= .5; b.style.fontSize = fs + 'px'; }
  }
  for (const b of document.querySelectorAll('#hands:not(.multi) .hbet')) b.style.fontSize = '';
  const m = $('msg'); fit(m.firstElementChild, m, 16);
}
function fitVal(b) {
  b.style.fontSize = '';
  let fs = parseFloat(getComputedStyle(b).fontSize), n = 0;
  while (b.scrollWidth > b.clientWidth + .5 && fs > 8 && n++ < 60) { fs -= .5; b.style.fontSize = fs + 'px'; }
}
function message() {
  renderDealer();
  const st = S.round;
  if (note) { const n = note; note = ''; return setMsg(n, 'gold'); }
  if (saveFailed) return setMsg('Can\u2019t save on this device: a reload will lose progress', 'lose');
  if (!st) {
    if (S.credit < R.min && !S.stake) return setMsg('Out of credit', 'lose');
    return setMsg(S.stake ? `Bet ${fmt(S.stake)}: press DEAL` : 'Place your bet');
  }
  if (st.phase === 'insurance') return setMsg(E.isBlackjack(st.hands[0].cards) ? 'Blackjack! Dealer shows an Ace. Even money?' : 'Dealer shows an Ace. Insurance?', 'gold');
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
      win: d > 21 ? `Dealer busts with ${d}. You win` : `You win, ${p} to ${d}`,
      push: st.dealerBlackjack ? 'Both have Blackjack: push' : `Push, ${p} to ${d}`,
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
function show(id, on) { const e = $(id), was = !e.classList.contains('off'); e.classList.toggle('off', !on); e.inert = !on; if (on && !was) wake(e); }
function wake(box) { for (const b of box.querySelectorAll('.act')) if (b.querySelector('.ic')) { b.classList.remove('wake', 'tap'); void b.offsetWidth; b.classList.add('wake'); } }
document.addEventListener('pointerdown', ev => { const b = ev.target.closest && ev.target.closest('#playCtl .act'); if (b && !b.disabled) { b.classList.remove('wake', 'tap'); void b.offsetWidth; b.classList.add('tap'); } });
function renderUI() {
  const st = S.round, ph = st && st.phase !== 'done' ? st.phase : 'bet';
  const broke = ph === 'bet' && !S.stake && S.credit < R.min;
  show('betCtl', ph === 'bet' && !broke); show('playCtl', ph === 'player'); show('insCtl', ph === 'insurance'); show('brokeCtl', broke);
  if (broke) $('brokeAsk').textContent = `Credit ${fmt(S.credit)} is below the ${fmt(R.min)} minimum bet. Credits are free.`;
  const max = maxBet();
  chips.forEach(b => { b.disabled = busy || S.stake + +b.dataset.v > max + 1e-9; });
  $('clear').disabled = busy || !S.stake;
  const rb = $('rebet');
  if (S.stake > 0) { rb.textContent = '\u00d72'; rb.dataset.mode = 'x2'; rb.disabled = busy || S.stake * 2 > max + 1e-9; rb.title = 'Double the bet'; }
  else { rb.textContent = 'Rebet'; rb.dataset.mode = 'rebet'; rb.disabled = busy || !S.lastBet || S.lastBet > max + 1e-9; rb.title = S.lastBet ? `Bet ${fmt(S.lastBet)} again` : 'No bet to repeat yet'; }
  $('deal').disabled = busy || S.stake < R.min;
  if (ph === 'player') {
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
  $('vCredit').textContent = fmt(S.credit - pendingPay);
  $('vBet').textContent = fmt(st ? st.staked : S.stake);
  const res = $('vRes');
  const hideRes = (st && st.phase !== 'done') || revealing || S.lastNet == null;
  res.textContent = hideRes ? '\u2014' : sfmt(S.lastNet);
  res.className = hideRes ? '' : S.lastNet > 0.004 ? 'pos' : S.lastNet < -0.004 ? 'neg' : '';
  updateSpot();
  renderMoon();
  renderMute();
  fitAll();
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
  $('moonTxt').textContent = text;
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
function clearTable() { if (S.round && S.round.phase === 'done') { S.shoe = S.round.shoe; S.round = null; renderTable(false); } }
function addChip(v) {
  if (busy || inRound()) return;
  if (S.stake + v > maxBet() + 1e-9) return;
  clearTable();
  S.stake = r2(S.stake + v); play('chip', .7);
  save(); renderUI(); message();
}
function clearBet() { if (busy || inRound() || !S.stake) return; S.stake = 0; save(); renderUI(); message(); }
function rebetOrDouble() {
  if (busy || inRound()) return;
  const max = maxBet();
  if (S.stake > 0) { if (S.stake * 2 > max + 1e-9) return; S.stake = r2(S.stake * 2); }
  else { if (!S.lastBet || S.lastBet > max + 1e-9) return; clearTable(); S.stake = S.lastBet; }
  play('chip', .7); save(); renderUI(); message();
}
function deal() {
  if (busy || inRound()) return;
  if (S.stake < R.min && S.lastBet && S.lastBet <= maxBet() + 1e-9) { clearTable(); S.stake = S.lastBet; }
  const bet = S.stake;
  if (bet < R.min || bet > maxBet() + 1e-9) return;
  S.round = null;
  $('dCards').replaceChildren(); $('hands').replaceChildren();
  S.credit = r2(S.credit - bet); S.lastBet = bet; S.stake = 0;
  S.round = E.deal(S.shoe, bet, rng);
  after('deal');
}
function insure(take) {
  const st = S.round;
  if (busy || !st || st.phase !== 'insurance') return;
  const c = E.insuranceCost(st);
  if (take) { if (S.credit < c) return; S.credit = r2(S.credit - c); }
  E.insurance(st, take);
  after('ins');
}
function act(a) {
  const st = S.round;
  if (busy || !st || st.phase !== 'player') return;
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
  renderUI();
  if (kind === 'deal') setMsg(shuffled ? 'New shoe shuffled. Good luck!' : 'Good luck!', 'gold');
  if (shuffled) play('shuffle');
  const t = renderTable(true);
  setTimeout(() => {
    busy = false; pendingPay = 0;
    const done = revealing; revealing = false;
    refreshInfo(true); renderUI(); message();
    if ($('menu').open) { renderCreditMenu(); renderNow(); }   // it was opened while the cards were still moving
    if (done) {
      if (st.moonFull) soon(() => fullMoon({ title: 'Full moon!', line: '5 rounds in a row', amount: st.moonBonus, rc: '#ffe39a', coins: 60, ms: 1600,
        grad: 'linear-gradient(#ffffff,#fff3c4 45%,#ffd24a 80%,#b07a10)', shadow: 'drop-shadow(0 4px 0 #4a3204) drop-shadow(0 0 26px #ffe39aaa)',
        art: MOON_ART, sub: ['bonus added to your credit', `this round ${sfmt(st.net + st.moonBonus)} in all`], sound: () => play('bj', .9) }));
      else if (st.hands.some(h => h.result === 'blackjack')) play('bj', .8);
      else if (st.net > 0.004) { play('win', .28); setTimeout(() => play('chip', .35), 200); }   // chips land with the last note
    }
  }, t);
}
// the full moon waits for an open Menu to close: it would start behind it, unseen
function fullMoon(o) {
  if (!$('menu').open) return celebrate(o);
  $('menu').addEventListener('close', () => celebrate(o), { once: true });
}
// back to 5,000 free credits; never while a hand is in play, because its stake is already out of the credit
function doReset() {
  if (busy || inRound()) return false;
  const before = S.credit;
  S.credit = START; S.stake = 0; S.lastNet = null; S.moon = { n: 0, min: null }; clearTable();
  save(); renderUI();
  setMsg(`Credit reset: ${fmt(before)} \u2192 ${fmt(START)}` + (saveFailed ? ' (not saved on this device)' : ''), 'gold');
  return true;
}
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
const CARDS = ['purple', 'green', 'blue', 'red', 'grey'], CARD_OF = { velvet: 'purple', emerald: 'green', midnight: 'blue', ruby: 'red', graphite: 'grey' };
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
$('menuBtn').onclick = () => { renderCreditMenu(); renderNow(); showTab('play'); $('menu').showModal(); statusBar(); };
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
  if ((k === ' ' || k === 'enter')) { if (onButton) return; e.preventDefault(); return deal(); }
  const map = { h: () => act('hit'), s: () => act('stand'), d: () => act('double'), p: () => act('split'), y: () => insure(true), n: () => insure(false), m: toggleMute };
  if (map[k]) { e.preventDefault(); map[k](); }
});
addEventListener('resize', () => layout());
RM.addEventListener?.('change', () => layout());

applyTheme();
renderTable(false); refreshInfo(true); renderUI(); message();
document.fonts?.ready.then(() => { layout(); fitAll(); });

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
  celFit(q('#celTitle')); amt.textContent = final; celFit(amt);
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
    pos = Math.min(1, pos + (now - last) * rate); last = now;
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
// the title keeps to one line: smaller if it must
function celFit(t, min = 16) {
  t.style.fontSize = '';
  let fs = parseFloat(getComputedStyle(t).fontSize), k = 0;
  while (t.scrollWidth > t.clientWidth + .5 && fs > min && k++ < 80) { fs -= .5; t.style.fontSize = fs + 'px'; }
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
