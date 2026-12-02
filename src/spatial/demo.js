// Spatial UI demo page: one notes core, two views (spatial desk, plain list), switchable.
import { createNotes } from './notes.js';
import { mountPlain } from './plain.js';

const app = document.querySelector('.sp-app');
const deskEl = app.querySelector('.sp-desk');
const plainEl = app.querySelector('.sp-plain');
const status = app.querySelector('.sp-note');
const buttons = [...app.querySelectorAll('.sp-modes button')];
const notes = createNotes();

const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } } };
const hasWebGL = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } })();
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = matchMedia('(max-width: 700px), (pointer: coarse)').matches;

const show = (t) => { status.textContent = t; status.hidden = !t; };
if (!hasWebGL) {
  const b = buttons.find((x) => x.dataset.mode === '3d');
  b.disabled = true; b.title = 'Spatial needs WebGL, which this browser has turned off';
}

let current = null, dispose = null, token = 0;
async function setMode(mode) {
  if (mode === '3d' && !hasWebGL) mode = 'plain';
  if (mode === current) return;
  const my = ++token;
  dispose?.(); dispose = null; current = mode; show('');
  store.set('spatial-ui:mode', mode);
  buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  deskEl.hidden = mode !== '3d'; plainEl.hidden = mode !== 'plain';
  app.dataset.mode = mode;
  if (mode === 'plain') { dispose = mountPlain(plainEl, notes); return; }
  deskEl.classList.add('loading');
  try {
    const { mountDesk } = await import('./desk.js');
    if (my !== token) return;
    const desk = mountDesk(deskEl, notes, { onStatus: show, phone });
    dispose = () => desk.dispose();
  } catch (err) {
    console.error(err);
    if (my === token) { show('The spatial view couldn’t start here, so this is the plain view.'); current = null; setMode('plain'); }
  } finally { deskEl.classList.remove('loading'); }
}
buttons.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
// V switches between the two views, unless you're typing.
addEventListener('keydown', (e) => {
  if ((e.key !== 'v' && e.key !== 'V') || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target; if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable) return;
  e.preventDefault(); setMode(current === '3d' ? 'plain' : '3d');
});

const saved = store.get('spatial-ui:mode');
setMode(saved || (hasWebGL && !reduced ? '3d' : 'plain')).then(() => {
  if (!hasWebGL) show('This browser has WebGL turned off, so the spatial view isn’t available. The plain view has every feature.');
  // First visit: write two notes and tick one, so the idea is visible straight away.
  if (!store.get('spatial-ui:seeded') && notes.list().length === 0) {
    store.set('spatial-ui:seeded', '1');
    setTimeout(() => {
      const a = notes.add('Buy milk and bread');
      notes.add('Call the bank about the card');
      if (a) notes.update(a.id, { done: true });
    }, 400);
  }
});
addEventListener('pagehide', () => dispose?.());
