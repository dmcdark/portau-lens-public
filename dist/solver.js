/* Portau, perfect information over the current hands. No random cards are added.
 * Ranks are 1..13; a 0 in a hand is a joker. The input is never modified.
 * A projected pass discards that hand. Unknown replacement cards have no moves.
 */
(() => {
  'use strict';
  const FULL = (1 << 13) - 1;
  const LIMIT = 350000;
  const STOP = {};
  const PASS = { rank: null, kind: 'pass', points: 0 };
  const END = { value: 0, line: [] };
  const bit = rank => 1 << (rank - 1);
  const valid = rank => Number.isInteger(rank) && rank >= 1 && rank <= 13;
  function mask(cards = []) {
    let bits = 0;
    for (const rank of cards) if (valid(rank)) bits |= bit(rank);
    return bits;
  }
  function hand(cards = []) {
    const known = cards.filter(r => valid(r) || r === 0).slice(0, 4);
    return { ranks: mask(known), wild: known.filter(r => r === 0).length };
  }
  function score(board, place) {
    const left = board & (place - 1), right = board & ~(place * 2 - 1);
    if (!left || !right) return 2;
    return 2 * Math.clz32(place) === Math.clz32(left) + Math.clz32(right & -right) ? 7 : 4;
  }
  function compare(a, b) {
    return b.points - a.points || (a.kind === 'wild') - (b.kind === 'wild') || a.rank - b.rank;
  }
  function solvePortau({ board, jokers, me, opp, depth = 3, steal = true } = {}) {
    const horizon = depth === 7 || depth === 5 ? depth : 3;
    const wildSlots = mask(jokers), occupied = mask(board) | wildSlots;
    const mine = hand(me), theirs = hand(opp);
    function actions(b, w, player) {
      const out = [];
      const free = FULL ^ b;
      let possible = (player.wild ? free : free & player.ranks) |
        (steal ? w & player.ranks : 0);
      while (possible) {
        const place = possible & -possible;
        possible ^= place;
        const rank = 32 - Math.clz32(place);
        if (place & w) {
          out.push({ rank, kind: 'steal', points: 0 });
          continue;
        }
        const points = score(b, place);
        const normal = place & player.ranks;
        if (normal) out.push({ rank, kind: 'play', points });
        // Playing a wild on a matching rank leaves a possible future swap.
        if (player.wild && (!normal || steal)) out.push({ rank, kind: 'wild', points });
      }
      return out.sort(compare);
    }
    const roots = occupied === FULL ? [] : actions(occupied, wildSlots, mine);
    let nodes = 0;
    function search(requested) {
      const cache = new Map();
      // A consumed natural permanently occupies its rank. Its bit can stay
      // in the hand mask because neither a play nor a swap can reuse it.
      function after(b, w, us, them, move, d, alpha, beta) {
        const p = bit(move.rank);
        if (move.kind === 'wild') {
          if (steal) w |= p;
          us = { ranks: us.ranks, wild: us.wild - 1 };
        } else if (move.kind === 'steal') {
          w ^= p;
          us = { ranks: us.ranks, wild: us.wild + 1 };
        }
        return evaluate(b | p, w, them, us, d - 1, move.points - beta, move.points - alpha);
      }
      function evaluate(b, w, us, them, d, alpha, beta) {
        if (++nodes > LIMIT) throw STOP;
        if (d === 0 || b === FULL) return END;
        // Within a depth the player identities are fixed. Only forced
        // discards change the rank masks, so a presence bit suffices.
        const key = ((((((b * 8192 + w) * 5 + us.wild) * 5 + them.wild) * 8 + d)
          * 2 + Number(!!us.ranks)) * 2 + Number(!!them.ranks));
        const found = cache.get(key);
        if (found) return found;
        const options = actions(b, w, us);
        if (!options.length) {
          if (!them.wild && !(them.ranks & ((FULL ^ b) | (steal ? w : 0)))) return END;
          const reply = evaluate(b, w, them, { ranks: 0, wild: 0 }, d - 1, -beta, -alpha);
          return { value: -reply.value, line: [PASS, ...reply.line] };
        }
        const initialAlpha = alpha;
        let value = -Infinity, line;
        for (const action of options) {
          const reply = after(b, w, us, them, action, d, alpha, beta);
          const net = action.points - reply.value;
          if (net > value) {
            value = net;
            line = [action, ...reply.line];
            if (value >= beta) break;
            if (value > alpha) alpha = value;
          }
        }
        const result = { value, line };
        // A cutoff is only a bound. Cache exact results exclusively.
        if (value > initialAlpha && value < beta) cache.set(key, result);
        return result;
      }
      // Independent full windows keep every entry in the ranking exact.
      return roots.map(first => {
        const reply = after(occupied, wildSlots, mine, theirs, first, requested, -Infinity, Infinity);
        return { ...first, delta: first.points - reply.value, line: [first, ...reply.line] };
      }).sort((a, b) => b.delta - a.delta || compare(a, b));
    }
    let ranked = [], completed = 0;
    for (let d = 3; d <= horizon; d += 2) {
      try {
        ranked = search(d);
        completed = d;
      } catch (e) {
        if (e !== STOP) throw e;
        break;
      }
    }
    Object.defineProperties(ranked, {
      depth: { value: completed },
      limited: { value: completed < horizon }
    });
    return ranked;
  }
  (typeof window === 'undefined' ? globalThis : window).solvePortau = solvePortau;
})();
