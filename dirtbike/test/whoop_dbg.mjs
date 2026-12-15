import { Bike } from '../src/physics.js'; import { BIKES } from '../src/bikes.js';
const amp=+(process.argv[2]||0.2), wave=6.5, v0=+(process.argv[3]||18);
const hf=(x,z)=> z>20&&z<120 ? amp*(0.5-0.5*Math.cos(2*Math.PI*(z-20)/wave)) : 0;
const W={half:900,height:hf,normal:(x,z,o)=>{const e=0.8;const dx=(hf(x+e,z)-hf(x-e,z))/(2*e),dz=(hf(x,z+e)-hf(x,z-e))/(2*e);return o.set(-dx,1,-dz).normalize();},surface:(x,z,o)=>{o.mu=1.15;o.crr=0.03;o.mud=0;o.kind=0;}};
const b=new Bike(BIKES[+(process.argv[4]||2)]); b.reset(0,1,-20,0,v0,0); const dt=1/120; let maxYaw=0,maxRoll=0,maxX=0, rows=[];
for(let i=0;i<8*120;i++){ b.step(dt,{thr:0.45,brake:0,steer:0,hb:false,pitch:0,roll:0,jump:false},W,{wet:0}); maxYaw=Math.max(maxYaw,Math.abs(b.w.y)); maxX=Math.max(maxX,Math.abs(b.pos.x));
 if(i%12===0&&b.pos.z>15&&b.pos.z<90) rows.push(`z${b.pos.z.toFixed(0)} v${b.speed.toFixed(1)} yaw${b.w.y.toFixed(2)} wx${b.w.x.toFixed(1)} wz${b.w.z.toFixed(1)} x${b.pos.x.toFixed(2)} air${b.air.toFixed(2)} lF${b.l[0].toFixed(2)} lR${b.l[1].toFixed(2)}`); }
console.log('maxYaw',maxYaw.toFixed(2),'maxX',maxX.toFixed(2)); console.log(rows.slice(0,24).join('\n'));
