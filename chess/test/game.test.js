import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/engine/game.js';

const play = (g, sans) => {
  for (const s of sans) {
    const [from, to, promotion] = [s.slice(0, 2), s.slice(2, 4), s[4]];
    assert.ok(g.move({ from, to, promotion }), `illegal ${s}`);
  }
};

test('fool\'s mate is checkmate, black wins', () => {
  const g = new Game();
  play(g, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  assert.deepEqual(g.status(), { over: true, result: '0-1', winner: 'b', reason: 'checkmate' });
  assert.equal(g.history.at(-1), 'Qh4#');
  assert.equal(g.move({ from: 'a2', to: 'a3' }), null, 'no moves after game over');
});

test('stalemate', () => {
  const g = new Game('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.equal(g.status().reason, 'stalemate');
  assert.equal(g.status().result, '1/2-1/2');
});

test('castling both sides, rights lost after king move, not through check', () => {
  const g = new Game('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.ok(g.legalMoves('e1').some((m) => m.to === 'g1') && g.legalMoves('e1').some((m) => m.to === 'c1'));
  assert.equal(g.move({ from: 'e1', to: 'g1' }).san, 'O-O');
  assert.equal(g.board()[5].type, 'r');
  const h = new Game('r3k2r/8/8/8/8/5r2/8/R3K2R w KQkq - 0 1'); // f3 rook attacks f1
  assert.ok(!h.legalMoves('e1').some((m) => m.to === 'g1'), 'cannot pass through f1');
  assert.ok(h.legalMoves('e1').some((m) => m.to === 'c1'));
  const i = new Game('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  play(i, ['e1e2', 'a8a7', 'e2e1', 'a7a8']);
  assert.ok(!i.legalMoves('e1').some((m) => m.to === 'g1' || m.to === 'c1'), 'rights gone');
});

test('en passant only right after the double push', () => {
  const g = new Game();
  play(g, ['e2e4', 'a7a6', 'e4e5', 'd7d5']);
  const ep = g.legalMoves('e5').find((m) => m.to === 'd6');
  assert.ok(ep);
  assert.equal(g.move(ep).san, 'exd6');
  assert.equal(g.board()[35], null, 'captured pawn removed');
  const h = new Game();
  play(h, ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'h2h3', 'h7h6']);
  assert.ok(!h.legalMoves('e5').some((m) => m.to === 'd6'), 'ep expired');
});

test('en passant cannot expose own king', () => {
  const g = new Game('8/8/8/K2pP2r/8/8/8/7k w - d6 0 1');
  assert.ok(!g.legalMoves('e5').some((m) => m.to === 'd6'));
});

test('promotion requires and honours piece choice', () => {
  const g = new Game('8/P6k/8/8/8/8/8/K7 w - - 0 1');
  assert.ok(g.needsPromotion('a7', 'a8'));
  assert.equal(g.move({ from: 'a7', to: 'a8' }), null);
  assert.equal(g.move({ from: 'a7', to: 'a8', promotion: 'n' }).san, 'Na8=N'.replace('Na8', 'a8'));
  assert.equal(g.board()[56].type, 'n');
  g.undo();
  assert.equal(g.board()[48].type, 'p');
});

test('check is flagged in SAN and by inCheck()', () => {
  const g = new Game();
  play(g, ['e2e4', 'f7f5', 'd1h5']);
  assert.equal(g.history.at(-1), 'Qh5+');
  assert.ok(g.inCheck());
  assert.deepEqual(g.legalMoves().map((m) => m.from + m.to).sort(), ['g7g6']);
});

test('SAN disambiguation', () => {
  const g = new Game('4k3/8/8/8/8/8/4K3/R6R w - - 0 1');
  assert.equal(g.move({ from: 'a1', to: 'd1' }).san, 'Rad1');
  const h = new Game('4k3/8/8/8/8/2N3N1/8/4K3 w - - 0 1');
  assert.equal(h.move({ from: 'c3', to: 'e4' }).san, 'Nce4');
});

test('threefold repetition', () => {
  const g = new Game();
  play(g, ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1']);
  assert.equal(g.status().over, false);
  play(g, ['f6g8']);
  assert.equal(g.status().reason, 'threefold repetition');
});

test('fifty-move rule', () => {
  const g = new Game('4k3/8/8/8/8/8/R7/4K3 w - - 99 80');
  assert.equal(g.status().over, false);
  g.move({ from: 'a2', to: 'a3' });
  assert.equal(g.status().reason, 'fifty-move rule');
  const h = new Game('4k3/8/8/8/8/8/P7/4K3 w - - 99 80'); // pawn move resets the clock
  h.move({ from: 'a2', to: 'a3' });
  assert.equal(h.status().over, false);
});

test('insufficient material', () => {
  assert.equal(new Game('8/8/8/4k3/8/8/8/4K3 w - - 0 1').status().reason, 'insufficient material');
  assert.equal(new Game('8/8/8/4k3/8/8/8/3NK3 w - - 0 1').status().over, true);
  assert.equal(new Game('8/8/8/4k3/8/8/8/2B1K2b w - - 0 1').status().over, false, 'opposite-colour bishops');
  assert.equal(new Game('8/8/8/4k3/8/8/8/2B1K1b1 w - - 0 1').status().over, true, 'same-colour bishops');
  assert.equal(new Game('8/8/8/4k3/8/8/8/3NK1N1 w - - 0 1').status().over, false, 'two knights can still mate in theory');
  assert.equal(new Game('8/8/8/4k3/8/8/P7/4K3 w - - 0 1').status().over, false);
});

test('resign and undo', () => {
  const g = new Game();
  g.move({ from: 'e2', to: 'e4' });
  g.resign('b');
  assert.deepEqual([g.status().result, g.status().reason], ['1-0', 'resignation']);
  g.undo();
  assert.equal(g.status().over, false);
  assert.equal(g.fen(), 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
});

test('illegal moves rejected', () => {
  const g = new Game();
  assert.equal(g.move({ from: 'e2', to: 'e5' }), null);
  assert.equal(g.move({ from: 'e7', to: 'e5' }), null, 'wrong side');
  assert.equal(g.move({ from: 'a1', to: 'a3' }), null);
});

test('captured pieces tracked incl. en passant, restored on undo', () => {
  const g = new Game();
  play(g, ['e2e4', 'd7d5', 'e4d5', 'g8f6', 'd5d6', 'e7d6']);
  assert.deepEqual(g.captured.filter(Boolean).map((c) => c.color + c.type), ['bp', 'wp']);
  const h = new Game();
  play(h, ['e2e4', 'a7a6', 'e4e5', 'd7d5']);
  const r = h.move({ from: 'e5', to: 'd6' });
  assert.equal(r.captured, 'p');
  h.undo();
  assert.equal(h.captured.filter(Boolean).length, 0);
});
