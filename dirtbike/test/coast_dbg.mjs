import { Bike } from '../src/physics.js'; import { BIKES } from '../src/bikes.js';
const W={half:900,height:()=>0,normal:(x,z,o)=>o.set(0,1,0),surface:(x,z,o)=>{o.mu=1.15;o.crr=0.03;o.mud=0;o.kind=0;}};
for (const st of [0,-0.3,-0.66]) { const b=new Bike(BIKES[2]); b.reset(0,1,0,0,24,0); const dt=1/120; let r=[];
 for(let i=0;i<360;i++){ b.step(dt,{thr:0,brake:0,steer:st,hb:false,pitch:0,roll:0,jump:false},W,{wet:0}); if(i%30===29) r.push(`${(i/120).toFixed(2)}s v${b.speed.toFixed(1)} yaw${b.w.y.toFixed(2)} g${b.gear+1} rpm${b.rpm.toFixed(0)} wR${b.wR.toFixed(0)} vl${b.vlongR.toFixed(1)} ms${b.maxSteerNow.toFixed(2)}`);}
 console.log('steer',st,'\n '+r.join('\n ')); }
