import { TRACKS } from '../src/tracks.js';
import { buildField } from '../src/field.js';
import { Bike } from '../src/physics.js';
import { BIKES } from '../src/bikes.js';
import { BotBrain } from '../src/bots.js';
const args = process.argv.slice(2); const trackIds = args[0] ? args[0].split(',') : TRACKS.map(t=>t.id); const SIM = +(args[1]||150);
for (const tid of trackIds) {
  const def = TRACKS.find(t=>t.id===tid); const W = buildField(def);
  for (const spec of BIKES) {
    const b = new Bike(spec); const brain = new BotBrain(0.92, 3);
    const p = W.at(-6, 0); const h = W.height(p.x,p.z);
    b.reset(p.x, h+1.0, p.z, p.yaw, 0, 0);
    let offT=0, t=0, crashes=0, maxS=0, sU=0, lastS=null, lapT=[], lastLapT=0, respawns=0, crashAt=[];
    const dt=1/120; const env={wet:0};
    for (let i=0;i<SIM*120;i++){
      const inp = brain.control(dt,b,W,[{bike:b}],{wet:0,running:true,rubber:1});
      b.step(dt,inp,W,env); t+=dt;
      if (Math.abs(brain._lat)>W.halfW) offT+=dt;
      if (b.crashed && b.crashT > 1.8 || brain.needRespawn) { if(crashes<3&&process.env.V) console.log('   reset: s',brain.s.toFixed(0),'lat',brain._lat.toFixed(1),'v',b.fwdSpeed.toFixed(1),'vT',brain.vT.toFixed(1),'mu',b.surf.mu.toFixed(2),'mud',b.surf.mud.toFixed(2),'up.y',b.up().y.toFixed(2),'gr',b.grounded,'crashed',b.crashed,'pos',b.pos.x.toFixed(0),b.pos.z.toFixed(0),'h',W.height(b.pos.x,b.pos.z).toFixed(1),'y',b.pos.y.toFixed(1)); crashes++; crashAt.push((brain.s/W.L).toFixed(3)+(b.crashed?'C':'S')+Math.round(b.speed)); const s=brain.s; const q=W.at(s,0); b.reset(q.x,W.height(q.x,q.z)+1,q.z,q.yaw,8,0); brain.stuck=0; }
      // progress
      const s=brain.s; if(lastS!==null){ let d=s-lastS; if(d>W.L/2)d-=W.L; if(d<-W.L/2)d+=W.L; sU+=d; } lastS=s;
      if (sU>=W.L*(lapT.length+1)) { lapT.push(t-lastLapT); lastLapT=t; }
    }
    console.log(tid.padEnd(7), spec.name.padEnd(13), 'laps',lapT.length,'lapTimes',lapT.map(x=>x.toFixed(1)).join(','),'resets',crashes,'at f=',crashAt.join(','), 'dist', sU.toFixed(0), 'offTrack%', (100*offT/SIM).toFixed(0));
  }
}
