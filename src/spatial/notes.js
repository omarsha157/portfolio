// Notes core: the app's features and data, with no interface at all.
// Views (plain list, 3D desk) call these functions and listen for changes;
// the core never knows which view is showing.
const KEY = 'spatial-ui:notes';

function load() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v : []; } catch { return []; }
}

export function createNotes() {
  let notes = load();
  const listeners = new Set();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(notes)); } catch { /* private mode: keep in memory */ } };
  const emit = (e) => { for (const fn of listeners) fn(e); };
  const id = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  return {
    list: () => notes.map((n) => ({ ...n })),
    get: (nid) => { const n = notes.find((x) => x.id === nid); return n && { ...n }; },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    add(text) {
      text = String(text).trim();
      if (!text) return null;
      const note = { id: id(), text, done: false, created: Date.now() };
      notes.push(note); save(); emit({ type: 'add', note: { ...note } });
      return { ...note };
    },
    update(nid, patch) {
      const i = notes.findIndex((x) => x.id === nid);
      if (i < 0) return null;
      const prev = { ...notes[i] };
      const next = { ...prev };
      if ('text' in patch) { const t = String(patch.text).trim(); if (!t) return null; next.text = t; }
      if ('done' in patch) next.done = !!patch.done;
      if (next.text === prev.text && next.done === prev.done) return prev;
      notes[i] = next; save(); emit({ type: 'update', note: { ...next }, prev });
      return { ...next };
    },
    remove(nid) {
      const i = notes.findIndex((x) => x.id === nid);
      if (i < 0) return;
      const [prev] = notes.splice(i, 1); save(); emit({ type: 'remove', prev });
    },
  };
}
