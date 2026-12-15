import { Sfx } from './audio.js';
import { Input } from './input.js';
import { Game } from './game.js';
import { Menu } from './ui.js';
import { BotBrain } from './bots.js';

const canvas = document.getElementById('c');
const sfx = new Sfx(), input = new Input(); input.bindTouch();
let game, menu;
try {
  game = new Game(canvas, sfx, input);
  menu = new Menu(game, sfx);
  window.__dirtrush = { game, menu, sfx, BotBrain };
  game.frameLoop();
  setTimeout(() => { const l = document.getElementById('loading'); if (l) l.classList.add('hidden'); }, 300);
} catch (e) {
  console.error(e);
  const m = document.getElementById('loadMsg'); if (m) m.textContent = 'Could not start: ' + e.message + ' (WebGL needed)';
}
window.addEventListener('pointerdown', () => { window.focus(); sfx.resume(); });
