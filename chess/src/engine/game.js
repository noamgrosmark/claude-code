// Game state on top of Position: move validation by square names, SAN, history, undo,
// and every end-of-game rule. Knows nothing about bots, UI or networking, so a
// remote player, a bot or a scripted gimmick can all drive it through move().

import {
  Position, START_FEN, WHITE, BLACK, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
  FLAG_EP, FLAG_KCASTLE, FLAG_QCASTLE,
  colorOf, typeOf, moveFrom, moveTo, movePromo, moveFlag, squareName, squareFromName, fileOf, rankOf,
} from './position.js';

const PROMO_TYPE = { n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN };
const PROMO_LETTER = { [KNIGHT]: 'n', [BISHOP]: 'b', [ROOK]: 'r', [QUEEN]: 'q' };
const PIECE_LETTER = { [KNIGHT]: 'N', [BISHOP]: 'B', [ROOK]: 'R', [QUEEN]: 'Q', [KING]: 'K' };

// Thresholds are the auto-draw variants: threefold repetition and 50 moves (100 half-moves).
export const REPETITION_DRAW = 3;
export const FIFTY_MOVE_HALFMOVES = 100;

export function toApiMove(m) {
  const out = { from: squareName(moveFrom(m)), to: squareName(moveTo(m)) };
  if (movePromo(m)) out.promotion = PROMO_LETTER[movePromo(m)];
  return out;
}

export function insufficientMaterial(pos) {
  const minors = []; // [type, squareColor] of every non-king piece
  for (let sq = 0; sq < 64; sq++) {
    const t = typeOf(pos.board[sq]);
    if (!t || t === KING) continue;
    if (t === PAWN || t === ROOK || t === QUEEN) return false;
    minors.push([t, (fileOf(sq) + rankOf(sq)) & 1]);
  }
  if (minors.length <= 1) return true; // K v K, K+minor v K
  // Only bishops left, all on one square colour: nobody can mate.
  return minors.every(([t, c]) => t === BISHOP && c === minors[0][1]);
}

export class Game {
  constructor(fen = START_FEN) {
    this.startFen = fen;
    this.pos = Position.fromFen(fen);
    this.moves = [];      // packed ints, for undo
    this.sans = [];
    this.captured = []; // per ply: the captured piece { type, color } or null
    this.keys = [this.pos.repetitionKey()];
    this.resigned = null; // color that resigned
    this._status = null;
  }

  get turn() { return this.pos.turn === WHITE ? 'w' : 'b'; }
  fen() { return this.pos.toFen(); }
  inCheck() { return this.pos.inCheck(); }
  get history() { return this.sans.slice(); }

  // 64 entries from a1; each null or { type: 'p'|'n'|..., color: 'w'|'b' }.
  board() {
    return Array.from(this.pos.board, (p) => (p ? { type: 'xpnbrqk'[typeOf(p)], color: colorOf(p) === WHITE ? 'w' : 'b' } : null));
  }

  // Legal moves as { from, to, promotion? }; optionally only those from one square.
  legalMoves(from) {
    const sq = from === undefined ? -1 : squareFromName(from);
    return this.pos.legalMoves().filter((m) => sq < 0 || moveFrom(m) === sq).map(toApiMove);
  }

  lastMove() {
    return this.moves.length ? toApiMove(this.moves[this.moves.length - 1]) : null;
  }

  _find({ from, to, promotion }) {
    if (this.status().over) return null;
    const f = squareFromName(from), t = squareFromName(to);
    const promo = promotion ? PROMO_TYPE[promotion.toLowerCase()] ?? -1 : 0;
    return this.pos.legalMoves().find((m) => moveFrom(m) === f && moveTo(m) === t && movePromo(m) === promo) ?? null;
  }

  // Plays the move if legal and returns { san, ...move }, else null. A pawn move that reaches the
  // last rank needs `promotion`; without it the move is not found, so the caller must ask first.
  move(req) {
    const m = this._find(req);
    if (m === null) return null;
    const san = this._san(m);
    const victim = this.pos.board[moveTo(m)] || (moveFlag(m) === FLAG_EP ? PAWN | (this.pos.turn ^ 1) << 3 : 0);
    this.captured.push(victim ? { type: 'xpnbrqk'[typeOf(victim)], color: colorOf(victim) === WHITE ? 'w' : 'b' } : null);
    this.pos.make(m);
    this.moves.push(m);
    this.sans.push(san);
    this.keys.push(this.pos.repetitionKey());
    this._status = null;
    return { ...toApiMove(m), san, captured: this.captured[this.captured.length - 1]?.type };
  }

  needsPromotion(from, to) {
    const f = squareFromName(from), t = squareFromName(to);
    return this.pos.legalMoves().some((m) => moveFrom(m) === f && moveTo(m) === t && movePromo(m));
  }

  undo() {
    const m = this.moves.pop();
    if (m === undefined) return false;
    this.pos.unmake(m);
    this.sans.pop();
    this.captured.pop();
    this.keys.pop();
    this.resigned = null;
    this._status = null;
    return true;
  }

  resign(color) {
    if (this.status().over) return;
    this.resigned = color === 'w' ? WHITE : BLACK;
    this._status = null;
  }

  // { over, result: '1-0'|'0-1'|'1/2-1/2'|'*', winner: 'w'|'b'|null, reason }
  status() {
    if (this._status) return this._status;
    const done = (result, reason) => ({ over: true, result, winner: result === '1-0' ? 'w' : result === '0-1' ? 'b' : null, reason });
    let s;
    if (this.resigned !== null) s = this.resigned === WHITE ? done('0-1', 'resignation') : done('1-0', 'resignation');
    else if (!this.pos.legalMoves().length) {
      s = this.pos.inCheck() ? done(this.pos.turn === WHITE ? '0-1' : '1-0', 'checkmate') : done('1/2-1/2', 'stalemate');
    } else if (insufficientMaterial(this.pos)) s = done('1/2-1/2', 'insufficient material');
    else if (this.keys.filter((k) => k === this.keys[this.keys.length - 1]).length >= REPETITION_DRAW) s = done('1/2-1/2', 'threefold repetition');
    else if (this.pos.halfmove >= FIFTY_MOVE_HALFMOVES) s = done('1/2-1/2', 'fifty-move rule');
    else s = { over: false, result: '*', winner: null, reason: null };
    return (this._status = s);
  }

  _san(m) {
    const pos = this.pos, from = moveFrom(m), to = moveTo(m), flag = moveFlag(m);
    const type = typeOf(pos.board[from]);
    let san;
    if (flag === FLAG_KCASTLE) san = 'O-O';
    else if (flag === FLAG_QCASTLE) san = 'O-O-O';
    else {
      const capture = pos.board[to] !== 0 || flag === FLAG_EP;
      if (type === PAWN) san = (capture ? 'abcdefgh'[fileOf(from)] + 'x' : '') + squareName(to);
      else {
        const others = pos.legalMoves().filter((o) => o !== m && moveTo(o) === to && typeOf(pos.board[moveFrom(o)]) === type);
        let dis = '';
        if (others.length) {
          const sameFile = others.some((o) => fileOf(moveFrom(o)) === fileOf(from));
          const sameRank = others.some((o) => rankOf(moveFrom(o)) === rankOf(from));
          dis = !sameFile ? 'abcdefgh'[fileOf(from)] : !sameRank ? String(rankOf(from) + 1) : squareName(from);
        }
        san = PIECE_LETTER[type] + dis + (capture ? 'x' : '') + squareName(to);
      }
      if (movePromo(m)) san += '=' + PIECE_LETTER[movePromo(m)];
    }
    pos.make(m);
    if (pos.inCheck()) san += pos.legalMoves().length ? '+' : '#';
    pos.unmake(m);
    return san;
  }
}
