// BotArena screens: Arena (live duel), Replay, Leaderboard, Version
// comparison, Developer page. Every screen is driven by the real engine in
// engine.js; nothing is hard-coded. Screenshot scenes: ?shot=arena|replay|
// leaderboard|compare&seed=42 opens that screen mid-duel, deterministically.
import {
  BOTS, botById, runDuel, leaderboard, compareVersions,
  exportDuelLog, importDuelLog, START_CAPACITY,
} from './engine.js';

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const state = {
  tab: shot === 'replay' ? 'replay'
    : shot === 'leaderboard' ? 'leaderboard'
    : shot === 'compare' ? 'compare' : 'arena',
  botA: 'taktik-v2',
  botB: 'marge',
  seed: params.get('seed') || '42',
  step: shot === 'arena' ? 9 : shot === 'replay' ? 41 : 0,
  playing: false,
  timer: null,
  compareX: 'taktik-v1',
  compareY: 'taktik-v2',
  importResult: '',
};

const app = document.getElementById('app');
const tabsEl = document.getElementById('tabs');
const TABS = [
  ['arena', 'Arena · live duel'],
  ['replay', 'Replay'],
  ['leaderboard', 'Leaderboard'],
  ['compare', 'Version comparison'],
  ['developer', 'Developer'],
];

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function botOptions(selected) {
  return BOTS.map((b) => `<option value="${b.id}"${b.id === selected ? ' selected' : ''}>${b.name}</option>`).join('');
}

function duel() {
  return runDuel(state.botA, state.botB, state.seed);
}

function controlsHtml() {
  return `<div class="controls">
    <label>Bot A<select id="botA">${botOptions(state.botA)}</select></label>
    <label>Bot B<select id="botB">${botOptions(state.botB)}</select></label>
    <label>Seed<input id="seed" type="text" value="${esc(state.seed)}" size="10"></label>
    <button class="btn" id="newduel">Run duel</button>
    <button class="btn" id="randomseed" title="Pick a random seed and run">🎲 Random seed</button>
    <span class="mut small">30 orders, played twice with seats swapped · 24 capacity each playing ·
    cost 3/unit · lowest valid bid wins · seat 1 wins ties</span>
  </div>`;
}

function bindControls() {
  const a = document.getElementById('botA');
  if (!a) return;
  a.onchange = () => { state.botA = a.value; state.step = 0; render(); };
  document.getElementById('botB').onchange = (e) => { state.botB = e.target.value; state.step = 0; render(); };
  const runFromInput = () => {
    state.seed = document.getElementById('seed').value.trim() || '42';
    state.step = 0; render();
  };
  document.getElementById('newduel').onclick = runFromInput;
  document.getElementById('seed').onkeydown = (e) => {
    if (e.key === 'Enter') runFromInput();
  };
  document.getElementById('randomseed').onclick = () => {
    state.seed = String(Math.floor(Math.random() * 100000));
    state.step = 0; render();
  };
}

function botCard(side, duelData, row) {
  const bot = botById(side === 'A' ? duelData.botA : duelData.botB);
  const score = row ? (side === 'A' ? row.scoreA : row.scoreB) : 0;
  const capacity = row ? (side === 'A' ? row.capacityA : row.capacityB) : START_CAPACITY;
  const bid = row ? (side === 'A' ? row.bidA : row.bidB) : null;
  const valid = row ? (side === 'A' ? row.validA : row.validB) : false;
  const won = row && row.winner === side;
  return `<div class="botcard ${side.toLowerCase()}">
    <div class="botname">${esc(bot.name)} ${won ? '★ wins order' : ''}</div>
    <div class="mut small">${esc(bot.blurb)}</div>
    <div class="score">${score}</div>
    <div class="mut">points · capacity left ${capacity} / ${START_CAPACITY}</div>
    <div class="capbar"><div class="capfill" style="width:${(capacity / START_CAPACITY) * 100}%"></div></div>
    <div class="bid">${row ? (bid === null ? 'passed' : `bid ${bid}${valid ? '' : ' (invalid)'}`) : 'ready'}</div>
  </div>`;
}

function duelStage(duelData, bigSeed) {
  const row = duelData.rows[Math.min(state.step, duelData.rows.length - 1)];
  const done = state.step >= duelData.rows.length - 1;
  const pips = duelData.rows.map((r, i) =>
    `<div class="pip ${r.winner === 'A' ? 'wa' : r.winner === 'B' ? 'wb' : ''} ${i === state.step ? 'now' : ''}"
      data-step="${i}" title="playing ${r.playing + 1} order ${r.index + 1}">${r.index + 1}</div>`).join('');
  return `
  <div class="${bigSeed ? 'bigseed' : 'seedhash'}">Seed ${esc(duelData.seed)} · log hash <span class="hash">${duelData.hash}</span></div>
  <p class="mut">Playing ${row.playing + 1} of 2 (seats ${row.playing === 0 ? 'as chosen' : 'swapped'}, seat 1 = ${esc(botById(row.playing === 0 ? duelData.botA : duelData.botB).name)} holds tie priority)
  · order ${row.index + 1} of 30 ${done ? `· duel over: ${duelData.winner === 'draw' ? 'draw' : `${esc(botById(duelData.winner === 'A' ? duelData.botA : duelData.botB).name)} wins`} ${duelData.totalA}–${duelData.totalB}` : ''}</p>
  <div class="versus">
    ${botCard('A', duelData, row)}
    <div class="ordercard">
      <div class="mut">delivery order</div>
      <div class="num">${row.size} units</div>
      <div>price ceiling <b>${row.ceiling}</b> pts</div>
      <div class="mut">cost ${3 * row.size} pts · valid bid ${3 * row.size + 1}–${row.ceiling}</div>
      <div style="margin-top:10px;font-size:20px;font-weight:800">${row.winner ? `${esc(botById(row.winner === 'A' ? duelData.botA : duelData.botB).name)} +${row.profit}` : 'nobody'}</div>
    </div>
    ${botCard('B', duelData, row)}
  </div>
  <div class="reason"><b>Why:</b> ${esc(row.reason)}.</div>
  <div class="transport">
    <button class="btn" id="back">◀ step back</button>
    <button class="btn" id="play" title="Space: play/pause · ←/→: step">${state.playing ? '❚❚ pause' : '▶ play'}</button>
    <button class="btn" id="fwd">step forward ▶</button>
    <input type="range" id="scrub" min="0" max="${duelData.rows.length - 1}" value="${state.step}">
    <span class="mut">${state.step + 1} / ${duelData.rows.length}</span>
  </div>
  <div class="history">${pips}</div>`;
}

function bindTransport(duelData) {
  const clamp = () => { state.step = Math.max(0, Math.min(duelData.rows.length - 1, state.step)); };
  document.getElementById('back').onclick = () => { stopPlay(); state.step -= 1; clamp(); render(); };
  document.getElementById('fwd').onclick = () => { stopPlay(); state.step += 1; clamp(); render(); };
  document.getElementById('scrub').oninput = (e) => { stopPlay(); state.step = Number(e.target.value); render(); };
  document.getElementById('play').onclick = () => {
    if (state.playing) { stopPlay(); render(); return; }
    if (state.step >= duelData.rows.length - 1) state.step = 0;
    state.playing = true;
    state.timer = setInterval(() => {
      state.step += 1;
      if (state.step >= duelData.rows.length - 1) stopPlay();
      render();
    }, 650);
    render();
  };
  app.querySelectorAll('.pip').forEach((el) => {
    el.onclick = () => { stopPlay(); state.step = Number(el.dataset.step); render(); };
  });
}

function stopPlay() {
  state.playing = false;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
}

function renderArena() {
  const d = duel();
  app.innerHTML = `<div class="panel">${controlsHtml()}${duelStage(d, false)}</div>`;
  bindControls(); bindTransport(d);
}

function renderReplay() {
  const d = duel();
  app.innerHTML = `<div class="panel">
    <h2 style="margin-top:0">Replay from seed</h2>
    <p class="mut">Any finished duel replays exactly from its seed and the two bots.
    Step through every order and read why it was won or lost. Same seed, same log, same hash — every time.</p>
    ${controlsHtml()}${duelStage(d, true)}
  </div>`;
  bindControls(); bindTransport(d);
}

function renderLeaderboard() {
  const rows = leaderboard([11, 42, 97]);
  app.innerHTML = `<div class="panel">
    <h2 style="margin-top:0">Leaderboard — round-robin of all built-in bots</h2>
    <p class="mut">Each pair meets in both seat orders on seeds 11, 42 and 97 (every duel already
    plays its 30 orders twice with seats swapped). League points: 3 per win, 1 per draw.</p>
    <table><tr><th>Bot</th><th>W</th><th>D</th><th>L</th><th>League points</th><th>Average score</th><th>Duels</th></tr>
    ${rows.map((r, i) => `<tr class="${i === 0 ? 'top' : ''}"><td>${i + 1}. ${esc(r.name)}</td>
      <td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td>${r.points}</td>
      <td>${r.average.toFixed(1)}</td><td>${r.duels}</td></tr>`).join('')}
    </table>
    <p class="mut small">Built-in bots: ${BOTS.map((b) => `<b>${esc(b.name)}</b> — ${esc(b.blurb)}`).join(' · ')}</p>
  </div>`;
}

function renderCompare() {
  const opponents = ['sprint', 'marge', 'zufall-fix'];
  const result = compareVersions(state.compareX, state.compareY, opponents, [7, 42, 123]);
  app.innerHTML = `<div class="panel">
    <h2 style="margin-top:0">Version comparison — same opponents, same seeds</h2>
    <div class="controls">
      <label>Version X<select id="cmpX">${botOptions(state.compareX)}</select></label>
      <label>Version Y<select id="cmpY">${botOptions(state.compareY)}</select></label>
      <span class="mut">Opponents: Sprint, Marge, Zufall-fix · seeds 7, 42, 123 · identical order sequences</span>
    </div>
    <table><tr><th>Opponent</th><th>${esc(result.x)} (X)</th><th>${esc(result.y)} (Y)</th><th>Difference Y − X</th></tr>
    ${result.perOpponent.map((r) => `<tr><td>${esc(r.opponent)}</td><td>${r.scoreX}</td><td>${r.scoreY}</td>
      <td class="${r.diff >= 0 ? 'pos' : 'neg'}">${r.diff >= 0 ? '+' : ''}${r.diff}</td></tr>`).join('')}
    <tr class="top"><td>Total</td><td>${result.totalX}</td><td>${result.totalY}</td>
      <td class="${result.diff >= 0 ? 'pos' : 'neg'}">${result.diff >= 0 ? '+' : ''}${result.diff}</td></tr></table>
    <h3>Orders where the result changed (${result.changed.length})</h3>
    <table><tr><th>Opponent</th><th>Seed</th><th>Playing · order</th><th>Size · ceiling</th>
      <th>Bid X</th><th>Bid Y</th><th>Winner X → Y</th></tr>
    ${result.changed.slice(0, 14).map((c) => `<tr><td>${esc(c.opponent)}</td><td>${c.seed}</td>
      <td>${c.playing} · ${c.order}</td><td>${c.size} · ${c.ceiling}</td>
      <td>${c.bidX ?? 'pass'}</td><td>${c.bidY ?? 'pass'}</td>
      <td>${c.winnerX ?? 'nobody'} → ${c.winnerY ?? 'nobody'}</td></tr>`).join('')}
    </table>
    ${result.changed.length > 14 ? `<p class="mut small">…and ${result.changed.length - 14} more changed orders in the full log export.</p>` : ''}
  </div>`;
  document.getElementById('cmpX').onchange = (e) => { state.compareX = e.target.value; render(); };
  document.getElementById('cmpY').onchange = (e) => { state.compareY = e.target.value; render(); };
}

function renderDeveloper() {
  const d = duel();
  app.innerHTML = `<div class="panel">
    <h2 style="margin-top:0">Developer page — the bot interface</h2>
    <p>A bot is a JavaScript function that receives the visible state and returns
    one hidden integer bid, or <code>null</code> to pass. It sees the order, its own
    remaining capacity, orders left, its score, seat priority and the seed — nothing else.</p>
    <div class="grid2">
      <div><pre>// state = {
//   order: { index, size, ceiling },
//   capacity,      // own units left (starts 24)
//   ordersLeft,    // in this playing
//   score, seatPriority, seed, playing
// }
// return an integer bid, or null to pass.
// Valid: bid &gt; 3 * size, bid &lt;= ceiling,
// capacity &gt;= size. Lowest valid bid wins;
// seat 1 wins ties. Profit = bid - 3 * size.
export const myBot = {
  id: 'my-bot', name: 'My Bot',
  blurb: 'Bids cost + 2 on small orders.',
  bid(state) {
    const cost = 3 * state.order.size;
    if (state.capacity &lt; state.order.size) return null;
    if (state.order.size &gt; 3) return null;
    return Math.min(cost + 2, state.order.ceiling);
  },
};</pre>
      <p class="mut small">Add it to the <code>BOTS</code> list in <code>game/src/engine.js</code>
      and it appears in every screen, the leaderboard and version comparison.
      Bots must be deterministic: derive any randomness from <code>state.seed</code>,
      like Zufall-fix does.</p></div>
      <div>
        <h3 style="margin-top:0">Duel log export / import (JSON)</h3>
        <p class="mut small">Current duel: ${esc(botById(d.botA).name)} vs ${esc(botById(d.botB).name)},
        seed ${esc(d.seed)}, hash <code>${d.hash}</code>. Import replays the duel from its
        seed and checks the hash, so a tampered log is caught.</p>
        <textarea id="logbox">${esc(exportDuelLog(d))}</textarea>
        <div class="transport">
          <button class="btn" id="download">Download duel log</button>
          <button class="btn" id="import">Import &amp; verify</button>
        </div>
        <div id="importout">${state.importResult}</div>
      </div>
    </div>
  </div>`;
  document.getElementById('download').onclick = () => {
    const blob = new Blob([document.getElementById('logbox').value], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `botarena-duel-${d.seed}-${d.hash}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  document.getElementById('import').onclick = () => {
    try {
      const { data, replayed, matches } = importDuelLog(document.getElementById('logbox').value);
      state.importResult = `<div class="reason">${matches ? '✓ Verified' : '✗ Hash mismatch'}:
        ${esc(botById(data.botA).name)} vs ${esc(botById(data.botB).name)}, seed ${esc(data.seed)},
        replayed ${replayed.totalA}–${replayed.totalB}, hash <code>${replayed.hash}</code>.</div>`;
    } catch (err) {
      state.importResult = `<div class="reason" style="border-left-color:var(--bad)">Import failed: ${esc(err.message)}</div>`;
    }
    render();
  };
}

function render() {
  tabsEl.innerHTML = TABS.map(([id, label]) =>
    `<button data-tab="${id}" class="${state.tab === id ? 'on' : ''}">${label}</button>`).join('');
  tabsEl.querySelectorAll('button').forEach((el) => {
    el.onclick = () => { stopPlay(); state.tab = el.dataset.tab; render(); };
  });
  if (state.tab === 'arena') renderArena();
  else if (state.tab === 'replay') renderReplay();
  else if (state.tab === 'leaderboard') renderLeaderboard();
  else if (state.tab === 'compare') renderCompare();
  else renderDeveloper();
}

// Keyboard transport on duel screens: left/right step, space play/pause.
// Ignored while typing in an input, select, or textarea.
document.addEventListener('keydown', (e) => {
  if (state.tab !== 'arena' && state.tab !== 'replay') return;
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  const max = duel().rows.length - 1;
  if (e.key === 'ArrowRight') {
    stopPlay(); state.step = Math.min(max, state.step + 1); render();
  } else if (e.key === 'ArrowLeft') {
    stopPlay(); state.step = Math.max(0, state.step - 1); render();
  } else if (e.key === ' ') {
    e.preventDefault();
    const playBtn = document.getElementById('play');
    if (playBtn) playBtn.click();
  }
});

render();
