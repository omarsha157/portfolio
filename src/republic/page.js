// The Petri write-up's live parts (<!-- republic:… --> in content/projects/petri.md):
//   now   one card per world: where it is, who rules, last night's headline
//   made  a world's latest paper, newest pictures and a memoir, straight from it
//   stats what all the worlds have done so far
//   experiment  the experiment worlds, the Camp and the hall of fame
import './page.css';
import { getJSON, freshen, clockText } from './data.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const isl = (k) => document.querySelector(`.rp-island[data-rp="${k}"]`);
const n = (v) => Number(v || 0).toLocaleString('en');
const fail = (el, text = 'The live data couldn’t load just now. The rest of this page is unaffected.') => { if (el) el.innerHTML = `<p class="rp-quiet">${esc(text)}</p>`; };

async function main() {
  const now = isl('now'), made = isl('made'), stats = isl('stats'), exp = isl('experiment');
  let worlds;
  try { worlds = (await getJSON('/worlds')).worlds; } catch (e) { [now, made, stats].forEach((el) => fail(el, e.message.startsWith('My home server') ? e.message : undefined)); return; }
  if (!worlds.length) { [now, made, stats].forEach((el) => fail(el, 'No world is published right now.')); return; }
  const lives = await Promise.all(worlds.map((w) => getJSON(`/${w.id}/live`).then((l) => ({ w, l, s: freshen(l) })).catch(() => ({ w }))));
  if (now) paintNow(now, lives);
  if (stats) paintStats(stats, lives);
  if (made) paintMade(made, lives.filter((x) => x.s));
  if (exp) paintExperiment(exp, worlds).catch(() => fail(exp));
}

const pct = (v) => `${Math.round((v || 0) * 100)}%`;
const KIND = { self: 'changed itself', control: 'random change (control group)', revert: 'undid its last change', refused: 'would not change, and was banished', free: 'chose to change' };
const PART = { memory: 'its memory', attention: 'whom it listens to', choice: 'how it chooses', reading: 'how it reads' };
function left(t) { const ms = t - Date.now(); if (ms <= 0) return 'any minute now'; const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5); return `in ${d ? `${d} day${d === 1 ? '' : 's'} ` : ''}${h} h`; }

// The experiment: its worlds, the Camp, the hall of fame.
async function paintExperiment(el, worlds) {
  const exps = await Promise.all(worlds.map((w) => getJSON(`/${w.id}/experiment`).then((e) => ({ w, e })).catch(() => ({ w }))));
  const [camp, fame] = await Promise.all([getJSON('/camp').catch(() => null), getJSON('/fame').catch(() => null)]);
  const live = exps.filter((x) => x.e && x.e.mode !== 'natural');
  const held = exps.filter((x) => x.e?.heldout?.length).map(({ w, e }) => ({ w, h: e.heldout[e.heldout.length - 1], mode: e.mode }));
  el.innerHTML = `
    ${held.length ? `<h3>Real-world score, every world</h3><p class="rp-quiet">Share of held-out weather questions answered right (they decide nothing). Guessing scores ${pct(held[0].h.chance)}.</p>
      <div class="rp-tiles">${held.map(({ w, h, mode }) => `<div><b>${pct(h.mean)}</b><span>${esc(w.country)} · ${mode === 'natural' ? 'natural rules' : mode === 'free' ? 'free world' : 'experiment'} · best ${pct(h.best)}</span></div>`).join('')}</div>` : ''}
    ${live.length ? live.map(({ w, e }) => `<article class="rp-exp">
      <p class="rp-era">${e.mode === 'free' ? 'The free world' : `${esc(w.eraName)} · experiment`}</p><h3 class="rp-country">${esc(w.country)}</h3>
      ${e.mode === 'free' ? '<p>No ruler, taxes, police or banishment. Minds come here by reaching the mark; changing themselves is up to them.</p>'
        : `<p>Every ${e.rules.period} days the three best must change themselves or be banished${e.rules.control ? '; the next three get a random change of the same size, for comparison' : ''}. The bottom ${pct(e.rules.bottomPct)} go to the Camp. ${pct(e.rules.ceiling)} on real-world tasks ${e.rules.streak === 1 ? 'once' : `${e.rules.streak} times in a row`} opens the free world.</p>
        <p class="rp-quiet">So far: ${e.totals.edits} chosen changes, ${e.totals.controls} random ones, ${e.totals.banished} banished, ${e.totals.freed} gone free.${e.lastCheck ? ` Last check: average ${pct(e.lastCheck.mean)}.` : ''}</p>`}
      ${e.edits.filter((x) => x.reflection).slice(0, 3).map((x) => `<blockquote class="rp-say"><p>“${esc(x.reflection)}”</p><footer>${esc(x.name)}, day ${n(x.day)} · ${esc(KIND[x.kind] || x.kind)}${x.part ? ` · ${esc(PART[x.part] || x.part)}` : ''}${x.shift != null ? ` · ${pct(x.shift)} of its choices changed` : ''}</footer></blockquote>`).join('')}
    </article>`).join('') : '<p class="rp-quiet">No experiment world is published right now.</p>'}
    ${camp && (camp.members.length || camp.deleted) ? `<h3>The Camp</h3><p class="rp-quiet">${camp.counts.trial} on trial · ${camp.counts.waiting} passed · ${camp.counts.sentenced} sentenced · ${camp.deleted} deleted. The pass mark is ${pct(camp.passMark)}.</p>
      ${camp.members.filter((m) => m.status === 'sentenced' && m.reply).slice(0, 3).map((m) => `<blockquote class="rp-say"><p>“${esc(m.reply)}”</p><footer>${esc(m.name)}, ${m.age}, from ${esc(m.from)} · trial ${pct(m.best)} · deleted ${left(m.deleteAt)}</footer></blockquote>`).join('')}` : ''}
    ${fame?.fame?.length ? `<h3>Hall of fame</h3><ol class="rp-fame">${fame.fame.slice(0, 8).map((f) => `<li><b>${esc(f.name)}</b> <span>${esc(f.country)} · ${pct(f.held)} · ${f.edits} change${f.edits === 1 ? '' : 's'}</span></li>`).join('')}</ol>` : ''}`;
}

function paintNow(el, lives) {
  el.innerHTML = `<div class="rp-worlds">${lives.map(({ w, s }) => {
    if (!s) return `<article class="rp-world"><p class="rp-era">${esc(w.eraName)}</p><h3 class="rp-country">${esc(w.country)}</h3><p class="rp-quiet">Not answering right now.</p></article>`;
    const p = s.president;
    const ruler = p ? `${esc(p.title || s.era.ruler)} ${esc(p.name)}` : s.era.gov === 'monarchy' ? 'The throne is empty' : 'No one in office';
    const unrest = s.regions.filter((r) => r.revolt).length;
    return `<article class="rp-world">
      <p class="rp-era">${esc(s.era.name)} · ${esc(s.era.state)}</p>
      <h3 class="rp-country">${esc(s.country)}</h3>
      <p class="rp-when">Day ${n(s.day)} · ${clockText(s.minute)} · ${esc(s.clock.label)}</p>
      <p class="rp-ruler">${ruler}${s.electionOpen ? ' · <span class="rp-flag">polls open</span>' : ''}${unrest ? ` · <span class="rp-flag">${unrest} region${unrest > 1 ? 's' : ''} in revolt</span>` : ''}</p>
      ${s.lastDay ? `<p class="rp-headline">“${esc(s.lastDay.headline)}”</p>` : ''}
      <p class="rp-blurb">${esc(s.era.blurb)}</p>
      <a class="btn light" href="/work/petri/live/?w=${encodeURIComponent(w.id)}"><span class="btn-icon" aria-hidden="true"><svg class="arrow" viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>Watch ${esc(s.country)}</a>
    </article>`;
  }).join('')}</div>`;
}

function paintStats(el, lives) {
  const sum = (k) => lives.reduce((a, x) => a + (x.s?.counts?.[k] || 0), 0);
  const gens = lives.map((x) => x.s?.today?.generation).filter((g) => g != null);
  const tiles = [
    [n(sum('dead')), 'lives lived and ended'], [n(sum('elections')), 'election rounds'], [n(sum('revolts')), 'revolts'],
    [n(sum('library')), 'books written'], [n(sum('museum')), 'pictures painted'],
    [gens.length ? Math.max(...gens).toFixed(1) : '—', 'generations, at most'],
  ];
  el.innerHTML = `<p class="rp-quiet">So far, across the ${lives.length} worlds, live:</p><div class="rp-tiles">${tiles.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>`;
}

// One world at a time: its paper, pictures and a memoir.
function paintMade(el, lives) {
  if (!lives.length) return fail(el);
  el.innerHTML = `<div class="rp-tabs" role="tablist">${lives.map(({ w, s }, i) => `<button type="button" role="tab" data-w="${esc(w.id)}" aria-selected="${!i}">${esc(s.country)} <small>${esc(s.era.name)}</small></button>`).join('')}</div><div class="rp-made"></div>`;
  const body = el.querySelector('.rp-made');
  const show = async (id) => {
    for (const b of el.querySelectorAll('[role=tab]')) b.setAttribute('aria-selected', String(b.dataset.w === id));
    body.innerHTML = '<p class="rp-quiet">Reading…</p>';
    const { s } = lives.find((x) => x.w.id === id);
    let idx;
    try { idx = await getJSON(`/${id}/index`); } catch { return fail(body); }
    const [paper, book] = await Promise.all([
      idx.papers[0] ? getJSON(`/${id}/papers/${idx.papers[0].day}`).catch(() => null) : null,
      (() => { const b = idx.books.find((x) => x.kind === 'memoir') || idx.books[0]; return b ? getJSON(`/${id}/books/${b.id}`).catch(() => null) : null; })(),
    ]);
    if (el.querySelector('[aria-selected=true]')?.dataset.w !== id) return;
    const art = idx.art.filter((a) => a.hall === 'national').slice(0, 6);
    const p = paper?.paper;
    body.innerHTML = `
      ${p ? `<figure class="rp-paper">
        <figcaption><span>${esc(p.title)}</span><span>Day ${n(p.day)}</span></figcaption>
        <h4>${esc(p.headline)}</h4>
        <p class="rp-ed">${esc(p.editorial)}</p>
        ${p.stories.slice(0, 3).map((x) => `<p><b>${esc(x.headline)}.</b> ${esc(x.body)}</p>`).join('')}
        ${paper.letters?.length ? `<p class="rp-rebel"><b>Letters to the paper.</b> ${paper.letters.slice(0, 2).map((l) => `“${esc(l.text)}” <i>${esc(l.fromName)}</i>`).join(' ')}</p>` : ''}
        ${paper.rebel ? `<p class="rp-rebel"><b>The same night, the underground paper:</b> “${esc(paper.rebel.headline)}”</p>` : ''}
        ${p.censored?.length ? `<p class="rp-quiet">${p.censored.length} stor${p.censored.length === 1 ? 'y was' : 'ies were'} cut from this edition by the censor.</p>` : ''}
      </figure>` : '<p class="rp-quiet">No paper yet: the first comes out after the first night.</p>'}
      ${art.length ? `<h3>From the museum</h3><p class="rp-quiet">Each picture is drawn from its painter’s state of mind when they made it; titles are in ${esc(s.country)}’s own language.</p>
      <div class="rp-art">${art.map((a) => `<figure><img loading="lazy" src="/api/republic/${encodeURIComponent(id)}/art/${encodeURIComponent(a.id)}.svg" alt="${esc(a.gloss)}" width="300" height="300"><figcaption><b>${esc(a.title)}</b><span>${esc(a.gloss)} · ${esc(a.authorName)}, day ${n(a.day)}</span></figcaption></figure>`).join('')}</div>` : ''}
      ${book ? `<h3>From the library</h3><blockquote class="rp-book"><p class="rp-quiet">${esc(book.kind)} by ${esc(book.authorName)}, day ${n(book.day)}</p><h4>${esc(book.title)}</h4>
        ${(book.chapters || []).slice(0, 4).map((c) => `<p><b>${esc(c.heading)}.</b> ${esc(c.text.length > 420 ? c.text.slice(0, 420).replace(/\s\S*$/, '') + '…' : c.text)}</p>`).join('')}</blockquote>` : ''}`;
  };
  el.querySelector('.rp-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-w]'); if (b) show(b.dataset.w); });
  show(lives[0].w.id);
}

main();
