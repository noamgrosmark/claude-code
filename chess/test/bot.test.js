import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/engine/game.js';
import { chooseMove, paramsFor, MIN_ELO, MAX_ELO } from '../src/bot/bot.js';

// Deterministic generator so the tests do not flake.
const seeded = (a) => () => { // mulberry32
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

test('bot only plays legal moves at every strength, from the start and through a game', () => {
  for (const elo of [MIN_ELO, 800, 1400, MAX_ELO]) {
    const rng = seeded(elo);
    const g = new Game();
    for (let ply = 0; ply < 30 && !g.status().over; ply++) {
      const mv = chooseMove(g.fen(), elo, { rng, timeMs: 100 });
      assert.ok(g.move(mv), `elo ${elo} played illegal ${JSON.stringify(mv)} at ${g.fen()}`);
    }
  }
});

test('returns null when there is no legal move', () => {
  assert.equal(chooseMove('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', 1500), null);
});

test('takes a mate in one: always at 2000, usually at 300 (it may blunder at low strength)', () => {
  const fen = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1';
  let low = 0;
  for (let i = 0; i < 40; i++) {
    assert.deepEqual(chooseMove(fen, MAX_ELO, { rng: seeded(i) }), { from: 'a1', to: 'a8' });
    const mv = chooseMove(fen, MIN_ELO, { rng: seeded(i) });
    if (mv.from === 'a1' && mv.to === 'a8') low++;
  }
  assert.ok(low >= 24, `300 Elo found mate in only ${low}/40`);
});

test('strong bot does not hang its queen to a pawn', () => {
  // White queen on d4 attacked by the c5 pawn; the best bot should move it.
  const fen = 'rnb1kbnr/pppp1ppp/8/2p5/3Q4/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1';
  const g = new Game(fen);
  const mv = chooseMove(fen, MAX_ELO, { rng: seeded(1) });
  assert.equal(mv.from, 'd4', JSON.stringify(mv));
  assert.ok(g.move(mv));
});

test('strength settings get monotonically stronger', () => {
  let prev = paramsFor(MIN_ELO);
  for (let elo = MIN_ELO + 50; elo <= MAX_ELO; elo += 50) {
    const p = paramsFor(elo);
    assert.ok(p.maxDepth >= prev.maxDepth && p.noise <= prev.noise && p.blunder <= prev.blunder, `elo ${elo}`);
    prev = p;
  }
  assert.equal(paramsFor(MAX_ELO).noise, 0);
  assert.equal(paramsFor(MAX_ELO).blunder, 0);
});

test('2000 bot converts K+Q vs K into mate against random defence', { timeout: 120000 }, () => {
  const rng = seeded(7);
  const g = new Game('8/8/8/4k3/8/8/8/Q3K3 w - - 0 1');
  while (!g.status().over && g.history.length < 120) {
    if (g.turn === 'w') g.move(chooseMove(g.fen(), MAX_ELO, { rng, timeMs: 300, history: g.keys }));
    else { const ms = g.legalMoves(); g.move(ms[Math.floor(rng() * ms.length)]); }
  }
  assert.equal(g.status().reason, 'checkmate', `${g.status().reason} after ${g.history.length} plies`);
});
