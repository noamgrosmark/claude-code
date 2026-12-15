// Track definitions. Coordinates in metres on the XZ plane. Race tracks are closed loops (Catmull-Rom through pts).
// Jumps/mud/whoops are placed by fraction f of lap length. +X is the rider's left when heading +Z.
export const TRACKS = [
  {
    id: 'mesa', name: 'DUSTY MESA', kind: 'race', theme: 'desert', seed: 11, half: 330, halfW: 6.5,
    blurb: 'Fast desert loop. Wide dirt, rolling hills, four jumps and one slick of mud.',
    difficulty: 1,
    pts: [[-60,-170],[0,-170],[60,-170],[110,-168],[160,-145],[190,-100],[195,-50],[190,0],[165,45],[120,65],[75,50],[45,80],[50,125],[90,160],[60,195],[0,200],[-60,195],[-120,185],[-170,150],[-195,95],[-190,40],[-155,0],[-170,-50],[-150,-110],[-105,-155]],
    hillAmp: 9, elev: [[1, 2.4, 0.3], [2, 1.2, 1.9], [3, 0.7, 4.1]],
    jumps: [{f:0.078,up:7,h:1.6,gap:11,land:15},{f:0.235,up:6,h:1.2,gap:8,land:12},{f:0.56,up:9,h:2.3,gap:17,land:20},{f:0.935,up:6,h:1.3,gap:8,land:12}],
    mud: [{a:0.30,b:0.355,side:'all',amt:0.95},{a:0.745,b:0.78,side:'left',amt:0.9}],
    whoops: [{a:0.118,b:0.15,wave:6.5,amp:0.2},{a:0.40,b:0.44,wave:6.5,amp:0.22}],
    sky: { top: '#3b78c4', hor: '#f2d9a8' },
  },
  {
    id: 'pine', name: 'PINEWOOD MUD', kind: 'race', theme: 'forest', seed: 23, half: 330, halfW: 6,
    blurb: 'Tight forest circuit. Mud bogs, whoops and roots of trouble. Grip is a rumour.',
    difficulty: 2,
    pts: [[0,-150],[60,-155],[120,-150],[165,-120],[170,-70],[140,-35],[160,10],[195,45],[185,100],[140,125],[95,115],[60,85],[20,100],[-10,140],[-50,175],[-110,175],[-160,140],[-170,90],[-130,55],[-150,10],[-175,-35],[-160,-95],[-110,-135],[-55,-150]],
    hillAmp: 14, elev: [[1, 3.2, 1.0], [2, 1.6, 0.4], [3, 0.8, 2.2]],
    jumps: [{f:0.03,up:6,h:1.3,gap:9,land:12},{f:0.50,up:6,h:1.5,gap:10,land:14},{f:0.575,up:6,h:1.2,gap:6,land:8},{f:0.615,up:6,h:1.2,gap:6,land:8},{f:0.89,up:7,h:1.8,gap:12,land:16}],
    mud: [{a:0.13,b:0.22,side:'all',amt:1},{a:0.31,b:0.38,side:'left',amt:0.9},{a:0.66,b:0.72,side:'right',amt:0.95},{a:0.84,b:0.87,side:'all',amt:1}],
    whoops: [{a:0.065,b:0.115,wave:6.5,amp:0.22},{a:0.40,b:0.46,wave:6.5,amp:0.25}],
    sky: { top: '#4a6f95', hor: '#cfd8d9' },
  },
  {
    id: 'enduro', name: 'HARD ENDURO', kind: 'race', theme: 'badlands', seed: 51, half: 330, halfW: 5.8,
    blurb: 'Tournament-style hard enduro: tape-lined badlands, deep mud bogs, whoops and big spectator jumps.',
    difficulty: 3,
    pts: [[0,-150],[-60,-155],[-120,-150],[-165,-120],[-170,-70],[-140,-35],[-160,10],[-195,45],[-185,100],[-140,125],[-95,115],[-60,85],[-20,100],[10,140],[50,175],[110,175],[160,140],[170,90],[130,55],[150,10],[175,-35],[160,-95],[110,-135],[55,-150]],
    hillAmp: 13, elev: [[1, 3.0, 2.2], [2, 1.8, 0.9], [3, 1.0, 3.7]],
    jumps: [{f:0.04,up:6,h:1.3,gap:9,land:12},{f:0.50,up:7,h:1.9,gap:12,land:16},{f:0.572,up:6,h:1.3,gap:7,land:9},{f:0.618,up:6,h:1.3,gap:7,land:9},{f:0.757,up:6,h:1.5,gap:9,land:12},{f:0.885,up:8,h:2.4,gap:15,land:18}],
    mud: [{a:0.10,b:0.24,side:'all',amt:1},{a:0.28,b:0.40,side:'left',amt:0.95},{a:0.44,b:0.485,side:'all',amt:1},{a:0.52,b:0.60,side:'right',amt:0.95},{a:0.66,b:0.74,side:'all',amt:1},{a:0.805,b:0.865,side:'all',amt:1}],
    whoops: [{a:0.065,b:0.115,wave:6.5,amp:0.25},{a:0.402,b:0.46,wave:6.5,amp:0.28}],
    sky: { top: '#5f82a8', hor: '#d6dad8' },
  },
  {
    id: 'quarry', name: 'REDROCK QUARRY', kind: 'race', theme: 'quarry', seed: 37, half: 330, halfW: 6.5,
    blurb: 'Industrial quarry with huge step-ups and gap jumps. Commit or crash.',
    difficulty: 3,
    pts: [[-66,-148],[-8,-148],[49,-148],[107,-148],[156,-135],[176,-94],[168,-53],[131,-25],[90,-29],[61,-4],[70,37],[107,57],[152,70],[168,107],[139,148],[90,160],[41,152],[0,139],[-41,152],[-90,160],[-135,144],[-164,102],[-160,53],[-123,20],[-90,-12],[-107,-53],[-152,-78],[-164,-119],[-131,-144]],
    hillAmp: 11, elev: [[1, 2.0, 2.0], [2, 1.8, 0.8], [3, 1.0, 3.3]],
    jumps: [{f:0.05,up:10,h:3.0,gap:24,land:26},{f:0.105,up:8,h:2.1,gap:14,land:18},{f:0.772,up:6,h:1.6,gap:10,land:14}],
    mud: [{a:0.55,b:0.60,side:'right',amt:0.8}],
    whoops: [{a:0.16,b:0.2,wave:6.5,amp:0.22}],
    sky: { top: '#506e9a', hor: '#e8c9a6' },
  },
];

// Freestyle park: flat arena with a ring road (for bots), a drift circle in the middle and jumps all around.
const RING_R = 112;
const ringPts = []; for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; ringPts.push([Math.cos(a) * RING_R, Math.sin(a) * RING_R]); }
export const PARK = {
  id: 'park', name: 'FREESTYLE PARK', kind: 'park', theme: 'park', seed: 5, half: 300, arena: 205, halfW: 9,
  blurb: 'Flat-out playground built for jumps, backflips and drifting. Not a race: pure style.',
  difficulty: 0,
  pts: ringPts, hillAmp: 0, elev: [],
  jumps: [
    { f: 0.03, up: 7, h: 1.7, gap: 12, land: 15 }, { f: 0.155, up: 8, h: 2.2, gap: 16, land: 18 },
    { f: 0.28, up: 6, h: 1.3, gap: 8, land: 12 }, { f: 0.405, up: 9, h: 2.8, gap: 20, land: 22 },
    { f: 0.53, up: 7, h: 1.8, gap: 12, land: 15 }, { f: 0.655, up: 8, h: 2.4, gap: 18, land: 20 },
    { f: 0.78, up: 6, h: 1.4, gap: 9, land: 12 }, { f: 0.905, up: 10, h: 3.2, gap: 24, land: 26 },
  ],
  mud: [], whoops: [],
  // oriented ramps: x,z of take-off start, yaw (0=+Z, +pi/2=+X), w = half width
  ramps: [
    { x: -185, z: -150, yaw: 0, up: 16, h: 6.0, gap: 36, land: 32, w: 9, e: 1.6, name: 'MEGA' },
    { x: 150, z: -165, yaw: 0, up: 7, h: 1.8, gap: 12, land: 16, w: 7 },
    { x: 150, z: -105, yaw: 0, up: 8, h: 2.3, gap: 17, land: 20, w: 7 },
    { x: 150, z: -35, yaw: 0, up: 9, h: 2.9, gap: 22, land: 24, w: 7 },
    { x: -165, z: 110, yaw: Math.PI / 2, up: 7, h: 1.6, gap: 8, land: 12, w: 6 },
    { x: 20, z: 175, yaw: Math.PI, up: 6, h: 1.2, gap: 6, land: 10, w: 6 },
  ],
  bowls: [{ x: 120, z: 130, r: 48, depth: 3.6 }],
  whoopRects: [{ x: -150, z: 20, yaw: 0, len: 90, w: 9, wave: 6.5, amp: 0.3 }],
  drift: { x: 0, z: 0, r: 46 },
  sky: { top: '#3f79c9', hor: '#f0dcb0' },
};
TRACKS.push(PARK);
