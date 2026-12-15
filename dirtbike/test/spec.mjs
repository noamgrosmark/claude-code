import { ENGINE_WORKLET_SRC } from '../src/engine-worklet.js';
import fs from 'fs';
const fs_ = 48000; let Proc;
globalThis.sampleRate = fs_;
globalThis.AudioWorkletProcessor = class { constructor(){ this.port = { onmessage: null, postMessage(){} }; } };
globalThis.registerProcessor = (n, c) => { Proc = c; };
new Function(ENGINE_WORKLET_SRC)();
function fft(re, im) { const n = re.length; for (let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}}
  for(let len=2;len<=n;len<<=1){const ang=-2*Math.PI/len;const wr=Math.cos(ang),wi=Math.sin(ang);for(let i=0;i<n;i+=len){let cr=1,ci=0;for(let j=0;j<len/2;j++){const ur=re[i+j],ui=im[i+j];const vr=re[i+j+len/2]*cr-im[i+j+len/2]*ci,vi=re[i+j+len/2]*ci+im[i+j+len/2]*cr;re[i+j]=ur+vr;im[i+j]=ui+vi;re[i+j+len/2]=ur-vr;im[i+j+len/2]=ui-vi;const t=cr*wr-ci*wi;ci=cr*wi+ci*wr;cr=t;}}}}
const types=[['twoStroke',11800],['fourStroke',12000],['bigSingle',10800],['twin',8800],['electric',12000]];
const dur=5, N=fs_*dur; const out={};
for (const [type, red] of types) {
  const p = new Proc(); p.port.onmessage({ data: { type, rpm: 1700, thr: 1, redline: red, vol: 1.2, lim: 0 } });
  const buf = new Float32Array(N), blk = new Float32Array(128);
  for (let o = 0; o < N; o += 128) { const f=o/N; const rpm = 1700 + (red*0.98-1700)*Math.min(1,f*1.1); p.port.onmessage({data:{rpm, thr: f<0.85?1:0}}); p.process([[]],[[blk]]); buf.set(blk,o); }
  out[type]=buf;
  // wav
  const wav = Buffer.alloc(44 + N*2); wav.write('RIFF',0); wav.writeUInt32LE(36+N*2,4); wav.write('WAVEfmt ',8); wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22); wav.writeUInt32LE(fs_,24); wav.writeUInt32LE(fs_*2,28); wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(N*2,40);
  for (let i=0;i<N;i++) wav.writeInt16LE(Math.max(-32767,Math.min(32767,Math.round(buf[i]*32767))),44+i*2);
  fs.writeFileSync(`/tmp/eng_${type}.wav`, wav);
  // spectrogram data -> raw json (time x freq up to 6kHz)
  const FN=2048, hop=1024, cols=Math.floor((N-FN)/hop), rows=[]; 
  for (let c=0;c<cols;c++){ const re=new Float64Array(FN), im=new Float64Array(FN); for(let i=0;i<FN;i++) re[i]=buf[c*hop+i]*(0.5-0.5*Math.cos(2*Math.PI*i/FN)); fft(re,im); const row=[]; for(let k=0;k<FN/2*0.25;k++) row.push(Math.log10(1e-6+Math.hypot(re[k],im[k]))); rows.push(row); }
  fs.writeFileSync(`/tmp/spec_${type}.json`, JSON.stringify(rows));
}
console.log('wrote');
