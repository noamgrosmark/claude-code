import { TRACKS } from '../src/tracks.js'; import { buildField } from '../src/field.js'; import { Bike } from '../src/physics.js'; import { BIKES } from '../src/bikes.js'; import { BotBrain } from '../src/bots.js';
const W = buildField(TRACKS[0]); const b = new Bike(BIKES[1]); const brain = new BotBrain(0.92, 3);
const p = W.at(-6,0); b.reset(p.x, W.height(p.x,p.z)+1, p.z, p.yaw, 0, 0);
const dt=1/120; let hist=new Array(12).fill(0), n=0;
for (let i=0;i<95*120;i++){ const inp=brain.control(dt,b,W,[{bike:b}],{wet:0,running:true,rubber:1}); b.step(dt,inp,W,{wet:0}); if(i>600){const l=Math.min(11,Math.floor(Math.abs(brain._lat)/1.5)); hist[l]++; n++;} }
console.log('|lat| histogram (1.5m bins):', hist.map(h=>(100*h/n).toFixed(0)+'%').join(' '), 'halfW', W.halfW);
