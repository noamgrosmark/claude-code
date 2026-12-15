import * as THREE from 'three';
import { rng } from './util.js';

// ---- helpers (canvas painters) ----
const S = 512;
function newCanvas(w = S, h = S) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function poly(g, pts, fill) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); g.fillStyle = fill; g.fill(); }
function noiseOverlay(g, w, h, amt, seed = 1) {
  const r = rng(seed);
  for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,255,255'},${r() * amt})`; g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3); }
}
function snow(g, x, y, r, col = '#fff') {
  g.strokeStyle = col; g.lineWidth = Math.max(1.5, r * 0.12); g.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.stroke();
    const bx = x + Math.cos(a) * r * 0.6, by = y + Math.sin(a) * r * 0.6;
    for (const d of [-0.6, 0.6]) { g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + Math.cos(a + d) * r * 0.3, by + Math.sin(a + d) * r * 0.3); g.stroke(); }
  }
}

export const SKINS = [
  {
    id: 'orange', name: 'Factory Orange', group: 'STANDARD', base: '#ff6a00', rim: '#15151a', seat: '#16161a', suit: '#ff6a00', pants: '#18181c', helmet: '#ff6a00', plate: '#ffffff', extras: ['handguards'],
    draw(g) {
      g.fillStyle = '#ff6a00'; g.fillRect(0, 0, S, S);
      poly(g, [[0, 330], [S, 120], [S, 210], [0, 440]], '#15151a'); poly(g, [[0, 455], [S, 232], [S, 250], [0, 475]], '#fff');
      poly(g, [[0, 60], [220, 0], [300, 0], [0, 130]], '#15151a');
    },
  },
  {
    id: 'blue', name: 'Blue Streak', group: 'STANDARD', base: '#1456ff', rim: '#d9b43b', seat: '#0c1230', suit: '#1456ff', pants: '#f3f5ff', helmet: '#ffffff', plate: '#ffd400', extras: [],
    draw(g) {
      const gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, '#2a6bff'); gr.addColorStop(1, '#0a2fb8'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, 300); g.bezierCurveTo(160, 200, 340, 420, S, 250); g.lineTo(S, 340); g.bezierCurveTo(340, 500, 160, 300, 0, 400); g.closePath(); g.fill();
      g.strokeStyle = '#ffd400'; g.lineWidth = 8; g.beginPath(); g.moveTo(0, 430); g.bezierCurveTo(160, 330, 340, 540, S, 362); g.stroke();
    },
  },
  {
    id: 'green', name: 'Mean Green', group: 'STANDARD', base: '#2bd01f', rim: '#101010', seat: '#0d0d0d', suit: '#2bd01f', pants: '#111', helmet: '#111', plate: '#111', extras: ['handguards', 'disc'],
    draw(g) {
      g.fillStyle = '#2bd01f'; g.fillRect(0, 0, S, S);
      g.fillStyle = '#0b0b0b';
      for (let i = 0; i < 5; i++) { const y = 60 + i * 95; g.beginPath(); g.moveTo(0, y); g.lineTo(150, y - 25); g.lineTo(120, y + 5); g.lineTo(300, y - 10); g.lineTo(240, y + 22); g.lineTo(S, y + 30); g.lineTo(S, y + 70); g.lineTo(0, y + 48); g.closePath(); g.fill(); }
    },
  },
  {
    id: 'red', name: 'Red Rocket', group: 'STANDARD', base: '#e11919', rim: '#f2f2f2', seat: '#1a1a1a', suit: '#e11919', pants: '#1a1a1a', helmet: '#f2f2f2', plate: '#f2f2f2', extras: ['roundplate'],
    draw(g) {
      g.fillStyle = '#e11919'; g.fillRect(0, 0, S, S);
      poly(g, [[190, 0], [330, 0], [270, 200], [390, 200], [150, S], [220, 270], [120, 270]], '#fff');
      poly(g, [[210, 0], [290, 0], [240, 170], [330, 170], [175, 440], [225, 250], [140, 250]], '#ffd400');
    },
  },
  {
    id: 'hornet', name: 'Hornet', group: 'STANDARD', base: '#ffcf00', rim: '#111', seat: '#151515', suit: '#ffcf00', pants: '#111', helmet: '#111', plate: '#111', extras: ['stinger'],
    draw(g) {
      g.fillStyle = '#ffcf00'; g.fillRect(0, 0, S, S); g.fillStyle = '#111';
      for (let i = -2; i < 7; i++) { g.save(); g.translate(0, i * 90); g.transform(1, -0.45, 0, 1, 0, 0); g.fillRect(-100, 0, S + 200, 42); g.restore(); }
      g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 2;
      for (let y = 0; y < S; y += 26) for (let x = ((y / 26) % 2) * 15; x < S; x += 30) { g.beginPath(); for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; g.lineTo(x + Math.cos(a) * 12, y + Math.sin(a) * 12); } g.closePath(); g.stroke(); }
    },
  },
  {
    id: 'camo', name: 'Woodland Camo', group: 'STANDARD', base: '#5b6b3a', rim: '#4a4f2a', seat: '#262a18', suit: '#5b6b3a', pants: '#3a4026', helmet: '#3a4026', plate: '#cfd4b4', extras: ['mudflap', 'rack'],
    draw(g) {
      g.fillStyle = '#5b6b3a'; g.fillRect(0, 0, S, S); const r = rng(9);
      for (const c of ['#3d4a28', '#7d8453', '#2a2f1c', '#8b6f47']) for (let i = 0; i < 26; i++) {
        g.fillStyle = c; g.beginPath(); const x = r() * S, y = r() * S, rad = 25 + r() * 55;
        for (let k = 0; k <= 10; k++) { const a = (k / 10) * Math.PI * 2, rr = rad * (0.6 + r() * 0.6); g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.7); } g.closePath(); g.fill();
      }
    },
  },
  {
    id: 'checker', name: 'Checkered Flag', group: 'STANDARD', base: '#f4f4f4', rim: '#d11', seat: '#111', suit: '#f4f4f4', pants: '#111', helmet: '#111', plate: '#fff', extras: [],
    draw(g) { const n = 8, q = S / n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = (x + y) % 2 ? '#0b0b0b' : '#f4f4f4'; g.fillRect(x * q, y * q, q, q); } },
  },
  {
    id: 'synth', name: 'Neon Grid', group: 'STANDARD', base: '#7a1fd1', rim: '#ff2fb3', seat: '#14052b', suit: '#7a1fd1', pants: '#14052b', helmet: '#14052b', plate: '#14052b', extras: ['underglow'], glow: 0.35,
    draw(g) {
      const gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, '#1b0446'); gr.addColorStop(0.6, '#7a1fd1'); gr.addColorStop(1, '#ff2fb3'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
      const sun = g.createLinearGradient(0, 120, 0, 340); sun.addColorStop(0, '#ffe36b'); sun.addColorStop(1, '#ff3d9a'); g.fillStyle = sun; g.beginPath(); g.arc(S / 2, 250, 120, Math.PI, 0); g.fill();
      g.strokeStyle = '#2ff3ff'; g.lineWidth = 3; g.shadowColor = '#2ff3ff'; g.shadowBlur = 8;
      for (let i = 0; i <= 12; i++) { const x = (i / 12) * S; g.beginPath(); g.moveTo(S / 2 + (x - S / 2) * 0.1, 250); g.lineTo(x * 1.4 - 100, S); g.stroke(); }
      for (let i = 0; i < 8; i++) { const y = 250 + Math.pow(i / 8, 1.8) * 262; g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
    },
  },
  {
    id: 'carbon', name: 'Carbon Weave', group: 'STANDARD', base: '#1a1a1a', rim: '#d11', seat: '#0c0c0c', suit: '#222', pants: '#111', helmet: '#d11', plate: '#d11', extras: ['redDisc'], metalness: 0.4,
    draw(g) {
      g.fillStyle = '#121212'; g.fillRect(0, 0, S, S); const t = 16;
      for (let y = 0; y < S / t; y++) for (let x = 0; x < S / t; x++) {
        const gr = g.createLinearGradient(x * t, y * t, x * t + t, y * t + t);
        if ((x + y) % 2) { gr.addColorStop(0, '#3a3a3d'); gr.addColorStop(1, '#0c0c0d'); } else { gr.addColorStop(0, '#0c0c0d'); gr.addColorStop(1, '#3a3a3d'); }
        g.fillStyle = gr; g.fillRect(x * t + 1, y * t + 1, t - 2, t - 2);
      }
      poly(g, [[0, 400], [S, 300], [S, 330], [0, 430]], '#d11');
    },
  },
  {
    id: 'splash', name: 'Splash Pink', group: 'STANDARD', base: '#ff4fa3', rim: '#ffffff', seat: '#1b1020', suit: '#ff4fa3', pants: '#1b1020', helmet: '#2fd5ff', plate: '#fff', extras: [],
    draw(g) {
      g.fillStyle = '#ff4fa3'; g.fillRect(0, 0, S, S); const r = rng(77);
      for (const c of ['#2fd5ff', '#ffe14a', '#ffffff', '#7a2cff', '#18ff9a']) for (let i = 0; i < 9; i++) {
        const x = r() * S, y = r() * S, rad = 14 + r() * 38; g.fillStyle = c; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
        for (let k = 0; k < 9; k++) { const a = r() * 6.28, d = rad + r() * 70; g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 2 + r() * 8, 0, 7); g.fill(); }
      }
    },
  },
  // ---- specials ----
  {
    id: 'leather', name: 'Road Warrior Leather', group: 'SPECIAL', base: '#6b3f22', rim: '#2a1a10', seat: '#8a5a33', suit: '#3a2415', pants: '#1c120c', helmet: '#2a1a10', plate: '#d9c6a0', extras: ['leather'], rough: 0.7,
    draw(g) {
      g.fillStyle = '#6b3f22'; g.fillRect(0, 0, S, S); const r = rng(5);
      for (let i = 0; i < 3500; i++) { const l = r() * 40 + 40; g.fillStyle = `rgba(${r() < .5 ? '30,15,5' : '150,95,55'},${r() * 0.12})`; g.beginPath(); g.arc(r() * S, r() * S, 2 + r() * 8, 0, 7); g.fill(); }
      g.strokeStyle = 'rgba(25,12,4,.55)'; g.lineWidth = 1.2;
      for (let i = 0; i < 70; i++) { let x = r() * S, y = r() * S; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 36; y += (r() - 0.5) * 36; g.lineTo(x, y); } g.stroke(); }
      g.setLineDash([10, 8]); g.strokeStyle = '#e8d3a5'; g.lineWidth = 4; g.strokeRect(22, 22, S - 44, S - 44); g.setLineDash([]);
      g.fillStyle = '#c7a35a'; for (const [x, y] of [[44, 44], [S - 44, 44], [44, S - 44], [S - 44, S - 44], [S / 2, 44], [S / 2, S - 44]]) { g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); g.fillStyle = '#fff6'; g.beginPath(); g.arc(x - 3, y - 3, 3, 0, 7); g.fill(); g.fillStyle = '#c7a35a'; }
    },
  },
  {
    id: 'spikes', name: 'Spiked Menace', group: 'SPECIAL', base: '#16161a', rim: '#8e939c', seat: '#0a0a0c', suit: '#17171b', pants: '#0d0d10', helmet: '#8e939c', plate: '#e8e8e8', extras: ['spikes'], metalness: 0.5, rough: 0.35,
    draw(g) {
      g.fillStyle = '#141418'; g.fillRect(0, 0, S, S); const r = rng(3);
      for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(255,255,255,${r() * 0.08})`; g.beginPath(); const x = r() * S, y = r() * S; g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 90, y + (r() - 0.5) * 30); g.stroke(); }
      g.fillStyle = '#b32020'; for (let i = 0; i < 6; i++) { poly(g, [[i * 90, 0], [i * 90 + 45, 0], [i * 90 + 100, S], [i * 90 + 55, S]], 'rgba(179,32,32,.25)'); }
      g.strokeStyle = '#b32020'; g.lineWidth = 6; g.strokeRect(14, 14, S - 28, S - 28);
      g.fillStyle = '#9aa0aa'; for (let x = 40; x < S; x += 58) for (const y of [40, S - 40]) { g.beginPath(); g.moveTo(x - 12, y + 12); g.lineTo(x, y - 14); g.lineTo(x + 12, y + 12); g.fill(); }
    },
  },
  {
    id: 'xmas', name: 'Santa Express', group: 'SPECIAL', base: '#c4161c', rim: '#ffd25a', seat: '#f5f5f5', suit: '#c4161c', pants: '#ffffff', helmet: '#c4161c', plate: '#1d7a34', extras: ['christmas'], rough: 0.4,
    draw(g) {
      g.fillStyle = '#c4161c'; g.fillRect(0, 0, S, S);
      g.save(); g.globalAlpha = 0.9; g.fillStyle = '#fff';
      for (let i = -3; i < 12; i++) { g.save(); g.translate(i * 70, 0); g.transform(1, 0, -0.6, 1, 0, 0); g.fillRect(0, 0, 26, S); g.restore(); } g.restore();
      g.fillStyle = '#1d7a34'; g.fillRect(0, S / 2 - 40, S, 80); g.fillStyle = '#ffd25a'; g.fillRect(0, S / 2 - 40, S, 7); g.fillRect(0, S / 2 + 33, S, 7);
      const r = rng(8); for (let i = 0; i < 16; i++) snow(g, r() * S, r() * S, 12 + r() * 14, i % 3 ? '#ffffff' : '#ffe9a8');
      g.fillStyle = '#fff'; for (let x = 20; x < S; x += 40) { g.beginPath(); g.arc(x, S / 2, 9, 0, 7); g.fill(); }
      g.fillStyle = '#e8c36a'; g.beginPath(); g.arc(S / 2, S / 2, 36, 0, 7); g.fill(); g.fillStyle = '#1d7a34'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.fillText('HO', S / 2, S / 2 + 13);
    },
  },
  {
    id: 'fire', name: 'Hellfire', group: 'SPECIAL', base: '#1a0905', rim: '#ff6a00', seat: '#0b0504', suit: '#1a0905', pants: '#0b0504', helmet: '#ff3300', plate: '#220a05', extras: ['flames'], emissive: 0.9, rough: 0.5,
    draw(g) {
      const bg = g.createLinearGradient(0, 0, 0, S); bg.addColorStop(0, '#0a0302'); bg.addColorStop(1, '#4a0f04'); g.fillStyle = bg; g.fillRect(0, 0, S, S); const r = rng(21);
      const flame = (x, w, h, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(x - w, S); g.bezierCurveTo(x - w * 0.9, S - h * 0.4, x - w * 0.2, S - h * 0.5, x + (r() - 0.5) * w * 0.6, S - h); g.bezierCurveTo(x + w * 0.2, S - h * 0.5, x + w * 0.9, S - h * 0.4, x + w, S); g.closePath(); g.fill(); };
      for (let layer = 0; layer < 3; layer++) for (let i = 0; i < 14; i++) flame((i / 13) * S + (r() - 0.5) * 30, 40 - layer * 9, 250 - layer * 60 + r() * 120, ['#c81d00', '#ff6a00', '#ffd23a'][layer]);
      g.fillStyle = '#fff3'; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(r() * S, S - r() * 340, 1 + r() * 3, 0, 7); g.fill(); }
    },
  },
];

const texCache = new Map();
export function skinTexture(skin) {
  if (texCache.has(skin.id)) return texCache.get(skin.id);
  const c = newCanvas(); const g = c.getContext('2d'); skin.draw(g);
  noiseOverlay(g, S, S, 0.06, skin.id.length * 13);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  texCache.set(skin.id, t); return t;
}

const plateCache = new Map();
export function plateTexture(num, bg, fg = '#111', round = false) {
  const k = num + bg + fg + round; if (plateCache.has(k)) return plateCache.get(k);
  const c = newCanvas(128, 128), g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 128, 128); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 6; g.strokeRect(3, 3, 122, 122);
  g.fillStyle = fg; g.font = 'bold 84px Impact, "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(num), 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; plateCache.set(k, t); return t;
}
