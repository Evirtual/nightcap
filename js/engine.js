// Blackjack engine: pure functions over a plain, JSON-safe round object. No DOM.
const Engine = (() => {
  const RANKS = 'A23456789TJQK', SUITS = 'SHDC';
  const RULES = { decks: 6, penetration: 0.75, min: 1, max: 10000, maxHands: 4, blackjackPays: 1.5, insurancePays: 2, moonPhases: 5, moonPays: 5 };
  const r2 = x => Math.round(x * 100) / 100;
  // card = rank + suit, e.g. 'AS', 'TD', 'QH'
  const value = c => c[0] === 'A' ? 1 : 'TJQK'.includes(c[0]) ? 10 : +c[0];

  function newShoe(rng = Math.random) {
    const cards = [];
    for (let d = 0; d < RULES.decks; d++) for (const s of SUITS) for (const r of RANKS) cards.push(r + s);
    for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
    return { cards, pos: 0, cut: Math.round(cards.length * RULES.penetration) };
  }
  const needsShuffle = sh => !sh || !Array.isArray(sh.cards) || sh.cards.length !== RULES.decks * 52 || !(sh.pos < sh.cut);

  function total(cards) {
    let hard = 0, ace = false;
    for (const c of cards) { hard += value(c); if (c[0] === 'A') ace = true; }
    const soft = ace && hard + 10 <= 21;
    return { total: soft ? hard + 10 : hard, soft, hard };
  }
  // '7/17' for a soft total below 21
  function label(cards) { const t = total(cards); return t.soft && t.total < 21 ? `${t.hard}/${t.total}` : String(t.total); }
  const isBlackjack = cards => cards.length === 2 && total(cards).total === 21;
  const natural = (st, h) => !h.fromSplit && st.hands.length === 1 && isBlackjack(h.cards);
  const mkHand = (st, cards, bet, fromSplit) => ({ id: st.nextId++, cards, bet, fromSplit, splitAces: false, doubled: false, done: false, result: null, payout: 0 });
  const hand = st => st.hands[st.active];

  function draw(st) {
    // the cut card normally stops play long before this; a fresh shoe is the fallback
    if (st.shoe.pos >= st.shoe.cards.length) { st.shoe = newShoe(); st.reshuffled = true; }
    return st.shoe.cards[st.shoe.pos++];
  }

  function deal(shoe, bet, rng) {
    bet = r2(bet);
    if (!(bet >= RULES.min && bet <= RULES.max)) throw new RangeError('bet outside the table limits');
    let reshuffled = false;
    if (needsShuffle(shoe)) { shoe = newShoe(rng); reshuffled = true; }
    const st = { shoe, bet, reshuffled, phase: 'player', dealer: [], hands: [], active: 0, nextId: 0,
      insurance: 0, insurancePaid: 0, peeked: false, dealerBlackjack: false, staked: bet, paid: 0, net: 0 };
    const h = mkHand(st, [], bet, false);
    st.hands.push(h);
    h.cards.push(draw(st)); st.dealer.push(draw(st)); h.cards.push(draw(st)); st.dealer.push(draw(st));
    if (st.dealer[0][0] === 'A') { st.phase = 'insurance'; return st; }
    if (value(st.dealer[0]) === 10) return peek(st);
    if (natural(st, h)) return settle(st);   // dealer can't have Blackjack with 2-9 up
    return st;
  }

  const insuranceCost = st => r2(st.bet / 2);
  function insurance(st, take) {
    if (st.phase !== 'insurance') throw new Error('insurance is not on offer');
    if (take) { st.insurance = insuranceCost(st); st.staked = r2(st.staked + st.insurance); }
    return peek(st);
  }
  function peek(st) {
    st.peeked = true;
    if (isBlackjack(st.dealer) || natural(st, st.hands[0])) return settle(st);
    st.phase = 'player';
    return st;
  }

  function need(st) { if (st.phase !== 'player') throw new Error('not the player\u2019s turn'); return hand(st); }
  function hit(st) { const h = need(st); h.cards.push(draw(st)); if (total(h.cards).total >= 21) h.done = true; return advance(st); }
  function stand(st) { need(st).done = true; return advance(st); }
  function canDouble(st, credit = Infinity) {
    if (st.phase !== 'player') return false;
    const h = hand(st);
    return h.cards.length === 2 && !h.splitAces && credit >= h.bet;
  }
  function canSplit(st, credit = Infinity) {
    if (st.phase !== 'player') return false;
    const h = hand(st);
    return h.cards.length === 2 && value(h.cards[0]) === value(h.cards[1]) && !h.splitAces && st.hands.length < RULES.maxHands && credit >= h.bet;
  }
  function doubleDown(st) {
    if (!canDouble(st)) throw new Error('double is not allowed now');
    const h = hand(st);
    st.staked = r2(st.staked + h.bet); h.bet = r2(h.bet * 2); h.doubled = true;
    h.cards.push(draw(st)); h.done = true;
    return advance(st);
  }
  function split(st) {
    if (!canSplit(st)) throw new Error('split is not allowed now');
    const h = hand(st);
    const b = mkHand(st, [h.cards.pop()], h.bet, true);
    h.fromSplit = true;
    st.staked = r2(st.staked + h.bet);
    st.hands.splice(st.active + 1, 0, b);
    if (h.cards[0][0] === 'A') {          // split Aces: one card each, then done
      h.splitAces = b.splitAces = true;
      h.cards.push(draw(st)); b.cards.push(draw(st));
      h.done = b.done = true;
    } else {
      h.cards.push(draw(st));
      if (total(h.cards).total === 21) h.done = true;
    }
    return advance(st);
  }
  // move to the next unfinished hand; a split hand gets its second card when its turn comes
  function advance(st) {
    while (st.active < st.hands.length) {
      const h = hand(st);
      if (h.cards.length === 1) { h.cards.push(draw(st)); if (total(h.cards).total === 21) h.done = true; }
      if (!h.done) return st;
      st.active++;
    }
    st.active = st.hands.length - 1;
    return dealerPlay(st);
  }
  function dealerPlay(st) {
    st.phase = 'dealer';
    if (st.hands.some(h => total(h.cards).total <= 21))
      while (total(st.dealer).total < 17) st.dealer.push(draw(st));   // stands on all 17s
    return settle(st);
  }
  function settle(st) {
    st.phase = 'done';
    st.dealerBlackjack = isBlackjack(st.dealer);
    const d = total(st.dealer).total;
    let paid = 0;
    for (const h of st.hands) {
      const p = total(h.cards).total, nat = natural(st, h);
      let res, pay;
      if (p > 21) { res = 'bust'; pay = 0; }
      else if (st.dealerBlackjack) { res = nat ? 'push' : 'lose'; pay = nat ? h.bet : 0; }
      else if (nat) { res = 'blackjack'; pay = h.bet * (1 + RULES.blackjackPays); }
      else if (d > 21 || p > d) { res = 'win'; pay = h.bet * 2; }
      else if (p === d) { res = 'push'; pay = h.bet; }
      else { res = 'lose'; pay = 0; }
      h.result = res; h.payout = r2(pay); h.done = true; paid += h.payout;
    }
    st.insurancePaid = st.insurance && st.dealerBlackjack ? r2(st.insurance * (1 + RULES.insurancePays)) : 0;
    st.paid = r2(paid + st.insurancePaid);
    st.net = r2(st.paid - st.staked);
    return st;
  }
  // Moon meter: a round you finish ahead lights one moon, a losing round clears it, a push leaves it.
  // The fifth in a row pays moonPays x the smallest base bet in that streak (so raising the bet
  // just before the last moon gains nothing), then the meter starts again.
  function moonStep(meter, st) {
    let n = meter && meter.n > 0 ? meter.n : 0, min = meter && meter.n > 0 ? meter.min : null;
    if (st.net > 0.004) {
      n++; min = min == null ? st.bet : Math.min(min, st.bet);
      if (n >= RULES.moonPhases) return { meter: { n: 0, min: null }, bonus: r2(min * RULES.moonPays), full: true };
    } else if (st.net < -0.004) { n = 0; min = null; }
    return { meter: { n, min }, bonus: 0, full: false };
  }
  return { RULES, moonStep, newShoe, needsShuffle, value, total, label, isBlackjack, deal, insuranceCost, insurance,
    hit, stand, doubleDown, split, canDouble, canSplit };
})();
