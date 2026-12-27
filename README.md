# makefun-botarena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Chr1sS0103/makefun-botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Chr1sS0103/makefun-botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a complete browser app in which autonomous bot strategies compete
in replayable sealed-bid duels. Watch a duel order by order, replay a loss
move by move from its seed, run a round-robin leaderboard of the built-in
bots, and compare two versions of your own bot on identical tasks.

## Run it

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

No build step, no network requests, no external fonts or scripts. Any static
HTTP server works. The entry program (Node 22) hands the app in:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## The discipline: sealed-bid delivery orders

- A duel has exactly 30 delivery orders. Each needs 1 to 5 capacity units
  and pays at most 8 to 28 points (its price ceiling).
- Each bot starts each playing with 24 capacity units.
- Both bots see the order size, the price ceiling and their own remaining
  capacity, and submit one hidden integer bid, or pass.
- A bid is valid only above the bot's cost (3 points per capacity unit), not
  above the ceiling, with enough capacity left.
- The lowest valid bid wins. On equal bids the fixed seat priority decides
  (seat 1, shown on screen). No valid bid: the order goes to nobody.
- The winner spends the capacity and earns its bid minus its cost.
- Every order sequence is played twice with the seats swapped. Higher total
  wins; equal totals draw.
- Same seed and bots always produce the same duel log; the seed and a short
  log hash are shown on the arena and replay screens.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step
   forward and back, with both bids, the winner, capacity and score visible.
2. **Replay** — reopen any duel from its seed, step through every order, and
   read why each order was won or lost.
3. **Leaderboard** — round-robin of all built-in bots, each pair in both
   seat orders: wins, draws, losses, league points (3/1), average score.
4. **Version comparison** — version X and Y against the same three opponents
   on the same seeds, with the difference and every order whose result changed.
5. **Developer page** — the bot interface, plus JSON export/import of a full
   duel log (import replays from the seed and verifies the log hash).

Built-in bots (all deterministic): Sprint (bids low for volume), Marge (bids
for margin), Taktik v1 and v2 (adapt to capacity and orders left), Zufall-fix
(seeded pseudo-random) and Sparsam (only rich orders).

## The bot interface

A bot is a JavaScript function that receives the visible state and returns a
bid or `null` to pass:

```js
export const myBot = {
  id: 'my-bot', name: 'My Bot',
  blurb: 'Bids cost + 2 on small orders.',
  bid(state) {
    // state: { order: { index, size, ceiling }, capacity, ordersLeft,
    //          score, seatPriority, seed, playing }
    const cost = 3 * state.order.size;
    if (state.capacity < state.order.size) return null;
    if (state.order.size > 3) return null;
    return Math.min(cost + 2, state.order.ceiling);
  },
};
```

To add a bot, append it to the `BOTS` list in `game/src/engine.js`; it then
appears in every screen. Bots must be deterministic — derive any randomness
from `state.seed`, as Zufall-fix does.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
