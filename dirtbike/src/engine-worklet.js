// Engine synthesiser. This source runs inside an AudioWorkletGlobalScope (loaded through a Blob URL).
// Physical-ish model: cylinder firing events -> pulse shaper -> exhaust/body resonators -> distortion -> low-pass.
export const ENGINE_WORKLET_SRC = `
const TWO_PI = Math.PI * 2;
function bp(f0, Q, fs) {
  const w = TWO_PI * f0 / fs, al = Math.sin(w) / (2 * Q), a0 = 1 + al;
  return { b0: al / a0, b2: -al / a0, a1: -2 * Math.cos(w) / a0, a2: (1 - al) / a0, z1: 0, z2: 0 };
}
function run(f, x) { const y = f.b0 * x + f.z1; f.z1 = -f.a1 * y + f.z2; f.z2 = f.b2 * x - f.a2 * y; return y; }
const PROFILES = {
  fourStroke: { cycle: 2, offs: [0], res: [[110, 3, 1.0], [360, 3.5, 0.8], [1250, 4, 0.35], [2600, 5, 0.08]], drive: 2.3, k: 0.35, noise: 0.05, pop: 0.8, gain: 0.55, lpBase: 1800, lpThr: 4200 },
  bigSingle:  { cycle: 2, offs: [0], res: [[78, 2.5, 1.3], [250, 3, 1.0], [880, 3.5, 0.55], [2100, 5, 0.14]], drive: 2.9, k: 0.28, noise: 0.05, pop: 1.0, gain: 0.5, lpBase: 1500, lpThr: 3800 },
  twoStroke:  { cycle: 1, offs: [0], res: [[190, 2, 0.5], [1500, 7, 1.0], [3200, 9, 0.65], [5200, 6, 0.2]], drive: 2.0, k: 0.7, noise: 0.07, pop: 1.6, gain: 0.5, lpBase: 3000, lpThr: 6000 },
  twin:       { cycle: 2, offs: [0, 0.375], res: [[62, 2.2, 1.4], [205, 3, 1.1], [620, 3.5, 0.65], [1500, 4, 0.22]], drive: 2.5, k: 0.3, noise: 0.045, pop: 0.9, gain: 0.5, lpBase: 1400, lpThr: 3600 },
};
class EngineProc extends AudioWorkletProcessor {
  constructor() {
    super();
    this.p = { type: 'fourStroke', rpm: 1500, thr: 0, redline: 11000, lim: 0, vol: 1 };
    this.prof = PROFILES.fourStroke; this.setup();
    this.port.onmessage = (e) => { const t = this.p.type; Object.assign(this.p, e.data); if (this.p.type !== t) { this.prof = PROFILES[this.p.type]; this.setup(); } };
    this.ph = 0; this.rpmS = 1500; this.thrS = 0; this.nz = 0; this.lp = 0; this.lp2 = 0; this.k1 = 0; this.cut = 0; this.pulseEnv = 0;
    this.evPh = 0; this.evPh2 = 0; this.popT = 0; this.lastOffIdx = 0; this.amp = 0; this.hp = 0; this.hpx = 0; this.nf = bp(1500, 1.2, sampleRate);
  }
  setup() { const pr = this.prof; if (!pr) return; this.res = pr.res ? pr.res.map((r) => ({ f: bp(r[0], r[1], sampleRate), g: r[2] })) : []; }
  process(inputs, outputs) {
    const out = outputs[0][0]; const n = out.length, fs = sampleRate, p = this.p;
    if (p.type === 'electric') return this.electric(out, n, fs);
    const pr = this.prof, offs = pr.offs;
    for (let i = 0; i < n; i++) {
      this.rpmS += (p.rpm - this.rpmS) * 0.0022; this.thrS += (p.thr - this.thrS) * 0.002;
      const rpm = this.rpmS, thr = this.thrS, rn = Math.min(1.2, rpm / p.redline);
      const prevPh = this.ph; this.ph += rpm / 60 / pr.cycle / fs; let wrapped = false; if (this.ph >= 1) { this.ph -= 1; wrapped = true; }
      let pulse = 0;
      for (let j = 0; j < offs.length; j++) {
        const o = offs[j]; const crossed = wrapped ? (o >= prevPh || o < this.ph) : (o >= prevPh && o < this.ph);
        if (crossed) {
          this.fire = (this.fire || 0) + 1;
          if (p.lim && (this.fire & 1)) continue;
          const jitter = 1 + (Math.random() - 0.5) * (0.5 - 0.35 * rn);
          pulse += (0.28 + 0.72 * Math.pow(Math.max(thr, 0.0), 0.8)) * jitter * (0.55 + 0.6 * (1 - rn * 0.5));
        }
      }
      // deceleration pops / backfire
      if (thr < 0.08 && rn > 0.42) { if (Math.random() < pr.pop * 18 * rn / fs) { pulse += 2.2 * (0.6 + Math.random() * 0.8); this.cut = 0.0; } }
      // pulse shaping: one-pole smoothing, sharper for 2-stroke
      this.k1 += (pulse - this.k1) * pr.k;
      let y = 0;
      for (let r = 0; r < this.res.length; r++) y += run(this.res[r].f, this.k1) * this.res[r].g;
      // intake / mechanical noise
      const w = Math.random() * 2 - 1;
      const nz = run(this.nf, w) * (pr.noise * (0.4 + 1.6 * rn) * (0.35 + 0.65 * thr));
      y = y * 45 + nz * 7.5;
      y = Math.tanh(y * pr.drive * (0.7 + 0.5 * thr)) * 0.5;
      // output low-pass (opens with throttle and rpm)
      const fc = (pr.lpBase * (0.5 + rn) + pr.lpThr * thr * (0.4 + rn)); const a = 1 - Math.exp(-TWO_PI * Math.min(fc, fs * 0.45) / fs);
      this.lp += (y - this.lp) * a; this.lp2 += (this.lp - this.lp2) * a;
      // DC block
      const o = this.lp2 - this.hpx + 0.995 * this.hp; this.hpx = this.lp2; this.hp = o;
      out[i] = o * pr.gain * p.vol * 1.5;
    }
    return true;
  }
  electric(out, n, fs) {
    const p = this.p;
    for (let i = 0; i < n; i++) {
      this.rpmS += (p.rpm - this.rpmS) * 0.003; this.thrS += (p.thr - this.thrS) * 0.003;
      const rn = Math.min(1.3, this.rpmS / p.redline), thr = this.thrS;
      const f = 140 + rn * 1900; this.evPh += f / fs; if (this.evPh > 1) this.evPh -= 1; this.evPh2 += (f * 2.01) / fs; if (this.evPh2 > 1) this.evPh2 -= 1;
      const th = this.evPh * TWO_PI, th2 = this.evPh2 * TWO_PI;
      let s = 0.5 * Math.sin(th) + 0.28 * Math.sin(2 * th + 0.4 * Math.sin(th2 * 0.5)) + 0.18 * Math.sin(3 * th) + 0.1 * Math.sin(5 * th);
      s += 0.05 * Math.sin(th2 * 4 + Math.sin(th * 7) * 1.2);
      const amp = (0.05 + 0.35 * thr + 0.08 * rn) * (0.4 + 0.8 * Math.min(1, rn * 1.5));
      this.amp += (amp - this.amp) * 0.002;
      this.nz = (Math.random() * 2 - 1); this.lp += (this.nz - this.lp) * 0.2;
      out[i] = (s * this.amp + (this.nz - this.lp) * 0.012 * thr * (0.2 + rn)) * p.vol * 0.9;
    }
    return true;
  }
}
registerProcessor('engine', EngineProc);
`;
