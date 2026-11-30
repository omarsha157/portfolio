// Republic: the owner's simulated countries, read-only, for the project page.
//
// Reads the home server's public API (REPUBLIC_ORIGIN, through Cloudflare
// Tunnel) and caches each answer at the edge, so the server is asked at most
// once per cache window per data center however many people visit. No
// storage: if the server is off, visitors get the cached copy until it
// expires, then a plain "offline" error.
//
//   GET /api/republic/worlds                  the published worlds
//   GET /api/republic/<w>/live                state + the 120 citizens (15 s)
//   GET /api/republic/<w>/people              citizens' cards (5 min)
//   GET /api/republic/<w>/index               papers, pictures, books so far (1 min)
//   GET /api/republic/<w>/papers/<day>        one night's paper (1 h)
//   GET /api/republic/<w>/art/<id>.svg        one picture (1 day)
//   GET /api/republic/<w>/books/<id>          one book (1 h)
//   GET /api/republic/<w>/history             a row a day (5 min)
//   GET /api/republic/<w>/experiment          an experiment world's rules, rounds, changes (1 min)
//   GET /api/republic/camp                    the Camp, published worlds' minds only (1 min)
//   GET /api/republic/fame                    the best held-out scores (5 min)
//
// If the secret REPUBLIC_ORIGIN_KEY is set, it is sent as x-republic-key
// (the API's optional lock).
const PATHS = /^(worlds|camp|fame|(main|w\d{1,4})\/(live|people|index|history|experiment|papers\/\d{1,7}|books\/b\d{1,9}|art\/a\d{1,9}\.svg))$/;
const TTL = { worlds: 30, camp: 60, fame: 300, live: 15, people: 300, index: 60, history: 300, experiment: 60, papers: 3600, books: 3600, art: 86400 };
const SVG_CSP = "default-src 'none'; style-src 'unsafe-inline'";

const json = (body, status, ttl = 0) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': ttl ? `public, max-age=${ttl}` : 'no-store', 'x-content-type-options': 'nosniff' },
});

export async function republic(request, env, ctx) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'Read only.' }, 405);
  if (!env.REPUBLIC_ORIGIN) return json({ error: 'Republic is not set up here.' }, 503);
  const url = new URL(request.url), path = url.pathname.replace(/^\/api\/republic\//, '');
  const m = path.match(PATHS);
  if (!m) return json({ error: 'Not found.' }, 404, 60);

  // the cache key ignores any query string, so nobody can bypass the cache
  const key = new Request(`${url.origin}/api/republic/${path}`, { method: 'GET' });
  const cache = caches.default, hit = await cache.match(key);
  if (hit) return hit;

  const top = ['worlds', 'camp', 'fame'].includes(m[1]);
  const kind = top ? m[1] : m[3].split('/')[0].replace(/\..*$/, '');
  const ttl = TTL[kind] ?? 60;
  const origin = env.REPUBLIC_ORIGIN.replace(/\/+$/, '');
  let r;
  try {
    r = await fetch(`${origin}/${top ? m[1] : `w/${m[2]}/${m[3]}`}`, {
      headers: env.REPUBLIC_ORIGIN_KEY ? { 'x-republic-key': env.REPUBLIC_ORIGIN_KEY } : {},
      signal: AbortSignal.timeout(10e3),
    });
  } catch { return json({ error: 'offline' }, 503, 10); }
  if (r.status === 404) return json({ error: 'Not found.' }, 404, 30);
  if (!r.ok) return json({ error: 'offline' }, 503, 10);

  const svg = path.endsWith('.svg');
  const headers = { 'content-type': svg ? 'image/svg+xml' : 'application/json', 'cache-control': `public, max-age=${ttl}`, 'x-content-type-options': 'nosniff' };
  if (svg) headers['content-security-policy'] = SVG_CSP;
  const res = new Response(r.body, { headers });
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}
