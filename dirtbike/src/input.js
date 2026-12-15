const GAME_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC', 'KeyT', 'KeyR', 'KeyM', 'Escape', 'KeyP', 'Tab']);
export class Input {
  constructor() {
    this.down = new Set(); this.edge = new Set(); this.enabled = true;
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (!e.repeat) { this.down.add(e.code); this.edge.add(e.code); }
    });
    window.addEventListener('keyup', (e) => { this.down.delete(e.code); });
    window.addEventListener('blur', () => this.down.clear());
  }
  isDown(...codes) { return codes.some((c) => this.down.has(c)); }
  pressed(...codes) { let hit = false; for (const c of codes) if (this.edge.has(c)) { this.edge.delete(c); hit = true; } return hit; }
  clearEdges() { this.edge.clear(); }
}
