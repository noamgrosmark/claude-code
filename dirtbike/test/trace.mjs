import { TRACKS } from '../src/tracks.js'; import { buildField } from '../src/field.js'; import { Bike } from '../src/physics.js'; import { BIKES } from '../src/bikes.js'; import { BotBrain } from '../src/bots.js';
import fs from 'fs';
const tid=process.argv[2]||'mesa', bi=+(process.argv[3]||1);
const W = buildField(TRACKS.find(t=>t.id===tid)); const b = new Bike(BIKES[bi]); const brain = new BotBrain(0.92, 3);
const p = W.at(-6,0); b.reset(p.x, W.height(p.x,p.z)+1, p.z, p.yaw, 0, 0);
const dt=1/120; const pts=[];
for (let i=0;i<110*120;i++){ const inp=brain.control(dt,b,W,[{bike:b}],{wet:0,running:true,rubber:1}); b.step(dt,inp,W,{wet:0}); if(i%24===0) pts.push([b.pos.x,b.pos.z,b.fwdSpeed]); }
const cl=[]; for(let s=0;s<W.L;s+=4){const q=W.at(s); cl.push([q.x,q.z]);}
fs.writeFileSync('/tmp/trace.json', JSON.stringify({cl,pts,jumps:W.jumps.map(j=>{const a=W.at(j.s0);const c=W.at(j.s0+j.len);return [a.x,a.z,c.x,c.z]}), halfW:W.halfW}));
