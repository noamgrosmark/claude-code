import { Bike } from '../src/physics.js'; import { BIKES } from '../src/bikes.js';
const W={half:900,height:()=>0,normal:(x,z,o)=>o.set(0,1,0),surface:(x,z,o)=>{o.mu=1.15;o.crr=0.03;o.mud=0;o.kind=0;}};
for (const [thr,brk] of [[0,0],[0.3,0],[0.6,0],[1,0],[0,0.2],[0,0.6]]) for (const v0 of [15,24]) {
  const b=new Bike(BIKES[2]); b.reset(0,1,0,0,v0,0); const dt=1/120;
  for(let i=0;i<120;i++) b.step(dt,{thr:0.3,brake:0,steer:0,hb:false,pitch:0,roll:0,jump:false},W,{wet:0});
  let yaws=[]; for(let i=0;i<240;i++){ b.step(dt,{thr,brake:brk,steer:-0.66,hb:false,pitch:0,roll:0,jump:false},W,{wet:0}); if(i%60===59) yaws.push(b.w.y.toFixed(2)); }
  console.log('v0',v0,'thr',thr,'brk',brk,'yaw(t=.5,1,1.5,2s)',yaws.join(' '),'v',b.speed.toFixed(1),'maxSteer',b.maxSteerNow.toFixed(3),'slipR',b.slipR.toFixed(1),'gear',b.gear+1);
}
