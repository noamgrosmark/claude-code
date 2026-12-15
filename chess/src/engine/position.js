// Rules core: board state, legal move generation, make/unmake, FEN.
// No dependency on the bot or the UI. Squares are 0..63 with a1 = 0, h1 = 7, a8 = 56.
// A move is a packed int: from | to << 6 | promoType << 12 | flag << 15.

export const WHITE = 0;
export const BLACK = 1;
export const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
// A piece is type | color << 3 (white 1..6, black 9..14); 0 is an empty square.
export const colorOf = (p) => p >> 3;
export const typeOf = (p) => p & 7;

export const CASTLE_WK = 1, CASTLE_WQ = 2, CASTLE_BK = 4, CASTLE_BQ = 8;
export const FLAG_DOUBLE = 1, FLAG_EP = 2, FLAG_KCASTLE = 3, FLAG_QCASTLE = 4;

export const moveFrom = (m) => m & 63;
export const moveTo = (m) => (m >> 6) & 63;
export const movePromo = (m) => (m >> 12) & 7;
export const moveFlag = (m) => (m >> 15) & 7;
export const packMove = (from, to, promo = 0, flag = 0) => from | (to << 6) | (promo << 12) | (flag << 15);

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const fileOf = (sq) => sq & 7;
export const rankOf = (sq) => sq >> 3;
export const squareName = (sq) => 'abcdefgh'[sq & 7] + ((sq >> 3) + 1);
export const squareFromName = (s) => {
  if (!/^[a-h][1-8]$/.test(s)) throw new Error(`bad square: ${s}`);
  return (s.charCodeAt(1) - 49) * 8 + (s.charCodeAt(0) - 97);
};

const PIECE_CHARS = { p: PAWN, n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN, k: KING };
export const PROMO_CHARS = 'xpnbrqk'; // index by piece type; only n b r q are used

// ---- precomputed tables -------------------------------------------------
const ORTHO = [[0, 1], [0, -1], [1, 0], [-1, 0]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const RAYS = []; // RAYS[sq][0..3] orthogonal, [4..7] diagonal; each a list of squares outward
const KNIGHT_TARGETS = [];
const KING_TARGETS = [];
const PAWN_ATTACKS = [[], []]; // PAWN_ATTACKS[color][sq]

for (let sq = 0; sq < 64; sq++) {
  const f = sq & 7, r = sq >> 3;
  RAYS[sq] = [...ORTHO, ...DIAG].map(([df, dr]) => {
    const ray = [];
    for (let nf = f + df, nr = r + dr; nf >= 0 && nf < 8 && nr >= 0 && nr < 8; nf += df, nr += dr) ray.push(nr * 8 + nf);
    return ray;
  });
  const at = (deltas) => deltas.map(([df, dr]) => [f + df, r + dr]).filter(([nf, nr]) => nf >= 0 && nf < 8 && nr >= 0 && nr < 8).map(([nf, nr]) => nr * 8 + nf);
  KNIGHT_TARGETS[sq] = at([[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]);
  KING_TARGETS[sq] = at([...ORTHO, ...DIAG]);
  PAWN_ATTACKS[WHITE][sq] = at([[-1, 1], [1, 1]]);
  PAWN_ATTACKS[BLACK][sq] = at([[-1, -1], [1, -1]]);
}

// Moving from or to one of these squares removes the listed castling rights.
const CASTLE_MASK = new Array(64).fill(15);
CASTLE_MASK[4] = 15 & ~(CASTLE_WK | CASTLE_WQ);
CASTLE_MASK[0] = 15 & ~CASTLE_WQ;
CASTLE_MASK[7] = 15 & ~CASTLE_WK;
CASTLE_MASK[60] = 15 & ~(CASTLE_BK | CASTLE_BQ);
CASTLE_MASK[56] = 15 & ~CASTLE_BQ;
CASTLE_MASK[63] = 15 & ~CASTLE_BK;

export class Position {
  constructor() {
    this.board = new Int8Array(64);
    this.turn = WHITE;
    this.castling = 0;
    this.ep = -1; // square a pawn can capture onto en passant, set after every double push
    this.halfmove = 0;
    this.fullmove = 1;
    this.kingSq = [-1, -1];
    this._undo = []; // flat stack: captured, castling, ep, halfmove per move
  }

  static fromFen(fen = START_FEN) {
    const pos = new Position();
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) throw new Error(`bad FEN: ${fen}`);
    const rows = parts[0].split('/');
    if (rows.length !== 8) throw new Error(`bad FEN placement: ${fen}`);
    rows.forEach((row, i) => {
      let file = 0;
      const rank = 7 - i;
      for (const ch of row) {
        if (/[1-8]/.test(ch)) { file += +ch; continue; }
        const type = PIECE_CHARS[ch.toLowerCase()];
        if (!type || file > 7) throw new Error(`bad FEN placement: ${fen}`);
        const color = ch === ch.toLowerCase() ? BLACK : WHITE;
        const sq = rank * 8 + file++;
        pos.board[sq] = type | (color << 3);
        if (type === KING) pos.kingSq[color] = sq;
      }
      if (file !== 8) throw new Error(`bad FEN rank: ${row}`);
    });
    if (pos.kingSq[WHITE] < 0 || pos.kingSq[BLACK] < 0) throw new Error('FEN needs both kings');
    pos.turn = parts[1] === 'b' ? BLACK : WHITE;
    for (const ch of parts[2]) pos.castling |= { K: CASTLE_WK, Q: CASTLE_WQ, k: CASTLE_BK, q: CASTLE_BQ }[ch] ?? 0;
    pos.ep = parts[3] === '-' ? -1 : squareFromName(parts[3]);
    pos.halfmove = parseInt(parts[4] ?? '0', 10) || 0;
    pos.fullmove = parseInt(parts[5] ?? '1', 10) || 1;
    return pos;
  }

  toFen() {
    let placement = '';
    for (let rank = 7; rank >= 0; rank--) {
      let empty = 0;
      for (let file = 0; file < 8; file++) {
        const p = this.board[rank * 8 + file];
        if (!p) { empty++; continue; }
        if (empty) { placement += empty; empty = 0; }
        const ch = 'xpnbrqk'[typeOf(p)];
        placement += colorOf(p) === WHITE ? ch.toUpperCase() : ch;
      }
      if (empty) placement += empty;
      if (rank) placement += '/';
    }
    const c = this.castling;
    const castle = (c & CASTLE_WK ? 'K' : '') + (c & CASTLE_WQ ? 'Q' : '') + (c & CASTLE_BK ? 'k' : '') + (c & CASTLE_BQ ? 'q' : '') || '-';
    return `${placement} ${this.turn === WHITE ? 'w' : 'b'} ${castle} ${this.ep < 0 ? '-' : squareName(this.ep)} ${this.halfmove} ${this.fullmove}`;
  }

  // Repetition key: placement, side, castling, and the en passant square only if that capture is legal.
  repetitionKey() {
    const fen = this.toFen().split(' ');
    let ep = '-';
    if (this.ep >= 0 && this.legalMoves().some((m) => moveFlag(m) === FLAG_EP)) ep = fen[3];
    return `${fen[0]} ${fen[1]} ${fen[2]} ${ep}`;
  }

  isAttacked(sq, by) {
    const b = this.board;
    for (const s of PAWN_ATTACKS[by ^ 1][sq]) if (b[s] === (PAWN | (by << 3))) return true;
    const knight = KNIGHT | (by << 3);
    for (const s of KNIGHT_TARGETS[sq]) if (b[s] === knight) return true;
    const king = KING | (by << 3);
    for (const s of KING_TARGETS[sq]) if (b[s] === king) return true;
    const rays = RAYS[sq];
    for (let d = 0; d < 8; d++) {
      for (const s of rays[d]) {
        const p = b[s];
        if (!p) continue;
        if (colorOf(p) === by) {
          const t = typeOf(p);
          if (t === QUEEN || (d < 4 ? t === ROOK : t === BISHOP)) return true;
        }
        break;
      }
    }
    return false;
  }

  inCheck() {
    return this.isAttacked(this.kingSq[this.turn], this.turn ^ 1);
  }

  // Pseudo-legal moves (may leave own king in check). captureOnly includes promotions.
  pseudoMoves(captureOnly = false, out = []) {
    const b = this.board, us = this.turn, them = us ^ 1;
    const forward = us === WHITE ? 8 : -8;
    const startRank = us === WHITE ? 1 : 6;
    const promoRank = us === WHITE ? 6 : 1;
    for (let from = 0; from < 64; from++) {
      const p = b[from];
      if (!p || colorOf(p) !== us) continue;
      const t = typeOf(p);
      if (t === PAWN) {
        const rank = from >> 3;
        const one = from + forward;
        if (!b[one]) {
          if (rank === promoRank) for (let promo = QUEEN; promo >= KNIGHT; promo--) out.push(packMove(from, one, promo));
          else if (!captureOnly) {
            out.push(packMove(from, one));
            const two = one + forward;
            if (rank === startRank && !b[two]) out.push(packMove(from, two, 0, FLAG_DOUBLE));
          }
        }
        for (const to of PAWN_ATTACKS[us][from]) {
          const target = b[to];
          if (target && colorOf(target) === them) {
            if (rank === promoRank) for (let promo = QUEEN; promo >= KNIGHT; promo--) out.push(packMove(from, to, promo));
            else out.push(packMove(from, to));
          } else if (!target && to === this.ep) out.push(packMove(from, to, 0, FLAG_EP));
        }
      } else if (t === KNIGHT || t === KING) {
        for (const to of t === KNIGHT ? KNIGHT_TARGETS[from] : KING_TARGETS[from]) {
          const target = b[to];
          if (!target ? !captureOnly : colorOf(target) === them) out.push(packMove(from, to));
        }
      } else {
        const rays = RAYS[from];
        for (let d = t === BISHOP ? 4 : 0, end = t === ROOK ? 4 : 8; d < end; d++) {
          for (const to of rays[d]) {
            const target = b[to];
            if (!target) { if (!captureOnly) out.push(packMove(from, to)); continue; }
            if (colorOf(target) === them) out.push(packMove(from, to));
            break;
          }
        }
      }
    }
    if (!captureOnly) this._castleMoves(out);
    return out;
  }

  _castleMoves(out) {
    const b = this.board, us = this.turn, them = us ^ 1;
    const base = us === WHITE ? 0 : 56;
    const king = KING | (us << 3), rook = ROOK | (us << 3);
    if (b[base + 4] !== king) return;
    const kRight = us === WHITE ? CASTLE_WK : CASTLE_BK;
    const qRight = us === WHITE ? CASTLE_WQ : CASTLE_BQ;
    if (!(this.castling & (kRight | qRight)) || this.isAttacked(base + 4, them)) return;
    if ((this.castling & kRight) && b[base + 7] === rook && !b[base + 5] && !b[base + 6]
      && !this.isAttacked(base + 5, them) && !this.isAttacked(base + 6, them)) {
      out.push(packMove(base + 4, base + 6, 0, FLAG_KCASTLE));
    }
    if ((this.castling & qRight) && b[base] === rook && !b[base + 1] && !b[base + 2] && !b[base + 3]
      && !this.isAttacked(base + 3, them) && !this.isAttacked(base + 2, them)) {
      out.push(packMove(base + 4, base + 2, 0, FLAG_QCASTLE));
    }
  }

  make(m) {
    const b = this.board, us = this.turn;
    const from = moveFrom(m), to = moveTo(m), promo = movePromo(m), flag = moveFlag(m);
    const piece = b[from];
    let captured = b[to];
    if (flag === FLAG_EP) {
      const capSq = to + (us === WHITE ? -8 : 8);
      captured = b[capSq];
      b[capSq] = 0;
    }
    this._undo.push(captured, this.castling, this.ep, this.halfmove);
    b[from] = 0;
    b[to] = promo ? promo | (us << 3) : piece;
    if (flag === FLAG_KCASTLE) { b[to + 1] = 0; b[to - 1] = ROOK | (us << 3); }
    else if (flag === FLAG_QCASTLE) { b[to - 2] = 0; b[to + 1] = ROOK | (us << 3); }
    if (typeOf(piece) === KING) this.kingSq[us] = to;
    this.castling &= CASTLE_MASK[from] & CASTLE_MASK[to];
    this.ep = flag === FLAG_DOUBLE ? (from + to) >> 1 : -1;
    this.halfmove = typeOf(piece) === PAWN || captured ? 0 : this.halfmove + 1;
    if (us === BLACK) this.fullmove++;
    this.turn = us ^ 1;
  }

  unmake(m) {
    const b = this.board;
    const from = moveFrom(m), to = moveTo(m), promo = movePromo(m), flag = moveFlag(m);
    this.halfmove = this._undo.pop();
    this.ep = this._undo.pop();
    this.castling = this._undo.pop();
    const captured = this._undo.pop();
    const us = this.turn ^ 1;
    this.turn = us;
    if (us === BLACK) this.fullmove--;
    const moved = promo ? PAWN | (us << 3) : b[to];
    b[from] = moved;
    b[to] = 0;
    if (flag === FLAG_EP) b[to + (us === WHITE ? -8 : 8)] = captured;
    else b[to] = captured;
    if (flag === FLAG_KCASTLE) { b[to - 1] = 0; b[to + 1] = ROOK | (us << 3); }
    else if (flag === FLAG_QCASTLE) { b[to + 1] = 0; b[to - 2] = ROOK | (us << 3); }
    if (typeOf(moved) === KING) this.kingSq[us] = from;
  }

  // True if the move just made (by the side that is no longer to move) left its own king attacked.
  leftKingInCheck() {
    const us = this.turn ^ 1;
    return this.isAttacked(this.kingSq[us], this.turn);
  }

  legalMoves() {
    const moves = this.pseudoMoves();
    const legal = [];
    for (const m of moves) {
      this.make(m);
      if (!this.leftKingInCheck()) legal.push(m);
      this.unmake(m);
    }
    return legal;
  }

  perft(depth) {
    if (depth === 0) return 1;
    let n = 0;
    for (const m of this.pseudoMoves()) {
      this.make(m);
      if (!this.leftKingInCheck()) n += depth === 1 ? 1 : this.perft(depth - 1);
      this.unmake(m);
    }
    return n;
  }
}
