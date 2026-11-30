// Petri Live — the country as a small white clay city, seen from above.
// Loaded by republic.js (the Live tab) with import(); everything it shows
// comes from the engine (/api/republic/summary + /citizens): who is doing
// what, where; the clock; disasters, revolts, elections, crackdowns. Nothing
// here is invented and nothing is sent back — it only watches.
//
// The city is generated in code (boxes, prisms, cylinders, puffs) and drawn
// as a handful of instanced meshes, so a phone draws it in ~20 draw calls.
// Its own three.js copy (vendor/, r170) — not shared with Town or Walker.
// Copied from Prism's Republic module (vault-app/public/packages/republic/ui/live.js);
// only this import differs. Keep the two in step.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const ACTION_VERB = { work: 'working', rest: 'at home', eat: 'eating', socialize: 'with friends', create: 'making art', trade: 'trading', protest: 'protesting', study: 'studying' };
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const rnd = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const escH = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Clay palette: everything white/grey; colour only on people, signs, fields.
const C = {
  ground: 0xe8e7e3, road: 0xd9d8d4, plaza: 0xf1f0ec, white: 0xf6f5f2, wall: 0xf0efeb, roof: 0xe4e3df, trim: 0xdedcd7,
  window: 0xb7c7cf, field: 0xd8dcc6, fieldDry: 0xd9cbb0, crop: 0xc9d3b0, cropDry: 0xcbb995, water: 0x9fc2d6,
  stone: 0xd2d1cd, gold: 0xd8b24a, police: 0x2f3d5c, ballot: 0x5b7fc0, smoke: 0x8e8e8e, red: 0xc94b4b,
  // the older eras, still clay: warm thatch and timber, sooty brick
  thatch: 0xe6dcc3, timber: 0xcbc2b2, keep: 0xdcdad4, brick: 0xe7ddd3, soot: 0x8b8680, rail: 0xb9b6b0, spoil: 0xa9a49c, knight: 0x8d939e,
};

// ── layout ─────────────────────────────────────────────────────────────────
// Capital at the origin; six neighbourhoods on a ring, each a 64×64 block with
// its fields on the far side. Everything is axis-aligned (it reads best from
// an isometric camera); only the spoke roads are rotated.
const NB = 32;          // half-size of a neighbourhood block
const RING = 100;       // neighbourhood centres from the origin
const CAP = 38;         // half-size of the capital

function buildLayout(n) {
  const regions = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i / n) * TAU;
    const dir = new THREE.Vector2(Math.cos(a), Math.sin(a));
    const c = dir.clone().multiplyScalar(RING);
    // where the spoke road meets each square (the boundary along dir)
    const edge = (half) => half / Math.max(Math.abs(dir.x), Math.abs(dir.y));
    const gateN = c.clone().sub(dir.clone().multiplyScalar(edge(NB)));
    const gateC = dir.clone().multiplyScalar(edge(CAP));
    const out = c.clone().add(dir.clone().multiplyScalar(edge(NB)));
    const fieldC = c.clone().add(dir.clone().multiplyScalar(edge(NB) + 20));
    regions.push({ i, a, dir, c, gateN, gateC, out, fieldC });
  }
  return regions;
}

// ── scene building helpers: everything goes into instance lists ────────────
class Batch {
  constructor(geo, mat, { cast = true, receive = true } = {}) { this.geo = geo; this.mat = mat; this.items = []; this.cast = cast; this.receive = receive; }
  add(x, y, z, sx, sy, sz, color, ry = 0) { this.items.push({ x, y, z, sx, sy, sz, color, ry }); return this.items.length - 1; }
  build(extra = 0) {
    const n = Math.max(1, this.items.length + extra);
    const m = new THREE.InstancedMesh(this.geo, this.mat, n);
    m.castShadow = this.cast; m.receiveShadow = this.receive;
    const o = new THREE.Object3D(), col = new THREE.Color();
    this.items.forEach((it, i) => {
      o.position.set(it.x, it.y, it.z); o.rotation.set(0, it.ry, 0); o.scale.set(it.sx, it.sy, it.sz); o.updateMatrix();
      m.setMatrixAt(i, o.matrix); m.setColorAt(i, col.set(it.color));
    });
    if (!this.items.length) { o.scale.set(0, 0, 0); o.updateMatrix(); m.setMatrixAt(0, o.matrix); m.setColorAt(0, col.set(0xffffff)); }
    m.count = this.items.length + extra;
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    this.mesh = m;
    return m;
  }
}

function prismGeometry() {
  // A unit gable roof: ridge along x, 1 wide (z), 1 high, 1 long (x), base at y=0.
  const g = new THREE.BufferGeometry();
  const v = [
    // two sloped faces
    -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 1, 0, -0.5, 0, -0.5, 0.5, 1, 0, -0.5, 1, 0,
    -0.5, 0, 0.5, -0.5, 1, 0, 0.5, 1, 0, -0.5, 0, 0.5, 0.5, 1, 0, 0.5, 0, 0.5,
    // gable ends
    -0.5, 0, -0.5, -0.5, 1, 0, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 1, 0,
  ];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

// A soft dark square for the clay "contact shadow" under each building.
function aoTexture() {
  const s = 64, cv = document.createElement('canvas'); cv.width = cv.height = s;
  const x = cv.getContext('2d'), img = x.createImageData(s, s);
  for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
    const dx = Math.max(0, Math.abs(i - s / 2 + 0.5) / (s / 2) - 0.55) / 0.45, dz = Math.max(0, Math.abs(j - s / 2 + 0.5) / (s / 2) - 0.55) / 0.45;
    const d = Math.min(1, Math.hypot(dx, dz)), a = Math.pow(1 - d, 2) * 255;
    const k = (j * s + i) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = 40; img.data[k + 3] = a;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ── the city ───────────────────────────────────────────────────────────────
function buildCity(scene, layout, regionsData, lite, era = 'modern') {
  const MED = era === 'medieval', IND = era === 'industrial';
  const lambert = (o = {}) => new THREE.MeshLambertMaterial({ color: 0xffffff, ...o });
  const unitBox = new THREE.BoxGeometry(1, 1, 1); unitBox.translate(0, 0.5, 0);
  const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, lite ? 10 : 16); cyl.translate(0, 0.5, 0);
  const puff = new THREE.IcosahedronGeometry(0.5, lite ? 1 : 2);
  const B = {
    solid: new Batch(unitBox, lambert()),
    windows: new Batch(unitBox, lambert({ emissive: 0xffc46b, emissiveIntensity: 0 }), { cast: false }),
    roof: new Batch(prismGeometry(), lambert()),
    cyl: new Batch(cyl, lambert()),
    puff: new Batch(puff, lambert()),
    flat: new Batch(unitBox, lambert(), { cast: false }),
    ao: new Batch(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: aoTexture(), transparent: true, depthWrite: false, opacity: lite ? 0.55 : 0.4 }), { cast: false, receive: false }),
    lamps: new Batch(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff1c9 }), { cast: false, receive: false }),
    cone: new Batch(new THREE.ConeGeometry(0.5, 1, lite ? 8 : 12).translate(0, 0.5, 0), lambert()),
  };
  const ao = (x, z, w, d) => B.ao.add(x, 0.14, z, w * 1.35 + 2, 1, d * 1.35 + 2, 0xffffff);
  const spots = {};   // name → [{x,z}] standing places
  const addSpot = (key, x, z) => (spots[key] = spots[key] || []).push(new THREE.Vector2(x, z));
  const occupied = [];   // rectangles trees must avoid
  const occ = (x, z, w, d) => occupied.push([x - w / 2 - 1, z - d / 2 - 1, x + w / 2 + 1, z + d / 2 + 1]);

  // A box building with windows on all four sides, a rooftop unit or two.
  function block(x, z, w, d, floors, { color = C.wall, roofUnits = true, sign = null, signColor = null, r = Math.random } = {}) {
    const fh = 3.2, h = floors * fh + 0.6;
    B.solid.add(x, 0, z, w, h, d, color);
    B.solid.add(x, h, z, w + 0.4, 0.5, d + 0.4, C.trim);   // parapet
    ao(x, z, w, d); occ(x, z, w, d);
    for (let f = 0; f < floors; f++) {
      const y = 1.2 + f * fh;
      const nx = Math.max(1, Math.floor(w / 3.2)), nz = Math.max(1, Math.floor(d / 3.2));
      for (let k = 0; k < nx; k++) {
        const wx = x - w / 2 + (k + 0.5) * (w / nx);
        B.windows.add(wx, y, z - d / 2 - 0.05, 1.4, 1.6, 0.15, C.window); B.windows.add(wx, y, z + d / 2 + 0.05, 1.4, 1.6, 0.15, C.window);
      }
      for (let k = 0; k < nz; k++) {
        const wz = z - d / 2 + (k + 0.5) * (d / nz);
        B.windows.add(x - w / 2 - 0.05, y, wz, 0.15, 1.6, 1.4, C.window); B.windows.add(x + w / 2 + 0.05, y, wz, 0.15, 1.6, 1.4, C.window);
      }
    }
    if (roofUnits) {
      const n = 1 + Math.floor(r() * 2);
      for (let k = 0; k < n; k++) {
        const ux = x + (r() - 0.5) * (w - 3), uz = z + (r() - 0.5) * (d - 3);
        B.solid.add(ux, h + 0.5, uz, 2.2, 1.2, 2.2, C.roof);
        B.cyl.add(ux, h + 1.7, uz, 1.6, 0.25, 1.6, C.trim);
      }
    }
    if (sign) B.solid.add(x, 3.6, z + (sign === 'z' ? d / 2 + 0.25 : 0), sign === 'z' ? w * 0.8 : 0.3, 0.7, sign === 'z' ? 0.3 : d * 0.8, signColor);
    return h;
  }
  function house(x, z, w, d, r, color) {
    const h = 3.4;
    B.solid.add(x, 0, z, w, h, d, C.wall);
    B.roof.add(x, h, z, w + 0.6, 2.6, d + 0.6, C.roof);
    B.solid.add(x + w * 0.25, h + 0.6, z - d * 0.15, 0.8, 2.2, 0.8, C.trim);   // chimney
    B.windows.add(x - w / 4, 1.6, z + d / 2 + 0.05, 1.2, 1.3, 0.15, C.window); B.windows.add(x + w / 4, 1.6, z + d / 2 + 0.05, 1.2, 1.3, 0.15, C.window);
    B.windows.add(x - w / 4, 1.6, z - d / 2 - 0.05, 1.2, 1.3, 0.15, C.window); B.windows.add(x + w / 4, 1.6, z - d / 2 - 0.05, 1.2, 1.3, 0.15, C.window);
    B.solid.add(x, 0, z + d / 2 + 0.1, 1.1, 2.1, 0.2, color);                       // the door, in the region's colour
    ao(x, z, w, d); occ(x, z, w, d);
  }
  const tree = (x, z, s = 1) => { B.cyl.add(x, 0, z, 0.4 * s, 1.1 * s, 0.4 * s, C.trim); B.puff.add(x, 2.5 * s, z, 3.4 * s, 3.1 * s, 3.4 * s, C.white); ao(x, z, 1.5 * s, 1.5 * s); };
  const lamp = (x, z) => { B.cyl.add(x, 0, z, 0.18, 4, 0.18, C.trim); B.lamps.add(x, 4.1, z, 1, 1, 1, 0xffffff); };

  // ground + roads
  B.flat.add(0, -0.5, 0, 3000, 0.5, 3000, C.ground);
  const road = (ax, az, bx, bz, w = 6) => {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    B.flat.add((ax + bx) / 2, 0, (az + bz) / 2, len + w, 0.04, w, C.road, -Math.atan2(dz, dx));
  };

  // ── capital
  const capR = rnd(7);
  B.flat.add(0, 0, 0, CAP * 2, 0.06, CAP * 2, C.road);
  B.flat.add(0, 0.02, 0, 30, 0.08, 30, C.plaza);                      // the square
  B.cyl.add(0, 0, 0, 4, 0.8, 4, C.stone); B.solid.add(0, 0.8, 0, 1.2, 7, 1.2, C.white); B.puff.add(0, 8.2, 0, 1.6, 1.6, 1.6, C.white);   // the column
  for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; addSpot('square', Math.cos(a) * 9 + (k % 2) * 2, Math.sin(a) * 9); addSpot('square', Math.cos(a) * 12, Math.sin(a) * 12 + 1); }
  for (let k = 0; k < 24; k++) addSpot('square', (capR() - 0.5) * 24, (capR() - 0.5) * 24);
  let flag, frames, paperSign;
  if (MED) {
  // ── medieval capital: a walled town round a castle keep
  const crenels = (x, z, w, d, y) => {
    for (let k = -w / 2 + 1; k <= w / 2 - 1; k += 2.2) { B.solid.add(x + k, y, z - d / 2, 1.1, 1.2, 0.9, C.keep); B.solid.add(x + k, y, z + d / 2, 1.1, 1.2, 0.9, C.keep); }
    for (let k = -d / 2 + 1; k <= d / 2 - 1; k += 2.2) { B.solid.add(x - w / 2, y, z + k, 0.9, 1.2, 1.1, C.keep); B.solid.add(x + w / 2, y, z + k, 0.9, 1.2, 1.1, C.keep); }
  };
  const tower = (x, z, r, h) => { B.cyl.add(x, 0, z, r * 2, h, r * 2, C.keep); B.cone.add(x, h, z, r * 2.4, r * 2.6, r * 2.4, C.roof); ao(x, z, r * 2, r * 2); occ(x, z, r * 2, r * 2); };
  // the castle (north): a square keep with corner towers, the flag on top
  B.solid.add(0, 0, -27, 18, 15, 13, C.keep); crenels(0, -27, 18, 13, 15);
  for (const [dx, dz] of [[-9, -6.5], [9, -6.5], [-9, 6.5], [9, 6.5]]) tower(dx, -27 + dz, 2.2, 18);
  B.solid.add(0, 0, -20.3, 4, 5, 0.6, C.timber);                                    // the gate
  B.cyl.add(0, 15, -27, 0.2, 8, 0.2, C.trim);
  flag = B.solid.add(1.4, 21.2, -27, 2.6, 1.6, 0.12, C.white);
  ao(0, -27, 18, 13); occ(0, -27, 22, 17);
  addSpot('palace', -4, -18.5); addSpot('palace', 4, -18.5); addSpot('palace', 0, -18);
  // the treasury (east): the crown's hall, its walls hung with the best pictures
  B.solid.add(27, 0, 0, 12, 8, 26, C.keep); B.roof.add(27, 8, 0, 27, 4.4, 13, C.roof, Math.PI / 2);
  frames = [];
  for (let k = 0; k < 6; k++) { frames.push(B.solid.add(20.9, 3.2, -10 + k * 4, 0.12, 2.2, 2.2, C.white)); frames.push(B.solid.add(33.1, 3.2, -10 + k * 4, 0.12, 2.2, 2.2, C.white)); }
  ao(27, 0, 12, 26); occ(27, 0, 13, 26);
  addSpot('museum', 18.5, -4); addSpot('museum', 18.5, 4);
  // the cathedral (west): a long nave, a steep roof and a spire; its library is the monks'
  B.solid.add(-27, 0, 2, 11, 9, 24, C.wall); B.roof.add(-27, 9, 2, 25, 6, 11.4, C.roof, Math.PI / 2);
  B.solid.add(-27, 0, -12, 7, 18, 7, C.wall); B.cone.add(-27, 18, -12, 7.4, 12, 7.4, C.roof);
  for (let k = 0; k < 4; k++) B.windows.add(-21.4, 4.4, -2 + k * 5, 0.15, 3.4, 1.4, C.window);
  ao(-27, 0, 11, 30); occ(-27, -2, 12, 32);
  addSpot('library', -18.5, -3); addSpot('library', -18.5, 3);
  // the crier's platform (south-west): a timber stage; its banner goes dark under the church's censor
  B.solid.add(-20, 0, 28, 8, 1.4, 6, C.timber); B.cyl.add(-23, 1.4, 28, 0.3, 4.6, 0.3, C.timber); B.cone.add(-23, 6, 28, 1, 1, 1, C.gold);
  B.solid.add(-20, 3.4, 31, 6, 2.4, 0.2, 0x222222);
  paperSign = B.solid.items.length - 1;
  ao(-20, 28, 8, 6); occ(-20, 28, 8, 7);
  addSpot('paper', -20, 23.5);
  // the dungeon (south-east): a squat tower, and stocks in its yard
  tower(25, 31, 4, 9);
  for (let k = 0; k < 3; k++) { B.solid.add(15 + k * 3.5, 0, 24.5, 0.3, 1.4, 0.3, C.timber); B.solid.add(15 + k * 3.5, 1.1, 24.5, 2.4, 0.5, 0.35, C.timber); }
  for (let k = 0; k < 10; k++) addSpot('prison', 15 + (k % 5) * 2.4, 23.6 + Math.floor(k / 5) * 1.8);
  // town walls round the capital, broken where the six roads come in
  const W = CAP + 1, gates = layout.map(L => L.gateC);
  const nearGate = (x, z) => gates.some(g => Math.hypot(g.x * (W / CAP) - x, g.y * (W / CAP) - z) < 5);
  for (let k = -W; k <= W; k += 2) for (const [x, z] of [[k, -W], [k, W], [-W, k], [W, k]]) if (!nearGate(x, z)) B.solid.add(x, 0, z, 2.05, 4.2, 2.05, C.keep);
  for (const [x, z] of [[-W, -W], [W, -W], [-W, W], [W, W]]) tower(x, z, 2.6, 7);
  for (const g of gates) { const gx = g.x * (W / CAP), gz = g.y * (W / CAP); tower(gx + (Math.abs(g.y) > Math.abs(g.x) ? 5 : 0), gz + (Math.abs(g.y) > Math.abs(g.x) ? 0 : 5), 1.8, 6.5); tower(gx - (Math.abs(g.y) > Math.abs(g.x) ? 5 : 0), gz - (Math.abs(g.y) > Math.abs(g.x) ? 0 : 5), 1.8, 6.5); }
  // tall timber houses in the capital's corners
  for (const [x, z] of [[-30, -30], [30, -30], [-30, 30]]) for (const [dx, dz] of [[-2.6, 0], [2.6, 0]]) { B.solid.add(x + dx, 0, z + dz, 4.6, 7, 6, C.wall); B.solid.add(x + dx, 3.4, z + dz, 4.8, 0.4, 6.2, C.timber); B.roof.add(x + dx, 7, z + dz, 5, 4, 6.4, C.thatch, Math.PI / 2); ao(x + dx, z + dz, 4.6, 6); occ(x + dx, z + dz, 5, 6); }
  } else if (IND) {
  // ── industrial capital: parliament, the printing works, the union hall
  // parliament (north) with its clock tower; the flag flies from the tower
  B.solid.add(0, 0, -27, 34, 10, 12, C.brick); B.solid.add(0, 10, -27, 35, 0.6, 13, C.trim);
  B.roof.add(0, 10.6, -27, 34, 3.2, 12, C.roof);
  for (let k = 0; k < 10; k++) B.windows.add(-15 + k * 3.3, 5, -20.95, 1.2, 4.2, 0.15, C.window);
  B.solid.add(12, 0, -27, 6, 26, 6, C.brick); B.cone.add(12, 26, -27, 6.6, 8, 6.6, C.roof);
  B.solid.add(12, 20.5, -23.9, 3.6, 3.6, 0.2, C.white); B.solid.add(12, 22.2, -23.75, 0.3, 1.6, 0.15, 0x333333); B.solid.add(12.6, 22.2, -23.75, 1.2, 0.3, 0.15, 0x333333);
  B.cyl.add(12, 34, -27, 0.2, 5, 0.2, C.trim);
  flag = B.solid.add(13.4, 37.6, -27, 2.6, 1.6, 0.12, C.white);
  ao(0, -27, 34, 12); occ(0, -27, 36, 14);
  addSpot('palace', -6, -18.5); addSpot('palace', 6, -18.5); addSpot('palace', 0, -18);
  // the gallery (east), framed pictures as before
  B.solid.add(27, 0, 0, 12, 8, 26, C.wall); B.solid.add(27, 8, 0, 12.6, 0.6, 26.6, C.trim);
  B.roof.add(27, 8.6, 0, 27, 3.4, 13, C.roof, Math.PI / 2);
  for (let k = 0; k < 5; k++) B.cyl.add(20.6, 0, -8 + k * 4, 1, 7.6, 1, C.white);
  frames = [];
  for (let k = 0; k < 6; k++) { frames.push(B.solid.add(20.9, 3.2, -10 + k * 4, 0.12, 2.2, 2.2, C.white)); frames.push(B.solid.add(33.1, 3.2, -10 + k * 4, 0.12, 2.2, 2.2, C.white)); }
  ao(27, 0, 12, 26); occ(27, 0, 13, 26);
  addSpot('museum', 18.5, -4); addSpot('museum', 18.5, 4);
  // the public library (west)
  B.solid.add(-27, 0, 0, 12, 7, 26, C.brick); B.solid.add(-27, 7, 0, 12.6, 0.6, 26.6, C.trim);
  B.roof.add(-27, 7.6, 0, 27, 3, 13, C.roof, Math.PI / 2);
  for (let k = 0; k < 5; k++) B.windows.add(-20.95, 3.4, -8 + k * 4, 0.15, 3, 1.4, C.window);
  ao(-27, 0, 12, 26); occ(-27, 0, 13, 26);
  addSpot('library', -18.5, -3); addSpot('library', -18.5, 3);
  // the printing works (south-west): sawtooth roof, a sign that goes dark under censorship
  block(-20, 28, 14, 10, 2, { r: capR, roofUnits: false, color: C.brick, sign: 'z', signColor: 0x222222 });
  paperSign = B.solid.items.length - 1;
  for (let k = 0; k < 4; k++) B.roof.add(-25 + k * 3.4, 7.0, 28, 9, 1.6, 3.2, C.roof, Math.PI / 2);
  B.cyl.add(-14.5, 7, 31, 1.2, 7, 1.2, C.soot);
  addSpot('paper', -20, 21.5);
  // the gaol (south-east)
  block(22, 31, 10, 8, 1, { r: capR, roofUnits: false, color: C.stone });
  for (let k = 0; k < 9; k++) { B.cyl.add(14 + k * 1.6, 0, 22.5, 0.2, 2.4, 0.2, C.trim); B.cyl.add(14 + k * 1.6, 0, 26.5, 0.2, 2.4, 0.2, C.trim); }
  B.solid.add(20.4, 2.2, 22.5, 12.8, 0.15, 0.15, C.trim); B.solid.add(20.4, 2.2, 26.5, 12.8, 0.15, 0.15, C.trim);
  for (let k = 0; k < 10; k++) addSpot('prison', 15 + (k % 5) * 2.4, 23.6 + Math.floor(k / 5) * 1.8);
  // the union hall (north-west corner) and tenements
  block(-30, -30, 11, 9, 2, { r: capR, roofUnits: false, color: C.brick, sign: 'z', signColor: C.red });
  B.roof.add(-30, 7, -30, 11.4, 2.6, 9.4, C.roof);
  for (const [x, z] of [[30, -30], [-30, 30]]) block(x, z, 10, 10, 4 + Math.floor(capR() * 2), { r: capR, roofUnits: false, color: C.brick });
  } else {
  // palace (north)
  B.solid.add(0, 0, -27, 34, 9, 12, C.wall); B.solid.add(0, 9, -27, 35, 0.6, 13, C.trim);
  for (let k = 0; k < 8; k++) B.cyl.add(-14 + k * 4, 0, -20.4, 1.1, 8.6, 1.1, C.white);
  B.solid.add(0, 8.6, -20.6, 32, 1, 1.6, C.trim);
  B.cyl.add(0, 9.6, -27, 9, 2.5, 9, C.roof); B.puff.add(0, 12.6, -27, 8, 5, 8, C.white);
  B.cyl.add(0, 15, -27, 0.2, 7, 0.2, C.trim);
  flag = B.solid.add(1.4, 20.2, -27, 2.6, 1.6, 0.12, C.white);   // the president's region colour (set live)
  ao(0, -27, 34, 12); occ(0, -27, 34, 14);
  addSpot('palace', -6, -18.5); addSpot('palace', 6, -18.5); addSpot('palace', 0, -18);
  // museum (east) with framed pictures (set live)
  B.solid.add(27, 0, 0, 12, 8, 26, C.wall); B.solid.add(27, 8, 0, 12.6, 0.6, 26.6, C.trim);
  B.roof.add(27, 8.6, 0, 27, 3.4, 13, C.roof, Math.PI / 2);
  for (let k = 0; k < 5; k++) B.cyl.add(20.6, 0, -8 + k * 4, 1, 7.6, 1, C.white);
  frames = [];
  for (let k = 0; k < 6; k++) { frames.push(B.solid.add(20.9, 3.2, -10 + k * 4, 0.12, 2.2, 2.2, C.white)); frames.push(B.solid.add(33.1, 3.2, -10 + k * 4, 0.12, 2.2, 2.2, C.white)); }
  ao(27, 0, 12, 26); occ(27, 0, 13, 26);
  addSpot('museum', 18.5, -4); addSpot('museum', 18.5, 4);
  // library (west)
  B.solid.add(-27, 0, 0, 12, 7, 26, C.wall); B.solid.add(-27, 7, 0, 12.6, 0.6, 26.6, C.trim);
  for (let k = 0; k < 3; k++) B.solid.add(-27, 7.6 + k * 0.8, 0, 10 - k * 3, 0.8, 24 - k * 3, C.roof);
  for (let k = 0; k < 5; k++) B.cyl.add(-20.6, 0, -8 + k * 4, 1, 6.6, 1, C.white);
  ao(-27, 0, 12, 26); occ(-27, 0, 13, 26);
  addSpot('library', -18.5, -3); addSpot('library', -18.5, 3);
  // newspaper (south-west): a sign that goes dark under censorship
  block(-20, 28, 14, 10, 2, { r: capR, sign: 'z', signColor: 0x222222 });
  paperSign = B.solid.items.length - 1;
  addSpot('paper', -20, 21.5);
  // prison (south-east) with a fenced yard
  block(22, 31, 10, 8, 1, { r: capR, roofUnits: false, color: C.stone });
  for (let k = 0; k < 9; k++) { B.cyl.add(14 + k * 1.6, 0, 22.5, 0.2, 2.4, 0.2, C.trim); B.cyl.add(14 + k * 1.6, 0, 26.5, 0.2, 2.4, 0.2, C.trim); }
  B.solid.add(20.4, 2.2, 22.5, 12.8, 0.15, 0.15, C.trim); B.solid.add(20.4, 2.2, 26.5, 12.8, 0.15, 0.15, C.trim);
  for (let k = 0; k < 10; k++) addSpot('prison', 15 + (k % 5) * 2.4, 23.6 + Math.floor(k / 5) * 1.8);
  // apartment blocks in the capital corners (the city look)
  for (const [x, z] of [[-30, -30], [30, -30], [-30, 30], [30, 31]]) if (!(x > 0 && z > 0)) block(x, z, 10, 10, 4 + Math.floor(capR() * 3), { r: capR });
  }
  // graveyard (south of the capital): tombstones appear as people die
  const gy = { x: 0, z: CAP + 16 };
  B.flat.add(gy.x, 0.02, gy.z, 26, 0.06, 14, 0xe0e2da);
  for (let k = 0; k < 14; k++) { B.cyl.add(gy.x - 13 + k * 2, 0, gy.z - 7, 0.15, 1.2, 0.15, C.trim); B.cyl.add(gy.x - 13 + k * 2, 0, gy.z + 7, 0.15, 1.2, 0.15, C.trim); }
  occ(gy.x, gy.z, 26, 14);
  for (const [x, z] of [[-11, -5], [11, -5], [-11, 5], [11, 5]]) tree(gy.x + x, gy.z + z, 0.8);
  addSpot('graveyard', gy.x, gy.z - 8.5);
  for (const [x, z] of [[-16, -16], [16, -16], [-16, 16], [16, 16]]) lamp(x, z);

  // ── neighbourhoods
  const fieldsIdx = [];
  layout.forEach((L, i) => {
    const r = rnd(1000 + i * 77), hue = regionsData[i]?.hue ?? i * 60;
    const col = new THREE.Color().setHSL(hue / 360, 0.55, 0.55).getHex();
    const at = (x, z) => [L.c.x + x, L.c.y + z];
    const key = (k) => `${k}:${i}`;
    road(L.gateC.x, L.gateC.y, L.gateN.x, L.gateN.y);
    road(L.out.x, L.out.y, L.fieldC.x, L.fieldC.y, 4);
    B.flat.add(L.c.x, 0, L.c.y, NB * 2, 0.05, NB * 2, C.road);
    // four lots inside the cross streets
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.flat.add(L.c.x + sx * 16.5, 0.01, L.c.y + sz * 16.5, 26, 0.08, 26, C.plaza);
    // the plaza at the crossing, with a statue and the protest spots
    B.cyl.add(L.c.x, 0, L.c.y, 9, 0.12, 9, C.plaza); B.cyl.add(L.c.x, 0, L.c.y, 1.6, 0.6, 1.6, C.stone); B.solid.add(L.c.x, 0.6, L.c.y, 0.7, 2.6, 0.7, C.white);
    for (let k = 0; k < 14; k++) { const a = (k / 14) * TAU; addSpot(key('plaza'), L.c.x + Math.cos(a) * 3.2, L.c.y + Math.sin(a) * 3.2); }
    lamp(...at(-5, -5)); lamp(...at(5, 5));
    if (MED) {
    // cottages: low walls under deep thatch, doors in the region colour
    for (let k = 0; k < 6; k++) {
      const hx = -24 + (k % 3) * 8.2, hz = -24 + Math.floor(k / 3) * 11, [x, z] = at(hx, hz);
      B.solid.add(x, 0, z, 5.6, 2.6, 5.2, C.wall); B.roof.add(x, 2.6, z, 6.8, 3.4, 6.4, C.thatch);
      B.windows.add(x - 1.6, 1.3, z + 2.65, 1, 1, 0.15, C.window); B.windows.add(x + 1.6, 1.3, z - 2.65, 1, 1, 0.15, C.window);
      B.solid.add(x, 0, z + 2.7, 1, 1.9, 0.2, col); ao(x, z, 5.6, 5.2); occ(x, z, 6, 6);
      addSpot(key('home'), x, z + 4);
    }
    // the smithy: stone walls, an open front, a fat chimney and the anvil outside
    { const [x, z] = at(14, -22); B.solid.add(x, 0, z, 12, 4, 8, C.keep); B.roof.add(x, 4, z, 12.6, 2.4, 8.6, C.thatch); B.solid.add(x + 4, 4, z - 1, 1.8, 4.4, 1.8, C.stone); B.solid.add(x - 2, 0, z + 5.2, 1.6, 1, 0.8, C.soot); B.solid.add(x - 4, 2.8, z + 4.1, 3, 0.8, 0.25, col); ao(x, z, 12, 8); occ(x, z, 12, 10); }
    for (let k = 0; k < 5; k++) addSpot(key('workshop'), ...at(9 + k * 2.6, -16.5));
    // the minstrels' stage: a round platform under a little roof
    { const [x, z] = at(23, -10); B.cyl.add(x, 0, z, 8, 1, 8, C.timber); for (let k = 0; k < 4; k++) { const a = k * TAU / 4 + 0.6; B.cyl.add(x + Math.cos(a) * 3.2, 1, z + Math.sin(a) * 3.2, 0.3, 3.4, 0.3, C.timber); } B.cone.add(x, 4.4, z, 9, 3, 9, col); ao(x, z, 8, 8); occ(x, z, 8, 8); }
    for (let k = 0; k < 4; k++) addSpot(key('studio'), ...at(17.5, -12.5 + k * 2));
    // the monastery: a long house of the monks and a bell tower
    { const [x, z] = at(-18, 14); B.solid.add(x, 0, z, 16, 5, 9, C.keep); B.roof.add(x, 5, z, 16.6, 3.2, 9.6, C.roof); B.solid.add(x + 6, 0, z - 1, 3.6, 11, 3.6, C.keep); B.cone.add(x + 6, 11, z - 1, 4.2, 4, 4.2, C.roof); ao(x, z, 16, 9); occ(x, z, 16, 10); }
    for (let k = 0; k < 8; k++) addSpot(key('school'), ...at(-25 + (k % 4) * 3, 21.5 + Math.floor(k / 4) * 2));
    // the inn: benches and barrels outside
    { const [x, z] = at(-7, 24); B.solid.add(x, 0, z, 8, 3.4, 6, C.wall); B.solid.add(x, 1.7, z, 8.2, 0.3, 6.2, C.timber); B.roof.add(x, 3.4, z, 8.6, 3, 6.6, C.thatch); B.solid.add(x, 2.2, z + 3.2, 3, 0.8, 0.2, col); ao(x, z, 8, 6); occ(x, z, 8, 6); }
    for (let k = 0; k < 3; k++) {
      const [tx, tz] = at(-24 + k * 5, 27);
      B.solid.add(tx, 0, tz, 3, 0.8, 1.2, C.timber); B.cyl.add(tx + 2.2, 0, tz - 1, 1, 1.3, 1, C.timber);
      for (const [ox, oz] of [[-1.2, 0.9], [1.2, 0.9], [0, -0.9]]) addSpot(key('tavern'), tx + ox, tz + oz);
    }
    } else if (IND) {
    // terraced rows: two long rows of joined houses, chimneys along the ridge
    for (let row = 0; row < 2; row++) {
      const [x, z] = at(-16, -24 + row * 11);
      B.solid.add(x, 0, z, 24, 5.4, 6.4, C.brick); B.roof.add(x, 5.4, z, 24.4, 2.4, 6.8, C.roof);
      for (let k = 0; k < 3; k++) {
        const hx = x - 8.2 + k * 8.2;
        B.solid.add(hx, 0, z + 3.3, 1.1, 2.1, 0.2, col); B.windows.add(hx - 2, 1.6, z + 3.25, 1.2, 1.3, 0.15, C.window); B.windows.add(hx + 2, 3.9, z + 3.25, 1.2, 1.3, 0.15, C.window); B.windows.add(hx, 3.9, z - 3.25, 1.2, 1.3, 0.15, C.window);
        B.solid.add(hx + 4.1, 6.6, z, 0.9, 2, 1.6, C.soot);
        addSpot(key('home'), hx, z + 4);
      }
      ao(x, z, 24, 6.4); occ(x, z, 24, 7);
    }
    // the factory: a long sawtooth hall and two tall chimneys that smoke while it works
    block(...at(14, -22), 16, 9, 1, { r, roofUnits: false, color: C.brick, sign: 'z', signColor: col });
    for (let k = 0; k < 5; k++) B.roof.add(L.c.x + 8 + k * 3.2, 3.8, L.c.y - 22, 9, 1.6, 3.0, C.roof, Math.PI / 2);
    L.stacks = [at(21, -26.5), at(25, -26.5)];
    for (const [x, z] of L.stacks) { B.cyl.add(x, 0, z, 1.6, 16, 1.6, C.soot); B.cyl.add(x, 16, z, 1.9, 0.6, 1.9, C.trim); }
    for (let k = 0; k < 5; k++) addSpot(key('workshop'), ...at(9 + k * 2.6, -16.5));
    block(...at(24, -10), 7, 7, 2, { r, roofUnits: false, color: C.brick });
    B.solid.add(L.c.x + 24, 7.0, L.c.y - 10, 4.4, 0.4, 4.4, C.window);   // the painters' skylight
    for (let k = 0; k < 4; k++) addSpot(key('studio'), ...at(18.5, -12.5 + k * 2));
    // the board school
    block(...at(-18, 14), 16, 9, 2, { r, roofUnits: false, color: C.brick, sign: 'z', signColor: col });
    B.roof.add(L.c.x - 18, 7, L.c.y + 14, 16.4, 2.4, 9.4, C.roof);
    for (let k = 0; k < 8; k++) addSpot(key('school'), ...at(-25 + (k % 4) * 3, 21.5 + Math.floor(k / 4) * 2));
    // the pub, with an awning and benches
    block(...at(-7, 24), 8, 6, 1, { r, sign: 'z', signColor: col, roofUnits: false, color: C.brick });
    for (let k = 0; k < 3; k++) {
      const [tx, tz] = at(-24 + k * 5, 27);
      B.solid.add(tx, 0, tz, 3, 0.8, 1.2, C.timber);
      for (const [ox, oz] of [[-1.2, 0.9], [1.2, 0.9], [0, -0.9]]) addSpot(key('tavern'), tx + ox, tz + oz);
    }
    } else {
    // homes (north-west lot): six houses with doors in the region colour
    for (let k = 0; k < 6; k++) {
      const hx = -24 + (k % 3) * 8.2, hz = -24 + Math.floor(k / 3) * 11;
      house(...at(hx, hz), 6.4, 6, r, col);
      addSpot(key('home'), ...at(hx, hz + 4));
    }
    // workshop + studio (north-east lot)
    block(...at(14, -22), 14, 8, 1, { r, sign: 'z', signColor: col });
    for (let k = 0; k < 4; k++) B.roof.add(L.c.x + 9 + k * 3.4, 3.8, L.c.y - 22, 8, 1.6, 3.2, C.roof, Math.PI / 2);   // sawtooth
    for (let k = 0; k < 5; k++) addSpot(key('workshop'), ...at(9 + k * 2.6, -16.5));
    block(...at(23, -10), 8, 8, 2, { r, roofUnits: false });
    B.solid.add(L.c.x + 23, 7.0, L.c.y - 10, 5, 0.4, 5, C.window);   // the studio's skylight
    for (let k = 0; k < 4; k++) addSpot(key('studio'), ...at(17.5, -12.5 + k * 2));
    // school (south-west lot)
    block(...at(-18, 14), 16, 9, 2, { r, sign: 'z', signColor: col });
    B.cyl.add(L.c.x - 18, 7, L.c.y + 14, 1.5, 3, 1.5, C.roof);   // bell tower
    for (let k = 0; k < 8; k++) addSpot(key('school'), ...at(-25 + (k % 4) * 3, 21.5 + Math.floor(k / 4) * 2));
    // tavern with tables and umbrellas (south-west, lower)
    block(...at(-7, 24), 8, 6, 1, { r, sign: 'z', signColor: col, roofUnits: false });
    for (let k = 0; k < 3; k++) {
      const [tx, tz] = at(-24 + k * 5, 27);
      B.cyl.add(tx, 0, tz, 1.4, 0.9, 1.4, C.white); B.cyl.add(tx, 0.9, tz, 0.08, 1.9, 0.08, C.trim); B.cyl.add(tx, 2.8, tz, 3, 0.15, 3, col);
      for (const [ox, oz] of [[-1.2, 0], [1.2, 0], [0, 1.2]]) addSpot(key('tavern'), tx + ox, tz + oz);
    }
    }
    // market stalls (south-east lot)
    for (let k = 0; k < 6; k++) {
      const [mx, mz] = at(9 + (k % 3) * 7, 12 + Math.floor(k / 3) * 10);
      B.solid.add(mx, 0, mz, 4.4, 1.1, 2.4, C.white); B.cyl.add(mx - 2, 0, mz - 1, 0.12, 2.6, 0.12, C.trim); B.cyl.add(mx + 2, 0, mz - 1, 0.12, 2.6, 0.12, C.trim);
      B.roof.add(mx, 2.6, mz, 5, 0.9, 3.2, k % 2 ? col : C.white);
      ao(mx, mz, 4.4, 2.4); occ(mx, mz, 5, 3);
      addSpot(key('market'), mx - 1, mz + 2.2); addSpot(key('market'), mx + 1, mz + 2.2);
    }
    // a slim apartment block or two (the city look), the fields beyond
    if (MED) { const [x, z] = at(24, 26); B.cyl.add(x, 0, z, 3, 1.2, 3, C.stone); B.solid.add(x - 1.3, 1.2, z, 0.3, 2.4, 0.3, C.timber); B.solid.add(x + 1.3, 1.2, z, 0.3, 2.4, 0.3, C.timber); B.roof.add(x, 3.4, z, 3.4, 1.2, 2.2, C.thatch); occ(x, z, 4, 4); }
    else block(...at(24, 26), 7, 7, 3 + Math.floor(r() * 3), { r, color: IND ? C.brick : C.wall, roofUnits: !IND });
    const fw = 40, fd = 22;
    const along = Math.abs(L.dir.x) > Math.abs(L.dir.y);   // fields lie across the outward direction
    const [w, d] = along ? [fd, fw] : [fw, fd];
    B.flat.add(L.fieldC.x, 0.01, L.fieldC.y, w, 0.12, d, C.field);
    const rows = [];
    for (let k = 0; k < 7; k++) {
      const t = -0.42 + (k / 6) * 0.84;
      // medieval strips: every other row is fallow, wide and pale
      const cw = MED ? 3.6 : 1.3, cc = MED && k % 2 ? C.fieldDry : C.crop;
      rows.push(along ? B.flat.add(L.fieldC.x + t * w, 0.12, L.fieldC.y, cw, 0.7, d - 3, cc) : B.flat.add(L.fieldC.x, 0.12, L.fieldC.y + t * d, w - 3, 0.7, cw, cc));
    }
    fieldsIdx.push({ base: B.flat.items.length - 8, rows });
    occ(L.fieldC.x, L.fieldC.y, w, d);
    for (let k = 0; k < 12; k++) addSpot(key('fields'), L.fieldC.x + (r() - 0.5) * (w - 6), L.fieldC.y + (r() - 0.5) * (d - 6));
    // a barn beside the fields
    const bx = L.fieldC.x + (along ? 0 : fw / 2 + 5), bz = L.fieldC.y + (along ? fw / 2 + 5 : 0);
    if (MED) {
      // a windmill: round tower, cap, and its four sails as a cross
      B.cyl.add(bx, 0, bz, 5, 9, 5, C.wall); B.cone.add(bx, 9, bz, 5.6, 3.4, 5.6, C.thatch);
      const fz = bz + 2.9; B.solid.add(bx, 9.5 - 5, fz, 0.6, 10, 0.25, C.timber); B.solid.add(bx, 9.2, fz, 10, 0.6, 0.25, C.timber);
      ao(bx, bz, 5, 5); occ(bx, bz, 7, 7);
    } else B.solid.add(bx, 0, bz, 6, 4, 8, C.wall), B.roof.add(bx, 4, bz, 8.6, 3, 6.6, C.roof, Math.PI / 2), ao(bx, bz, 6, 8), occ(bx, bz, 7, 9);
    if (IND) {
      // the pit: a headframe over the shaft and a spoil heap; miners work here
      const mx = L.fieldC.x + (along ? 0 : -fw / 2 - 6), mz = L.fieldC.y + (along ? -fw / 2 - 6 : 0);
      for (const [ox, oz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) B.solid.add(mx + ox, 0, mz + oz, 0.4, 11, 0.4, C.soot);
      B.solid.add(mx, 11, mz, 4.2, 0.8, 4.2, C.soot); B.cyl.add(mx, 11.8, mz, 3, 0.4, 3, C.trim);
      B.puff.add(mx + (along ? 6 : 0), 0, mz + (along ? 0 : 6), 9, 4.5, 9, C.spoil);
      ao(mx, mz, 4, 4); occ(mx, mz, 14, 14);
      for (let k = 0; k < 8; k++) addSpot(key('mine'), mx + (k % 4 - 1.5) * 1.6, mz + (k < 4 ? -3 : 3));
      L.mine = new THREE.Vector2(mx, mz);
    }
    L.flood = { x: L.c.x, z: L.c.y, w: NB * 2 + 6, d: NB * 2 + 6 };
    L.fieldBox = { x: L.fieldC.x, z: L.fieldC.y, w, d };
    L.colour = col;
  });

  // ── parks: trees wherever nothing else is (seeded, so it never changes)
  const tr = rnd(99);
  const free = (x, z) => !occupied.some(([a, b, c, d]) => x > a - 1.5 && x < c + 1.5 && z > b - 1.5 && z < d + 1.5)
    && Math.hypot(x, z) > CAP * 1.42 && Math.abs(x) < 190 && Math.abs(z) < 190
    && !layout.some(L => Math.abs(x - L.c.x) < NB + 3 && Math.abs(z - L.c.y) < NB + 3)
    && !layout.some(L => { const ax = L.gateC.x, az = L.gateC.y, bx = L.gateN.x, bz = L.gateN.y, t = clamp01(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)); return Math.hypot(x - (ax + t * (bx - ax)), z - (az + t * (bz - az))) < 6; });
  let placed = 0;
  for (let k = 0; k < 2600 && placed < (lite ? 170 : 320); k++) {
    const x = (tr() - 0.5) * 360, z = (tr() - 0.5) * 360;
    if (!free(x, z)) continue;
    // apartment blocks near the capital, trees further out
    const city = MED ? 0 : IND ? 0.5 : 0.35;
    if (Math.hypot(x, z) < 82 && tr() < city) { if (free(x - 6, z - 6) && free(x + 6, z + 6)) { block(x, z, 9, 9, 3 + Math.floor(tr() * (IND ? 2 : 4)), { r: tr, color: IND ? C.brick : C.wall, roofUnits: !IND }); placed += 3; } continue; }
    tree(x, z, 0.7 + tr() * 0.6); occ(x, z, 2, 2); placed++;
  }

  // the railway: a ring between the capital and the towns, with a station on the square's south road
  let rail = null;
  if (IND) {
    rail = { R: 65 };
    const n = 72;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU, x = Math.cos(a) * rail.R, z = Math.sin(a) * rail.R, seg = TAU * rail.R / n + 0.4;
      B.flat.add(x, 0.03, z, seg, 0.1, 3.4, C.rail, -a - Math.PI / 2);
      for (const off of [-0.8, 0.8]) B.flat.add(Math.cos(a) * (rail.R + off), 0.13, Math.sin(a) * (rail.R + off), seg, 0.12, 0.2, C.soot, -a - Math.PI / 2);
    }
  }
  const meshes = {};
  for (const [k, b] of Object.entries(B)) { meshes[k] = b.build(); scene.add(meshes[k]); }
  meshes.ao.renderOrder = 1;
  // what the labels say, by era
  const names = MED ? { palace: 'Castle', museum: 'Treasury', library: 'Cathedral', paper: 'Crier', prison: 'Dungeon' }
    : IND ? { palace: 'Parliament', museum: 'Gallery', library: 'Library', paper: 'Printing works', prison: 'Gaol' }
    : era === 'free' ? { palace: 'Assembly hall', museum: 'Gallery', library: 'Library', paper: 'Commons press', prison: 'Meeting house' }
    : { palace: 'Palace', museum: 'Museum', library: 'Library', paper: 'Paper', prison: 'Prison' };
  return { meshes, batches: B, spots, flag, frames, paperSign, fieldsIdx, gy, rail, names, era };
}

// ── people ─────────────────────────────────────────────────────────────────
const MAXP = 160;
function buildPeople(scene, lite) {
  const body = new THREE.CylinderGeometry(0.3, 0.42, 1.15, lite ? 6 : 10); body.translate(0, 0.58, 0);
  const head = new THREE.SphereGeometry(0.27, lite ? 8 : 12, lite ? 6 : 8); head.translate(0, 1.42, 0);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const bodies = new THREE.InstancedMesh(body, mat, MAXP), heads = new THREE.InstancedMesh(head, mat.clone(), MAXP);
  for (const m of [bodies, heads]) { m.castShadow = true; m.count = MAXP; m.frustumCulled = false; scene.add(m); }
  const crown = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.45, 6), new THREE.MeshLambertMaterial({ color: C.gold, emissive: 0x6b4c00 }));
  crown.visible = false; scene.add(crown);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.05, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2b6cff, transparent: true, opacity: 0.85, depthWrite: false }));
  ring.visible = false; scene.add(ring);
  const o = new THREE.Object3D();
  o.scale.set(0, 0, 0); o.updateMatrix();
  for (let i = 0; i < MAXP; i++) { bodies.setMatrixAt(i, o.matrix); heads.setMatrixAt(i, o.matrix); bodies.setColorAt(i, new THREE.Color(0xffffff)); heads.setColorAt(i, new THREE.Color(0xffffff)); }
  return { bodies, heads, crown, ring };
}
const SKIN = [0xf1d3b6, 0xd9a77e, 0xb07a52, 0x8a5a3b, 0xe8c09a, 0x6e452c];

// Which place an action happens at, for this citizen.
function destination(c, regionIdx, s) {
  const r = regionIdx;
  if (c.jailed) return 'prison';
  if (s.president?.id === c.id && (c.action === 'work' || c.action === 'study')) return 'palace';
  switch (c.action) {
    case 'rest': return `home:${r}`;
    case 'eat': return `market:${r}`;
    case 'trade': return `market:${r}`;
    case 'socialize': return `tavern:${r}`;
    case 'create': return `studio:${r}`;
    case 'study': return `school:${r}`;
    case 'protest': return s.regions[r]?.revolt ? 'square' : `plaza:${r}`;
    case 'work': {
      // each era lists where its jobs are done (fields, workshop, market, studio, school, mine)
      const place = s.era?.jobs?.find(j => j.id === c.job)?.place
        || (c.job === 'farmer' || !c.job ? 'fields' : c.job === 'crafter' ? 'workshop' : c.job === 'trader' ? 'market' : c.job === 'artist' ? 'studio' : 'school');
      return `${place}:${r}`;
    }
    default: return `plaza:${r}`;
  }
}
const CAPITAL_PLACES = new Set(['square', 'palace', 'museum', 'library', 'paper', 'prison', 'graveyard']);

// ── mount ──────────────────────────────────────────────────────────────────
export function mount(host, { get, openCitizen }) {
  const lite = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
  host.innerHTML = `
    <canvas class="rpl-canvas" aria-label="The country, seen from above"></canvas>
    <div class="rpl-labels"></div>
    <div class="rpl-top"><div class="rpl-when"></div><div class="rpl-news"></div></div>
    <div class="rpl-ctl" role="group" aria-label="View">
      <button data-v="rl" title="Turn left" aria-label="Turn left"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg></button><button data-v="rr" title="Turn right" aria-label="Turn right"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/></svg></button>
      <button data-v="zi" title="Closer" aria-label="Closer"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button><button data-v="zo" title="Further" aria-label="Further"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/></svg></button>
      <button data-v="fit" title="Whole country" aria-label="Whole country"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>
    </div>
    <div class="rpl-card" hidden></div>
    <div class="rpl-msg" hidden></div>`;
  const canvas = host.querySelector('canvas'), labelsEl = host.querySelector('.rpl-labels'), cardEl = host.querySelector('.rpl-card');
  const whenEl = host.querySelector('.rpl-when'), newsEl = host.querySelector('.rpl-news'), msgEl = host.querySelector('.rpl-msg');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lite, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lite ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !lite;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const bgDay = new THREE.Color(C.ground), bgNight = new THREE.Color(0x1c2230);
  scene.background = bgDay.clone();
  const hemi = new THREE.HemisphereLight(0xffffff, 0xd8d6d0, 1.6); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.castShadow = !lite;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -210, right: 210, top: 210, bottom: -210, near: 10, far: 700 });
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.4;
  scene.add(sun, sun.target);

  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 3000);
  const view = { target: new THREE.Vector3(0, 0, 0), az: Math.PI / 4, azGoal: Math.PI / 4, zoom: lite ? 1.9 : 1.7, zoomGoal: lite ? 1.9 : 1.7, follow: null };
  const fitSpan = () => 300;   // world units visible across the short side at zoom 1

  let layout = null, city = null, people = null, regionsData = [], lastS = null;
  const P = new Map();   // id → person
  let freeSlots = [...Array(MAXP).keys()].reverse();
  const clockEst = { minute: 0, at: performance.now(), rate: 0, day: 0 };
  let disposed = false, pollTimer = null, raf = 0, lastFrame = 0, errors = 0;
  const smoke = [];

  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    applyCamera();
  }
  function applyCamera() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1, span = fitSpan() / view.zoom;
    const aspect = w / h, hh = aspect >= 1 ? span / 2 : span / 2 / aspect, hw = hh * aspect;
    Object.assign(cam, { left: -hw, right: hw, top: hh, bottom: -hh }); cam.updateProjectionMatrix();
    const el = Math.atan(1 / Math.SQRT2), dist = 600;
    cam.position.set(view.target.x + Math.cos(view.az) * Math.cos(el) * dist, view.target.y + Math.sin(el) * dist, view.target.z + Math.sin(view.az) * Math.cos(el) * dist);
    cam.lookAt(view.target);
  }

  // ── people state
  function personFor(c, s) {
    let p = P.get(c.id);
    const ri = regionsData.findIndex(r => r.id === c.region);
    if (!p) {
      const slot = freeSlots.pop(); if (slot === undefined) return null;
      const h = hash(c.id);
      p = { id: c.id, slot, h, pos: null, path: [], place: null, spot: null, vis: 0, visGoal: 1, speed: 4, bob: (h % 100) / 100 * TAU, skin: SKIN[h % SKIN.length] };
      P.set(c.id, p);
    }
    p.c = c; p.ri = ri;
    const col = new THREE.Color();
    if (c.jailed) col.set(0x9a9a9a);
    else col.setHSL((regionsData[ri]?.hue ?? 0) / 360, c.age < 14 ? 0.45 : 0.6, c.age > 62 ? 0.68 : 0.52);
    people.bodies.setColorAt(p.slot, col);
    const sick = ['fever', 'plague', 'cholera'].includes(regionsData[ri]?.shock) && c.health < 0.6;
    people.heads.setColorAt(p.slot, col.set(sick ? 0xc9d9a6 : c.age > 62 ? 0xd9d6d0 : p.skin));
    const place = destination(c, ri, s);
    if (place !== p.place) route(p, place);
    return p;
  }
  function spotFor(place, p) {
    const list = city.spots[place] || city.spots.square;
    const base = list[p.h % list.length];
    const j = rnd(p.h)(), k = rnd(p.h + 1)();
    return new THREE.Vector2(base.x + (j - 0.5) * 1.2, base.y + (k - 0.5) * 1.2);
  }
  // Waypoints from a place to its neighbourhood's crossing (or the capital).
  function chain(place, spot, ri) {
    const L = layout[ri];
    if (CAPITAL_PLACES.has(place)) {
      const pts = [spot];
      if (place !== 'square') pts.push(new THREE.Vector2(spot.x * 0.6, spot.y * 0.6));
      if (L) pts.push(L.gateC.clone().multiplyScalar(0.85), L.gateC.clone(), L.gateN.clone(), L.c.clone());
      return pts;
    }
    const [kind] = place.split(':');
    if (kind === 'fields') return [spot, L.fieldC.clone(), L.out.clone(), L.c.clone()];
    if (kind === 'mine') return [spot, L.mine ? L.mine.clone() : L.fieldC.clone(), L.fieldC.clone(), L.out.clone(), L.c.clone()];
    // inside the block: to the nearer cross street, then to the crossing
    const lx = spot.x - L.c.x, lz = spot.y - L.c.y;
    const onStreet = Math.abs(lx) < Math.abs(lz) ? new THREE.Vector2(L.c.x, spot.y) : new THREE.Vector2(spot.x, L.c.y);
    return [spot, onStreet, L.c.clone()];
  }
  function route(p, place) {
    const ri = Math.max(0, p.ri);
    const to = spotFor(place, p);
    if (!p.pos) { p.pos = to.clone(); p.path = []; p.place = place; p.spot = to; return; }
    const from = chain(p.place || place, p.pos.clone(), ri), back = chain(place, to, ri).reverse();
    // drop the shared tail (both pass the same crossing): walk only as far as needed
    let pts = [...from, ...back];
    for (let a = 0; a < from.length; a++) {
      const b = back.findIndex(q => q.distanceTo(from[a]) < 0.5);
      if (b !== -1) { pts = [...from.slice(0, a + 1), ...back.slice(b + 1)]; break; }
    }
    p.path = pts.slice(1); p.place = place; p.spot = to;
    const len = pts.reduce((s, q, i) => i ? s + q.distanceTo(pts[i - 1]) : 0, 0);
    // walk at a stroll, but always arrive within ~60% of a tick
    const tickSec = clockEst.rate > 0 ? 10 / clockEst.rate : 600;
    p.speed = Math.max(4, len / Math.max(0.6, tickSec * 0.6));
  }

  // ── polling
  async function poll() {
    if (disposed) return;
    try {
      const [s, cz] = await Promise.all([get('/api/republic/summary'), get('/api/republic/citizens')]);
      if (disposed) return;
      errors = 0; msgEl.hidden = true;
      apply(s, cz.citizens);
    } catch (e) {
      errors++;
      if (errors > 1) { msgEl.hidden = false; msgEl.textContent = e.message || 'Petri is not answering'; }
    }
    if (disposed) return;
    const sp = lastS?.clock?.speed;
    pollTimer = setTimeout(poll, document.hidden ? 30000 : sp === '1' || sp === 'pause' ? 20000 : sp === '60' ? 4000 : 2000);
  }

  // An advancing world can change era: tear the town down and build the new one.
  function teardown() {
    const keep = new Set([hemi, sun, sun.target]);
    for (const o of [...scene.children]) if (!keep.has(o)) { scene.remove(o); o.traverse(x => { x.geometry?.dispose?.(); const m = x.material; (Array.isArray(m) ? m : m ? [m] : []).forEach(y => { y.map?.dispose?.(); y.dispose?.(); }); }); }
    P.clear(); freeSlots = [...Array(MAXP).keys()].reverse(); labels.length = 0; smoke.length = 0;
    layout = null; city = null; people = null; fx = null;
  }
  function apply(s, cz) {
    const era = s.era?.id || 'modern';
    if (city && city.era !== era) teardown();
    const first = !layout;
    if (first) {
      regionsData = s.regions;
      layout = buildLayout(s.regions.length);
      city = buildCity(scene, layout, s.regions, lite, era);
      bgDay.set(era === 'industrial' ? 0xdcd7cd : era === 'free' ? 0xdde6d6 : C.ground);   // the industrial sky is a little smoggy; the free world greener
      people = buildPeople(scene, lite);
      buildEffects();
      buildLabels();
      resize();
      loadArt();
    }
    regionsData = s.regions;
    // clock estimate: sim minutes per real second, from successive polls
    const now = performance.now(), simMin = s.day * 1440 + s.minute;
    if (lastS) {
      const prevMin = lastS.day * 1440 + lastS.minute, dt = (now - clockEst.at) / 1000;
      const sp = s.clock.speed;
      clockEst.rate = sp === 'pause' ? 0 : sp === '1' ? 1 / 60 : sp === '60' ? 1 : dt > 0 ? Math.max(0, (simMin - prevMin) / dt) : clockEst.rate;
    } else clockEst.rate = s.clock.speed === 'pause' ? 0 : s.clock.speed === '1' ? 1 / 60 : s.clock.speed === '60' ? 1 : s.clock.speed === '1440' ? 24 : 120;
    clockEst.minute = simMin; clockEst.at = now;
    if (lastS && s.day !== lastS.day && !first) loadArt();
    lastS = s;
    // people
    const seen = new Set();
    for (const c of cz) { seen.add(c.id); const p = personFor(c, s); if (p) p.visGoal = c.action === 'rest' && !c.jailed ? 0 : 1; }
    for (const [id, p] of P) if (!seen.has(id)) { p.gone = true; p.visGoal = 0; }
    people.bodies.instanceColor.needsUpdate = true; people.heads.instanceColor.needsUpdate = true;
    updateEffects(s);
    updateText(s);
    if (view.follow && !P.has(view.follow)) closeCard();
    if (cardEl.dataset.id && !cardEl.hidden) refreshCard(false);
  }

  // ── effects driven by the data
  let fx = null;
  function buildEffects() {
    const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
    const mk = (geo, color, n, extra = {}) => { const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color, ...extra }), n); m.count = 0; m.castShadow = !lite; m.frustumCulled = false; scene.add(m); return m; };
    fx = {
      tombs: mk(box, 0xd0cfca, 120),
      ballots: mk(box, C.ballot, 8),
      police: mk(new THREE.CylinderGeometry(0.32, 0.42, 1.7, 8).translate(0, 0.85, 0), city.era === 'medieval' ? C.knight : C.police, 10),
      train: city.rail ? mk(box, 0x5a5550, 4) : null,
      flags: mk(box, C.red, 6),
      smoke: mk(new THREE.IcosahedronGeometry(1, 1), C.smoke, 60, { transparent: true, opacity: 0.55, depthWrite: false }),
      rebel: mk(box, 0xff9a3c, 1, { emissive: 0xff7a1a, emissiveIntensity: 1 }),
      floods: layout.map(L => { const m = new THREE.Mesh(new THREE.BoxGeometry(L.flood.w, 0.5, L.flood.d), new THREE.MeshLambertMaterial({ color: C.water, transparent: true, opacity: 0.55, depthWrite: false })); m.position.set(L.flood.x, 0.2, L.flood.z); m.visible = false; m.renderOrder = 2; scene.add(m); return m; }),
    };
    fx.smoke.castShadow = false;
  }
  const o3 = new THREE.Object3D();
  const setI = (m, i, x, y, z, sx, sy, sz, ry = 0) => { o3.position.set(x, y, z); o3.rotation.set(0, ry, 0); o3.scale.set(sx, sy, sz); o3.updateMatrix(); m.setMatrixAt(i, o3.matrix); };
  function updateEffects(s) {
    // tombstones: one per death, up to 120, in rows
    const dead = Math.min(120, s.counts?.dead || 0);
    for (let k = 0; k < dead; k++) setI(fx.tombs, k, city.gy.x - 11 + (k % 12) * 2, 0, city.gy.z - 5 + Math.floor(k / 12) * 1.1, 0.9, 1.1, 0.3);
    fx.tombs.count = dead; fx.tombs.instanceMatrix.needsUpdate = true;
    // ballot boxes while polls are open
    let n = 0;
    if (s.electionOpen) { setI(fx.ballots, n++, 4, 0, 6, 1.6, 1.4, 1.2); layout.forEach(L => setI(fx.ballots, n++, L.c.x + 4.5, 0, L.c.y + 4.5, 1.4, 1.2, 1)); }
    fx.ballots.count = n; fx.ballots.instanceMatrix.needsUpdate = true;
    // police on the square in a crackdown
    n = 0;
    if (s.policy?.crackdown) for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU; setI(fx.police, n++, Math.cos(a) * 15, 0, Math.sin(a) * 15, 1, 1, 1); }
    fx.police.count = n; fx.police.instanceMatrix.needsUpdate = true;
    // red flags over neighbourhoods in revolt
    n = 0;
    s.regions.forEach((r, i) => { if (r.revolt) { const L = layout[i]; setI(fx.flags, n++, L.c.x + 0.9, 3.4, L.c.y, 1.8, 1.2, 0.1); } });
    fx.flags.count = n; fx.flags.instanceMatrix.needsUpdate = true;
    // flood water, drought-pale fields
    s.regions.forEach((r, i) => {
      fx.floods[i].visible = r.shock === 'flood';
      const f = city.fieldsIdx[i], m = city.meshes.flat, col = new THREE.Color();
      m.setColorAt(f.base, col.set(r.shock === 'drought' ? C.fieldDry : C.field));
      for (const k of f.rows) m.setColorAt(k, col.set(r.shock === 'drought' ? C.cropDry : C.crop));
    });
    city.meshes.flat.instanceColor.needsUpdate = true;
    // the president's flag and the newspaper sign (dark when censored)
    const col = new THREE.Color();
    const pr = s.president ? s.regions.findIndex(r => r.id === s.president.region) : -1;
    city.meshes.solid.setColorAt(city.flag, pr >= 0 ? col.setHSL(s.regions[pr].hue / 360, 0.6, 0.5) : col.set(C.white));
    city.meshes.solid.setColorAt(city.paperSign, col.set((s.policy?.censorship || 0) > 0.3 ? 0x444444 : 0x2a62c9));
    city.meshes.solid.instanceColor.needsUpdate = true;
    // the rebel press: a lamp in a basement while the paper is censored
    if ((s.policy?.censorship || 0) > 0.3) { const L = layout[(s.day * 7) % layout.length]; setI(fx.rebel, 0, L.c.x - 14, 0.1, L.c.y - 14.8, 1.2, 0.6, 0.2); fx.rebel.count = 1; } else fx.rebel.count = 0;
    fx.rebel.instanceMatrix.needsUpdate = true;
    // smoke: a burning market, a war, an explosion at the works; and the
    // factory chimneys, always, except in a slump
    smoke.length = 0;
    s.regions.forEach((r, i) => {
      const L = layout[i];
      if (r.shock === 'fire' || r.shock === 'war') smoke.push({ x: L.c.x + 16, z: L.c.y + 17, y: 3, n: 12, big: 1 });
      if (r.shock === 'accident') smoke.push({ x: L.c.x + 14, z: L.c.y - 22, y: 4, n: 12, big: 1 });
      if (L.stacks && r.shock !== 'slump') for (const [x, z] of L.stacks) smoke.push({ x, z, y: 16.5, n: lite ? 2 : 3, big: 0.5 });
    });
  }
  async function loadArt() {
    try {
      const m = await get('/api/republic/museum?limit=6');
      if (disposed || !city) return;
      const col = new THREE.Color();
      city.frames.forEach((idx, k) => {
        const a = m.items?.[k >> 1];
        city.meshes.solid.setColorAt(idx, a ? col.setHSL(((a.hue + (a.mood?.[0] || 0) * 60) % 360 + 360) % 360 / 360, 0.55, 0.5) : col.set(C.wall));
      });
      city.meshes.solid.instanceColor.needsUpdate = true;
    } catch { /* pictures are a garnish */ }
  }

  // ── HTML labels over places
  const labels = [];
  function buildLabels() {
    labelsEl.innerHTML = '';
    const add = (x, z, y, html, cls = '') => { const d = document.createElement('div'); d.className = `rpl-label ${cls}`; d.innerHTML = html; labelsEl.appendChild(d); labels.push({ d, v: new THREE.Vector3(x, y, z) }); return d; };
    layout.forEach((L, i) => { L.label = add(L.c.x, L.c.y, 12, '', 'rpl-region'); });
    const N = city.names, med = city.era === 'medieval';
    add(0, -27, med ? 26 : 24, N.palace, 'rpl-place'); add(27, 0, 14, N.museum, 'rpl-place'); add(-27, 0, med ? 20 : 13, N.library, 'rpl-place');
    add(-20, 28, 10, N.paper, 'rpl-place'); add(22, 31, 7, N.prison, 'rpl-place'); add(city.gy.x, city.gy.z, 4, 'Graveyard', 'rpl-place');
    if (city.era === 'industrial') { add(-30, -30, 10, 'Union hall', 'rpl-place'); }
  }
  const tmpV = new THREE.Vector3();
  function placeLabels() {
    const w = host.clientWidth, h = host.clientHeight;
    for (const l of labels) {
      tmpV.copy(l.v).project(cam);
      const x = (tmpV.x + 1) / 2 * w, y = (1 - tmpV.y) / 2 * h;
      const show = x > -60 && x < w + 60 && y > -20 && y < h + 20 && (view.zoom > 0.9 || !l.d.classList.contains('rpl-place'));
      l.d.style.display = show ? '' : 'none';
      if (show) l.d.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`;
    }
  }

  function updateText(s) {
    layout.forEach((L, i) => {
      const r = s.regions[i]; if (!r) return;
      const tags = [r.revolt ? 'in revolt' : '', r.shock ? ({ drought: 'drought', flood: 'flood', fever: 'fever', fire: 'fire', plague: 'plague', war: 'war', cholera: 'cholera', accident: 'explosion', slump: 'slump' }[r.shock] || r.shock) : ''].filter(Boolean);
      L.label.innerHTML = `<b style="--h:${r.hue}">${escH(r.name)}</b>${tags.length ? `<span class="rpl-tag">${escH(tags.join(' · '))}</span>` : ''}`;
    });
    const ev = (s.events || []).find(e => e.weight >= 2) || s.events?.[0];
    newsEl.textContent = ev ? ev.text : '';
    paintClock();
  }
  function paintClock() {
    if (!lastS) return;
    const m = Math.floor(simNow() % 1440), d = Math.floor(simNow() / 1440);
    const s = lastS;
    whenEl.innerHTML = `<b>${escH(s.country)}</b> · Day ${d} · ${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m < 720 ? 'AM' : 'PM'} · ${escH(s.clock.label)}${s.president ? ` · ${escH(s.president.title || 'President')} ${escH(s.president.name)}` : ` · ${s.era?.gov === 'monarchy' ? 'no king or queen' : s.era?.gov === 'parliament' ? 'no prime minister' : 'no president'}`}${s.electionOpen ? ' · <span class="rpl-tag">polls open</span>' : ''}${s.policy?.crackdown ? ' · <span class="rpl-tag">crackdown</span>' : ''}`;
  }
  // The engine moves in 10-minute ticks; between polls the clock runs on at the
  // measured rate, but never more than one tick past what the engine said.
  const simNow = () => clockEst.minute + Math.min(10, clockEst.rate * (performance.now() - clockEst.at) / 1000);

  // ── light by the clock
  const skyCol = new THREE.Color();
  function light() {
    const m = simNow() % 1440;
    const day = clamp01(Math.sin(Math.PI * (m - 330) / 1020));       // ~05:30 → 22:30
    const dusk = clamp01(1 - Math.abs(m - 1290) / 90) + clamp01(1 - Math.abs(m - 360) / 60) * 0.6;
    const el = 0.35 + day * 0.85, azS = (m / 1440) * TAU + Math.PI;
    sun.position.set(Math.cos(azS) * 300 * Math.cos(el), 300 * Math.sin(el) + 40, Math.sin(azS) * 300 * Math.cos(el)).add(view.target);
    sun.target.position.copy(view.target);
    sun.intensity = 0.25 + 1.35 * day;
    sun.color.setRGB(1, lerp(1, 0.78, dusk), lerp(1, 0.6, dusk));
    hemi.intensity = 0.55 + 1.15 * day;
    hemi.color.setRGB(lerp(0.55, 1, day), lerp(0.62, 1, day), lerp(0.85, 1, day));
    skyCol.copy(bgNight).lerp(bgDay, day); scene.background.copy(skyCol);
    const night = 1 - clamp01(day * 2.2);
    city.meshes.windows.material.emissiveIntensity = night * 0.9;
    city.meshes.lamps.visible = night > 0.2;
  }

  // ── per-frame
  const ob = new THREE.Object3D();
  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (disposed) return;
    if (host.isConnected) frame.seen = true; else if (frame.seen) { dispose(); return; } else return;
    if (document.hidden || !layout) return;
    const dtMs = t - lastFrame;
    if (dtMs < (lite ? 33 : 16)) return;    // 30 fps on phones
    const dt = Math.min(0.1, dtMs / 1000); lastFrame = t;
    // camera easing + follow
    view.az += (view.azGoal - view.az) * Math.min(1, dt * 8);
    view.zoom += (view.zoomGoal - view.zoom) * Math.min(1, dt * 10);
    if (view.follow) { const p = P.get(view.follow); if (p?.pos) { view.target.x += (p.pos.x - view.target.x) * Math.min(1, dt * 4); view.target.z += (p.pos.y - view.target.z) * Math.min(1, dt * 4); } }
    applyCamera();
    light();
    // people walk their paths
    for (const [id, p] of P) {
      if (p.path.length) {
        const next = p.path[0], d = next.distanceTo(p.pos), step = p.speed * dt;
        if (d <= step) { p.pos.copy(next); p.path.shift(); }
        else { p.pos.x += (next.x - p.pos.x) / d * step; p.pos.y += (next.y - p.pos.y) / d * step; p.face = Math.atan2(next.x - p.pos.x, next.y - p.pos.y); }
      }
      const walking = p.path.length > 0;
      const goal = walking ? 1 : p.visGoal;      // the resting stay visible until they reach the door
      p.vis += (goal - p.vis) * Math.min(1, dt * 4);
      if (p.gone && p.vis < 0.02) { ob.scale.set(0, 0, 0); ob.updateMatrix(); people.bodies.setMatrixAt(p.slot, ob.matrix); people.heads.setMatrixAt(p.slot, ob.matrix); freeSlots.push(p.slot); P.delete(id); continue; }
      const sc = (p.c.age < 14 ? 0.7 : 1) * p.vis;
      const bob = walking ? Math.abs(Math.sin(t / 140 + p.bob)) * 0.12 : (p.c.action === 'protest' ? Math.abs(Math.sin(t / 260 + p.bob)) * 0.2 : 0);
      ob.position.set(p.pos.x, bob, p.pos.y); ob.rotation.set(0, p.face || 0, 0); ob.scale.set(sc, sc, sc); ob.updateMatrix();
      people.bodies.setMatrixAt(p.slot, ob.matrix); people.heads.setMatrixAt(p.slot, ob.matrix);
    }
    people.bodies.instanceMatrix.needsUpdate = true; people.heads.instanceMatrix.needsUpdate = true;
    // the president's crown, the followed citizen's ring
    const pres = lastS?.president && P.get(lastS.president.id);
    people.crown.visible = !!(pres && pres.vis > 0.5);
    if (people.crown.visible) people.crown.position.set(pres.pos.x, 2.05 + (pres.c.age < 14 ? -0.5 : 0), pres.pos.y);
    const fol = view.follow && P.get(view.follow);
    people.ring.visible = !!fol;
    if (fol) people.ring.position.set(fol.pos.x, 0.08, fol.pos.y);
    // smoke rising from burning markets
    let n = 0;
    for (const S of smoke) for (let k = 0; k < S.n && n < 60; k++) {
      const ph = ((t / 4000) + k / S.n) % 1, sz = (1.5 + ph * 3.5) * S.big;
      setI(fx.smoke, n++, S.x + Math.sin(k * 7) * 3 * S.big + ph * 4 * (1 - S.big), S.y + ph * 22 * (0.4 + S.big * 0.6), S.z + Math.cos(k * 5) * 3 * S.big, sz, sz, sz);
    }
    fx.smoke.count = n; fx.smoke.instanceMatrix.needsUpdate = true;
    // the train goes round
    if (fx.train) {
      const R = city.rail.R, a0 = (t / 26000) % 1 * TAU;
      for (let k = 0; k < 4; k++) { const a = a0 - k * 0.075; setI(fx.train, k, Math.cos(a) * R, 0.2, Math.sin(a) * R, 4.6, k ? 2.4 : 3, 2.2, -a - Math.PI / 2); }
      fx.train.count = 4; fx.train.instanceMatrix.needsUpdate = true;
    }
    placeLabels();
    if (Math.floor(t / 1000) !== frame.sec) { frame.sec = Math.floor(t / 1000); paintClock(); }
    renderer.render(scene, cam);
  }

  // ── input: drag to pan, pinch/wheel to zoom, tap a citizen
  const pts = new Map();
  let downAt = null, pinch0 = null;
  const worldPerPx = () => (cam.right - cam.left) / (host.clientWidth || 1);
  function pan(dx, dy) {
    const k = worldPerPx();
    const right = new THREE.Vector3(Math.sin(view.az), 0, -Math.cos(view.az));   // screen-right on the ground
    const fwd = new THREE.Vector3(-Math.cos(view.az), 0, -Math.sin(view.az));    // screen-up on the ground
    const ky = k / Math.sin(Math.atan(1 / Math.SQRT2));                          // ground foreshortening
    view.target.addScaledVector(right, -dx * k).addScaledVector(fwd, dy * ky);
    view.target.x = Math.max(-200, Math.min(200, view.target.x)); view.target.z = Math.max(-200, Math.min(200, view.target.z));
  }
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = { d: Math.hypot(a.x - b.x, a.y - b.y), z: view.zoomGoal }; downAt = null; }
  });
  canvas.addEventListener('pointermove', (e) => {
    const prev = pts.get(e.pointerId); if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    if (pts.size === 1) {
      if (downAt && Math.hypot(cur.x - downAt.x, cur.y - downAt.y) > 8) downAt = null;
      if (!downAt) { view.follow = null; pan(cur.x - prev.x, cur.y - prev.y); }
    } else if (pts.size === 2 && pinch0) {
      pts.set(e.pointerId, cur);
      const [a, b] = [...pts.values()];
      view.zoomGoal = view.zoom = Math.max(0.6, Math.min(7, pinch0.z * Math.hypot(a.x - b.x, a.y - b.y) / (pinch0.d || 1)));
      pan((cur.x - prev.x) / 2, (cur.y - prev.y) / 2);
    }
    pts.set(e.pointerId, cur);
  });
  const up = (e) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch0 = null;
    if (downAt && performance.now() - downAt.t < 500) pick(e.clientX, e.clientY);
    downAt = null;
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', (e) => { pts.delete(e.pointerId); downAt = null; pinch0 = null; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); view.zoomGoal = Math.max(0.6, Math.min(7, view.zoomGoal * Math.exp(-e.deltaY * 0.0015))); }, { passive: false });
  host.querySelector('.rpl-ctl').addEventListener('click', (e) => {
    const v = e.target.closest('button')?.dataset.v; if (!v) return;
    if (v === 'rl') view.azGoal -= Math.PI / 2;
    if (v === 'rr') view.azGoal += Math.PI / 2;
    if (v === 'zi') view.zoomGoal = Math.min(7, view.zoomGoal * 1.5);
    if (v === 'zo') view.zoomGoal = Math.max(0.6, view.zoomGoal / 1.5);
    if (v === 'fit') { view.zoomGoal = 1; view.target.set(0, 0, 0); view.follow = null; }
  });

  function pick(cx, cy) {
    const rect = canvas.getBoundingClientRect(), x = cx - rect.left, y = cy - rect.top;
    let best = null, bd = lite ? 28 : 18;
    for (const p of P.values()) {
      if (p.vis < 0.5 || !p.pos) continue;
      tmpV.set(p.pos.x, 0.9, p.pos.y).project(cam);
      const d = Math.hypot((tmpV.x + 1) / 2 * rect.width - x, (1 - tmpV.y) / 2 * rect.height - y);
      if (d < bd) { bd = d; best = p; }
    }
    if (best) openCard(best.id); else if (!cardEl.hidden) closeCard();
  }

  // ── the citizen card (read-only)
  function openCard(id) {
    cardEl.dataset.id = id; cardEl.hidden = false;
    const p = P.get(id);
    cardEl.innerHTML = `<div class="rpl-card-in"><b>${escH(p?.c?.name || id)}</b><p class="rp-muted">Loading…</p></div>`;
    refreshCard(true);
  }
  function closeCard() { cardEl.hidden = true; delete cardEl.dataset.id; view.follow = null; }
  async function refreshCard(first) {
    const id = cardEl.dataset.id; if (!id) return;
    let d; try { d = await get(`/api/republic/citizens/${encodeURIComponent(id)}`); } catch (e) { if (first) cardEl.querySelector('.rp-muted').textContent = e.message; return; }
    if (disposed || cardEl.dataset.id !== id) return;
    if (d.dead) { cardEl.innerHTML = `<div class="rpl-card-in"><b>${escH(d.name)} ${escH(d.family || '')}</b><p class="rp-muted">Died on day ${d.died} (${escH(d.cause)}).</p><div class="rpl-card-btns"><button data-c="close">Close</button></div></div>`; return; }
    const bar = (label, v) => `<div class="rpl-need"><span>${label}</span><span class="rpl-bar"><i style="width:${Math.round(clamp01(v) * 100)}%;background:hsl(${Math.round(clamp01(v) * 120)} 55% 48%)"></i></span></div>`;
    const friends = (d.relations || []).filter(r => r.alive && r.trust > 0.3).slice(0, 3).map(r => escH(r.name)).join(', ');
    const mem = d.memories?.[0];
    const doing = d.jailed ? 'in prison' : d.president && d.action === 'work' ? 'governing' : ACTION_VERB[d.action] || d.action || '—';
    const follow = view.follow === id;
    cardEl.innerHTML = `<div class="rpl-card-in">
      <div class="rpl-card-head"><b>${escH(d.name)}</b>${d.president ? ` <span class="rpl-tag gold">${escH(lastS?.president?.title || 'President')}</span>` : ''}<button class="rpl-x" data-c="close" aria-label="Close">×</button></div>
      <p class="rp-muted">${d.age} · ${escH(d.job || (d.age < 14 ? 'child' : 'no job'))} · ${escH(d.regionName)} · <b>${escH(doing)}</b></p>
      <div class="rpl-needs">${bar('Food', d.food)}${bar('Energy', d.energy)}${bar('Health', d.health)}${bar('Mood', d.happy)}</div>
      ${d.mind?.listening ? `<p class="rpl-line">Thinking about <b>${escH(d.mind.listening.name)}</b></p>` : ''}
      ${friends ? `<p class="rpl-line">Friends: ${friends}</p>` : ''}
      ${mem ? `<p class="rpl-line rp-muted">Day ${mem.day}: ${escH(mem.text)}</p>` : ''}
      <div class="rpl-card-btns"><button data-c="follow" class="${follow ? 'on' : ''}">${follow ? 'Following' : 'Follow'}</button>${openCitizen ? '<button data-c="open">Open profile</button>' : ''}</div>
    </div>`;
  }
  cardEl.addEventListener('click', (e) => {
    const c = e.target.closest('[data-c]')?.dataset.c; if (!c) return;
    if (c === 'close') closeCard();
    if (c === 'follow') { view.follow = view.follow === cardEl.dataset.id ? null : cardEl.dataset.id; if (view.follow) view.zoomGoal = Math.max(view.zoomGoal, 3); refreshCard(false); }
    if (c === 'open' && openCitizen) openCitizen(cardEl.dataset.id);
  });

  const ro = new ResizeObserver(resize); ro.observe(host);
  const onVis = () => { if (!document.hidden && !disposed) { clearTimeout(pollTimer); poll(); } };
  document.addEventListener('visibilitychange', onVis);

  function dispose() {
    if (disposed) return; disposed = true;
    cancelAnimationFrame(raf); clearTimeout(pollTimer); ro.disconnect(); document.removeEventListener('visibilitychange', onVis);
    scene.traverse(o => { o.geometry?.dispose?.(); const m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach(x => { x.map?.dispose?.(); x.dispose?.(); }); });
    renderer.dispose(); renderer.forceContextLoss();
  }

  poll();
  raf = requestAnimationFrame(frame);
  // _debug: numbers for tests; at: where visible citizens are on screen (client px), to click one
  const onScreen = () => { const r = canvas.getBoundingClientRect(); return [...P.values()].filter(p => p.vis >= 0.5 && p.pos).map(p => { tmpV.set(p.pos.x, 0.9, p.pos.y).project(cam); return { id: p.id, x: r.left + (tmpV.x + 1) / 2 * r.width, y: r.top + (1 - tmpV.y) / 2 * r.height }; }).filter(q => q.x > r.left + 20 && q.x < r.right - 70 && q.y > r.top + 90 && q.y < r.bottom - 20); };
  return { dispose, _debug: () => ({ people: P.size, visible: onScreen().length, draws: renderer.info.render.calls, tris: renderer.info.render.triangles, lite }), _at: onScreen };
}
