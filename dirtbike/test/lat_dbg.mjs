import { TRACKS } from '../src/tracks.js'; import { buildField } from '../src/field.js'; import { Bike } from '../src/physics.js'; import { BIKES } from '../src/bikes.js'; import { BotBrain } from '../src/bots.js';
const W = buildField(TRACKS[0]); const b = new Bike(BIKES[2]); const brain = new BotBrain(0.92, 3);
const p = W.at(-6,0); b.reset(p.x, W.height(p.x,p.z)+1, p.z, p.yaw, 0, 0);
const dt=1/120; let t=0; const row=[];
for (let i=0;i<60*120;i++){ const inp=brain.control(dt,b,W,[{bike:b}],{wet:0,running:true,rubber:1}); b.step(dt,inp,W,{wet:0}); t+=dt;
  if (i%120===0) row.push(`${t.toFixed(0)}s s${brain.s.toFixed(0)} lat${brain._lat.toFixed(1)} v${b.fwdSpeed.toFixed(0)}/${brain.vT.toFixed(0)} k${(W.curvAt(brain.s)*1000).toFixed(0)} st${inp.steer.toFixed(2)} ms${b.maxSteerNow.toFixed(2)} yr${b.w.y.toFixed(2)} sl${(b.slipAngle*57).toFixed(0)}`); }
console.log(row.join('\n'));
