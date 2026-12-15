import { ENGINE_WORKLET_SRC } from '../src/engine-worklet.js';
const fs = 48000; let Proc;
globalThis.sampleRate = fs;
globalThis.AudioWorkletProcessor = class { constructor(){ this.port = { onmessage: null, postMessage(){} }; } };
globalThis.registerProcessor = (n, c) => { Proc = c; };
new Function(ENGINE_WORKLET_SRC)();
// Run in the same scope: eval the class through Function so globals are used
const src = ENGINE_WORKLET_SRC;
const results = {};
function fft(re, im) { const n = re.length; for (let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}}
  for(let len=2;len<=n;len<<=1){const ang=-2*Math.PI/len;const wr=Math.cos(ang),wi=Math.sin(ang);for(let i=0;i<n;i+=len){let cr=1,ci=0;for(let j=0;j<len/2;j++){const ur=re[i+j],ui=im[i+j];const vr=re[i+j+len/2]*cr-im[i+j+len/2]*ci,vi=re[i+j+len/2]*ci+im[i+j+len/2]*cr;re[i+j]=ur+vr;im[i+j]=ui+vi;re[i+j+len/2]=ur-vr;im[i+j+len/2]=ui-vi;const t=cr*wr-ci*wi;ci=cr*wi+ci*wr;cr=t;}}}}
for (const [type, redline] of [['fourStroke',12000],['bigSingle',10800],['twoStroke',11800],['twin',8800],['electric',12000]]) {
  for (const [rpm,thr] of [[1700,0],[4000,0.6],[8000,1],[redline*0.97,1],[redline*0.8,0]]) {
    const p = new Proc(); p.port.onmessage({ data: { type, rpm, thr, redline, vol: 1, lim: 0 } });
    p.rpmS = rpm; p.thrS = thr;
    const total = 48000; const buf = new Float32Array(total); const blk = new Float32Array(128);
    for (let o = 0; o < total; o += 128) { p.process([[]], [[blk]]); buf.set(blk, o); }
    let peak = 0, sum = 0, nan = 0; for (const v of buf) { if (!isFinite(v)) nan++; peak = Math.max(peak, Math.abs(v)); sum += v * v; }
    // dominant frequency (first 16384 samples after warmup)
    const N = 16384; const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) { re[i] = buf[20000 + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); }
    fft(re, im); let best = 0, bi = 0; for (let i = 3; i < N / 2; i++) { const m = Math.hypot(re[i], im[i]); if (m > best) { best = m; bi = i; } }
    console.log(type.padEnd(10), 'rpm', String(Math.round(rpm)).padStart(6), 'thr', thr, 'peak', peak.toFixed(2), 'rms', Math.sqrt(sum / total).toFixed(3), 'NaN', nan, 'dom', (bi * fs / N).toFixed(0) + 'Hz');
  }
}
