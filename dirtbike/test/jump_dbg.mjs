import { TRACKS } from '../src/tracks.js'; import { buildField } from '../src/field.js'; import { Bike } from '../src/physics.js'; import { BIKES } from '../src/bikes.js'; import { BotBrain, jumpSpeedFor } from '../src/bots.js';
const tid=process.argv[2]||'mesa', ji=+(process.argv[3]||0), bi=+(process.argv[4]||2);
const def=TRACKS.find(t=>t.id===tid); const W=buildField(def); const j=W.jumps[ji];
const b=new Bike(BIKES[bi]); const brain=new BotBrain(0.95,3);
const p=W.at(j.s0-90,0); b.reset(p.x,W.height(p.x,p.z)+1,p.z,p.yaw,10,0);
const dt=1/120; let t=0, log=[]; let airStart=null;
console.log('jump',tid,ji,'vj',jumpSpeedFor(j).toFixed(1),'s0',j.s0.toFixed(0),'len',j.len);
for(let i=0;i<20*120;i++){ const inp=brain.control(dt,b,W,[{bike:b}],{wet:0,running:true,rubber:1}); b.step(dt,inp,W,{wet:0}); t+=dt;
  let u=brain.s-j.s0; if(u>W.L/2)u-=W.L; if(u<-W.L/2)u+=W.L;
  if(i%12===0 && u>-60 && u<j.len+25) log.push(`u${u.toFixed(0)} v${b.fwdSpeed.toFixed(1)} y${(b.pos.y-W.height(b.pos.x,b.pos.z)).toFixed(1)} air${b.air.toFixed(2)} pit${(Math.asin(Math.max(-1,Math.min(1,b.forward().y)))*57.3).toFixed(0)} vy${b.vel.y.toFixed(1)} thr${inp.thr.toFixed(1)}b${inp.brake.toFixed(1)} p${inp.pitch.toFixed(1)} land${b.landImpact.toFixed(1)}${b.crashed?' CRASH':''}`);
  if(u>j.len+30) break; }
console.log(log.join('\n'));
