import { Bike } from '../src/physics.js'; import { BIKES } from '../src/bikes.js'; import * as THREE from 'three';
const W={half:900,height:()=>0,normal:(x,z,o)=>o.set(0,1,0),surface:(x,z,o)=>{o.mu=1.15;o.crr=0.03;o.mud=0;o.kind=0;}};
const b=new Bike(BIKES[1]); b.reset(0,1,0,0,24,0); const dt=1/120;
for(let i=0;i<240;i++) b.step(dt,{thr:0.3,brake:0,steer:0,hb:false,pitch:0,roll:0,jump:false},W,{wet:0});
for(let i=0;i<360;i++){ b.step(dt,{thr:0.3,brake:0,steer:-0.66,hb:false,pitch:0,roll:0,jump:false},W,{wet:0});
 if(i%60===59){ const f=b.forward(), l=new THREE.Vector3(1,0,0).applyQuaternion(b.q); const u=b.vel.dot(f), vl=b.vel.dot(l), yaw=b.w.y, d=b.steerAng;
  const vlF=-u*Math.sin(d)+(vl+0.72*yaw)*Math.cos(d), vlR=vl-0.72*yaw;
  console.log('t',(i/120).toFixed(1),'u',u.toFixed(1),'vlatCG',vl.toFixed(2),'yaw',yaw.toFixed(3),'delta',d.toFixed(3),'kin',(u*Math.tan(d)/1.44).toFixed(3),'slipF(vlat_w)',vlF.toFixed(2),'slipR',vlR.toFixed(2),'N',b.N.map(x=>x.toFixed(0)).join('/')); } }
