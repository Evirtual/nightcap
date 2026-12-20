// Engine tests. Run with:  npm test
// The engine lives inside index.html (<script id="engine">); the test pulls it out of the page,
// so what is tested is exactly what players get.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const m = html.match(/<script id="engine">([\s\S]*?)<\/script>/);
if (!m) throw new Error('engine script not found in index.html');
const E = new Function(m[1] + ';return Engine')();

const rng = seed => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
// a fresh shoe whose next cards are `codes` (deal order: player, dealer up, player, dealer hole, then draws)
function stacked(codes) {
  const sh = E.newShoe(rng(7));
  sh.cards.splice(0, codes.length, ...codes);
  return sh;
}
const deal = (codes, bet = 10) => E.deal(stacked(codes), bet);
const tot = cards => E.total(cards).total;

test('shoe: 6 decks, 312 cards, 24 of each rank, cut card at 75%', () => {
  const sh = E.newShoe(rng(1));
  assert.equal(sh.cards.length, 312);
  assert.equal(sh.cut, 234);
  const count = {};
  for (const c of sh.cards) count[c] = (count[c] || 0) + 1;
  assert.equal(Object.keys(count).length, 52);
  for (const k in count) assert.equal(count[k], 6);
  assert.equal(E.needsShuffle(sh), false);
  assert.equal(E.needsShuffle({ ...sh, pos: 234 }), true);
  assert.equal(E.needsShuffle(null), true);
});

test('deal reshuffles at the cut card and not before', () => {
  const sh = E.newShoe(rng(2));
  sh.pos = 233;
  const a = E.deal(sh, 10, rng(3));
  assert.equal(a.reshuffled, false);
  assert.equal(a.shoe, sh);
  sh.pos = 234;
  const b = E.deal(sh, 10, rng(3));
  assert.equal(b.reshuffled, true);
  assert.notEqual(b.shoe, sh);
  assert.ok(b.shoe.pos >= 4 && b.shoe.pos < 10);
});

test('hand values: hard, soft, aces', () => {
  const cases = [
    [['2S', '3H'], 5, false, '5'],
    [['AS', '6H'], 17, true, '7/17'],
    [['AS', '6H', '9D'], 16, false, '16'],
    [['AS', 'AH'], 12, true, '2/12'],
    [['AS', 'AH', 'AD', 'AC'], 14, true, '4/14'],
    [['AS', 'KH'], 21, true, '21'],
    [['AS', '5H', '5D'], 21, true, '21'],
    [['KS', 'QH', '2D'], 22, false, '22'],
    [['TS', 'JH'], 20, false, '20'],
    [['AS', 'AH', '9D'], 21, true, '21'],
    [['AS', 'AH', 'TD'], 12, false, '12'],
  ];
  for (const [cards, total, soft, label] of cases) {
    const t = E.total(cards);
    assert.equal(t.total, total, cards.join());
    assert.equal(t.soft, soft, cards.join() + ' soft');
    assert.equal(E.label(cards), label, cards.join() + ' label');
  }
  assert.equal(E.isBlackjack(['AS', 'QD']), true);
  assert.equal(E.isBlackjack(['AS', '5H', '5D']), false);
});

test('natural pays 3:2 straight away when the dealer shows 2-9', () => {
  const st = deal(['AS', '9H', 'KD', '7C'], 10);
  assert.equal(st.phase, 'done');
  assert.equal(st.hands[0].result, 'blackjack');
  assert.equal(st.paid, 25);
  assert.equal(st.net, 15);
  // odd bet: 3:2 keeps the cents
  const odd = deal(['AS', '9H', 'KD', '7C'], 5);
  assert.equal(odd.net, 7.5);
});

test('dealer peeks with a 10 up: dealer blackjack ends the hand, player loses only the bet', () => {
  const st = deal(['9S', 'KH', '9D', 'AC'], 10);
  assert.equal(st.peeked, true);
  assert.equal(st.phase, 'done');
  assert.equal(st.dealerBlackjack, true);
  assert.equal(st.hands[0].result, 'lose');
  assert.equal(st.net, -10);
});

test('dealer peek with no blackjack: play goes on', () => {
  const st = deal(['9S', 'KH', '9D', '8C']);
  assert.equal(st.peeked, true);
  assert.equal(st.phase, 'player');
});

test('player and dealer both blackjack: push', () => {
  const st = deal(['AS', 'KH', 'QD', 'AC']);
  assert.equal(st.phase, 'done');
  assert.equal(st.hands[0].result, 'push');
  assert.equal(st.net, 0);
});

test('Ace up: insurance offered, taken, dealer has blackjack: pays 2:1, net 0', () => {
  const st = deal(['9S', 'AH', '9D', 'KC'], 10);
  assert.equal(st.phase, 'insurance');
  assert.equal(E.insuranceCost(st), 5);
  E.insurance(st, true);
  assert.equal(st.phase, 'done');
  assert.equal(st.staked, 15);
  assert.equal(st.insurancePaid, 15);
  assert.equal(st.hands[0].result, 'lose');
  assert.equal(st.net, 0);
});

test('insurance taken, no dealer blackjack: insurance lost, play goes on', () => {
  const st = deal(['TS', 'AH', 'TD', '6C'], 10);
  E.insurance(st, true);
  assert.equal(st.phase, 'player');
  E.stand(st); // 20 vs soft 17: dealer stands on soft 17
  assert.equal(st.dealer.length, 2);
  assert.equal(st.hands[0].result, 'win');
  assert.equal(st.insurancePaid, 0);
  assert.equal(st.net, 10 - 5);
});

test('insurance declined, dealer blackjack: lose the bet only', () => {
  const st = deal(['TS', 'AH', 'TD', 'KC'], 10);
  E.insurance(st, false);
  assert.equal(st.phase, 'done');
  assert.equal(st.net, -10);
});

test('player blackjack vs Ace up, insurance declined, no dealer blackjack: 3:2', () => {
  const st = deal(['AS', 'AH', 'KD', '6C'], 10);
  assert.equal(st.phase, 'insurance');
  E.insurance(st, false);
  assert.equal(st.hands[0].result, 'blackjack');
  assert.equal(st.net, 15);
});

test('dealer stands on soft 17 and hits soft 16', () => {
  const a = deal(['TS', 'AH', '8D', '6C']); // dealer A6 = soft 17
  E.insurance(a, false);
  E.stand(a);
  assert.equal(a.dealer.length, 2);
  assert.equal(a.hands[0].result, 'win');

  const sh = stacked(['TS', '5H', '9D', 'AC', '3D']); // dealer 5A = soft 16, draws 3 -> 19
  const b = E.deal(sh, 10);
  E.stand(b);
  assert.deepEqual(b.dealer, ['5H', 'AC', '3D']);
  assert.equal(b.hands[0].result, 'push');
});

test('dealer hits hard 16, stands on hard 17, busts over 21', () => {
  const st = deal(['TS', '6H', '8D', 'TC', '9D']); // dealer 16 draws 9 -> 25
  E.stand(st);
  assert.equal(tot(st.dealer), 25);
  assert.equal(st.hands[0].result, 'win');
  assert.equal(st.net, 10);
});

test('push returns the bet: net 0', () => {
  const st = deal(['TS', '9H', '9D', 'TC']);
  E.stand(st);
  assert.equal(st.hands[0].result, 'push');
  assert.equal(st.paid, 10);
  assert.equal(st.net, 0);
});

test('bust loses at once and the dealer does not draw', () => {
  const st = deal(['TS', '6H', '6D', 'TC', 'KD']);
  E.hit(st);
  assert.equal(st.phase, 'done');
  assert.equal(st.hands[0].result, 'bust');
  assert.equal(st.dealer.length, 2);
  assert.equal(st.net, -10);
});

test('hitting to 21 stands by itself', () => {
  const st = deal(['TS', '6H', '6D', 'TC', '5D', '2S']);
  E.hit(st);
  assert.equal(tot(st.hands[0].cards), 21);
  assert.equal(st.phase, 'done');
  assert.equal(st.hands[0].result, 'win');
});

test('double: one card, bet doubled, paid on the doubled bet', () => {
  const st = deal(['6S', '6H', '5D', 'TC', 'TD', 'KS'], 10);
  assert.equal(E.canDouble(st), true);
  assert.equal(E.canDouble(st, 9.99), false, 'not enough credit');
  E.doubleDown(st);
  assert.equal(st.hands[0].cards.length, 3);
  assert.equal(st.hands[0].bet, 20);
  assert.equal(st.staked, 20);
  assert.equal(st.hands[0].result, 'win');
  assert.equal(st.net, 20);
});

test('no double after the first two cards', () => {
  const st = deal(['2S', '6H', '3D', 'TC', '2D']);
  E.hit(st);
  assert.equal(E.canDouble(st), false);
  assert.throws(() => E.doubleDown(st));
});

test('split: two hands, each paid on its own bet; 10-value cards count as a pair', () => {
  const st = deal(['8S', '9H', '8D', 'TC', '3H', 'TS', 'KD'], 10);
  assert.equal(E.canSplit(st), true);
  E.split(st);
  assert.equal(st.hands.length, 2);
  assert.deepEqual(st.hands[0].cards, ['8S', '3H']);
  assert.deepEqual(st.hands[1].cards, ['8D']);
  assert.equal(st.staked, 20);
  E.hit(st);                 // 8 3 T = 21 -> stands, next hand gets its 2nd card (K)
  assert.equal(st.active, 1);
  assert.deepEqual(st.hands[1].cards, ['8D', 'KD']);
  E.stand(st);               // 18 vs 19
  assert.equal(st.hands[0].result, 'win');
  assert.equal(st.hands[1].result, 'lose');
  assert.equal(st.net, 0);

  const tk = deal(['TS', '9H', 'KD', 'TC']);
  assert.equal(E.canSplit(tk), true);
  const no = deal(['TS', '9H', '9D', 'TC']);
  assert.equal(E.canSplit(no), false);
});

test('double after split', () => {
  const st = deal(['8S', '6H', '8D', 'TC', '3H', 'TS', 'KD'], 10);
  E.split(st);
  assert.equal(E.canDouble(st), true);
  E.doubleDown(st);          // 8 3 T = 21 on 20
  assert.equal(st.hands[0].bet, 20);
  assert.equal(st.active, 1);
  E.stand(st);               // 8 K = 18; dealer 16 hits... next card from the shoe
  assert.equal(st.staked, 30);
  assert.equal(st.phase, 'done');
});

test('split aces: one card each, done, 21 is not blackjack', () => {
  const st = deal(['AS', '9H', 'AD', '8C', 'KH', '5S'], 10);
  E.split(st);
  assert.equal(st.phase, 'done');
  assert.deepEqual(st.hands[0].cards, ['AS', 'KH']);
  assert.deepEqual(st.hands[1].cards, ['AD', '5S']);
  assert.equal(st.hands[0].splitAces && st.hands[1].splitAces, true);
  assert.equal(st.hands[0].result, 'win', 'A+K after split is 21, paid 1:1');
  assert.equal(st.hands[0].payout, 20);
  assert.equal(st.hands[1].result, 'lose'); // 16 vs 17
  assert.equal(st.net, 0);
});

test('no resplit of aces', () => {
  const st = deal(['AS', '9H', 'AD', '7C', 'AH', '2S', '5D']);
  E.split(st);
  assert.equal(st.hands.length, 2);
  assert.equal(st.phase, 'done', 'A,A after split stays as soft 12, no further play');
  assert.deepEqual(st.hands[0].cards, ['AS', 'AH']);
});

test('split up to 4 hands, not more', () => {
  const st = deal(['8S', '9H', '8D', 'TC', '8H', '8C', '2S', '2D', '2H', '2C'], 10);
  E.split(st);               // hand 0: 8S 8H
  assert.equal(E.canSplit(st), true);
  E.split(st);               // hand 0: 8S 8C, hand 1: 8H
  assert.equal(st.hands.length, 3);
  E.split(st);               // hand 0: 8S 2S, 4 hands
  assert.equal(st.hands.length, 4);
  assert.equal(st.staked, 40);
  // keep playing; at 4 hands no further split even with a pair
  while (st.phase === 'player') {
    const h = st.hands[st.active];
    if (h.cards.length === 2 && E.value(h.cards[0]) === E.value(h.cards[1])) assert.equal(E.canSplit(st), false);
    E.stand(st);
  }
  assert.equal(st.hands.length, 4);
  assert.equal(st.phase, 'done');
});

test('all hands bust after a split: dealer does not draw', () => {
  const st = deal(['8S', '6H', '8D', 'TC', '4H', 'KS', '5D', 'KD']);
  E.split(st);               // 8 4
  E.hit(st);                 // 8 4 K = 22
  // hand 2: 8 5 -> hit K = 23
  E.hit(st);
  assert.equal(st.phase, 'done');
  assert.equal(st.dealer.length, 2);
  assert.equal(st.net, -20);
});

test('limits: bet 1 to 10,000', () => {
  assert.throws(() => E.deal(E.newShoe(), 0.5), RangeError);
  assert.throws(() => E.deal(E.newShoe(), 10001), RangeError);
  assert.doesNotThrow(() => E.deal(E.newShoe(), 10000));
  assert.doesNotThrow(() => E.deal(E.newShoe(), 1));
});

test('round object survives JSON (reload resumes)', () => {
  const st = deal(['8S', '9H', '8D', 'TC', '3H', 'TS']);
  E.split(st);
  const copy = JSON.parse(JSON.stringify(st));
  E.hit(copy);
  E.hit(st);
  assert.deepEqual(copy, st);
});

test('actions out of turn throw', () => {
  const st = deal(['9S', 'AH', '9D', 'KC']);
  assert.throws(() => E.hit(st));
  E.insurance(st, false);
  assert.throws(() => E.stand(st));
  assert.throws(() => E.insurance(st, true));
});

test('moon meter: wins light it, a loss clears it, a push leaves it', () => {
  const win = bet => ({ net: 1, bet }), lose = bet => ({ net: -1, bet }), push = bet => ({ net: 0, bet });
  let m = { n: 0, min: null }, r;
  r = E.moonStep(m, win(10)); assert.deepEqual(r.meter, { n: 1, min: 10 }); assert.equal(r.bonus, 0);
  r = E.moonStep(r.meter, push(10)); assert.deepEqual(r.meter, { n: 1, min: 10 }, 'push leaves it');
  r = E.moonStep(r.meter, lose(10)); assert.deepEqual(r.meter, { n: 0, min: null }, 'loss clears it');
  assert.equal(E.moonStep(undefined, win(5)).meter.n, 1, 'no saved meter yet');
});

test('moon meter: the fifth win in a row pays 5x the smallest bet in the streak, then restarts', () => {
  let m = { n: 0, min: null }, r;
  for (const bet of [10, 25, 2, 100]) { r = E.moonStep(m, { net: 1, bet }); m = r.meter; assert.equal(r.bonus, 0); }
  assert.deepEqual(m, { n: 4, min: 2 });
  r = E.moonStep(m, { net: 1, bet: 10000 });   // raising the bet for the last moon gains nothing
  assert.equal(r.full, true);
  assert.equal(r.bonus, 10);
  assert.deepEqual(r.meter, { n: 0, min: null });
  // half-credit base bets keep their cents
  m = { n: 4, min: 2.5 };
  assert.equal(E.moonStep(m, { net: 3, bet: 7 }).bonus, 12.5);
});

// rough basic strategy for 6 decks, S17, DAS (no surrender, never insurance)
function strategy(st) {
  const h = st.hands[st.active], up = E.value(st.dealer[0]) === 1 ? 11 : E.value(st.dealer[0]);
  const t = E.total(h.cards), two = h.cards.length === 2;
  if (two && E.canSplit(st)) {
    const v = E.value(h.cards[0]);
    const sp = { 1: true, 8: true, 9: ![7, 10, 11].includes(up), 7: up <= 7, 6: up <= 6, 4: up === 5 || up === 6, 3: up <= 7, 2: up <= 7 };
    if (sp[v]) return 'split';
  }
  if (t.soft) {
    const s = t.total;
    if (two && ((s === 13 || s === 14) && (up === 5 || up === 6) || (s === 15 || s === 16) && up >= 4 && up <= 6 || s === 17 && up >= 3 && up <= 6 || s === 18 && up >= 3 && up <= 6)) return 'double';
    if (s >= 19) return 'stand';
    if (s === 18) return up >= 9 ? 'hit' : 'stand';
    return 'hit';
  }
  const v = t.total;
  if (two && (v === 11 || v === 10 && up <= 9 || v === 9 && up >= 3 && up <= 6)) return 'double';
  if (v >= 17) return 'stand';
  if (v >= 13) return up <= 6 ? 'stand' : 'hit';
  if (v === 12) return up >= 4 && up <= 6 ? 'stand' : 'hit';
  return 'hit';
}

test('simulation: basic strategy returns a plausible amount (about -0.4% house edge)', () => {
  const r = rng(12345);
  let shoe = null, staked = 0, net = 0, rounds = 0, bj = 0, moon = { n: 0, min: null }, fulls = 0, bonus = 0;
  const N = 200000;
  for (; rounds < N; rounds++) {
    const st = E.deal(shoe, 1, r);
    if (st.phase === 'insurance') E.insurance(st, false);
    while (st.phase === 'player') {
      const a = strategy(st);
      if (a === 'split') E.split(st); else if (a === 'double') E.doubleDown(st); else E[a](st);
    }
    assert.equal(st.phase, 'done');
    shoe = st.shoe;
    net += st.net; staked += 1;
    const mr = E.moonStep(moon, st); moon = mr.meter; if (mr.full) { fulls++; bonus += mr.bonus; }
    if (st.hands.some(h => h.result === 'blackjack')) bj++;
  }
  const ret = net / staked;
  const bjRate = bj / N;
  // exact edge for these rules is about -0.4%; 200k rounds gives a standard error of ~0.26%
  assert.ok(ret > -0.016 && ret < 0.008, `return per unit bet ${(ret * 100).toFixed(2)}%`);
  assert.ok(bjRate > 0.043 && bjRate < 0.051, `blackjack rate ${(bjRate * 100).toFixed(2)}%`);
  const withMoon = (net + bonus) / staked, perK = fulls / N * 1000;
  // a full moon needs 5 winning rounds in a row (pushes don't break it): roughly 1 in 85 rounds
  assert.ok(perK > 9.5 && perK < 14, `full moons per 1000 rounds ${perK.toFixed(2)}`);
  assert.ok(withMoon > 0.03 && withMoon < 0.08, `return with the moon bonus ${(withMoon * 100).toFixed(2)}%`);
  console.log(`# simulated ${N} rounds: return ${(ret * 100).toFixed(2)}% of each bet, blackjacks ${(bjRate * 100).toFixed(2)}%, full moons ${perK.toFixed(2)} per 1000, return with moon bonus ${(withMoon * 100).toFixed(2)}%`);
});
