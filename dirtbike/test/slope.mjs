import { TRACKS } from '../src/tracks.js'; import { buildField } from '../src/field.js';
for (const t of TRACKS.slice(0,3)) { const W=buildField(t); let out=[];
  for (let s=0;s<W.L;s+=2){ const p=W.at(s),q=W.at(s+2); const j=W.inJump(s,6); const wh=W.inWhoops(s,6); const sl=(W.height(q.x,q.z)-W.height(p.x,p.z))/2; if(!j&&!wh&&Math.abs(sl)>0.14) out.push(`${s.toFixed(0)}:${(sl*100).toFixed(0)}%`); }
  console.log(t.id,'steep non-jump spots:',out.join(' ')||'none'); }
