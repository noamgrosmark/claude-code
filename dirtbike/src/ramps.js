import { clamp, smooth } from './util.js';
// Height of a jump along its axis. u = metres from start of take-off ramp.
//  take-off:  rises as h*(u/up)^e        (lip)
//  gap:       0
//  landing:   starts at h*landK and slopes back to 0 over `land` metres
export function rampProfile(u, d) {
  if (u < 0) return 0;
  if (u < d.up) { const t = u / d.up; return d.h * Math.pow(t, d.e || 1.5); }
  const g0 = d.up + d.gap;
  if (u < g0) return 0;
  const t = (u - g0) / d.land;
  if (t >= 1) return 0;
  return d.h * (d.landK ?? 0.85) * Math.pow(1 - t, 1.25) * (1 - 0.25 * t) ;
}
// roller (smooth hump) used for pump sections
export function rollerProfile(u, d) {
  if (u < 0 || u > d.up) return 0;
  const t = u / d.up; return d.h * Math.sin(Math.PI * t) ** 2;
}
export function lateralMask(v, halfW) { return 1 - smooth(halfW * 0.92, halfW + 2.5, Math.abs(v)); }
export function jumpHeight(u, v, d, halfW) {
  const prof = d.roller ? rollerProfile(u, d) : rampProfile(u, d);
  return prof * lateralMask(v, d.w ?? halfW);
}
export const jumpLength = (d) => d.up + d.gap + d.land;
