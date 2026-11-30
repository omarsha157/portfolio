// /work/republic/live/: the country as a live 3D city, one world at a time.
// Watch-only: tap a citizen to see what they're doing and thinking.
import { mount } from './live.js';
import { getJSON, source } from './data.js';

const host = document.querySelector('.rpl'), bar = document.querySelector('.rv-worlds');
let live = null;

function say(text) { host.innerHTML = `<div class="rpl-msg">${text}</div>`; }

function show(id, worlds) {
  try { live?.dispose(); } catch {}
  live = null;
  for (const b of bar.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.w === id));
  history.replaceState(null, '', `?w=${encodeURIComponent(id)}`);
  const w = worlds.find((x) => x.id === id);
  document.title = `${w.country} (${w.eraName}) — Republic`;
  try { live = mount(host, { get: source(id), openCitizen: null }); window.__rpl = live._at; }
  catch { say('This view needs WebGL, which this browser has turned off.'); }
}

(async () => {
  let worlds;
  try { worlds = (await getJSON('/worlds')).worlds; } catch (e) { say(e.message); return; }
  if (!worlds.length) { say('No world is published right now.'); return; }
  bar.innerHTML = worlds.map((w) => `<button type="button" data-w="${w.id}" aria-pressed="false">${w.country}<small>${w.eraName}</small></button>`).join('');
  bar.addEventListener('click', (e) => { const b = e.target.closest('button[data-w]'); if (b && b.getAttribute('aria-pressed') !== 'true') show(b.dataset.w, worlds); });
  const want = new URLSearchParams(location.search).get('w');
  show(worlds.some((w) => w.id === want) ? want : worlds[0].id, worlds);
})();
