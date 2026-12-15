import { TRACKS } from '../src/tracks.js'; import { buildField } from '../src/field.js'; import { Bike } from '../src/physics.js'; import { BIKES } from '../src/bikes.js'; import { BotBrain } from '../src/bots.js';
const W = buildField(TRACKS.find(t=>t.id===(process.argv[2]||'mesa'))); const b = new Bike(BIKES[+(process.argv[3]||2)]); const brain = new BotBrain(0.92, 3);
const s0=+(process.argv[4]||150), s1=+(process.argv[5]||300);
const p = W.at(s0-20,0); b.reset(p.x, W.height(p.x,p.z)+1, p.z, p.yaw, 15, 0);
const dt=1/120; let t=0, n=0;
for (let i=0;i<70*120;i++){ const inp=brain.control(dt,b,W,[{bike:b}],{wet:0,running:true,rubber:1}); b.step(dt,inp,W,{wet:0}); t+=dt;
  if (i%12===0 && brain.s>s0 && brain.s<s1 && (b.fwdSpeed<6||i%240===0) && n++<45) console.log(t.toFixed(1)+'s','s',brain.s.toFixed(0),'lat',brain._lat?.toFixed(1),'v',b.fwdSpeed.toFixed(1),'vT',brain.vT.toFixed(1),'k',(brain.kmax*1000).toFixed(1),'thr',inp.thr.toFixed(2),'brk',inp.brake.toFixed(2),'str',inp.steer.toFixed(2),'maxSt',b.maxSteerNow.toFixed(3),'slip',(b.slipAngle*57).toFixed(0),'mu',b.surf.mu.toFixed(2),'yawr',b.w.y.toFixed(2)); }
