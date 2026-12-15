import { TRACKS } from '../src/tracks.js'; import { buildField } from '../src/field.js'; import { Bike } from '../src/physics.js'; import { BIKES } from '../src/bikes.js'; import { BotBrain } from '../src/bots.js';
const W = buildField(TRACKS.find(t=>t.id==='park')); const b = new Bike(BIKES[2]); const brain = new BotBrain(0.95, 3);
const p = W.startSlot(0); b.reset(p.x, p.y+1, p.z, p.yaw, 0, 0);
const dt=1/120; let maxAir=0, airs=[], crashes=0, t=0, cur=0;
for (let i=0;i<90*120;i++){ const inp=brain.control(dt,b,W,[{bike:b}],{wet:0,running:true,rubber:1}); b.step(dt,inp,W,{wet:0}); t+=dt; if(!b.grounded){cur=b.air;} else if(cur>0.3){ airs.push(`${cur.toFixed(1)}@${(brain.s/W.L).toFixed(2)}`); cur=0;} if (b.crashed && b.crashT>1.9){crashes++; const q=W.at(brain.s,0); b.reset(q.x,W.height(q.x,q.z)+1,q.z,q.yaw,8,0);} if(brain.needRespawn){crashes++;brain.stuck=0;} }
console.log('park bot: air events', airs.join(' '), 'crashes', crashes, 'final s', (brain.s/W.L).toFixed(2), 'v', b.speed.toFixed(1));
const j=W.jumps[0]; console.log('first jump s0', j.s0.toFixed(0), 'len', j.len, 'L', W.L.toFixed(0), 'start s', -8);
