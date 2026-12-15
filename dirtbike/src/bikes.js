// Bike specs. Physics units: kg, m, N, W. Local frame: +Z forward, +Y up, +X left.
// rpm/gear model: speed at redline in 1st gear (v1) and top gear (vtop) define the gear ratios.
export const BIKES = [
  {
    id: 'wasp', name: 'WASP 125', tag: '2-STROKE · LIGHT & SNAPPY',
    desc: 'Screaming two-stroke. Lightest bike, jumps like a flea, tops out early.',
    mass: 128, powerW: 23000, redline: 11800, peakRpm: 9400, idle: 1700, v1: 12, vtop: 36, gears: 5,
    rF: 0.35, rR: 0.33, sag: 0.09, travel: 0.30, kF: 6200, kR: 6800, cC: 640, cR: 980,
    cdA: 0.45, brake: 5200, engine: 'twoStroke', cyl: 1, smoke: 1,
    look: { frame: '#d8d8dc', engine: '#7d8088', size: 0.92, exhaust: 'expansion', tankLen: 0.92 },
  },
  {
    id: 'ridge', name: 'RIDGE 250', tag: '4-STROKE · ALL-ROUNDER',
    desc: 'Balanced four-stroke single. Predictable in the air and in the dirt.',
    mass: 148, powerW: 30000, redline: 12000, peakRpm: 9800, idle: 1700, v1: 13, vtop: 39, gears: 5,
    rF: 0.35, rR: 0.33, sag: 0.095, travel: 0.31, kF: 7000, kR: 7700, cC: 720, cR: 1080,
    cdA: 0.5, brake: 5600, engine: 'fourStroke', cyl: 1, smoke: 0.2,
    look: { frame: '#c9ced6', engine: '#555a63', size: 1.0, exhaust: 'sidewinder', tankLen: 1.0 },
  },
  {
    id: 'thunder', name: 'THUNDER 450', tag: '4-STROKE · BIG PUNCH',
    desc: 'Race-spec 450. Huge torque, deep bark. Wheelies on demand.',
    mass: 160, powerW: 41000, redline: 10800, peakRpm: 8600, idle: 1600, v1: 14, vtop: 43, gears: 5,
    rF: 0.355, rR: 0.335, sag: 0.1, travel: 0.32, kF: 7800, kR: 8600, cC: 800, cR: 1200,
    cdA: 0.55, brake: 6000, engine: 'bigSingle', cyl: 1, smoke: 0.1,
    look: { frame: '#aab0b9', engine: '#3d4148', size: 1.07, exhaust: 'high', tankLen: 1.08 },
  },
  {
    id: 'rumble', name: 'RUMBLE 650', tag: 'TWIN · HEAVY & STABLE',
    desc: 'Parallel twin with an uneven burble. Heavy, planted and fast in a straight line.',
    mass: 186, powerW: 47000, redline: 8800, peakRpm: 7000, idle: 1300, v1: 15, vtop: 42, gears: 5,
    rF: 0.36, rR: 0.34, sag: 0.11, travel: 0.33, kF: 9000, kR: 9900, cC: 900, cR: 1350,
    cdA: 0.62, brake: 6200, engine: 'twin', cyl: 2, smoke: 0.15,
    look: { frame: '#8e949e', engine: '#2c2f35', size: 1.16, exhaust: 'dual', tankLen: 1.15 },
  },
  {
    id: 'volt', name: 'VOLT E-CROSS', tag: 'ELECTRIC · INSTANT TORQUE',
    desc: 'Silent-ish electric. Brutal launch, no gears, a futuristic whine.',
    mass: 172, powerW: 38000, redline: 12000, peakRpm: 4200, idle: 0, v1: 0, vtop: 40, gears: 1,
    rF: 0.35, rR: 0.33, sag: 0.1, travel: 0.31, kF: 7400, kR: 8200, cC: 760, cR: 1140,
    cdA: 0.5, brake: 5800, engine: 'electric', cyl: 0, smoke: 0,
    look: { frame: '#e6e8ec', engine: '#1d2a33', size: 1.04, exhaust: 'none', tankLen: 1.0 },
  },
];

// Normalised stats for the garage UI (0..1)
export function bikeStats(b) {
  const accel = Math.min(1, (b.powerW / b.mass) / 330);
  const speed = Math.min(1, b.vtop / 46);
  const handling = Math.min(1, 1.05 - (b.mass - 120) / 130);
  const air = Math.min(1, b.travel / 0.34 * 0.9 + 0.1);
  return { speed, accel, handling, air };
}
