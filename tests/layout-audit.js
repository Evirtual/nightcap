// Every screen of the game at one window size, and what is wrong with it. Used by tests/ui.html.
// layoutFaults(W) looks at what is on screen now and returns a list of faults: all of them, not just the first.
const SIZES = [
  [280, 653], [320, 568], [344, 882], [355, 640], [360, 560], [360, 800], [393, 852], [412, 883], [430, 932], [480, 1040],   // phones upright
  [568, 320], [640, 360], [844, 390], [932, 430],                                                                          // phones on their side
  [600, 960], [717, 512], [768, 1024], [841, 701], [1024, 768], [1024, 1366], [1366, 1024],                                // tablets, open folding phones
  [1024, 600], [1280, 800], [1366, 657], [1920, 1080], [2560, 1440], [3440, 1440]];                                        // laptops, monitors
// One hand to four, in the game's own px: how far the gold line round each hand (2px, drawn whether it is played or not), and a result, stay from
// the table's own line; the room between cards and frame; its corners; and that hands keep off each other and off the message.
function frameFaults(W) {
  const D = W.document, T = D.getElementById('table'), hands = [...D.querySelectorAll('.hand')], bad = []; if (!hands.length) return bad;
  const R = e => e.getBoundingClientRect(), t = R(T), z = t.width / T.offsetWidth, cs = W.getComputedStyle(T), rim = parseFloat(cs.borderBottomWidth) * z, b = parseFloat(cs.getPropertyValue('--curve')) * z - rim;
  const a = t.width / 2 - rim, mid = (t.left + t.right) / 2, foot = t.bottom - rim - 1.5 * z, over = !D.querySelector('.hand.active'), msg = R(D.getElementById('msg')), say = (c, m) => { if (!c) bad.push('hand ' + m); };
  hands.forEach((h, i) => {
    const r = R(h), who = i + 1 + ' of ' + hands.length + ': ', q = parseFloat(W.getComputedStyle(h).borderTopLeftRadius) * z; let side = 1e9, low = 1e9, fall = 1e9;
    const line = x => foot - b * (1 - Math.sqrt(1 - Math.min(1, Math.abs(x - mid) / a) ** 2)), at = (x, y) => { side = Math.min(side, (a - Math.abs(x - mid)) / z - 1.5); low = Math.min(low, (line(x) - y) / z); };
    for (let k = 0; k <= 8; k++) for (const s of [-1, 1]) { const w = k / 16 * Math.PI; at((s < 0 ? r.left + q : r.right - q) + s * (q + 2 * z) * Math.sin(w), r.bottom - q + (q + 2 * z) * Math.cos(w)); }
    for (const e of h.querySelectorAll('.badge.show,.hbet,.pile,.tot')) { const c = R(e); if (!c.width) continue;
      fall = Math.min(fall, (line(c.left) - c.bottom) / z, (line(c.right) - c.bottom) / z); say(c.left > r.left - .8 * z && c.right < r.right + .8 * z, who + 'its ' + (e.textContent.trim() || 'chips') + ' is wider than its frame'); }
    say(side >= 6.5, who + side.toFixed(1) + 'px from the table\u2019s line at the side'); say(over || low >= 6, who + low.toFixed(1) + 'px from the table\u2019s line below'); say(fall >= 2, who + 'its lower row is ' + fall.toFixed(1) + 'px from the table\u2019s line');
    say((r.top - msg.bottom) / z >= 2.5, who + 'its frame is ' + ((r.top - msg.bottom) / z).toFixed(1) + 'px under the message');
    const C = [...h.querySelectorAll('.slot')].map(e => R(e.querySelector('.face'))); if (!C.length) return;
    const left = Math.min(...C.map(c => c.left - r.left)) / z, right = Math.min(...C.map(c => r.right - c.right)) / z, top = (C[0].top - r.top) / z, card = C[0].width / z;
    say(Math.min(left, right) >= Math.min(top, card * .1) - .6 && top >= Math.min(8, card * (hands.length > 2 ? .1 : .08)) - .6, who + 'room round the cards ' + [left, top, right].map(x => x.toFixed(1)).join(', ')); say(Math.abs(left - right) < 1, who + 'its cards are off its middle');
    say(Math.abs(q / z - card * .09 - top) < 1.6, who + 'its corners (' + (q / z).toFixed(1) + 'px) don\u2019t run round the cards\u2019');
    const stacks = [...h.querySelectorAll('.pile')].filter(e => W.getComputedStyle(e).visibility !== 'hidden').map(R), tot = R(h.querySelector('.tot'));
    stacks.forEach((p, k) => { const gap = (p.left - (k ? stacks[k - 1] : tot).right) / z; say(gap >= 1.7, who + (k ? 'its two stacks are ' : 'chips and total are ') + gap.toFixed(1) + 'px apart'); say(p.width / z >= 12.9, who + 'chips only ' + (p.width / z).toFixed(1) + 'px wide'); });
    say(stacks.length < 2 || Math.abs(stacks[0].width - stacks[1].width) < .5, who + 'two stacks of different sizes');
    const chips = [...h.querySelectorAll('.hinfo .chip')].map(e => R(e).top), foot2 = Math.max(...C.map(c => c.bottom)), air = (Math.min(...chips, R(h.querySelector('.tot')).top) - foot2) / z;
    say(air >= 3, who + 'the chips are ' + air.toFixed(1) + 'px under the cards');
    const am = h.querySelector('.hbet'); if (R(am).width) { const c = W.getComputedStyle(am), q = R(am), base = q.bottom / z - parseFloat(c.paddingBottom), box = q.height / z - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom), below = r.bottom / z - (base - box / 2 + parseFloat(c.fontSize) * .35);   // the figures themselves, not their line
      say(below >= top - 1, who + 'room under the amount ' + below.toFixed(1) + ', above the cards ' + top.toFixed(1)); }
    if (i) say(r.left - R(hands[i - 1]).right >= 3.4 * z, who + 'its frame is too close to the hand beside it');
  });
  return bad;
}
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
  // a very short phone (css/fit.css, h540): the printed rules are hidden there, and cards may be 3px narrower
  const tiny = root.classList.contains('h540') && !R(el('#arc')).width;
  // everything on the felt
  const felt = [['the moons', R(el('.phases'))], ...(tiny ? [] : [['the printed rules', R(el('#arc'))]]), ['the message', R(el('#msg'))]];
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
  for (const c of all('.slot')) { const w = c.offsetWidth, big = parseFloat(W.getComputedStyle(root).getPropertyValue('--ts')) > 1 ? 2 : 0;   // larger text takes a little of the cards on a very short phone
    if (w < (c.closest('.hand') && hands.length > 1 ? hands.length > 2 ? 34 : 38 : hands.length > 1 ? 40 : 44) - big - (tiny ? 3 : 0)) { bad.push(`cards only ${w}px wide`); break; } }
  // text that fits, at a size you can read; a phone set to smaller text gets smaller text
  const less = Math.min(1, parseFloat(W.getComputedStyle(root).getPropertyValue('--ts')) || 1);
  for (const e of all('#panel b,.hbet,#panel small')) { say(e.scrollWidth <= e.clientWidth + 1, `"${e.textContent}" is cut off`); say(parseFloat(W.getComputedStyle(e).fontSize) >= 9 * less - .1, `"${e.textContent}" is tiny`); }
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
  off('the dealer', face); if (!tiny) off('the printed rules', R(el('#arc'))); off('the moons', R(el('.phases'))); off('the dealer cards', R(el('#dCards')));
  off('the title', text(el('.brand>span')), mid(R(el('.top'))));
  if (hands.length) say(Math.abs((R(hands[0]).left + R(hands.at(-1)).right) / 2 - ax) <= 2, 'your hands are off centre'); else if (ring) off('the bet spot', R(ring));
  // the whole game sits in the middle of the window
  const parts = ['.top', '#table', '#controls', '#panel'].map(s => R(el(s))), l = Math.min(...parts.map(r => r.left)), r2 = Math.max(...parts.map(r => r.right));
  say(Math.abs(l - (vw - r2)) <= 2, `the game is not in the middle of the screen (${l.toFixed(0)} left, ${(vw - r2).toFixed(0)} right)`);
  return bad;
}
