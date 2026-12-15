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
  bindTouch() {
    const set = (el, on) => { const k = el.dataset.k; if (!k) return; if (on) { this.down.add(k); this.edge.add(k); el.classList.add('on'); } else { this.down.delete(k); el.classList.remove('on'); } };
    document.querySelectorAll('#touch .tb').forEach((el) => {
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); set(el, true); try { el.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ } });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, () => set(el, false));
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    });
    const on = () => document.body.classList.add('touch');
    if (window.matchMedia && matchMedia('(pointer: coarse)').matches) on();
    window.addEventListener('touchstart', on, { once: true, passive: true });
  }
  isDown(...codes) { return codes.some((c) => this.down.has(c)); }
  pressed(...codes) { let hit = false; for (const c of codes) if (this.edge.has(c)) { this.edge.delete(c); hit = true; } return hit; }
  clearEdges() { this.edge.clear(); }
}
