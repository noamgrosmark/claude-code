// Bot: a small alpha-beta searcher whose strength is dialled by an Elo setting.
// It only reads a Position (via FEN); it never touches Game, so any front end can use it.
//
// GUESS / UNCALIBRATED: the Elo -> (depth, noise, blunder) mapping below is hand-tuned, not
// measured against rated players. See test/bot.test.js for the relative-strength check.

import {
  Position, WHITE, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
  colorOf, typeOf, moveFrom, moveTo, movePromo, rankOf, fileOf,
} from '../engine/position.js';
import { toApiMove } from '../engine/game.js';

export const MIN_ELO = 300;
export const MAX_ELO = 2000;

const MATE = 100000;
const VALUE = [0, 100, 320, 330, 500, 900, 0];

// Piece-square tables from the "Simplified Evaluation Function" (chessprogramming.org),
// written rank 8 first, from White's point of view.
const PST = {
  [PAWN]: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  [KNIGHT]: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  [BISHOP]: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  [ROOK]: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  [QUEEN]: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  [KING]: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
};
const KING_END = [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50];

const centerDistance = (sq) => Math.max(3 - Math.min(fileOf(sq), 7 - fileOf(sq)), 3 - Math.min(rankOf(sq), 7 - rankOf(sq)));
const kingDistance = (a, b) => Math.max(Math.abs(fileOf(a) - fileOf(b)), Math.abs(rankOf(a) - rankOf(b)));

// Static score in centipawns from the side to move's point of view.
export function evaluate(pos) {
  const b = pos.board;
  let score = 0, pieces = 0;
  const material = [0, 0];
  // Endgame (king becomes active) once little non-pawn material is left on the board.
  for (let sq = 0; sq < 64; sq++) { const t = typeOf(b[sq]); if (t > PAWN && t < KING) pieces += VALUE[t]; }
  const endgame = pieces <= 1600;
  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (!p) continue;
    const t = typeOf(p), c = colorOf(p);
    const table = t === KING && endgame ? KING_END : PST[t];
    const v = VALUE[t] + table[c === WHITE ? sq ^ 56 : sq];
    material[c] += VALUE[t];
    score += c === WHITE ? v : -v;
  }
  // Mop-up: with a clear material lead, drive the lone king to the edge and bring ours close.
  const lead = material[WHITE] - material[1 - WHITE];
  if (Math.abs(lead) >= 200) {
    const winner = lead > 0 ? WHITE : 1 - WHITE;
    const bonus = 10 * centerDistance(pos.kingSq[1 - winner]) + 6 * (7 - kingDistance(pos.kingSq[0], pos.kingSq[1]));
    score += winner === WHITE ? bonus : -bonus;
  }
  return pos.turn === WHITE ? score : -score;
}

// ---- Elo -> behaviour (GUESS) -------------------------------------------
export function paramsFor(elo) {
  const e = Math.min(MAX_ELO, Math.max(MIN_ELO, elo));
  const weak = 1 - (e - MIN_ELO) / (MAX_ELO - MIN_ELO); // 1 at 300, 0 at 2000
  return {
    maxDepth: e < 600 ? 1 : e < 900 ? 2 : e < 1300 ? 3 : e < 1700 ? 4 : 5,
    noise: Math.round(300 * weak ** 1.5),  // centipawns of random error added to each root move
    blunder: 0.25 * weak ** 2,             // chance of playing a random legal move instead
    timeMs: e < 1300 ? 600 : 1500,
    nodeLimit: 300000,
  };
}

class Stop extends Error {}

function orderMoves(pos, moves) {
  const b = pos.board;
  const scored = moves.map((m) => {
    const victim = typeOf(b[moveTo(m)]), attacker = typeOf(b[moveFrom(m)]);
    return [m, (victim ? 10 * VALUE[victim] - VALUE[attacker] + 1000 : 0) + (movePromo(m) ? VALUE[movePromo(m)] : 0)];
  });
  scored.sort((x, y) => y[1] - x[1]);
  return scored.map((s) => s[0]);
}

class Search {
  constructor(pos, { timeMs, nodeLimit }, seen) {
    this.pos = pos;
    this.seen = seen; // Map: repetition key -> times it already occurred in the real game
    this.deadline = Date.now() + timeMs;
    this.nodeLimit = nodeLimit;
    this.nodes = 0;
  }

  tick() {
    if ((++this.nodes & 1023) === 0 && (Date.now() > this.deadline || this.nodes > this.nodeLimit)) throw new Stop();
  }

  quiesce(alpha, beta) {
    this.tick();
    const pos = this.pos;
    const stand = evaluate(pos);
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    for (const m of orderMoves(pos, pos.pseudoMoves(true))) {
      pos.make(m);
      if (pos.leftKingInCheck()) { pos.unmake(m); continue; }
      const score = -this.quiesce(-beta, -alpha);
      pos.unmake(m);
      if (score >= beta) return score;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  negamax(depth, alpha, beta, ply) {
    this.tick();
    const pos = this.pos;
    if (pos.halfmove >= 100) return 0;
    if (depth <= 0) return this.quiesce(alpha, beta);
    let legal = 0, best = -Infinity;
    for (const m of orderMoves(pos, pos.pseudoMoves())) {
      pos.make(m);
      if (pos.leftKingInCheck()) { pos.unmake(m); continue; }
      legal++;
      const score = -this.negamax(depth - 1, -beta, -alpha, ply + 1);
      pos.unmake(m);
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    if (!legal) return pos.inCheck() ? -MATE + ply : 0;
    return best;
  }

  // Scores every root move. Moves more than `margin` below the best are cut off early (their
  // returned score is only an upper bound and is flagged inexact); that is enough because
  // noise below can never lift them past the best move.
  root(moves, depth, margin) {
    const pos = this.pos;
    const results = [];
    let best = -Infinity;
    for (const m of moves) {
      pos.make(m);
      const floor = best === -Infinity ? -Infinity : best - margin;
      // Depth 1 would not otherwise see that this move ends the game.
      const over = !pos.legalMoves().length;
      let score = over ? (pos.inCheck() ? MATE : 0) : -this.negamax(depth - 1, -Infinity, -floor, 1);
      // Real-game repetitions: a third occurrence is a draw, a second is mildly discouraged so a
      // winning bot makes progress instead of shuffling. (Repeats inside the search tree are not tracked.)
      const times = score < MATE - 100 ? this.seen.get(pos.repetitionKey()) ?? 0 : 0;
      if (times >= 2) score = 0;
      else if (times === 1) score -= 40;
      pos.unmake(m);
      results.push({ m, score, exact: score > floor });
      if (score > best) best = score;
    }
    return results;
  }
}

function gaussian(rng) {
  return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
}

// Returns { from, to, promotion? } or null if there is no legal move.
// `history` is the list of repetition keys of the positions played so far (Game.keys).
export function chooseMove(fen, elo, { rng = Math.random, timeMs, maxDepth, history = [] } = {}) {
  const pos = Position.fromFen(fen);
  let moves = pos.legalMoves();
  if (!moves.length) return null;
  const p = paramsFor(elo);
  if (timeMs !== undefined) p.timeMs = timeMs;
  if (maxDepth !== undefined) p.maxDepth = maxDepth;
  if (moves.length === 1) return toApiMove(moves[0]);

  const seen = new Map();
  for (const k of history) seen.set(k, (seen.get(k) ?? 0) + 1);
  const search = new Search(pos, p, seen);
  const margin = p.noise * 3 + 1;
  let results = moves.map((m) => ({ m, score: 0, exact: true }));
  moves = orderMoves(pos, moves);
  for (let depth = 1; depth <= p.maxDepth; depth++) {
    try {
      results = search.root(moves, depth, margin);
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      break;
    }
    moves = results.slice().sort((a, b) => b.score - a.score).map((r) => r.m); // best first helps next depth
    if (results.some((r) => r.score >= MATE - 100)) break; // forced mate found
  }

  if (rng() < p.blunder) return toApiMove(moves[Math.floor(rng() * moves.length)]);
  let pick = null, pickScore = -Infinity;
  for (const r of results) {
    if (!r.exact) continue;
    // Mate scores are never blurred by noise (a blunder roll above can still skip them at low Elo).
    const s = Math.abs(r.score) >= MATE - 100 ? r.score : r.score + p.noise * gaussian(rng);
    if (s > pickScore) { pickScore = s; pick = r.m; }
  }
  return toApiMove(pick);
}
