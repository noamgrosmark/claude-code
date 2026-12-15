// Browser UI. Talks to the engine (Game) for rules and to the bot only through a worker,
// so swapping the opponent (a remote player, a scripted gimmick) means replacing botMove().
import { Game } from '../engine/game.js';
import { MIN_ELO, MAX_ELO } from '../bot/bot.js';

const $ = (id) => document.getElementById(id);
const GLYPH = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const piece = (p, cls = '') => `<span class="piece ${p.color} ${cls}">${GLYPH[p.type]}︎</span>`;
const sqName = (i) => 'abcdefgh'[i & 7] + ((i >> 3) + 1);
const MIN_THINK_MS = 500; // so instant replies do not feel jarring

let game, human, botElo, flipped, selected = null, targets = new Map(), dragging = null, thinking = false, searchId = 0, viewOnly = false;

// ---- bot plumbing ---------------------------------------------------------
let worker, pending = new Map(), nextId = 0;
function askBot(fen, elo, history) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    try {
      worker ??= new Worker(new URL('../bot/worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => { pending.get(data.id)?.resolve(data.move); pending.delete(data.id); };
      worker.onerror = (e) => { e.preventDefault(); worker = null; for (const p of pending.values()) p.reject(e); pending.clear(); };
      worker.postMessage({ id, fen, elo, history });
    } catch (e) { pending.delete(id); reject(e); }
  }).catch(async () => (await import('../bot/bot.js')).chooseMove(fen, elo, { history })); // no module workers: think on the main thread
}

async function botMove() {
  const mine = ++searchId;
  thinking = true;
  render();
  const [move] = await Promise.all([askBot(game.fen(), botElo, game.keys), new Promise((r) => setTimeout(r, MIN_THINK_MS))]);
  if (mine !== searchId) return; // game was reset or a move was taken back meanwhile
  thinking = false;
  if (!move || !game.move(move)) throw new Error(`bot returned an unplayable move: ${JSON.stringify(move)}`);
  afterMove();
}

// ---- game flow ------------------------------------------------------------
function startGame(color, elo) {
  searchId++; // drop any answer still in flight
  game = new Game(new URLSearchParams(location.search).get('fen') ?? undefined); // ?fen=... starts from a position (for testing)
  human = color;
  botElo = elo;
  flipped = color === 'b';
  selected = null; targets = new Map(); thinking = false; viewOnly = false;
  $('setup').close(); $('over').close();
  $('play').hidden = false;
  render();
  if (game.turn !== human) botMove();
}

function afterMove() {
  selected = null; targets = new Map();
  render();
  const s = game.status();
  if (s.over) return showOver(s);
  if (game.turn !== human) botMove();
}

function showOver(s) {
  $('over-title').textContent = s.winner ? (s.winner === human ? 'You won!' : 'You lost') : 'Draw';
  $('over-reason').textContent = `${s.result} · ${s.reason}`;
  $('over').showModal();
}

function playHuman(from, to, promotion) {
  if (!game.move({ from, to, promotion })) return;
  afterMove();
}

function tryMove(from, to) {
  if (game.needsPromotion(from, to)) return askPromotion(from, to);
  playHuman(from, to);
}

function askPromotion(from, to) {
  const box = $('promo'), size = $('board').clientWidth / 8;
  const col = (to.charCodeAt(0) - 97), row = Number(to[1]) - 1;
  const x = flipped ? 7 - col : col;
  const top = (flipped ? row : 7 - row) === 0; // promotion square on the top edge -> list grows downwards
  box.style.left = `${x * size}px`;
  box.style.top = top ? '0' : 'auto';
  box.style.bottom = top ? 'auto' : '0';
  box.style.setProperty('--s', `${size}px`);
  box.innerHTML = ['q', 'n', 'r', 'b'].map((t) => `<button data-p="${t}" aria-label="Promote to ${t}">${piece({ type: t, color: human }, '')}</button>`).join('');
  box.hidden = false;
  box.onclick = (e) => {
    const t = e.target.closest('button')?.dataset.p;
    box.hidden = true;
    if (t) playHuman(from, to, t);
  };
}

// ---- rendering ------------------------------------------------------------
function render() {
  const board = game.board(), st = game.status(), last = game.lastMove();
  const checkSq = game.inCheck() ? board.findIndex((p) => p && p.type === 'k' && p.color === game.turn) : -1;
  const myTurn = !st.over && game.turn === human && !thinking && !viewOnly;
  const el = $('board');
  el.style.setProperty('--s', `${el.clientWidth / 8}px`);
  let html = '';
  for (let i = 0; i < 64; i++) {
    const idx = flipped ? 63 - i : i; // visual order is rank 8 -> 1, so mirror the index
    const sq = (7 - (idx >> 3)) * 8 + (idx & 7);
    const f = sq & 7, r = sq >> 3, p = board[sq];
    const cls = ['sq', (f + r) % 2 ? 'light' : 'dark'];
    if (last && (sqName(sq) === last.from || sqName(sq) === last.to)) cls.push('last');
    if (sq === selected) cls.push('sel');
    if (sq === checkSq) cls.push('check');
    if (targets.has(sq)) cls.push('target', ...(p || targets.get(sq) === 'ep' ? ['cap'] : []));
    if (myTurn && p && p.color === human) cls.push('mine');
    const showFile = (flipped ? r === 7 : r === 0), showRank = (flipped ? f === 7 : f === 0);
    html += `<div class="${cls.join(' ')}" data-sq="${sq}">${showRank ? `<span class="coord r">${r + 1}</span>` : ''}${showFile ? `<span class="coord f">${'abcdefgh'[f]}</span>` : ''}${p ? piece(p) : ''}</div>`;
  }
  el.innerHTML = html;
  renderPlayers(board);
  renderMoves();
  $('status').textContent = st.over ? `${st.result} · ${st.reason}` : thinking ? 'Bot is thinking…' : game.turn === human ? `Your move${game.inCheck() ? ' (check)' : ''}` : '';
  $('undo').disabled = !game.moves.length;
  $('resign').disabled = st.over;
}

function renderPlayers(board) {
  // Pieces each side has captured, from the engine's capture log (correct through promotions).
  const caps = { w: [], b: [] };
  for (const c of game.captured) if (c) caps[c.color === 'w' ? 'b' : 'w'].push(c);
  const score = (side) => caps[side].reduce((n, c) => n + VALUE[c.type], 0);
  const row = (side) => {
    const isBot = side !== human;
    const list = caps[side].slice().sort((a, b) => VALUE[b.type] - VALUE[a.type]);
    const adv = score(side) - score(side === 'w' ? 'b' : 'w');
    return `<span class="name">${isBot ? `Bot ${botElo}` : 'You'}</span><span class="lost">${list.map((c) => piece(c, 'small')).join('')}</span>${adv > 0 ? `<span class="adv">+${adv}</span>` : ''}${isBot && thinking ? '<span class="think">thinking…</span>' : ''}`;
  };
  const bottom = flipped ? 'b' : 'w';
  $('bottom-player').innerHTML = row(bottom);
  $('top-player').innerHTML = row(bottom === 'w' ? 'b' : 'w');
}

function renderMoves() {
  const h = game.history;
  let html = '';
  for (let i = 0; i < h.length; i += 2) {
    const cur = (j) => (j === h.length - 1 ? ' class="cur"' : '');
    html += `<li><span class="n">${i / 2 + 1}.</span><span${cur(i)}>${h[i]}</span><span${cur(i + 1)}>${h[i + 1] ?? ''}</span></li>`;
  }
  const list = $('moves');
  list.innerHTML = html;
  list.scrollTop = list.scrollHeight;
}

// ---- input: click-to-move and drag-and-drop ---------------------------------
function squareAt(x, y) {
  const el = document.elementFromPoint(x, y)?.closest('.sq');
  return el ? Number(el.dataset.sq) : null;
}

function select(sq) {
  selected = sq;
  targets = new Map();
  for (const m of game.legalMoves(sqName(sq))) {
    const to = 'abcdefgh'.indexOf(m.to[0]) + (Number(m.to[1]) - 1) * 8;
    const epCapture = game.board()[sq].type === 'p' && m.from[0] !== m.to[0] && !game.board()[to];
    targets.set(to, epCapture ? 'ep' : 'move');
  }
}

$('board').addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || game.status().over || game.turn !== human || thinking || viewOnly) return;
  const sq = squareAt(e.clientX, e.clientY);
  if (sq === null) return;
  if (selected !== null && targets.has(sq)) return tryMove(sqName(selected), sqName(sq));
  const p = game.board()[sq];
  if (p && p.color === human) {
    select(sq);
    render();
    const ghost = document.createElement('div');
    ghost.className = 'ghost';
    ghost.style.setProperty('--s', `${$('board').clientWidth / 8}px`);
    ghost.innerHTML = piece(p);
    dragging = { from: sq, ghost, moved: false, startX: e.clientX, startY: e.clientY };
    $('board').setPointerCapture(e.pointerId);
    e.preventDefault();
  } else {
    selected = null; targets = new Map();
    render();
  }
});

$('board').addEventListener('pointermove', (e) => {
  if (!dragging) return;
  if (!dragging.moved && Math.hypot(e.clientX - dragging.startX, e.clientY - dragging.startY) > 4) {
    dragging.moved = true;
    document.body.append(dragging.ghost);
    $('board').querySelector(`[data-sq="${dragging.from}"] .piece`).style.opacity = '.3';
  }
  dragging.ghost.style.left = `${e.clientX}px`;
  dragging.ghost.style.top = `${e.clientY}px`;
});

function endDrag(e, cancel) {
  if (!dragging) return;
  const { from, ghost, moved } = dragging;
  dragging = null;
  ghost.remove();
  if (!moved) return; // plain click: keep the piece selected
  const to = cancel ? null : squareAt(e.clientX, e.clientY);
  if (to !== null && targets.has(to)) return tryMove(sqName(from), sqName(to));
  selected = null; targets = new Map();
  render();
}
$('board').addEventListener('pointerup', (e) => endDrag(e, false));
$('board').addEventListener('pointercancel', (e) => endDrag(e, true));

// ---- buttons and setup ------------------------------------------------------
$('flip').onclick = () => { flipped = !flipped; render(); };
$('new').onclick = () => { searchId++; $('setup').showModal(); };
$('resign').onclick = () => { searchId++; thinking = false; game.resign(human); render(); showOver(game.status()); };
$('undo').onclick = () => {
  searchId++; thinking = false; viewOnly = false;
  $('over').close();
  // Back to the human's turn: remove the bot's reply too if it has answered.
  game.undo();
  if (game.turn !== human && game.moves.length) game.undo();
  selected = null; targets = new Map();
  render();
  if (game.turn !== human) botMove();
};
$('rematch').onclick = () => startGame(human === 'w' ? 'b' : 'w', botElo);
$('over-new').onclick = () => { $('over').close(); $('setup').showModal(); };
$('over-close').onclick = () => { viewOnly = true; $('over').close(); render(); };

const eloInput = $('elo');
const syncElo = () => {
  $('elo-label').textContent = eloInput.value;
  for (const b of $('presets').children) b.classList.toggle('on', b.dataset.elo === eloInput.value);
};
eloInput.min = MIN_ELO; eloInput.max = MAX_ELO;
for (const v of [300, 600, 900, 1200, 1500, 1800, 2000]) {
  const b = document.createElement('button');
  b.type = 'button'; b.dataset.elo = String(v); b.textContent = v;
  b.onclick = () => { eloInput.value = v; syncElo(); };
  $('presets').append(b);
}
eloInput.oninput = syncElo;
syncElo();
$('setup-form').addEventListener('submit', () => {
  const pick = new FormData($('setup-form')).get('color');
  startGame(pick === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : pick, Number(eloInput.value));
});
new ResizeObserver(() => game && render()).observe($('board'));
$('setup').addEventListener('cancel', (e) => { if (!game) e.preventDefault(); });
$('setup').showModal();
