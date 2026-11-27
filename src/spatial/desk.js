// 3D desk view for the notes app: you look down at a notebook, and a hand writes,
// strikes through and erases each note. It only listens to the notes core and
// calls its functions; the core does not know this view exists.
import * as THREE from 'three';
import font from './hand-font.json';

// ---------- page geometry (metres, page coordinates: x from left edge, y from top edge) ----------
const PAGE_W = 0.21, PAGE_H = 0.297;
const TOP = 0.036, BOTTOM = 0.014, LINES = 16;
const GAP = (PAGE_H - TOP - BOTTOM) / LINES;
const LEFT = 0.036, RIGHT = 0.012, USABLE = PAGE_W - LEFT - RIGHT;
const XH = 0.37 * GAP;                       // handwriting x-height
const S = XH / font.xHeight;                 // font units -> metres
const PAPER_Y = 0.011;                       // top of the paper above the desk
const INK_W = 0.0007;                        // pencil line width
const WRITE_SPEED = 0.16, TRAVEL_SPEED = 0.45, LIFT = 0.004;
const C = { desk: 0xe3dfd6, paper: 0xfbfaf6, rule: '#dcd7cd', margin: 'rgba(228,87,46,.45)', ink: 0x1a1a18, cover: 0x121211, hand: 0xd8d2c6, wood: 0xe6d8bd, accent: 0xe4572e };
const LAYOUT_KEY = 'spatial-ui:desk';

const baseline = (line) => TOP + (line + 1) * GAP - 0.0008;
const toWorld = (x, y, h = 0, v = new THREE.Vector3()) => v.set(x - PAGE_W / 2, PAPER_Y + h, y - PAGE_H / 2);

// ---------- handwriting layout ----------
function glyph(ch) {
  if (font.g[ch]) return font.g[ch];
  const base = ch.normalize('NFD')[0];
  return font.g[base] || font.g['?'] || [font.adv, []];
}
const adv = (ch) => glyph(ch)[0] * S;
function layoutText(text) {
  const words = text.split(/\s+/).filter(Boolean);
  const space = adv(' ');
  const lines = [];
  let cur = [], x = 0;
  const push = () => { if (cur.length) lines.push({ glyphs: cur, width: x }); cur = []; x = 0; };
  for (let w of words) {
    let ww = [...w].reduce((s, ch) => s + adv(ch), 0);
    if (cur.length && x + space + ww > USABLE) push();
    if (cur.length) x += space;
    for (const ch of w) {                    // a word longer than a line breaks where it must
      if (x + adv(ch) > USABLE && cur.length) { push(); }
      cur.push({ ch, x }); x += adv(ch);
    }
  }
  push();
  return lines.length ? lines : [{ glyphs: [], width: 0 }];
}
function textStrokes(lines, start) {
  const out = [];
  lines.forEach((ln, i) => {
    const by = baseline(start + i);
    for (const { ch, x } of ln.glyphs) {
      for (const s of glyph(ch)[1]) {
        const pts = [];
        for (let k = 0; k < s.length; k += 2) pts.push([LEFT + x + s[k] * S, by - s[k + 1] * S]);
        if (pts.length > 1) out.push(pts);
      }
    }
  });
  return out;
}
function strikeStrokes(lines, start) {
  return lines.filter((l) => l.width > 0).map((ln, i) => {
    const y = baseline(start + i) - XH * 0.55, x0 = LEFT - 0.003, x1 = LEFT + ln.width + 0.003;
    return Array.from({ length: 12 }, (_, k) => { const t = k / 11; return [x0 + (x1 - x0) * t, y + Math.sin(t * 7 + i) * 0.00035 + (t - 0.5) * 0.0008]; });
  });
}

// ---------- ink: thin ribbons lying on the paper, revealed as the pencil moves, faded where erased ----------
const inkMat = new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(C.ink) } },
  vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform vec3 color; varying float vA; void main(){ if (vA < 0.02) discard; gl_FragColor = vec4(color, vA); }',
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
});
class Ink {
  constructor(strokes) {
    this.strokes = [];                       // per stroke: { pts, cum (arc length), first segment index }
    const segs = [];
    for (const pts of strokes) {
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      this.strokes.push({ pts, cum, first: segs.length });
      for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1], pts[i]]);
    }
    const n = segs.length, pos = new Float32Array(n * 18), alpha = new Float32Array(n * 6).fill(0.92);
    this.xy = new Float32Array(n * 12);
    const hw = INK_W / 2, v = new THREE.Vector3();
    segs.forEach(([a, b], s) => {
      let dx = b[0] - a[0], dy = b[1] - a[1]; const len = Math.hypot(dx, dy) || 1e-6; dx /= len; dy /= len;
      const nx = -dy * hw, ny = dx * hw, ex = dx * hw * 0.7, ey = dy * hw * 0.7;
      const ax = a[0] - ex, ay = a[1] - ey, bx = b[0] + ex, by = b[1] + ey;
      const quad = [[ax + nx, ay + ny], [ax - nx, ay - ny], [bx + nx, by + ny], [bx + nx, by + ny], [ax - nx, ay - ny], [bx - nx, by - ny]];
      quad.forEach(([x, y], k) => { toWorld(x, y, 0.00025, v); pos.set([v.x, v.y, v.z], (s * 6 + k) * 3); this.xy.set([x, y], (s * 6 + k) * 2); });
    });
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
    this.geo.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(this.geo, inkMat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.segCount = n;
  }
  reveal(seg) { this.geo.setDrawRange(0, Math.min(seg, this.segCount) * 6); }
  revealAll() { this.reveal(this.segCount); }
  rub(x, y, r, amount) {                     // fade the ink under the eraser
    const a = this.geo.attributes.alpha, arr = a.array, xy = this.xy, r2 = r * r;
    let hit = false;
    for (let i = 0; i < arr.length; i++) {
      const dx = xy[i * 2] - x, dy = xy[i * 2 + 1] - y;
      if (dx * dx + dy * dy < r2 && arr[i] > 0) { arr[i] = Math.max(0, arr[i] - amount); hit = true; }
    }
    if (hit) a.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); }
}

// ---------- the scene ----------
function capsule(a, b, r, mat) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.0001, d.length()), 6, 14), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.castShadow = true;
  return m;
}
function buildHand() {
  const rig = new THREE.Group();             // origin = the point touching the paper
  const tilt = new THREE.Group(); rig.add(tilt);
  const up = new THREE.Vector3(0.42, 0.62, 0.66).normalize();
  const x = new THREE.Vector3(1, 0, 0); x.sub(up.clone().multiplyScalar(x.dot(up))).normalize();
  const z = new THREE.Vector3().crossVectors(x, up);
  tilt.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, z));

  // Pencil along +Y in its own frame, tip at 0. It flips about its middle to use the eraser.
  const L = 0.152;
  const pivot = new THREE.Group(); pivot.position.y = L / 2; tilt.add(pivot);
  const pencil = new THREE.Group(); pencil.position.y = -L / 2; pivot.add(pencil);
  const mat = (color, rough = 0.85) => new THREE.MeshStandardMaterial({ color, roughness: rough });
  const add = (geo, m, y, rx = 0) => { const o = new THREE.Mesh(geo, m); o.position.y = y; o.rotation.x = rx; o.castShadow = true; pencil.add(o); return o; };
  add(new THREE.ConeGeometry(0.0011, 0.004, 12), mat(C.ink, 0.6), 0.002, Math.PI);          // graphite point
  add(new THREE.CylinderGeometry(0.0034, 0.0011, 0.014, 18), mat(C.wood), 0.011);           // sharpened wood
  add(new THREE.CylinderGeometry(0.0034, 0.0034, 0.118, 6), mat(C.cover, 0.55), 0.077);     // body, hexagonal
  add(new THREE.CylinderGeometry(0.0036, 0.0036, 0.009, 18), mat(0x9a968e, 0.35), 0.1405);  // ferrule
  add(new THREE.CylinderGeometry(0.0034, 0.0034, 0.008, 18), mat(C.accent, 0.9), 0.149);    // eraser

  // A matte, sculpted hand holding the pencil near the point.
  const skin = mat(C.hand, 0.92);
  const hand = new THREE.Group(); tilt.add(hand);
  hand.add(capsule([0.0, 0.031, 0.0062], [0.021, 0.071, 0.012], 0.0062, skin));     // index along the top
  hand.add(capsule([-0.0062, 0.033, -0.001], [0.008, 0.062, -0.016], 0.0068, skin)); // thumb on the side
  hand.add(capsule([0.0052, 0.026, -0.0045], [0.029, 0.05, -0.009], 0.006, skin));   // middle under it
  hand.add(capsule([0.022, 0.036, -0.011], [0.039, 0.06, -0.006], 0.0058, skin));    // ring, curled
  hand.add(capsule([0.032, 0.041, -0.009], [0.045, 0.062, 0.0], 0.0051, skin));      // little finger
  const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), skin);
  palm.scale.set(0.029, 0.04, 0.018); palm.position.set(0.033, 0.072, 0.0); palm.rotation.z = -0.35; palm.castShadow = true;
  hand.add(palm);
  hand.add(capsule([0.04, 0.088, 0.0], [0.075, 0.2, -0.01], 0.021, skin));           // forearm, leaving the view
  return { rig, pivot, pencil, L };
}

function paperTexture(maxW) {
  const w = maxW, h = Math.round(w * PAGE_H / PAGE_W), k = w / PAGE_W;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, w, h);
  g.strokeStyle = C.rule; g.lineWidth = Math.max(1, w / 700);
  for (let i = 0; i < LINES; i++) { const y = Math.round(baseline(i) * k) + 0.5; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  g.strokeStyle = C.margin; g.beginPath(); g.moveTo(Math.round((LEFT - 0.006) * k) + 0.5, 0); g.lineTo(Math.round((LEFT - 0.006) * k) + 0.5, h); g.stroke();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function mountDesk(host, notes, { onStatus = () => {}, phone = false } = {}) {
  // host = the desk view: the 3D stage on top, the writing bar below it (so the bar never covers the page).
  const stage = document.createElement('div'); stage.className = 'sp-stage'; host.append(stage);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, phone ? 1.75 : 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(C.desk);
  const canvas = renderer.domElement;
  canvas.className = 'sp-canvas'; canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', 'Notebook on a desk. Up and down arrows choose a note, Enter opens its actions.');
  stage.prepend(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.02, 5);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d3c5, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-0.12, 1, -0.02); sun.castShadow = true; sun.shadow.intensity = 0.5;
  Object.assign(sun.shadow.camera, { left: -0.3, right: 0.3, top: 0.3, bottom: -0.3, near: 0.1, far: 1.5 });
  sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048); sun.shadow.radius = 6; sun.shadow.bias = -0.0004;
  scene.add(sun);

  const desk = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshStandardMaterial({ color: C.desk, roughness: 1 }));
  desk.rotation.x = -Math.PI / 2; desk.receiveShadow = true; scene.add(desk);
  const cover = new THREE.Mesh(new THREE.BoxGeometry(PAGE_W + 0.012, 0.006, PAGE_H + 0.01), new THREE.MeshStandardMaterial({ color: C.cover, roughness: 0.7 }));
  cover.position.y = 0.003; cover.castShadow = true; cover.receiveShadow = true; scene.add(cover);
  const paperTex = paperTexture(phone ? 1024 : 2048);
  const paperSide = new THREE.MeshStandardMaterial({ color: 0xefede6, roughness: 1 });
  const paper = new THREE.Mesh(new THREE.BoxGeometry(PAGE_W, PAPER_Y - 0.006, PAGE_H),
    [paperSide, paperSide, new THREE.MeshStandardMaterial({ map: paperTex, roughness: 0.95 }), paperSide, paperSide, paperSide]);
  paper.position.y = 0.006 + (PAPER_Y - 0.006) / 2; paper.receiveShadow = true; scene.add(paper);

  const band = new THREE.Mesh(new THREE.PlaneGeometry(PAGE_W - 0.01, GAP), new THREE.MeshBasicMaterial({ color: C.accent, transparent: true, opacity: 0.08, depthWrite: false }));
  band.rotation.x = -Math.PI / 2; band.visible = false; band.renderOrder = 1; scene.add(band);

  const { rig, pivot } = buildHand();
  scene.add(rig);

  // ---------- notes on the page ----------
  let layout = {};
  try { layout = JSON.parse(localStorage.getItem(LAYOUT_KEY)) || {}; } catch { /* none yet */ }
  const saveLayout = () => { const o = {}; for (const [id, e] of entries) o[id] = e.start; try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(o)); } catch { /* ignore */ } };
  const entries = new Map();                  // note id -> { start, lines, ink, strike }
  const owner = new Array(LINES).fill(null);  // line -> note id
  const claim = (id, start, n) => { for (let i = start; i < start + n; i++) owner[i] = id; };
  const release = (id) => { for (let i = 0; i < LINES; i++) if (owner[i] === id) owner[i] = null; };
  function findRoom(n, prefer = null, self = null) {
    const free = (i) => owner[i] === null || owner[i] === self;
    const fits = (s) => s >= 0 && s + n <= LINES && Array.from({ length: n }, (_, k) => free(s + k)).every(Boolean);
    if (prefer !== null && fits(prefer)) return prefer;
    for (let s = 0; s + n <= LINES; s++) if (fits(s)) return s;
    return -1;
  }
  function placeInk(e, text, done) {
    e.lines = layoutText(text);
    e.ink = new Ink(textStrokes(e.lines, e.start)); scene.add(e.ink.mesh);
    e.strike = done ? new Ink(strikeStrokes(e.lines, e.start)) : null;
    if (e.strike) scene.add(e.strike.mesh);
  }
  let hidden = 0;
  for (const n of notes.list()) {
    const need = layoutText(n.text).length;
    const start = findRoom(need, Number.isInteger(layout[n.id]) ? layout[n.id] : null);
    if (start < 0) { hidden++; continue; }
    const e = { start }; claim(n.id, start, need); entries.set(n.id, e);
    placeInk(e, n.text, n.done); e.ink.revealAll(); e.strike?.revealAll();
  }
  saveLayout();
  if (hidden) onStatus(`${hidden} note${hidden > 1 ? 's' : ''} didn't fit on this page. Switch to Plain to see ${hidden > 1 ? 'them' : 'it'}.`);

  // ---------- animation ----------
  const tip = { x: PAGE_W + 0.035, y: PAGE_H * 0.55, h: 0.03 };
  let tool = 'pen', flip = 0, skipping = false, dirty = true;
  const anims = new Set();
  const frame = (fn) => new Promise((resolve) => {
    if (skipping) { while (!fn(1e3)); resolve(); return; }
    anims.add({ fn, resolve });
  });
  const tween = (dur, fn) => { let t = 0; return frame((dt) => { t = Math.min(1, t + dt / dur); fn(t); return t >= 1; }); };
  const ease = (t) => t * t * (3 - 2 * t);

  async function travel(x, y, h = LIFT, speed = TRAVEL_SPEED) {
    const x0 = tip.x, y0 = tip.y, h0 = tip.h, d = Math.hypot(x - x0, y - y0);
    const arc = Math.min(0.012, d * 0.25);
    await tween(Math.max(0.05, d / speed), (t) => { const e = ease(t); tip.x = x0 + (x - x0) * e; tip.y = y0 + (y - y0) * e; tip.h = h0 + (h - h0) * e + Math.sin(Math.PI * t) * arc; });
  }
  async function press(h) { const h0 = tip.h; await tween(0.05, (t) => { tip.h = h0 + (h - h0) * t; }); }
  async function setTool(t) {
    if (tool === t) return;
    await travel(tip.x + 0.01, tip.y, 0.085);
    const f0 = flip, f1 = t === 'eraser' ? 1 : 0;
    await tween(0.42, (k) => { flip = f0 + (f1 - f0) * ease(k); });
    tool = t;
  }
  async function draw(ink) {
    await setTool('pen');
    for (const s of ink.strokes) {
      const [sx, sy] = s.pts[0];
      if (Math.hypot(sx - tip.x, sy - tip.y) > 0.0015 || tip.h > 0.001) { await travel(sx, sy, LIFT); await press(0); }
      const total = s.cum[s.cum.length - 1];
      let dist = 0;
      await frame((dt) => {
        dist = Math.min(total, dist + dt * WRITE_SPEED);
        let i = 1; while (i < s.cum.length - 1 && s.cum[i] < dist) i++;
        const a = s.pts[i - 1], b = s.pts[i], seg = s.cum[i] - s.cum[i - 1] || 1, k = (dist - s.cum[i - 1]) / seg;
        tip.x = a[0] + (b[0] - a[0]) * k; tip.y = a[1] + (b[1] - a[1]) * k; tip.h = 0;
        ink.reveal(s.first + i - (dist >= total ? 0 : 1));
        return dist >= total;
      });
      ink.reveal(s.first + s.pts.length - 1);
      await press(0.0025);
    }
  }
  async function erase(e) {
    await setTool('eraser');
    const inks = [e.ink, e.strike].filter(Boolean);
    for (let i = 0; i < e.lines.length; i++) {
      const y = baseline(e.start + i) - XH * 0.5, x0 = LEFT - 0.006, x1 = LEFT + Math.max(e.lines[i].width, 0.01) + 0.006;
      await travel(x0, y, LIFT); await press(0);
      const len = x1 - x0; let p = 0;
      await frame((dt) => {
        p = Math.min(1, p + dt * 0.11 / len);
        tip.x = x0 + len * p; tip.y = y + Math.sin(p * len * 900) * GAP * 0.32; tip.h = 0;
        for (const ink of inks) ink.rub(tip.x, tip.y, 0.0048, dt * 7);
        return p >= 1;
      });
      await press(LIFT);
    }
    for (const ink of inks) ink.dispose();
    e.ink = e.strike = null;
  }
  async function rest() {
    await setTool('pen');
    let lastLine = 0; owner.forEach((o, i) => { if (o) lastLine = i; });
    await travel(PAGE_W + 0.035, Math.min(PAGE_H - 0.06, baseline(Math.max(0, lastLine)) + 0.04), 0.03);
  }

  // One action at a time, in order; Skip finishes everything instantly.
  let queue = Promise.resolve(), pending = 0;
  const busy = () => pending > 0;
  function enqueue(fn) {
    pending++; ui.busy(true);
    queue = queue.then(fn).then(() => (pending === 1 ? rest() : null)).catch((err) => console.error(err)).finally(() => {
      pending--; if (!pending) { skipping = false; ui.busy(false); }
    });
    return queue;
  }
  function skip() { if (!busy()) return; skipping = true; for (const a of [...anims]) { while (!a.fn(1e3)); anims.delete(a); a.resolve(); } }

  // ---------- react to the notes core ----------
  const offNotes = notes.on((ev) => {
    if (ev.type === 'add') {
      const need = layoutText(ev.note.text).length, start = findRoom(need);
      if (start < 0) { onStatus('That note didn’t fit on the page. It is saved; switch to Plain to see it.'); return; }
      const e = { start }; claim(ev.note.id, start, need); entries.set(ev.note.id, e); saveLayout();
      placeInk(e, ev.note.text, false);
      enqueue(() => draw(e.ink));
      announce(`Wrote: ${ev.note.text}`);
    } else if (ev.type === 'remove') {
      const e = entries.get(ev.prev.id); if (!e) return;
      entries.delete(ev.prev.id); release(ev.prev.id); saveLayout();
      enqueue(() => erase(e));
      announce(`Erased: ${ev.prev.text}`);
    } else if (ev.type === 'update') {
      const { note, prev } = ev, e = entries.get(note.id); if (!e) return;
      if (note.text === prev.text && note.done && !prev.done) {             // tick: strike through
        const s = new Ink(strikeStrokes(e.lines, e.start)); e.strike = s; scene.add(s.mesh);
        enqueue(() => draw(s)); announce(`Done: ${note.text}`);
        return;
      }
      // Text changed, or un-ticked: rub the note out and write it again.
      const need = layoutText(note.text).length, start = findRoom(need, e.start, note.id);
      const old = { ...e };
      if (start < 0) { onStatus('The new text didn’t fit on the page. It is saved; switch to Plain to see it.'); }
      release(note.id); entries.delete(note.id);
      const next = { start };
      if (start >= 0) { claim(note.id, start, need); entries.set(note.id, next); }
      saveLayout();
      enqueue(async () => {
        await erase(old);
        if (start < 0) return;
        placeInk(next, note.text, false); await draw(next.ink);
        if (note.done) { next.strike = new Ink(strikeStrokes(next.lines, next.start)); scene.add(next.strike.mesh); await draw(next.strike); }
      });
      announce(note.text === prev.text ? `Not done: ${note.text}` : `Rewrote: ${note.text}`);
    }
  });

  // ---------- camera, input, picking ----------
  const target = new THREE.Vector3(0, PAPER_Y, 0.006), look = target.clone(), sway = { x: 0, y: 0, tx: 0, ty: 0 };
  let dist = 0.5, elev = 1;
  const corners = [[0, 0], [PAGE_W, 0], [0, PAGE_H], [PAGE_W, PAGE_H]].map(([x, y]) => toWorld(x, y, 0));
  function place(d, yaw = 0, pitch = elev) {
    camera.position.set(look.x + Math.sin(yaw) * Math.cos(pitch) * d, look.y + Math.sin(pitch) * d, look.z + Math.cos(yaw) * Math.cos(pitch) * d);
    camera.lookAt(look);
  }
  function resize() {
    const w = stage.clientWidth || 1, h = stage.clientHeight || 1, aspect = w / h;
    renderer.setSize(w, h, false); camera.aspect = aspect; camera.updateProjectionMatrix();
    elev = THREE.MathUtils.degToRad(aspect < 0.8 ? 74 : 62);
    look.copy(target);
    let lo = 0.1, hi = 3;                     // smallest distance that keeps the whole page in view
    for (let i = 0; i < 24; i++) {
      const d = (lo + hi) / 2; place(d); camera.updateMatrixWorld();
      const fits = corners.every((c) => { const p = c.clone().project(camera); return Math.abs(p.x) < 0.94 && Math.abs(p.y) < 0.9; });
      if (fits) hi = d; else lo = d;
    }
    dist = hi; dirty = true;
  }
  const ro = new ResizeObserver(resize); ro.observe(stage); resize();

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PAPER_Y), hitP = new THREE.Vector3();
  function pageAt(cx, cy) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (!ray.ray.intersectPlane(plane, hitP)) return null;
    const x = hitP.x + PAGE_W / 2, y = hitP.z + PAGE_H / 2;
    if (x < 0 || x > PAGE_W || y < TOP || y > TOP + LINES * GAP) return null;
    return { x, y, line: Math.floor((y - TOP) / GAP) };
  }
  let focusLine = -1;
  function highlight(line) {
    focusLine = line;
    const id = line >= 0 ? owner[line] : null;
    if (!id) { band.visible = false; dirty = true; return null; }
    const e = entries.get(id);
    band.visible = true; band.scale.y = e.lines.length;
    toWorld(PAGE_W / 2 + 0.002, TOP + (e.start + e.lines.length / 2) * GAP, 0.0003, band.position);
    dirty = true;
    return id;
  }
  function screenOfLine(line) {
    const v = toWorld(LEFT + USABLE * 0.5, TOP + (line + 1) * GAP, 0).project(camera), r = canvas.getBoundingClientRect(), s = stage.getBoundingClientRect();
    return { x: (v.x + 1) / 2 * r.width + r.left - s.left, y: (1 - v.y) / 2 * r.height + r.top - s.top };
  }

  const onMove = (e) => {
    const r = canvas.getBoundingClientRect();
    sway.tx = ((e.clientX - r.left) / r.width - 0.5) * 2; sway.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
    if (e.pointerType === 'mouse' && !ui.menuOpen()) { const p = pageAt(e.clientX, e.clientY); highlight(p ? p.line : -1); canvas.style.cursor = p && owner[p.line] ? 'pointer' : ''; }
    dirty = true;
  };
  const onDown = (e) => {
    if (busy()) { skip(); return; }
    const p = pageAt(e.clientX, e.clientY);
    const id = p ? highlight(p.line) : null;
    if (id) { const s = stage.getBoundingClientRect(); ui.openMenu(id, { x: e.clientX - s.left, y: e.clientY - s.top }); }
    else { ui.closeMenu(); highlight(-1); ui.focusInput(); }
  };
  const onKey = (e) => {
    const lines = [...new Set(owner.filter(Boolean))].map((id) => entries.get(id).start).sort((a, b) => a - b);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (!lines.length) return;
      const cur = lines.indexOf(owner[focusLine] ? entries.get(owner[focusLine]).start : -1);
      const next = e.key === 'ArrowDown' ? lines[Math.min(lines.length - 1, cur + 1)] : lines[Math.max(0, cur < 0 ? 0 : cur - 1)];
      const id = highlight(next); announce(notes.get(id)?.text || '');
    } else if ((e.key === 'Enter' || e.key === ' ') && owner[focusLine]) {
      e.preventDefault(); ui.openMenu(owner[focusLine], screenOfLine(entries.get(owner[focusLine]).start + entries.get(owner[focusLine]).lines.length - 1), true);
    } else if (e.key === 'Escape') { skip(); ui.closeMenu(); }
  };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('keydown', onKey);
  canvas.addEventListener('pointerleave', () => { sway.tx = sway.ty = 0; if (!ui.menuOpen()) highlight(-1); });

  // ---------- overlay UI (input bar, actions menu, status) ----------
  const live = Object.assign(document.createElement('p'), { className: 'sr' }); live.setAttribute('aria-live', 'polite'); stage.append(live);
  function announce(t) { live.textContent = t; }
  const ui = deskUI(stage, host, notes, { fits: (text, self) => {
    const need = layoutText(text).length, e = self && entries.get(self);
    return findRoom(need, e ? e.start : null, self) >= 0;
  }, skip, onClose: () => { highlight(-1); canvas.focus({ preventScroll: true }); } });

  // ---------- render loop ----------
  const hp = new THREE.Vector3(), q = new THREE.Quaternion(), axisX = new THREE.Vector3(1, 0, 0);
  let raf = 0, last = performance.now();
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    for (const a of [...anims]) if (a.fn(dt)) { anims.delete(a); a.resolve(); }
    const moving = anims.size > 0;
    sway.x += (sway.tx - sway.x) * Math.min(1, dt * 3); sway.y += (sway.ty - sway.y) * Math.min(1, dt * 3);
    const swaying = Math.abs(sway.tx - sway.x) + Math.abs(sway.ty - sway.y) > 0.002;
    if (!moving && !swaying && !dirty) return;
    dirty = false;
    // Head: looks a little toward the pencil while it works, and follows the pointer slightly.
    const tx = THREE.MathUtils.clamp(tip.x, 0, PAGE_W), ty = THREE.MathUtils.clamp(tip.y, TOP, PAGE_H);
    toWorld(tx, ty, 0, hp);
    look.lerp(target.clone().lerp(hp, busy() ? 0.08 : 0.03), Math.min(1, dt * 2.5));
    const yaw = sway.x * 0.03, pitch = elev - sway.y * 0.02;
    place(dist, yaw, pitch);
    // Hand follows the point touching the paper; the pencil flips to use its eraser.
    toWorld(tip.x, tip.y, tip.h, rig.position);
    pivot.quaternion.copy(q.setFromAxisAngle(axisX, Math.PI * ease(flip)));
    rig.rotation.y = Math.sin(now / 900) * 0.01;
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(loop);
  const onVis = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (!raf) { last = performance.now(); dirty = true; raf = requestAnimationFrame(loop); } };
  document.addEventListener('visibilitychange', onVis);

  return {
    skip,
    dispose() {
      skip(); cancelAnimationFrame(raf); raf = 0; ro.disconnect(); offNotes(); ui.dispose();
      document.removeEventListener('visibilitychange', onVis);
      scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); [].concat(o.material).forEach((m) => { if (m !== inkMat) m.dispose(); }); } });
      paperTex.dispose(); renderer.dispose(); stage.remove();
    },
  };
}

// ---------- overlay controls for the desk ----------
function deskUI(stage, host, notes, { fits, skip, onClose }) {
  const wrap = document.createElement('div');
  wrap.className = 'sp-overlay';
  wrap.innerHTML = `
    <div class="sp-menu" role="menu" hidden>
      <button type="button" role="menuitem" data-act="done"></button>
      <button type="button" role="menuitem" data-act="edit">Rewrite</button>
      <button type="button" role="menuitem" data-act="erase">Erase</button>
    </div>
    <button type="button" class="sp-skip" hidden>Skip <span aria-hidden="true">»</span></button>`;
  const form = document.createElement('form'); form.className = 'sp-write';
  form.innerHTML = `
      <p class="sp-editing" hidden><span>Rewriting a note</span> <button type="button" data-act="cancel">Cancel</button></p>
      <p class="sp-msg" role="status"></p>
      <div class="sp-row">
        <label class="sr" for="sp-text">Note</label>
        <input id="sp-text" name="text" autocomplete="off" maxlength="200" placeholder="Write a note">
        <button class="btn" type="submit"><span class="btn-icon" aria-hidden="true">✎</span><span class="sp-go">Write</span></button>
      </div>`;
  stage.append(wrap); host.append(form);
  const menu = wrap.querySelector('.sp-menu'), input = form.elements.text;
  const msg = form.querySelector('.sp-msg'), editing = form.querySelector('.sp-editing'), skipBtn = wrap.querySelector('.sp-skip'), go = form.querySelector('.sp-go');
  let menuFor = null, editId = null, msgTimer = 0;
  const say = (t) => { msg.textContent = t; clearTimeout(msgTimer); if (t) msgTimer = setTimeout(() => { msg.textContent = ''; }, 6000); };
  function setEdit(id) {
    editId = id; editing.hidden = !id; go.textContent = id ? 'Rewrite' : 'Write';
    if (id) { input.value = notes.get(id)?.text || ''; input.focus(); input.select(); }
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim(); if (!text) { input.focus(); return; }
    if (!fits(text, editId)) { say('There’s no room for that on this page. Erase a note, or switch to Plain.'); return; }
    if (editId) notes.update(editId, { text }); else notes.add(text);
    input.value = ''; setEdit(null); say('');
  });
  editing.querySelector('button').addEventListener('click', () => { input.value = ''; setEdit(null); input.focus(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape' && editId) { input.value = ''; setEdit(null); } });
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !menuFor) return;
    const id = menuFor; closeMenu();
    if (b.dataset.act === 'done') notes.update(id, { done: !notes.get(id).done });
    else if (b.dataset.act === 'erase') notes.remove(id);
    else if (b.dataset.act === 'edit') setEdit(id);
  });
  menu.addEventListener('keydown', (e) => {
    const items = [...menu.querySelectorAll('button')], i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); closeMenu(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); items[(i + items.length - 1) % items.length].focus(); }
  });
  const outside = (e) => { if (menuFor && !menu.contains(e.target) && e.target.tagName !== 'CANVAS') closeMenu(); };
  document.addEventListener('pointerdown', outside);
  function openMenu(id, at, keyboard = false) {
    menuFor = id;
    menu.querySelector('[data-act="done"]').textContent = notes.get(id)?.done ? 'Not done' : 'Done';
    menu.hidden = false;
    const sw = stage.clientWidth, mw = menu.offsetWidth, mh = menu.offsetHeight;
    menu.style.left = `${Math.max(8, Math.min(sw - mw - 8, at.x - mw / 2))}px`;
    menu.style.top = `${Math.max(8, at.y - mh - 14)}px`;
    if (keyboard) menu.querySelector('button').focus();
  }
  function closeMenu(restore = true) { if (!menuFor) return; menuFor = null; menu.hidden = true; if (restore) onClose(); }
  skipBtn.addEventListener('click', skip);
  return {
    openMenu, closeMenu, menuOpen: () => !!menuFor,
    focusInput: () => input.focus({ preventScroll: true }),
    busy: (b) => { skipBtn.hidden = !b; },
    dispose() { document.removeEventListener('pointerdown', outside); wrap.remove(); form.remove(); },
  };
}
