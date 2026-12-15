import { ENGINE_WORKLET_SRC } from './engine-worklet.js';
import { clamp } from './util.js';

export class Sfx {
  constructor() { this.ctx = null; this.ready = false; this.muted = false; this.vol = 0.8; this.workletOK = false; this.loops = {}; }

  async init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = this.ctx = new AC({ latencyHint: 'interactive' });
    this.master = ctx.createGain(); this.master.gain.value = this.vol;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.playerBus = ctx.createGain(); this.playerBus.connect(this.master);
    this.worldBus = ctx.createGain(); this.worldFilter = ctx.createBiquadFilter(); this.worldFilter.type = 'lowpass'; this.worldFilter.frequency.value = 20000; this.worldFilter.Q.value = 0.5;
    this.worldBus.connect(this.worldFilter); this.worldFilter.connect(this.master);
    // noise buffers
    const len = ctx.sampleRate * 3; this.white = ctx.createBuffer(1, len, ctx.sampleRate); this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.white.getChannelData(0), b = this.brown.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { const x = Math.random() * 2 - 1; w[i] = x; last = (last + 0.02 * x) / 1.02; b[i] = last * 3.5; }
    // try a Blob module first, then a data: URL (some sandboxed frames only allow one of them), else oscillator fallback
    const loaders = [() => URL.createObjectURL(new Blob([ENGINE_WORKLET_SRC], { type: 'application/javascript' })), () => 'data:application/javascript;charset=utf-8,' + encodeURIComponent(ENGINE_WORKLET_SRC)];
    for (const mk of loaders) { try { await ctx.audioWorklet.addModule(mk()); this.workletOK = true; break; } catch (e) { /* try next loader */ } }
    if (!this.workletOK) console.warn('AudioWorklet unavailable, using oscillator engines');
    this.startLoops();
    this.ready = true;
    if (ctx.state === 'suspended') ctx.resume();
  }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = this.muted ? 0 : v; }
  toggleMute() { this.muted = !this.muted; if (this.master) this.master.gain.value = this.muted ? 0 : this.vol; return this.muted; }

  // ---------- loops: ground, mud, wind, skid, rain ----------
  loop(buf, type, freq, q, bus) {
    const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = 0.2; src.loopEnd = 2.8;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0; src.connect(f); f.connect(g); g.connect(bus); src.start(0, Math.random() * 2);
    return { src, f, g };
  }
  startLoops() {
    const L = this.loops;
    L.ground = this.loop(this.brown, 'lowpass', 500, 0.7, this.playerBus);
    L.gravel = this.loop(this.white, 'bandpass', 1400, 0.8, this.playerBus);
    L.mud = this.loop(this.brown, 'bandpass', 260, 1.4, this.playerBus);
    L.wind = this.loop(this.white, 'highpass', 600, 0.5, this.playerBus);
    L.skid = this.loop(this.white, 'bandpass', 1700, 1.6, this.playerBus);
    L.rain = this.loop(this.white, 'highpass', 1800, 0.4, this.worldBus);
    L.rain2 = this.loop(this.brown, 'lowpass', 900, 0.5, this.worldBus);
    L.fire = this.loop(this.white, 'bandpass', 3200, 0.9, this.playerBus);
  }
  // one call per frame with the player's ground/air state
  updateLoops(dt, o) {
    if (!this.ready) return; const t = this.ctx.currentTime, L = this.loops, k = 0.08;
    const sp = clamp(o.speed / 40, 0, 1), gnd = o.grounded ? 1 : 0;
    L.ground.g.gain.setTargetAtTime(gnd * sp * 0.55 * (1 - o.mud * 0.6), t, k); L.ground.f.frequency.setTargetAtTime(200 + sp * 900, t, k);
    L.gravel.g.gain.setTargetAtTime(gnd * sp * 0.07 * (1 - o.mud), t, k); L.gravel.f.frequency.setTargetAtTime(900 + sp * 1800, t, k);
    L.mud.g.gain.setTargetAtTime(gnd * Math.min(1, sp * 2) * o.mud * 0.9, t, k);
    L.wind.g.gain.setTargetAtTime(sp * sp * 0.2, t, 0.15); L.wind.f.frequency.setTargetAtTime(350 + sp * 1500, t, 0.15);
    L.skid.g.gain.setTargetAtTime(clamp(o.skid, 0, 1) * 0.22, t, 0.05); L.skid.f.frequency.setTargetAtTime(1200 + o.skid * 900, t, 0.1);
    L.rain.g.gain.setTargetAtTime(Math.min(1, o.rain) * 0.07 * (o.rain > 1.2 ? 1.4 : 1), t, 0.4); L.rain2.g.gain.setTargetAtTime(Math.min(1, o.rain) * 0.35, t, 0.4);
    L.fire.g.gain.setTargetAtTime(o.fire ? 0.05 : 0, t, 0.2);
  }

  // ---------- engines ----------
  createEngine(spec, isPlayer) {
    if (!this.ready) return null;
    const ctx = this.ctx, out = ctx.createGain(); out.gain.value = isPlayer ? 1 : 0;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 20000;
    out.connect(lp); if (pan) { lp.connect(pan); pan.connect(isPlayer ? this.playerBus : this.worldBus); } else lp.connect(isPlayer ? this.playerBus : this.worldBus);
    const type = spec.engine === 'twoStroke' ? 'twoStroke' : spec.engine === 'bigSingle' ? 'bigSingle' : spec.engine === 'twin' ? 'twin' : spec.engine === 'electric' ? 'electric' : 'fourStroke';
    let node = null, osc = null;
    if (this.workletOK) {
      node = new AudioWorkletNode(ctx, 'engine', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
      node.connect(out); node.port.postMessage({ type, redline: spec.redline, vol: 1 });
    } else {
      osc = { a: ctx.createOscillator(), b: ctx.createOscillator(), f: ctx.createBiquadFilter(), g: ctx.createGain() };
      osc.a.type = 'sawtooth'; osc.b.type = 'square'; osc.f.type = 'lowpass'; osc.f.frequency.value = 1500; osc.g.gain.value = 0.15;
      osc.a.connect(osc.f); osc.b.connect(osc.f); osc.f.connect(osc.g); osc.g.connect(out); osc.a.start(); osc.b.start();
    }
    const eng = {
      out, lp, pan, node, osc, spec,
      set: (rpm, thr, lim, vol) => {
        if (node) node.port.postMessage({ rpm, thr, lim: lim ? 1 : 0, vol });
        else if (osc) { const per = spec.engine === 'twoStroke' ? 1 : 2; const f = Math.max(20, rpm / 60 * (spec.cyl || 1) / per * (spec.engine === 'electric' ? 6 : 1)); osc.a.frequency.value = f; osc.b.frequency.value = f * 0.5; osc.f.frequency.value = 400 + thr * 2500 + rpm * 0.1; osc.g.gain.value = (0.05 + 0.12 * thr) * vol; }
      },
      spatial: (gain, panV, lpF) => { const t = ctx.currentTime; out.gain.setTargetAtTime(gain, t, 0.05); if (pan) pan.pan.setTargetAtTime(panV, t, 0.05); lp.frequency.setTargetAtTime(lpF, t, 0.08); },
      stop: () => { try { if (node) { node.disconnect(); node.port.postMessage({ vol: 0 }); } if (osc) { osc.a.stop(); osc.b.stop(); } out.disconnect(); } catch (e) { /* already stopped */ } },
    };
    return eng;
  }

  // ---------- one shots ----------
  _env(g, t, a, d, peak) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  noise({ dur = 0.3, a = 0.005, type = 'bandpass', f0 = 1000, f1 = null, q = 1, gain = 0.3, buf = 'white', bus = 'player', pan = 0, delay = 0 }) {
    if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime + delay;
    const s = ctx.createBufferSource(); s.buffer = buf === 'white' ? this.white : this.brown;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); this._env(g, t, a, dur, gain);
    s.connect(f); f.connect(g); let n = g;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); n = p; }
    n.connect(bus === 'player' ? this.playerBus : this.worldBus); s.start(t, Math.random() * 2, dur + a + 0.1);
  }
  tone({ f0 = 440, f1 = null, dur = 0.2, a = 0.004, type = 'sine', gain = 0.3, bus = 'player', delay = 0, pan = 0 }) {
    if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); this._env(g, t, a, dur, gain); o.connect(g);
    let n = g; if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); n = p; }
    n.connect(bus === 'player' ? this.playerBus : this.worldBus); o.start(t); o.stop(t + dur + a + 0.05);
  }
  landing(v, mud = 0) { const k = clamp(v / 12, 0.08, 1.2); this.tone({ f0: 130, f1: 36, dur: 0.35, gain: 0.9 * k }); this.noise({ type: 'lowpass', f0: 900, f1: 200, dur: 0.3, gain: 0.7 * k, buf: 'brown' }); this.noise({ type: 'bandpass', f0: 1800, f1: 600, dur: 0.18, gain: 0.25 * k, q: 0.7 }); if (mud > 0.3) this.splat(k); }
  bottomOut(v) { const k = clamp(v / 8, 0.15, 1); this.tone({ f0: 210, f1: 70, dur: 0.14, type: 'triangle', gain: 0.6 * k }); this.noise({ type: 'bandpass', f0: 3200, f1: 1200, dur: 0.1, gain: 0.35 * k, q: 1.2 }); }
  splat(k = 1) { this.noise({ type: 'bandpass', f0: 520, f1: 240, q: 0.9, dur: 0.35, gain: 0.55 * k }); this.tone({ f0: 240, f1: 80, dur: 0.22, gain: 0.3 * k }); this.noise({ type: 'lowpass', f0: 1200, dur: 0.2, gain: 0.25 * k, delay: 0.05, buf: 'brown' }); }
  crash(v) { const k = clamp(v / 10, 0.3, 1.2); this.noise({ type: 'lowpass', f0: 4000, f1: 150, dur: 0.9, gain: 0.9 * k, q: 0.6 }); this.tone({ f0: 90, f1: 30, dur: 0.6, gain: 0.9 * k }); for (const [f, d] of [[523, 0], [731, 0.05], [1109, 0.11], [412, 0.18]]) this.tone({ f0: f, f1: f * 0.7, dur: 0.18, type: 'square', gain: 0.1 * k, delay: d }); }
  whoosh(k = 0.5) { this.noise({ type: 'bandpass', f0: 400, f1: 2600, q: 0.7, dur: 0.5, a: 0.18, gain: 0.35 * k }); }
  thud(k = 0.5) { this.tone({ f0: 110, f1: 55, dur: 0.15, gain: 0.5 * k }); this.noise({ type: 'lowpass', f0: 600, dur: 0.12, gain: 0.4 * k, buf: 'brown' }); }
  beep(f = 880, dur = 0.18, gain = 0.3) { this.tone({ f0: f, dur, type: 'square', gain, a: 0.003, bus: 'world' }); }
  click() { this.tone({ f0: 900, f1: 600, dur: 0.05, type: 'triangle', gain: 0.18 }); }
  hover() { this.tone({ f0: 1400, dur: 0.025, gain: 0.05 }); }
  chime() { [660, 880, 1320].forEach((f, i) => this.tone({ f0: f, dur: 0.45, gain: 0.22, delay: i * 0.09, type: 'sine' })); }
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => this.tone({ f0: f, dur: 0.5, gain: 0.25, delay: i * 0.12, type: 'triangle' })); }
  trick(n = 1) { for (let i = 0; i < 2 + n; i++) this.tone({ f0: 700 + i * 220, dur: 0.12, gain: 0.18, delay: i * 0.05, type: 'triangle' }); }
  jingle() { for (let i = 0; i < 4; i++) { const f = 2400 + Math.random() * 1400; this.tone({ f0: f, f1: f * 0.99, dur: 0.35, gain: 0.05, delay: i * 0.03 + Math.random() * 0.03, type: 'sine' }); this.tone({ f0: f * 2.71, dur: 0.12, gain: 0.02, delay: i * 0.03, type: 'sine' }); } }
  crackle() { this.noise({ type: 'highpass', f0: 2500, dur: 0.03, gain: 0.12, q: 0.5 }); }
  thunder(delay = 1) { this.noise({ type: 'lowpass', f0: 500, f1: 80, dur: 3.6, a: 0.25, gain: 1.0, buf: 'brown', bus: 'world', delay }); this.noise({ type: 'lowpass', f0: 1400, f1: 120, dur: 1.6, a: 0.04, gain: 0.6, buf: 'white', bus: 'world', delay }); this.tone({ f0: 55, f1: 30, dur: 2.5, gain: 0.5, bus: 'world', delay }); }
  hit(k = 0.5) { this.tone({ f0: 190, f1: 90, dur: 0.18, gain: 0.5 * k, type: 'triangle' }); this.noise({ type: 'bandpass', f0: 1000, dur: 0.1, gain: 0.3 * k }); }

  // ---------- Time stop ----------
  timeStopStart() {
    if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime;
    // world muffles down
    this.worldFilter.frequency.cancelScheduledValues(t); this.worldFilter.frequency.setTargetAtTime(380, t + 0.35, 0.12);
    this.worldBus.gain.cancelScheduledValues(t); this.worldBus.gain.setTargetAtTime(0.18, t + 0.35, 0.12);
    // reversed-cymbal riser into a heavy impact
    this.noise({ type: 'bandpass', f0: 300, f1: 7000, q: 0.8, dur: 0.42, a: 0.38, gain: 0.7, bus: 'player' });
    this.tone({ f0: 70, f1: 300, dur: 0.4, a: 0.38, gain: 0.35, type: 'sawtooth' });
    // gong / impact at 0.42s
    const d = 0.42;
    this.tone({ f0: 62, f1: 28, dur: 3.0, gain: 1.0, delay: d, a: 0.01 });
    for (const [f, g] of [[110, 0.4], [187, 0.28], [243, 0.2], [331, 0.12], [521, 0.06]]) this.tone({ f0: f, f1: f * 0.985, dur: 3.0, gain: g, delay: d, a: 0.01 });
    this.noise({ type: 'lowpass', f0: 900, f1: 80, dur: 1.2, gain: 0.8, buf: 'brown', delay: d, a: 0.005 });
    // clock ticks, one every 0.5 s for 3 s, with a low drone underneath
    for (let i = 0; i < 6; i++) {
      const td = d + 0.55 + i * 0.5, hi = i % 2 === 0;
      this.noise({ type: 'bandpass', f0: hi ? 3400 : 2300, q: 7, dur: 0.05, a: 0.001, gain: 0.5, delay: td, bus: 'player' });
      this.tone({ f0: hi ? 1700 : 1150, f1: hi ? 1500 : 1000, dur: 0.07, gain: 0.18, delay: td, type: 'square', a: 0.001 });
      this.tone({ f0: 70, f1: 55, dur: 0.18, gain: 0.35, delay: td, a: 0.004 });
    }
    this.tone({ f0: 41, dur: 2.9, gain: 0.25, delay: d + 0.2, a: 0.4 });
  }
  timeStopEnd() {
    if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime;
    this.worldFilter.frequency.cancelScheduledValues(t); this.worldFilter.frequency.setTargetAtTime(20000, t, 0.06);
    this.worldBus.gain.cancelScheduledValues(t); this.worldBus.gain.setTargetAtTime(1, t, 0.06);
    // glass-shatter + reverse swell + thump: "time resumes"
    this.noise({ type: 'bandpass', f0: 6000, f1: 400, q: 0.6, dur: 0.3, a: 0.28, gain: 0.5 });
    for (let i = 0; i < 16; i++) this.noise({ type: 'highpass', f0: 3000 + Math.random() * 6000, q: 1.5, dur: 0.05 + Math.random() * 0.15, a: 0.001, gain: 0.1 + Math.random() * 0.2, delay: 0.28 + Math.random() * 0.45 });
    this.tone({ f0: 90, f1: 30, dur: 0.9, gain: 0.8, delay: 0.3 });
    this.tone({ f0: 1760, f1: 440, dur: 0.5, gain: 0.12, delay: 0.3, type: 'triangle' });
  }
  speak(text, pitch = 0.1, rate = 0.8) {
    try {
      if (!('speechSynthesis' in window)) return; const u = new SpeechSynthesisUtterance(text); u.pitch = pitch; u.rate = rate; u.volume = 1; speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) { /* speech unavailable */ }
  }
}
