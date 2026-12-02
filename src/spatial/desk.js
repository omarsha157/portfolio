// 3D desk view for the notes app: you look down at a notebook, and a pencil writes,
// strikes through and erases each note. It only listens to the notes core and
// calls its functions; the core does not know this view exists.
import * as THREE from 'three';
import font from './hand-font.json';

// ---------- page geometry (metres, page coordinates: x from left edge, y from top edge) ----------
const PAGE_W = 0.21, PAGE_H = 0.297;
const TOP = 0.036, BOTTOM = 0.014, LINES = 16;
const GAP = (PAGE_H - TOP - BOTTOM) / LINES;
const LEFT = 0.036, RIGHT = 0.012, USABLE = PAGE_W - LEFT - RIGHT;
const XH = 0.28 * GAP;                       // handwriting x-height
const S = XH / font.xHeight;                 // font units -> metres
const PAPER_Y = 0.011;                       // top of the paper above the desk
const INK_W = 0.0007;                        // pencil line width
const WRITE_SPEED = 0.16, TRAVEL_SPEED = 0.45, LIFT = 0.004;
// Actions take the same time however long the note is: erasing rubs faster over a longer note, the strike line is drawn faster over a longer one.
const ERASE_TIME = 0.9, STRIKE_TIME = 0.45, UNSTRIKE_TIME = 0.55;
const C = { desk: 0xe3dfd6, paper: 0xfbfaf6, rule: '#dcd7cd', margin: 'rgba(228,87,46,.45)', ink: 0x1a1a18, cover: 0x121211, wood: 0xe6d8bd, accent: 0xe4572e };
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
// Lays text out on the ruled lines. Enter (a newline) starts a new line within the same note.
// Each letter keeps its index in the text, so the pencil can hover where your cursor is.
function layoutText(text) {
  const space = adv(' ');
  const lines = []; lines.nl = {};           // nl[index of a newline] = the line the next paragraph starts on
  const paras = text.split('\n');
  let idx = 0;
  paras.forEach((para, pi) => {
    let cur = [], x = 0;
    const push = () => { lines.push({ glyphs: cur, width: x }); cur = []; x = 0; };
    const re = /[^ \t]+/g; let m;
    while ((m = re.exec(para))) {
      const w = m[0], ww = [...w].reduce((a, ch) => a + adv(ch), 0);
      if (cur.length && x + space + ww > USABLE) push();
      if (cur.length) x += space;
      let ci = idx + m.index;
      for (const ch of w) {                    // a word longer than a line breaks where it must
        if (x + adv(ch) > USABLE && cur.length) push();
        cur.push({ ch, x, idx: ci }); x += adv(ch); ci += ch.length;
      }
    }
    push();                                    // an empty paragraph is an empty line
    idx += para.length;
    if (pi < paras.length - 1) { lines.nl[idx] = lines.length; idx += 1; }
  });
  return lines;
}
// Where the cursor sits (after character c - 1), in page metres relative to the note's first line.
function caretAt(text, c) {
  const L = layoutText(text), at = new Map();
  L.forEach((ln, li) => ln.glyphs.forEach((g) => at.set(g.idx, { li, x: g.x + adv(g.ch) })));
  const pos = (k) => {
    if (k <= 0) return { li: 0, x: 0 };
    const ch = text[k - 1];
    if (ch === '\n') return { li: L.nl[k - 1], x: 0 };
    if (at.has(k - 1)) return at.get(k - 1);
    const p = pos(k - 1); return { li: p.li, x: Math.min(USABLE, p.x + (p.x > 0 ? adv(' ') : 0)) };
  };
  return pos(c);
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
  return lines.map((ln, i) => {                // blank lines inside a note get no strike, but keep their place
    if (!(ln.width > 0)) return null;
    const y = baseline(start + i) - XH * 0.55, x0 = LEFT - 0.003, x1 = LEFT + ln.width + 0.003;
    return Array.from({ length: 12 }, (_, k) => { const t = k / 11; return [x0 + (x1 - x0) * t, y + Math.sin(t * 7 + i) * 0.00035 + (t - 0.5) * 0.0008]; });
  }).filter(Boolean);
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
  fade(v) { const a = this.geo.attributes.alpha; a.array.fill(Math.max(0, v)); a.needsUpdate = true; }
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
function buildPencil() {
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
  // host = the desk view. You write straight onto the page: no text box.
  const stage = document.createElement('div'); stage.className = 'sp-stage'; host.append(stage);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, phone ? 1.75 : 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(C.desk);
  const canvas = renderer.domElement;
  canvas.className = 'sp-canvas'; canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', 'Numbered notes on a notebook page. Up and down arrows choose a line, left and right jump between notes; Enter writes on an empty line or opens a note’s actions; N writes a new note; E edits, D marks done and Delete erases the chosen note; question mark lists the keys.');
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

  const { rig, pivot } = buildPencil();
  scene.add(rig);

  // ---------- notes on the page ----------
  let layout = {};
  try { layout = JSON.parse(localStorage.getItem(LAYOUT_KEY)) || {}; } catch { /* none yet */ }
  const saveLayout = () => { const o = {}; for (const [id, e] of entries) o[id] = e.start; try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(o)); } catch { /* ignore */ } };
  const entries = new Map();                  // note id -> { start, lines, glyphs: [{ ch, x, line, ink }], strike, num: { n, line, ink } }
  const owner = new Array(LINES).fill(null);  // line -> note id, or DRAFT while you are writing on it
  const DRAFT = '\u0000draft';
  const claim = (id, start, n) => { for (let i = start; i < start + n; i++) owner[i] = id; };
  const release = (id) => { for (let i = 0; i < LINES; i++) if (owner[i] === id) owner[i] = null; };
  function findRoom(n, prefer = null, self = null) {
    const free = (i) => owner[i] === null || owner[i] === self;
    const fits = (s) => s >= 0 && s + n <= LINES && Array.from({ length: n }, (_, k) => free(s + k)).every(Boolean);
    if (prefer !== null && fits(prefer)) return prefer;
    for (let s = 0; s + n <= LINES; s++) if (fits(s)) return s;
    return -1;
  }
  const addInk = (strokes) => { const ink = new Ink(strokes); scene.add(ink.mesh); return ink; };
  const glyphInk = (g) => addInk(textStrokes([{ glyphs: [{ ch: g.ch, x: g.x }], width: 0 }], g.line));
  function glyphsFor(lines, start) {
    const out = [];
    lines.forEach((ln, li) => { for (const g of ln.glyphs) out.push({ ch: g.ch, x: g.x, line: start + li }); });
    return out;
  }
  function placeInk(e, text, done) {
    e.lines = layoutText(text);
    e.glyphs = glyphsFor(e.lines, e.start).map((g) => ({ ...g, ink: glyphInk(g) }));
    e.strike = done ? addInk(strikeStrokes(e.lines, e.start)) : null;
  }
  // Margin numbers: "1." written small, right-aligned just left of the margin line.
  const NUM_S = S * 0.85;
  function numStrokes(n, line) {
    const text = `${n}.`, w = [...text].reduce((a, ch) => a + glyph(ch)[0] * NUM_S, 0);
    let x = LEFT - 0.009 - w; const out = [], by = baseline(line);
    for (const ch of text) {
      for (const st of glyph(ch)[1]) { const pts = []; for (let k = 0; k < st.length; k += 2) pts.push([x + st[k] * NUM_S, by - st[k + 1] * NUM_S]); if (pts.length > 1) out.push(pts); }
      x += glyph(ch)[0] * NUM_S;
    }
    return out;
  }
  let hidden = 0;
  for (const n of notes.list()) {
    const need = layoutText(n.text).length;
    const start = findRoom(need, Number.isInteger(layout[n.id]) ? layout[n.id] : null);
    if (start < 0) { hidden++; continue; }
    const e = { start }; claim(n.id, start, need); entries.set(n.id, e);
    placeInk(e, n.text, n.done); e.glyphs.forEach((g) => g.ink.revealAll()); e.strike?.revealAll();
  }
  saveLayout();
  [...entries.values()].sort((a, b) => a.start - b.start).forEach((e, i) => {
    e.num = { n: i + 1, line: e.start, ink: addInk(numStrokes(i + 1, e.start)) }; e.num.ink.revealAll();
  });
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
  // While you type, the pencil speeds up when it falls behind your keystrokes.
  const pace = () => (draft ? Math.min(5, 1 + pending * 0.6) : 1);

  // Long trips are capped at 0.32 s, so every action starts on time wherever the pencil was.
  async function travel(x, y, h = LIFT, speed = TRAVEL_SPEED) {
    const x0 = tip.x, y0 = tip.y, h0 = tip.h, d = Math.hypot(x - x0, y - y0);
    const arc = Math.min(0.012, d * 0.25);
    await tween(Math.min(0.32, Math.max(0.04, d / speed)) / pace(), (t) => { const e = ease(t); tip.x = x0 + (x - x0) * e; tip.y = y0 + (y - y0) * e; tip.h = h0 + (h - h0) * e + Math.sin(Math.PI * t) * arc; });
  }
  async function press(h) { const h0 = tip.h; await tween(0.05 / pace(), (t) => { tip.h = h0 + (h - h0) * t; }); }
  async function setTool(t) {
    if (tool === t) return;
    await travel(tip.x + 0.01, tip.y, 0.085);
    const f0 = flip, f1 = t === 'eraser' ? 1 : 0;
    await tween(0.42, (k) => { flip = f0 + (f1 - f0) * ease(k); });
    tool = t;
  }
  async function draw(ink, fixed = 0) {
    await setTool('pen');
    const length = ink.strokes.reduce((a, s) => a + s.cum[s.cum.length - 1], 0);
    const speed = fixed ? length / fixed : WRITE_SPEED;
    for (const s of ink.strokes) {
      const [sx, sy] = s.pts[0];
      if (Math.hypot(sx - tip.x, sy - tip.y) > 0.0015 || tip.h > 0.001) { await travel(sx, sy, LIFT); await press(0); }
      const total = s.cum[s.cum.length - 1];
      let dist = 0;
      await frame((dt) => {
        dist = Math.min(total, dist + dt * speed * pace());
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
  async function erase(e, { keepNum = false } = {}) {
    await setTool('eraser');
    const inks = [...(e.glyphs || []).map((g) => g.ink), e.strike, keepNum ? null : e.num?.ink].filter(Boolean);
    // One continuous rub over every line, in a fixed time: the eraser runs along each line and drops to the next without lifting.
    const rows = e.lines.map((ln, i) => ({ y: baseline(e.start + i) - XH * 0.5, x0: !keepNum && i === 0 ? LEFT - 0.03 : LEFT - 0.006, x1: LEFT + Math.max(ln.width, 0.01) + 0.006 }));
    const total = rows.reduce((a, r) => a + (r.x1 - r.x0), 0);
    await travel(rows[0].x0, rows[0].y, LIFT); await press(0);
    let p = 0;
    await frame((dt) => {
      p = Math.min(1, p + dt / ERASE_TIME);
      let d = p * total, r = rows[0];
      for (const row of rows) { r = row; const w = row.x1 - row.x0; if (d <= w) break; d -= w; }
      tip.x = r.x0 + Math.min(d, r.x1 - r.x0); tip.y = r.y + Math.sin(tip.x * 900) * GAP * 0.32; tip.h = 0;
      for (const ink of inks) ink.rub(tip.x, tip.y, 0.0048, dt * 7 * Math.max(1, total / ERASE_TIME / 0.11));
      return p >= 1;
    });
    await press(LIFT);
    for (const ink of inks) ink.dispose();
    e.glyphs = []; e.strike = null;
    if (!keepNum) e.num = null;
  }
  // Un-ticking: the eraser runs along the strike line only, so the writing under it stays.
  async function unstrike(e, ink) {
    await setTool('eraser');
    const rows = e.lines.map((ln, i) => ({ y: baseline(e.start + i) - XH * 0.55, x0: LEFT - 0.006, x1: LEFT + Math.max(ln.width, 0.01) + 0.006 }));
    const total = rows.reduce((a, r) => a + (r.x1 - r.x0), 0);
    await travel(rows[0].x0, rows[0].y, LIFT); await press(0);
    let p = 0;
    await frame((dt) => {
      p = Math.min(1, p + dt / UNSTRIKE_TIME);
      let d = p * total, r = rows[0];
      for (const row of rows) { r = row; const w = row.x1 - row.x0; if (d <= w) break; d -= w; }
      tip.x = r.x0 + Math.min(d, r.x1 - r.x0); tip.y = r.y + Math.sin(tip.x * 900) * GAP * 0.12; tip.h = 0;
      ink.rub(tip.x, tip.y, 0.0048, dt * 7 * Math.max(1, total / UNSTRIKE_TIME / 0.11));
      return p >= 1;
    });
    await press(LIFT);
    ink.dispose();
  }
  async function rubOut(ink, x, y) {           // a quick rub with the pencil, for a number or a strike line
    await travel(x, y, LIFT * 0.6);
    await tween(0.16 / pace(), (t) => { ink.fade(0.92 * (1 - t)); tip.x += Math.sin(t * 40) * 0.0004; });
    ink.dispose();
  }
  const drawGlyphs = async (gs) => { for (const g of gs) await draw(g.ink); };
  // Keep the margin numbers in page order; only the ones that change are rubbed out and rewritten.
  async function renumber() {
    const list = [...entries.values()];
    if (draft?.holder) list.push(draft.holder);
    list.sort((a, b) => a.start - b.start);
    for (let i = 0; i < list.length; i++) {
      const h = list[i], n = i + 1;
      if (h.num && h.num.n === n && h.num.line === h.start) continue;
      const old = h.num;
      h.num = { n, line: h.start, ink: addInk(numStrokes(n, h.start)) };
      if (old) await rubOut(old.ink, LEFT - 0.016, baseline(old.line) - XH * 0.5);
      await draw(h.num.ink);
    }
  }
  // Backspace, or a word moving down to the next line: a quick rub over just those letters.
  async function unwrite(glyphs) {
    for (const g of [...glyphs].reverse()) {
      await travel(LEFT + g.x + adv(g.ch) / 2, baseline(g.line) - XH * 0.5, LIFT * 0.6);
      await tween(0.12 / pace(), (t) => { g.ink.fade(0.92 * (1 - t)); tip.x += Math.sin(t * 40) * 0.0004; });
      g.ink.dispose();
    }
  }
  function caret() {
    if (!draft) return null;
    const c = Math.min(typer.selectionStart ?? draft.text.length, draft.text.length);
    const p = caretAt(draft.text, c);
    return { x: LEFT + p.x + 0.0008, y: baseline(draft.start + p.li) };
  }
  async function rest() {
    const c = caret();
    if (c) { await setTool('pen'); await travel(c.x, c.y - XH * 0.3, LIFT * 1.6); return; }   // hover where the next letter goes
    await setTool('pen');
    let lastLine = 0; owner.forEach((o, i) => { if (o) lastLine = i; });
    // Rests beside the page; on a phone the page fills the width, so it rests on the page's lower right.
    await travel(phone ? PAGE_W - 0.03 : PAGE_W + 0.035, phone ? PAGE_H - 0.05 : Math.min(PAGE_H - 0.06, baseline(Math.max(0, lastLine)) + 0.04), 0.03);
  }

  // One action at a time, in order; Skip finishes everything instantly.
  let queue = Promise.resolve(), pending = 0;
  const busy = () => pending > 0;
  function enqueue(fn) {
    pending++; ui.busy(!draft);
    queue = queue.then(fn).then(() => (pending === 1 ? rest() : null)).catch((err) => console.error(err)).finally(() => {
      pending--; if (!pending) { skipping = false; ui.busy(false); }
    });
    return queue;
  }
  function skip() { if (!busy()) return; skipping = true; for (const a of [...anims]) { while (!a.fn(1e3)); anims.delete(a); a.resolve(); } }

  // ---------- writing straight onto the page ----------
  // A draft is the note you are writing. Each letter is its own bit of ink, so typing,
  // backspace and a word moving to the next line only touch the letters that change.
  let draft = null, adopt = null;
  const typer = document.createElement('textarea');
  Object.assign(typer, { className: 'sp-typer', autocomplete: 'off', spellcheck: false, rows: 1 });
  typer.setAttribute('autocapitalize', 'sentences');
  typer.setAttribute('aria-label', 'Write on the selected line. Enter starts a new line in this note; Escape finishes.');
  stage.append(typer);

  function placeTyper(line) {
    const v = toWorld(LEFT, baseline(line), 0).project(camera), r = canvas.getBoundingClientRect(), st = stage.getBoundingClientRect();
    typer.style.left = `${Math.round((v.x + 1) / 2 * r.width + r.left - st.left)}px`;
    typer.style.top = `${Math.round((1 - v.y) / 2 * r.height + r.top - st.top - 20)}px`;
  }
  // opts (continuing a written note): { holder (its entry), id, text, done, cont: true }
  function startDraft(line, opts = null) {
    if (draft) commitDraft(false, true);
    const cont = !!opts?.cont;
    draft = { start: line, text: cont ? opts.text : '', glyphs: cont ? opts.holder.glyphs : [], id: opts?.id || null,
      orig: opts?.text || '', done: !!opts?.done, holder: opts?.holder || null, cont };
    claim(DRAFT, line, opts ? opts.holder.lines.length : 1);
    typer.value = draft.text; placeTyper(line);
    typer.focus({ preventScroll: true });
    typer.setSelectionRange(typer.value.length, typer.value.length);
    highlight(line);
    ui.drafting(true);
    enqueue(() => Promise.resolve());          // moves the pencil to the line, ready to write
  }
  function setDraftText(text) {
    const lines = layoutText(text);
    const need = Math.max(1, lines.length), start = draft.start;
    for (let i = start; i < start + need; i++) {
      if (i >= LINES || (owner[i] !== null && owner[i] !== DRAFT)) {
        onStatus(i >= LINES ? 'That’s the bottom of the page. Press Enter to keep this note as it is.' : 'The next line already has a note on it. Press Enter to keep this one as it is, or start on an empty line.');
        return false;
      }
    }
    onStatus('');
    const want = [];
    lines.forEach((ln, li) => { for (const g of ln.glyphs) want.push({ ch: g.ch, x: g.x, line: start + li }); });
    let k = 0;
    while (k < draft.glyphs.length && k < want.length && draft.glyphs[k].ch === want[k].ch && draft.glyphs[k].line === want[k].line && Math.abs(draft.glyphs[k].x - want[k].x) < 1e-9) k++;
    const gone = draft.glyphs.slice(k);
    if (draft.holder?.strike && text.trim() !== draft.orig) {          // changing a ticked note: its strike line comes off first
      const st = draft.holder.strike; draft.holder.strike = null;
      const h = draft.holder; enqueue(() => unstrike(h, st));
    }
    const added = want.slice(k).map((g) => ({ ...g, ink: glyphInk(g) }));
    draft.glyphs = draft.glyphs.slice(0, k).concat(added);
    draft.text = text;
    release(DRAFT); claim(DRAFT, start, need);
    if (gone.length) enqueue(() => unwrite(gone));
    for (const g of added) enqueue(() => draw(g.ink));
    if (!gone.length && !added.length) enqueue(() => Promise.resolve());   // a space: move the pencil along
    highlight(start);
    return true;
  }
  function commitDraft(next, keepFocus = false) {
    if (!draft) return;
    const d = draft;
    let text = d.text.trim();
    release(DRAFT);
    draft = null;
    if (text) {
      const e = d.holder || { num: null };
      // Saved text is trimmed; if that moved any letter (a blank line before the words), redraw it in place.
      const final = glyphsFor(layoutText(text), d.start);
      const same = final.length === d.glyphs.length && final.every((g, i) => g.ch === d.glyphs[i].ch && g.line === d.glyphs[i].line && Math.abs(g.x - d.glyphs[i].x) < 1e-9);
      if (!same) { d.glyphs.forEach((g) => g.ink.dispose()); d.glyphs = final.map((g) => { const ink = glyphInk(g); ink.revealAll(); return { ...g, ink }; }); }
      Object.assign(e, { start: d.start, lines: layoutText(text), glyphs: d.glyphs });
      adopt = e;
      if (d.id) { entries.set(d.id, e); claim(d.id, e.start, e.lines.length); adopt = { id: d.id }; notes.update(d.id, { text }); }
      else notes.add(text);
      adopt = null;
      if (d.done && !e.strike) { e.strike = addInk(strikeStrokes(e.lines, e.start)); enqueue(() => draw(e.strike, STRIKE_TIME)); }
      saveLayout();
      enqueue(renumber);
    } else if (d.cont) {                       // you rubbed out every letter of a note: it's gone
      const e = d.holder; e.glyphs = []; e.lines = [{ glyphs: [], width: 0 }];
      entries.set(d.id, e); claim(d.id, e.start, 1);
      notes.remove(d.id);
    }
    if (next) {
      const after = d.start + Math.max(1, text ? layoutText(text).length : 1);
      let line = -1;
      for (let i = after; i < LINES; i++) if (owner[i] === null) { line = i; break; }
      if (line < 0) line = owner.indexOf(null);
      if (line >= 0) { startDraft(line); return; }
      onStatus('This page is full. Erase a note to make room.');
    }
    if (keepFocus) return;
    typer.blur(); ui.drafting(false); highlight(-1);
    enqueue(() => Promise.resolve());
  }
  typer.addEventListener('input', () => {
    if (!draft) return;
    ui.closeMenu(false);
    if (!setDraftText(typer.value)) { typer.value = draft.text; }
  });
  typer.addEventListener('keydown', (e) => {
    if (!draft) return;
    if (e.key === 'Escape') { e.preventDefault(); commitDraft(false); canvas.focus({ preventScroll: true }); }
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); commitDraft(true); }   // finish, and start the next note
    else if (e.key === 'Delete' && ui.menuOpen() && draft.id) {           // a note you just clicked: Delete erases it
      e.preventDefault(); const id = draft.id; ui.closeMenu(false); commitDraft(false); notes.remove(id);
    }
  });
  // Arrow keys, Home, End or a click move the cursor: the pencil follows it.
  const follow = () => { if (draft && !busy()) enqueue(() => Promise.resolve()); };
  typer.addEventListener('keyup', (e) => { if (/^(Arrow|Home|End|Page)/.test(e.key)) follow(); });
  typer.addEventListener('select', follow);
  typer.addEventListener('blur', () => { if (draft) setTimeout(() => { if (draft && document.activeElement !== typer) commitDraft(false); }, 0); });

  // ---------- react to the notes core ----------
  const offNotes = notes.on((ev) => {
    if (ev.type === 'add') {
      if (adopt) { entries.set(ev.note.id, adopt); claim(ev.note.id, adopt.start, adopt.lines.length); saveLayout(); announce(`Wrote: ${ev.note.text}`); return; }
      const need = layoutText(ev.note.text).length, start = findRoom(need);
      if (start < 0) { onStatus('That note didn’t fit on the page. It is saved; switch to Plain to see it.'); return; }
      const e = { start }; claim(ev.note.id, start, need); entries.set(ev.note.id, e); saveLayout();
      placeInk(e, ev.note.text, false); e.num = null;
      enqueue(() => drawGlyphs(e.glyphs));
      enqueue(renumber);
      announce(`Wrote: ${ev.note.text}`);
    } else if (ev.type === 'remove') {
      const e = entries.get(ev.prev.id); if (!e) return;
      entries.delete(ev.prev.id); release(ev.prev.id); saveLayout();
      enqueue(() => erase(e));
      enqueue(renumber);
      announce(`Erased: ${ev.prev.text}`);
    } else if (ev.type === 'update') {
      const { note, prev } = ev;
      if (adopt && adopt.id === note.id) { announce(`Rewrote: ${note.text}`); return; }
      const e = entries.get(note.id); if (!e) return;
      if (note.text === prev.text && note.done && !prev.done) {             // tick: strike through
        const s = addInk(strikeStrokes(e.lines, e.start)); e.strike = s;
        enqueue(() => draw(s, STRIKE_TIME)); announce(`Done: ${note.text}`);
        return;
      }
      if (note.text === prev.text && !note.done && prev.done) {             // un-tick: rub out only the strike line
        const s = e.strike; e.strike = null;
        if (s) enqueue(() => unstrike(e, s));
        announce(`Not done: ${note.text}`);
        return;
      }
      // Changed somewhere else: rub the note out and write it again.
      const need = layoutText(note.text).length, start = findRoom(need, e.start, note.id);
      const old = { ...e };
      if (start < 0) onStatus('The new text didn’t fit on the page. It is saved; switch to Plain to see it.');
      release(note.id); entries.delete(note.id);
      const next = { start, num: e.num };
      if (start >= 0) { claim(note.id, start, need); entries.set(note.id, next); }
      saveLayout();
      enqueue(async () => {
        await erase(old, { keepNum: start >= 0 });
        if (start < 0) return;
        placeInk(next, note.text, false); await drawGlyphs(next.glyphs);
        if (note.done) { next.strike = addInk(strikeStrokes(next.lines, next.start)); await draw(next.strike, STRIKE_TIME); }
      });
      enqueue(renumber);
      announce(note.text === prev.text ? `Not done: ${note.text}` : `Rewrote: ${note.text}`);
    }
  });
  // Click a written note: the pencil goes to the end of it and you carry on writing.
  function continueNote(id) {
    if (draft) commitDraft(false, true);
    const e = entries.get(id), n = notes.get(id); if (!e || !n) return;
    entries.delete(id); release(id);
    startDraft(e.start, { holder: e, id, text: n.text, done: n.done, cont: true });
  }

  // ---------- camera, picking ----------
  const target = new THREE.Vector3(0, PAPER_Y, 0.006), look = target.clone();
  let dist = 0.5, elev = 1;
  const corners = [[0, 0], [PAGE_W, 0], [0, PAGE_H], [PAGE_W, PAGE_H]].map(([x, y]) => toWorld(x, y, 0));
  function place(d) {
    camera.position.set(look.x, look.y + Math.sin(elev) * d, look.z + Math.cos(elev) * d);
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
    dist = hi; place(dist); camera.updateMatrixWorld(); dirty = true;
    if (draft) placeTyper(draft.start);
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
  // Highlight a note's lines, the draft's lines, or a single empty line.
  let focusLine = -1;
  function highlight(line) {
    focusLine = line;
    if (line < 0 || line >= LINES) { band.visible = false; dirty = true; return null; }
    const id = owner[line];
    let start = line, n = 1;
    if (id === DRAFT) { start = owner.indexOf(DRAFT); n = owner.filter((o) => o === DRAFT).length; }
    else if (id) { const e = entries.get(id); start = e.start; n = e.lines.length; }
    band.visible = true; band.scale.y = n;
    band.material.opacity = id && id !== DRAFT ? 0.08 : 0.06;
    toWorld(PAGE_W / 2 + 0.002, TOP + (start + n / 2) * GAP, 0.0003, band.position);
    dirty = true;
    return id;
  }
  function screenOfLine(line) {
    const v = toWorld(LEFT + USABLE * 0.5, TOP + (line + 1) * GAP, 0).project(camera), r = canvas.getBoundingClientRect(), s = stage.getBoundingClientRect();
    return { x: (v.x + 1) / 2 * r.width + r.left - s.left, y: (1 - v.y) / 2 * r.height + r.top - s.top };
  }
  function activate(line, at) {
    const id = owner[line];
    if (id === DRAFT) { typer.focus({ preventScroll: true }); return; }
    if (id) {
      if (at.pointer) { continueNote(id); ui.openMenu(id, at, false); }
      else { if (draft) commitDraft(false); highlight(line); ui.openMenu(id, at, true); }
      return;
    }
    ui.closeMenu(false); startDraft(line);
  }

  const onMove = (e) => {
    if (e.pointerType !== 'mouse' || ui.menuOpen()) return;
    const p = pageAt(e.clientX, e.clientY);
    if (!draft) highlight(p ? p.line : -1);
    canvas.style.cursor = p ? 'text' : '';
  };
  const onDown = (e) => {
    if (busy() && !draft) { skip(); return; }
    if (draft) skip();
    const p = pageAt(e.clientX, e.clientY);
    if (!p) { ui.closeMenu(); if (draft) commitDraft(false); else highlight(-1); return; }
    const s = stage.getBoundingClientRect();
    activate(p.line, { x: e.clientX - s.left, y: e.clientY - s.top, pointer: true });
  };
  // Keyboard on the page. Arrows move between lines and notes; letters act on the chosen note.
  const noteAt = (line) => { const id = owner[line]; return id && id !== DRAFT ? id : null; };
  const noteStarts = () => { const out = []; for (let i = 0; i < LINES; i++) if (noteAt(i) && owner[i - 1] !== owner[i]) out.push(i); return out; };
  function focusOn(line) {
    line = Math.max(0, Math.min(LINES - 1, line));
    const nid = highlight(line);
    announce(nid && nid !== DRAFT ? notes.get(nid)?.text || '' : `Empty line ${line + 1}`);
  }
  function writeNew() {
    const line = owner.indexOf(null);
    if (line < 0) { onStatus('This page is full. Erase a note to make room.'); return; }
    ui.closeMenu(false); startDraft(line);
  }
  const onKey = (e) => {
    const k = e.key, mod = e.ctrlKey || e.metaKey || e.altKey, id = focusLine >= 0 ? noteAt(focusLine) : null;
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      e.preventDefault();
      let line = focusLine < 0 ? (k === 'ArrowDown' ? -1 : LINES) : focusLine;
      if (id) { const en = entries.get(id); line = k === 'ArrowDown' ? en.start + en.lines.length : en.start - 1; }
      else line += k === 'ArrowDown' ? 1 : -1;
      focusOn(line);
    } else if (k === 'ArrowRight' || k === 'ArrowLeft') {                // jump note to note, skipping empty lines
      e.preventDefault();
      const starts = noteStarts(); if (!starts.length) { announce('No notes yet. Press N to write one.'); return; }
      const cur = id ? entries.get(id).start : focusLine;
      const next = k === 'ArrowRight' ? starts.find((l) => l > cur) : [...starts].reverse().find((l) => l < cur);
      focusOn(next ?? (k === 'ArrowRight' ? starts[0] : starts[starts.length - 1]));
    } else if (k === 'Home' || k === 'End') {
      e.preventDefault(); focusOn(k === 'Home' ? 0 : LINES - 1);
    } else if ((k === 'Enter' || k === ' ') && !mod) {
      e.preventDefault();
      if (focusLine < 0) { focusOn(0); return; }
      const en = id && entries.get(id);
      activate(focusLine, screenOfLine(en ? en.start + en.lines.length - 1 : focusLine));
    } else if ((k === 'Delete' || k === 'Backspace') && id) {
      e.preventDefault(); notes.remove(id);
    } else if (k === 'Escape') { skip(); ui.closeMenu(); }
    else if (mod) return;
    else if (k === 'n' || k === 'N') { e.preventDefault(); writeNew(); }
    else if ((k === 'e' || k === 'E') && id) { e.preventDefault(); ui.closeMenu(false); continueNote(id); }
    else if ((k === 'd' || k === 'D' || k === 'x' || k === 'X') && id) { e.preventDefault(); notes.update(id, { done: !notes.get(id).done }); }
    else if (k === '?' || k === '/') { e.preventDefault(); ui.toggleKeys(); }
  };
  // Keys work from anywhere on the page, not only once the notebook has focus:
  // anything typed into a field, or pressed on a menu, stays there.
  const PAGE_KEYS = /^(Arrow(Up|Down|Left|Right)|Home|End|Enter| |Delete|Backspace|[nNeEdDxX?/])$/;
  const onDocKey = (e) => {
    if (e.defaultPrevented || e.target === canvas || !PAGE_KEYS.test(e.key)) return;
    const t = e.target, tag = t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable || t.closest?.('.sp-menu')) return;
    if (tag === 'BUTTON' || tag === 'A') { if (/^(Enter| )$/.test(e.key)) return; }
    if (stage.closest('[hidden]')) return;
    canvas.focus({ preventScroll: true });
    onKey(e);
  };
  document.addEventListener('keydown', onDocKey);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('mousedown', (e) => e.preventDefault());   // clicking the page never takes focus from where you type
  canvas.addEventListener('keydown', onKey);
  canvas.addEventListener('pointerleave', () => { if (!ui.menuOpen() && !draft) highlight(-1); });

  // ---------- overlay UI (actions menu, hint, skip) ----------
  const live = Object.assign(document.createElement('p'), { className: 'sr' }); live.setAttribute('aria-live', 'polite'); stage.append(live);
  function announce(t) { live.textContent = t; }
  const ui = deskUI(stage, notes, { phone, skip, newNote: writeNew, more: continueNote, before: () => { if (draft) commitDraft(false); }, onClose: () => { highlight(-1); canvas.focus({ preventScroll: true }); } });

  // ---------- render loop ----------
  const q = new THREE.Quaternion(), axisX = new THREE.Vector3(1, 0, 0);
  let raf = 0, last = performance.now();
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    for (const a of [...anims]) if (a.fn(dt)) { anims.delete(a); a.resolve(); }
    const hovering = !!draft && !busy();
    if (!anims.size && !dirty && !hovering) return;
    dirty = false;
    // The notebook never moves; the pencil follows the point touching the paper and flips to use its eraser.
    toWorld(tip.x, tip.y, tip.h + (hovering ? Math.sin(now / 260) * 0.0012 : 0), rig.position);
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
      if (draft) commitDraft(false);
      skip(); cancelAnimationFrame(raf); raf = 0; ro.disconnect(); offNotes(); ui.dispose();
      document.removeEventListener('visibilitychange', onVis); document.removeEventListener('keydown', onDocKey);
      scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); [].concat(o.material).forEach((m) => { if (m !== inkMat) m.dispose(); }); } });
      paperTex.dispose(); renderer.dispose(); stage.remove();
    },
  };
}

// ---------- overlay controls for the desk ----------
const KEYS = {
  page: [['↑ ↓', 'Move line by line'], ['← →', 'Jump between notes'], ['Home End', 'Top or bottom of the page'], ['Enter', 'Write here, or open a note'], ['N', 'New note'], ['E', 'Edit the note'], ['D', 'Mark done or not done'], ['Delete', 'Erase the note'], ['Esc', 'Skip the animation'], ['V', 'Switch to the plain view']],
  writing: [['Enter', 'New line in this note'], ['Ctrl Enter', 'Finish and start the next note'], ['← →', 'Move the pencil'], ['Esc', 'Finish writing']],
  menu: [['← →', 'Choose an action'], ['Enter', 'Do it'], ['Delete', 'Erase the note'], ['Esc', 'Close']],
};
const kbd = (k) => k.split(' ').map((x) => `<kbd>${x}</kbd>`).join('');
const keyList = (rows) => `<dl>${rows.map(([k, t]) => `<div><dt>${kbd(k)}</dt><dd>${t}</dd></div>`).join('')}</dl>`;

function deskUI(stage, notes, { phone, skip, more, before, onClose, newNote }) {
  const wrap = document.createElement('div');
  wrap.className = 'sp-overlay';
  wrap.innerHTML = `
    <div class="sp-menu" role="menu" hidden>
      <button type="button" role="menuitem" data-act="more">Continue</button>
      <button type="button" role="menuitem" data-act="done"></button>
      <button type="button" role="menuitem" data-act="erase">Erase</button>
    </div>
    <button type="button" class="sp-skip" hidden>Skip <span aria-hidden="true">»</span></button>
    <p class="sp-hint">${phone ? 'Tap a line to write' : 'Click an empty line to start a note, or a note to add to it.'}</p>
    ${phone ? '' : `<aside class="sp-keys" aria-label="Keyboard shortcuts" data-state="page">
      <button type="button" class="sp-keys-toggle" aria-expanded="true"><span class="sp-keys-h">Keyboard</span><kbd>?</kbd></button>
      <div class="sp-keys-body">
        <p class="sp-keys-mouse">Click an empty line to write, or a note to add to it.</p>
        <section data-for="page"><p class="sp-keys-sub">On the page</p>${keyList(KEYS.page)}</section>
        <section data-for="writing"><p class="sp-keys-sub">While writing</p>${keyList(KEYS.writing)}</section>
        <section data-for="menu"><p class="sp-keys-sub">Note actions</p>${keyList(KEYS.menu)}</section>
        <button type="button" class="sp-keys-new">Start a new note <kbd>N</kbd></button>
      </div>
    </aside>`}`;
  stage.append(wrap);
  const keys = wrap.querySelector('.sp-keys');
  const setKeysOpen = (open) => { if (!keys) return; keys.classList.toggle('closed', !open); keys.querySelector('.sp-keys-toggle').setAttribute('aria-expanded', String(open)); };
  const setState = (st) => { if (keys) keys.dataset.state = st; };
  // Open where there is room beside the notebook; a button otherwise.
  if (keys) {
    setKeysOpen(stage.clientWidth >= 1100);
    keys.querySelector('.sp-keys-toggle').addEventListener('click', () => setKeysOpen(keys.classList.contains('closed')));
    keys.querySelector('.sp-keys-new').addEventListener('click', () => newNote());
  }
  const menu = wrap.querySelector('.sp-menu'), skipBtn = wrap.querySelector('.sp-skip'), hint = wrap.querySelector('.sp-hint');
  if (keys) hint.hidden = true;                // on a computer the keys panel carries the instructions
  const idle = hint.textContent, writingHint = phone ? 'Tap off the page when done' : 'Enter for a new line · Esc when you’re done';
  let menuFor = null;
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !menuFor) return;
    const id = menuFor, act = b.dataset.act;
    closeMenu(act !== 'more');
    if (act === 'more') { more(id); return; }
    before();
    if (act === 'done') notes.update(id, { done: !notes.get(id).done });
    else if (act === 'erase') notes.remove(id);
  });
  menu.addEventListener('keydown', (e) => {
    const items = [...menu.querySelectorAll('button')], i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); closeMenu(); }
    else if (e.key === 'Delete') { e.preventDefault(); const id = menuFor; closeMenu(); before(); notes.remove(id); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); items[(i + items.length - 1) % items.length].focus(); }
  });
  const outside = (e) => { if (menuFor && !menu.contains(e.target) && e.target.tagName !== 'CANVAS') closeMenu(); };
  document.addEventListener('pointerdown', outside);
  function openMenu(id, at, keyboard = false) {
    menuFor = id;
    menu.querySelector('[data-act="done"]').textContent = notes.get(id)?.done ? 'Not done' : 'Done';
    menu.querySelector('[data-act="more"]').hidden = !keyboard;          // with a pointer you are already writing on it
    menu.hidden = false;
    const sw = stage.clientWidth, mw = menu.offsetWidth, mh = menu.offsetHeight;
    menu.style.left = `${Math.max(8, Math.min(sw - mw - 8, at.x - mw / 2))}px`;
    menu.style.top = `${Math.max(8, at.y - mh - 14)}px`;
    if (keyboard) menu.querySelector('button').focus();
    setState('menu');
  }
  let writing = false;
  function closeMenu(restore = true) { if (!menuFor) return; menuFor = null; menu.hidden = true; setState(writing ? 'writing' : 'page'); if (restore) onClose(); }
  skipBtn.addEventListener('click', skip);
  return {
    openMenu, closeMenu, menuOpen: () => !!menuFor,
    busy: (b) => { skipBtn.hidden = !b; },
    drafting: (on) => { writing = on; hint.textContent = on ? writingHint : idle; hint.classList.toggle('on', on); if (!menuFor) setState(on ? 'writing' : 'page'); },
    toggleKeys: () => { if (keys) setKeysOpen(keys.classList.contains('closed')); },
    dispose() { document.removeEventListener('pointerdown', outside); wrap.remove(); },
  };
}
