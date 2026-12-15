# Chess vs bots

Single-player, chess.com-style chess in the browser. Pick a bot from 300 to 2000 Elo and play White, Black or random.
Plain JavaScript modules, no dependencies, no build step. Needs Node 18+ for the dev server and tests.

```
node serve.js        # then open http://localhost:8080
node --test          # rules (perft, special moves, draws) and bot tests
node tools/selfplay.js 800 1300 8   # bot vs bot match, prints the first bot's score
```

The page must be served over http (ES modules and Web Workers do not load from `file://`).
`?fen=<FEN>` in the URL starts from a given position, handy for testing promotion or endgames.

## Layout

| Path | Role |
| --- | --- |
| `src/engine/position.js` | Board, legal move generation, make/unmake, FEN. Checked against standard perft counts. |
| `src/engine/game.js` | `Game`: move validation by square name, SAN, undo, captures, resign, and every game-end rule. |
| `src/bot/bot.js` | `chooseMove(fen, elo, { history })`: alpha-beta search with Elo-based weakening. Reads a FEN only. |
| `src/bot/worker.js` | Runs the bot off the UI thread. |
| `src/ui/` | Board, drag and click input, promotion picker, move list. Only `botMove()` knows about the bot. |

The engine never imports the bot or the UI, and the bot never imports `Game` state. A multiplayer opponent or a rule
gimmick plugs in by calling `game.move({ from, to, promotion })` from somewhere other than `botMove()`, or by adding
rules in `Game`/`Position`.

## Rules implemented

Castling (through/out of/into check blocked, rights lost correctly), en passant (including the pinned-pawn case),
promotion with piece choice, check, checkmate, stalemate, insufficient material, threefold repetition, fifty-move rule,
resignation.

## Guesses and known limits

- **Elo is not calibrated.** The mapping in `paramsFor()` (search depth, random evaluation noise, chance of a random
  move) is hand-tuned. Self-play shows each step up wins clearly, but nothing was measured against rated players, so
  "1200" means "weaker than 1500", not an official rating.
- Draws are automatic: threefold repetition and the fifty-move rule (100 half-moves) end the game without a claim.
  No draw offers (the bot would have nothing to answer with).
- Insufficient material covers K v K, K+minor v K, and bishops all on one colour. Other dead positions are not detected.
- The bot does not use a transposition table, opening book or tablebase, and only searches repeats from the real game
  history, not inside its search tree.
- Pieces are Unicode glyphs, not chess.com artwork. No sounds, clocks, eval bar, hints or saved games.
- Take back removes your last move and the bot's reply.
