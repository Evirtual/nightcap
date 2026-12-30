// Every screen of the game at one window size, and what is wrong with it. Used by tests/ui.html.
// layoutFaults(W) looks at what is on screen now and returns a list of faults: all of them, not just the first.
const SIZES = [
  [280, 653], [320, 568], [344, 882], [355, 640], [360, 560], [360, 800], [393, 852], [412, 883], [430, 932], [480, 1040],   // phones upright
  [568, 320], [640, 360], [844, 390], [932, 430],                                                                          // phones on their side
  [600, 960], [717, 512], [768, 1024], [841, 701], [1024, 768], [1024, 1366], [1366, 1024],                                // tablets, open folding phones
  [1024, 600], [1280, 800], [1366, 657], [1920, 1080], [2560, 1440], [3440, 1440]];                                        // laptops, monitors
function layoutFaults(W) {
  const D = W.document, all = s => [...D.querySelectorAll(s)], bad = [], vw = W.innerWidth, vh = W.innerHeight;
  const say = (c, m) => { if (!c) bad.push(m); };
  const R = el => el.getBoundingClientRect(), text = el => { const g = D.createRange(); g.selectNodeContents(el); return g.getBoundingClientRect(); };
  const inn = (a, b, p = .75) => a.left >= b.left - p && a.right <= b.right + p && a.top >= b.top - p && a.bottom <= b.bottom + p;
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > .75 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > .75;
  const n = r => `${r.left.toFixed(0)},${r.top.toFixed(0)} to ${r.right.toFixed(0)},${r.bottom.toFixed(0)}`;
  const view = { left: 0, top: 0, right: vw, bottom: vh }, root = D.documentElement, mid = r => (r.left + r.right) / 2;
  const seen = el => el && el.getClientRects().length && W.getComputedStyle(el).visibility !== 'hidden';
  const pairs = (list, what) => { for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) say(!hit(list[i][1], list[j][1]), `${list[i][0]} overlaps ${list[j][0]}${what || ''} (${n(list[i][1])} / ${n(list[j][1])})`); };
  say(root.scrollWidth <= vw && root.scrollHeight <= vh, 'the page scrolls');
  const cel = D.getElementById('cel'), dlg = D.querySelector('dialog[open]');
  if (cel && !cel.hidden) {
    const parts = ['.art', '#celTitle', '#celLine', '#celAmt', '#celSub', '.hint'].map(s => [s, cel.querySelector(s)]).filter(([, e]) => seen(e)).map(([s, e]) => [s, R(e).width > text(e).width && s !== '.art' ? text(e) : R(e)]);
    for (const [s, r] of parts) { say(inn(r, view), `celebration: ${s} leaves the screen (${n(r)})`); say(Math.abs(mid(r) - vw / 2) <= 2.5, `celebration: ${s} is off centre`); }
    return bad;
  }
  if (dlg) {
    const s = dlg.querySelector('.sheet'), r = R(dlg);
    say(inn(r, view), `menu leaves the screen (${n(r)})`);
    say(s.scrollWidth <= s.clientWidth + 1, 'menu scrolls sideways');
    say(Math.abs(mid(r) - vw / 2) <= 1.5, 'menu is off centre');
    for (const b of all('dialog[open] button')) if (seen(b)) {
      const q = R(b); say(q.left >= r.left && q.right <= r.right, `menu: ${b.textContent.trim()} sticks out`);
      say(q.width >= 40 && q.height >= 40, `menu: ${b.textContent.trim()} is small (${q.width.toFixed(0)}x${q.height.toFixed(0)})`);
      say(text(b).width <= q.width - 2, `menu: "${b.textContent.trim()}" does not fit its button`);
    }
    return bad;
  }
  const el = s => D.querySelector(s), table = R(el('#table'));
  pairs(['.top', '#table', '#controls', '#panel'].map(s => { const r = R(el(s)); say(inn(r, view), `${s} leaves the screen (${n(r)})`); return [s, r]; }));
  const face = R(el('#dav')); say(inn(face, view), 'the dealer leaves the screen'); say(!hit(face, text(el('.brand>span'))), 'the dealer covers the title');
  // everything on the felt
  const felt = [['the moons', R(el('.phases'))], ['the printed rules', R(el('#arc'))], ['the message', R(el('#msg'))]];
  if (el('#dCards').children.length) all('#dCards .slot').forEach((c, i) => { say(inn(R(c), table), `dealer card ${i + 1} leaves the table`); say(!hit(R(c), face), `the dealer's face covers card ${i + 1}`); });
  felt.push(['the dealer cards', R(el('#dCards'))], ['your side', R(el('#hands'))]);
  for (const [s, r] of felt) say(r.top >= table.top - 1 && r.bottom <= table.bottom + 1 && (s === 'the message' || inn(r, table, 1)), `${s} outside the table (${n(r)} in ${n(table)})`);
  pairs(felt);
  const hands = all('.hand'); pairs(hands.map((h, i) => ['hand ' + (i + 1), R(h)]));
  hands.forEach((h, i) => { for (const c of h.querySelectorAll('.slot')) if (!inn(R(c), R(h), 1)) { bad.push(`a card sticks out of hand ${i + 1}`); break; } });
  for (const b of all('.badge.show')) say(inn(R(b), view), `badge "${b.textContent}" leaves the screen`);
  pairs(all('.badge.show').map(b => [`badge "${b.textContent}"`, R(b)]));
  const ring = el('.ring'); if (ring) { for (const c of ring.querySelectorAll('.chip')) if (!inn(R(c), R(ring), 1)) { bad.push('a chip sticks out of the bet spot'); break; } say(!hit(R(ring), R(el('.amt'))), 'the bet chips cover the amount'); }
  // cards you can read
  for (const c of all('.slot')) { const w = c.offsetWidth; if (w < (hands.length > 2 && c.closest('.hand') ? 34 : 44)) { bad.push(`cards only ${w}px wide`); break; } }
  // text that fits, at a size you can read; a phone set to smaller text gets smaller text
  const less = Math.min(1, parseFloat(W.getComputedStyle(root).getPropertyValue('--ts')) || 1);
  for (const e of all('#panel b,.hbet,#panel small')) { say(e.scrollWidth <= e.clientWidth + 1, `"${e.textContent}" is cut off`); say(parseFloat(W.getComputedStyle(e).fontSize) >= 9 * less - .01, `"${e.textContent}" is tiny`); }
  const m = el('#msg span'), ms = parseFloat(W.getComputedStyle(m).fontSize);
  say(R(m).width <= R(el('#msg')).width, `message "${m.textContent}" is cut off`); say(ms >= 11 * less - .01, `message "${m.textContent}" is tiny (${ms}px)`);
  // buttons
  const btns = all('.top button,.ctl:not(.off) button').filter(seen);
  for (const b of btns) { const r = R(b), chip = b.classList.contains('chip'), min = 40, t = b.querySelector('.lbl') || b, name = b.id || 'chip ' + b.textContent;
    say(inn(r, view), `button ${name} leaves the screen`);
    say(r.width >= (chip ? 34 : min) - .5 && r.height >= (chip ? 34 : min) - .5, `button ${name} is small (${r.width.toFixed(0)}x${r.height.toFixed(0)})`);
    if (b.textContent.trim()) { const q = text(t); say(q.left >= r.left - .5 && q.right <= r.right + .5 && q.top >= r.top - 1 && q.bottom <= r.bottom + 3, `text of button ${name} does not fit`); } }
  pairs(btns.map(b => ['button ' + (b.id || b.textContent), R(b)]));
  for (const a of all('.ctl:not(.off) .ask')) say(inn(text(a), R(el('#controls')), 1), `"${a.textContent.slice(0, 30)}\u2026" does not fit`);
  // the middle line
  const ax = mid(table), off = (s, r, c = ax) => say(Math.abs(mid(r) - c) <= 2, `${s} is ${(mid(r) - c).toFixed(1)}px off centre`);
  off('the dealer', face); off('the printed rules', R(el('#arc'))); off('the moons', R(el('.phases'))); off('the dealer cards', R(el('#dCards')));
  off('the title', text(el('.brand>span')), mid(R(el('.top'))));
  if (hands.length) say(Math.abs((R(hands[0]).left + R(hands.at(-1)).right) / 2 - ax) <= 2, 'your hands are off centre'); else if (ring) off('the bet spot', R(ring));
  // the whole game sits in the middle of the window
  const parts = ['.top', '#table', '#controls', '#panel'].map(s => R(el(s))), l = Math.min(...parts.map(r => r.left)), r2 = Math.max(...parts.map(r => r.right));
  say(Math.abs(l - (vw - r2)) <= 2, `the game is not in the middle of the screen (${l.toFixed(0)} left, ${(vw - r2).toFixed(0)} right)`);
  return bad;
}
