import { TRACKS } from '/home/user/claude-code/dirtbike/src/tracks.js';
import { buildField } from '/home/user/claude-code/dirtbike/src/field.js';

for (const t of TRACKS) {
  const t0=Date.now(); const W=buildField(t); const dt=Date.now()-t0;
  let hmin=1e9,hmax=-1e9; for(const h of W.H){hmin=Math.min(hmin,h);hmax=Math.max(hmax,h);}
  // max slope along centerline
  let maxSlope=0; for(let s=0;s<W.L-2;s+=2){const p=W.at(s),q=W.at(s+2); const sl=Math.abs(W.height(q.x,q.z)-W.height(p.x,p.z))/2; maxSlope=Math.max(maxSlope,sl);} 
  const s0=W.startSlot(0); 
  console.log(t.id,'build ms',dt,'L',W.L.toFixed(0),'h',hmin.toFixed(1),hmax.toFixed(1),'max centreline slope',maxSlope.toFixed(2),'start',s0.x.toFixed(0),s0.z.toFixed(0),'y',s0.y.toFixed(1));
}
