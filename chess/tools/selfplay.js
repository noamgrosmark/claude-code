// Usage: node tools/selfplay.js <eloA> <eloB> [games=6]
// Plays bot A against bot B (colours alternate) and prints A's score. For tuning only.
import { Game } from '../src/engine/game.js';
import { chooseMove } from '../src/bot/bot.js';

const [a, b, games = 6] = process.argv.slice(2).map(Number);
let score = 0;
const line = [];
for (let i = 0; i < games; i++) {
  const g = new Game();
  const aWhite = i % 2 === 0;
  while (!g.status().over && g.history.length < 300) {
    const elo = (g.turn === 'w') === aWhite ? a : b;
    const mv = chooseMove(g.fen(), elo);
    if (!g.move(mv)) throw new Error(`bot played illegal move ${JSON.stringify(mv)} at ${g.fen()}`);
  }
  const r = g.status().result;
  const s = r === '*' || r === '1/2-1/2' ? 0.5 : (r === '1-0') === aWhite ? 1 : 0;
  score += s;
  line.push(`${aWhite ? 'W' : 'B'}:${r === '*' ? 'cap' : r}(${g.status().reason ?? 'move cap'})`);
}
console.log(`${a} vs ${b}: ${score}/${games}  ${line.join(' ')}`);
