// Closed Catmull-Rom centreline resampled at uniform spacing. Heading convention: yaw 0 = +Z, left = +X.
export function buildCenterline(pts, spacing = 2) {
  const n = pts.length, dense = [];
  const cr = (p0, p1, p2, p3, t) => {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  };
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i + n - 1) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let k = 0; k < 40; k++) { const t = k / 40; dense.push([cr(p0[0], p1[0], p2[0], p3[0], t), cr(p0[1], p1[1], p2[1], p3[1], t)]); }
  }
  const dm = dense.length, cum = [0];
  for (let i = 1; i <= dm; i++) { const a = dense[i - 1], b = dense[i % dm]; cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const total = cum[dm], cnt = Math.max(8, Math.round(total / spacing)), ds = total / cnt;
  const x = new Float32Array(cnt), z = new Float32Array(cnt);
  let j = 0;
  for (let i = 0; i < cnt; i++) {
    const s = i * ds;
    while (j < dm - 1 && cum[j + 1] < s) j++;
    const a = dense[j], b = dense[(j + 1) % dm], f = (s - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]);
    x[i] = a[0] + (b[0] - a[0]) * f; z[i] = a[1] + (b[1] - a[1]) * f;
  }
  const tx = new Float32Array(cnt), tz = new Float32Array(cnt), curv = new Float32Array(cnt);
  for (let i = 0; i < cnt; i++) {
    const a = (i + cnt - 1) % cnt, b = (i + 1) % cnt;
    const dx = x[b] - x[a], dz = z[b] - z[a], l = Math.hypot(dx, dz) || 1;
    tx[i] = dx / l; tz[i] = dz / l;
  }
  for (let i = 0; i < cnt; i++) {
    const b = (i + 1) % cnt, a = (i + cnt - 1) % cnt;
    // curvature: change of heading per metre, + = turning left (toward +X when facing +Z)
    const h1 = Math.atan2(tx[a], tz[a]), h2 = Math.atan2(tx[b], tz[b]);
    let d = h2 - h1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    curv[i] = d / (2 * ds);
  }
  // smooth curvature a little
  const sm = new Float32Array(cnt);
  for (let i = 0; i < cnt; i++) { let a = 0; for (let k = -4; k <= 4; k++) a += curv[(i + k + cnt) % cnt]; sm[i] = a / 9; }
  return { n: cnt, ds, L: total, x, z, tx, tz, curv: sm };
}
