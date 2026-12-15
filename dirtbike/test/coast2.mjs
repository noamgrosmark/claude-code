import { Bike } from '../src/physics.js'; import { BIKES } from '../src/bikes.js';
const W={half:900,height:()=>0,normal:(x,z,o)=>o.set(0,1,0),surface:(x,z,o)=>{o.mu=1.15;o.crr=0.03;o.mud=0;o.kind=0;}};
for (const [pre,thr] of [[0,0],[1,0],[1,0.1],[1,0.3],[0,0.3]]) { const b=new Bike(BIKES[2]); b.reset(0,1,0,0,24,0); const dt=1/120;
 for(let i=0;i<pre*120;i++) b.step(dt,{thr:0.4,brake:0,steer:0,hb:false,pitch:0,roll:0,jump:false},W,{wet:0});
 let r=[]; for(let i=0;i<240;i++){ b.step(dt,{thr,brake:0,steer:-0.3,hb:false,pitch:0,roll:0,jump:false},W,{wet:0}); if(i%40===39) r.push(`v${b.speed.toFixed(1)}/yaw${b.w.y.toFixed(2)}/sl${(b.slipAngle*57).toFixed(0)}/N${b.N[0].toFixed(0)},${b.N[1].toFixed(0)}`);}
 console.log('pre',pre,'thr',thr,r.join(' ')); }
