// Petri data for the portfolio: everything comes from this site's Worker
// (/api/republic, see worker/republic.js), which reads my home server's
// read-only API through Cloudflare Tunnel and caches it at the edge.
export const API = '/api/republic';
export const STALE_MS = 30 * 60e3;

export async function getJSON(path) {
  const r = await fetch(`${API}${path}`);
  if (!r.ok) throw new Error(r.status === 404 ? 'Not published right now.' : r.status === 503 ? 'My home server is offline right now, so Petri can’t be watched. It will be back when the server is.' : `The republic isn't answering (${r.status}).`);
  return r.json();
}

export const ago = (ms) => {
  const m = Math.round(ms / 60e3);
  return m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};
// 12-hour clock: 12:00 AM is midnight, 12:00 PM noon
export const clockText = (min) => { const h = Math.floor(min / 60) % 24; return `${h % 12 || 12}:${String(min % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };

// A copy older than half an hour (a long-lived cache) is shown as the last
// moment seen, with the clock stopped rather than guessed.
export function freshen(live) {
  const s = structuredClone(live.summary);
  const old = Date.now() - live.at;
  if (old > STALE_MS) s.clock = { ...s.clock, speed: 'pause', label: `last seen ${ago(old)}` };
  else s.clock = { ...s.clock, label: s.clock.speed === '1' ? 'real time' : s.clock.speed === 'pause' || s.clock.waiting ? 'paused' : 'fast-forward' };
  return s;
}

// The `get` live.js expects, answered from one world's snapshots.
export function source(world) {
  let livePromise = null, liveAt = 0, people = null, peopleAt = 0;
  const live = () => {
    if (!livePromise || Date.now() - liveAt > 1500) { livePromise = getJSON(`/${world}/live`); liveAt = Date.now(); }
    return livePromise;
  };
  return async function get(u) {
    const path = u.replace(/^\/api\/republic/, '');
    if (path === '/summary') return freshen(await live());
    if (path === '/citizens') return { citizens: (await live()).citizens };
    if (path.startsWith('/museum')) {
      const idx = await getJSON(`/${world}/index`);
      return { items: idx.art.filter((a) => a.hall === 'national').slice(0, 6) };
    }
    const m = path.match(/^\/citizens\/(c\d+)$/);
    if (m) {
      const l = await live();
      if (!people || Date.now() - peopleAt > 5 * 60e3) { people = (await getJSON(`/${world}/people`).catch(() => ({ people: {} }))).people; peopleAt = Date.now(); }
      const row = l.citizens.find((c) => c.id === m[1]);
      if (!row) return { dead: true, name: 'This citizen', died: l.summary.day, cause: 'is no longer here' };
      const p = people[m[1]] || {};
      return {
        ...row, regionName: l.summary.regions.find((r) => r.id === row.region)?.name || '',
        mind: { listening: p.listening ? { name: p.listening } : null },
        relations: (p.friends || []).map((name) => ({ name, alive: true, trust: 1 })),
        memories: p.memory ? [p.memory] : [],
      };
    }
    throw new Error('Not available here.');
  };
}
