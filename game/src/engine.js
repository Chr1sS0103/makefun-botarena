// BotArena duel engine: sealed-bid delivery orders, exactly as the brief lays out.
// A duel is 30 orders played twice with the seats swapped. Each bot starts each
// playing with 24 capacity units. An order needs 1..5 capacity and pays at most
// 8..28 points (its price ceiling). A bid is valid only above the bot's cost
// (3 points per capacity unit), not above the ceiling, with capacity to spare.
// The lowest valid bid wins; on equal bids the fixed seat priority decides
// (seat 1, shown in the app). The winner spends the capacity and earns
// bid - cost. Higher total over both playings wins; equal totals draw.
// Everything is deterministic: same seed and bots, same duel log, same hash.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

// --- deterministic randomness -------------------------------------------------

/** Hash any seed (number or string) to a 32-bit integer. */
export function hashSeed(seed) {
  const text = String(seed);
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32: small deterministic PRNG, same stream on every machine. */
export function makeRng(seed) {
  let a = hashSeed(seed) || 1;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 orders of a duel: size 1..5, ceiling 8..28, from the seed alone. */
export function generateOrders(seed) {
  const rng = makeRng(`orders:${seed}`);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i += 1) {
    const size = 1 + Math.floor(rng() * 5);
    const ceiling = Math.max(8, Math.min(28, Math.round(size * 4.6 + rng() * 11 - 3)));
    orders.push({ index: i, size, ceiling });
  }
  return orders;
}

// --- the bot interface --------------------------------------------------------
// A bot is a function (state) => bid | null. It sees only what the brief
// allows: the order (size, ceiling, index), its own remaining capacity, how
// many orders are left in this playing, its running score, whether it holds
// the fixed seat priority this playing, and the duel seed. It returns one
// hidden integer bid, or null to pass. Invalid bids count as a pass and the
// log says why.

function clampBid(state, bid) {
  const cost = COST_PER_UNIT * state.order.size;
  if (state.capacity < state.order.size) return null;
  if (bid <= cost) return null;
  return Math.min(bid, state.order.ceiling);
}

export const BOTS = [
  {
    id: 'sprint',
    name: 'Sprint',
    blurb: 'Bids cost + 1 to win volume while capacity lasts.',
    bid(state) {
      return clampBid(state, COST_PER_UNIT * state.order.size + 1);
    },
  },
  {
    id: 'marge',
    name: 'Marge',
    blurb: 'Bids for margin: about 70% of the ceiling, skips thin orders.',
    bid(state) {
      const cost = COST_PER_UNIT * state.order.size;
      const target = Math.round(state.order.ceiling * 0.7);
      if (target - cost < 3) return null;
      return clampBid(state, Math.max(cost + 3, target));
    },
  },
  {
    id: 'taktik-v1',
    name: 'Taktik v1',
    blurb: 'Adapts to remaining capacity versus orders left.',
    bid(state) {
      const cost = COST_PER_UNIT * state.order.size;
      const pressure = state.capacity / Math.max(1, state.ordersLeft);
      const share = pressure > 1.6 ? 0.45 : pressure > 0.9 ? 0.6 : 0.8;
      return clampBid(state, Math.max(cost + 1, Math.round(state.order.ceiling * share)));
    },
  },
  {
    id: 'taktik-v2',
    name: 'Taktik v2',
    blurb: 'v1 plus: reserves capacity for small, rich orders late in the playing.',
    bid(state) {
      const cost = COST_PER_UNIT * state.order.size;
      const rich = state.order.ceiling - cost >= 8;
      const small = state.order.size <= 2;
      if (!rich && !small && state.ordersLeft > 8 && state.capacity < 14) return null;
      const pressure = state.capacity / Math.max(1, state.ordersLeft);
      let share = pressure > 1.6 ? 0.42 : pressure > 0.9 ? 0.55 : 0.75;
      if (rich && small) share -= 0.12;
      if (state.ordersLeft <= 4) share = 0.4;
      return clampBid(state, Math.max(cost + 1, Math.round(state.order.ceiling * share)));
    },
  },
  {
    id: 'zufall-fix',
    name: 'Zufall-fix',
    blurb: 'Seeded pseudo-random bids; deterministic for a given seed.',
    bid(state) {
      const cost = COST_PER_UNIT * state.order.size;
      const rng = makeRng(`${state.seed}:${state.playing}:${state.order.index}:zufall`);
      if (rng() < 0.18) return null;
      const span = state.order.ceiling - cost;
      if (span < 1) return null;
      return clampBid(state, cost + 1 + Math.floor(rng() * span));
    },
  },
  {
    id: 'sparsam',
    name: 'Sparsam',
    blurb: 'Only takes orders with at least 6 points of headroom, bids mid.',
    bid(state) {
      const cost = COST_PER_UNIT * state.order.size;
      if (state.order.ceiling - cost < 6) return null;
      return clampBid(state, Math.round((cost + state.order.ceiling) / 2));
    },
  },
];

export function botById(id) {
  return BOTS.find((b) => b.id === id) || BOTS[0];
}

// --- running a duel -----------------------------------------------------------

function judgeBid(bot, state) {
  const raw = bot.bid(state);
  const cost = COST_PER_UNIT * state.order.size;
  if (raw === null || raw === undefined) return { bid: null, valid: false, why: 'passed' };
  if (!Number.isInteger(raw)) return { bid: raw, valid: false, why: 'bid is not an integer' };
  if (state.capacity < state.order.size) return { bid: raw, valid: false, why: 'not enough capacity left' };
  if (raw <= cost) return { bid: raw, valid: false, why: `bid not above cost ${cost}` };
  if (raw > state.order.ceiling) return { bid: raw, valid: false, why: 'bid above the price ceiling' };
  return { bid: raw, valid: true, why: 'valid' };
}

function playOnce(orders, seat1, seat2, seed, playing) {
  // seat1 holds the fixed tie priority in this playing.
  const bots = { A: playing === 0 ? seat1 : seat2, B: playing === 0 ? seat2 : seat1 };
  const priority = playing === 0 ? 'A' : 'B';
  const capacity = { A: START_CAPACITY, B: START_CAPACITY };
  const score = { A: 0, B: 0 };
  const rows = [];
  for (const order of orders) {
    const judged = {};
    for (const side of ['A', 'B']) {
      judged[side] = judgeBid(bots[side], {
        order,
        capacity: capacity[side],
        ordersLeft: ORDERS_PER_DUEL - order.index,
        score: score[side],
        seatPriority: side === priority,
        seed,
        playing,
      });
    }
    let winner = null;
    let reason;
    const a = judged.A;
    const b = judged.B;
    if (a.valid && b.valid) {
      if (a.bid < b.bid) { winner = 'A'; reason = `lowest valid bid (${a.bid} < ${b.bid})`; }
      else if (b.bid < a.bid) { winner = 'B'; reason = `lowest valid bid (${b.bid} < ${a.bid})`; }
      else {
        winner = priority;
        reason = `equal bids ${a.bid}: fixed seat priority (seat 1) decides`;
      }
    } else if (a.valid) { winner = 'A'; reason = `only valid bid; B ${b.why}`; }
    else if (b.valid) { winner = 'B'; reason = `only valid bid; A ${a.why}`; }
    else reason = `no valid bid (A ${a.why}, B ${b.why}); order goes to nobody`;
    let profit = 0;
    if (winner) {
      profit = judged[winner].bid - COST_PER_UNIT * order.size;
      capacity[winner] -= order.size;
      score[winner] += profit;
    }
    rows.push({
      playing,
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      bidA: a.bid, validA: a.valid,
      bidB: b.bid, validB: b.valid,
      winner, reason, profit,
      capacityA: capacity.A, capacityB: capacity.B,
      scoreA: score.A, scoreB: score.B,
    });
  }
  return rows;
}

/** Short stable hash of a duel log, shown on the arena and replay screens. */
export function hashLog(rows) {
  const text = rows.map((r) => [r.playing, r.index, r.size, r.ceiling, r.bidA, r.bidB, r.winner, r.scoreA, r.scoreB].join(',')).join(';');
  let h1 = 2166136261;
  let h2 = 424242;
  for (let i = 0; i < text.length; i += 1) {
    h1 = Math.imul(h1 ^ text.charCodeAt(i), 16777619);
    h2 = Math.imul(h2 ^ text.charCodeAt(i), 31) + i;
  }
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).slice(0, 12);
}

/** Full duel: the order sequence twice, seats swapped, totals compared. */
export function runDuel(botAId, botBId, seed) {
  const botA = botById(botAId);
  const botB = botById(botBId);
  const orders = generateOrders(seed);
  const rows = [
    ...playOnce(orders, botA, botB, seed, 0),
    ...playOnce(orders, botA, botB, seed, 1),
  ];
  const last = rows[rows.length - 1];
  const totalA = last.scoreA;
  const totalB = last.scoreB;
  return {
    botA: botA.id, botB: botB.id, seed: String(seed),
    orders, rows, totalA, totalB,
    winner: totalA > totalB ? 'A' : totalB > totalA ? 'B' : 'draw',
    hash: hashLog(rows),
  };
}

// --- leaderboard and version comparison ---------------------------------------

/** Round-robin of all built-in bots: each pair, both seat orders, fixed seeds. */
export function leaderboard(seeds = [11, 42, 97]) {
  const table = new Map(BOTS.map((b) => [b.id, {
    id: b.id, name: b.name, wins: 0, draws: 0, losses: 0, points: 0, score: 0, duels: 0,
  }]));
  for (let i = 0; i < BOTS.length; i += 1) {
    for (let j = i + 1; j < BOTS.length; j += 1) {
      for (const seed of seeds) {
        for (const [x, y] of [[BOTS[i], BOTS[j]], [BOTS[j], BOTS[i]]]) {
          const duel = runDuel(x.id, y.id, seed);
          const tx = table.get(x.id);
          const ty = table.get(y.id);
          tx.duels += 1; ty.duels += 1;
          tx.score += duel.totalA; ty.score += duel.totalB;
          if (duel.winner === 'A') { tx.wins += 1; ty.losses += 1; tx.points += 3; }
          else if (duel.winner === 'B') { ty.wins += 1; tx.losses += 1; ty.points += 3; }
          else { tx.draws += 1; ty.draws += 1; tx.points += 1; ty.points += 1; }
        }
      }
    }
  }
  return [...table.values()]
    .map((r) => ({ ...r, average: r.duels ? r.score / r.duels : 0 }))
    .sort((p, q) => q.points - p.points || q.average - p.average);
}

/**
 * Version comparison: X and Y against the same opponents on the same seeds.
 * Returns per-opponent totals and every order whose result changed.
 */
export function compareVersions(xId, yId, opponentIds, seeds = [7, 42, 123]) {
  const perOpponent = [];
  const changed = [];
  let totalX = 0;
  let totalY = 0;
  for (const oppId of opponentIds) {
    let scoreX = 0;
    let scoreY = 0;
    for (const seed of seeds) {
      const dx = runDuel(xId, oppId, seed);
      const dy = runDuel(yId, oppId, seed);
      scoreX += dx.totalA;
      scoreY += dy.totalA;
      for (let k = 0; k < dx.rows.length; k += 1) {
        const rx = dx.rows[k];
        const ry = dy.rows[k];
        if (rx.winner !== ry.winner || (rx.winner === 'A' && rx.profit !== ry.profit)) {
          changed.push({
            opponent: botById(oppId).name, seed,
            playing: rx.playing + 1, order: rx.index + 1,
            size: rx.size, ceiling: rx.ceiling,
            bidX: rx.bidA, bidY: ry.bidA, bidOpp: rx.bidB,
            winnerX: rx.winner, winnerY: ry.winner,
          });
        }
      }
    }
    totalX += scoreX;
    totalY += scoreY;
    perOpponent.push({ opponent: botById(oppId).name, scoreX, scoreY, diff: scoreY - scoreX });
  }
  return { x: botById(xId).name, y: botById(yId).name, perOpponent, totalX, totalY, diff: totalY - totalX, changed };
}

// --- duel log export / import ---------------------------------------------------

export function exportDuelLog(duel) {
  return JSON.stringify({
    kind: 'botarena-duel-log/v1',
    botA: duel.botA, botB: duel.botB, seed: duel.seed,
    totalA: duel.totalA, totalB: duel.totalB, winner: duel.winner, hash: duel.hash,
    rows: duel.rows,
  }, null, 2);
}

/** Import a duel log and verify it by replaying the duel from its seed. */
export function importDuelLog(text) {
  const data = JSON.parse(text);
  if (data.kind !== 'botarena-duel-log/v1') throw new Error('not a botarena-duel-log/v1 file');
  const replayed = runDuel(data.botA, data.botB, data.seed);
  return { data, replayed, matches: replayed.hash === data.hash };
}
