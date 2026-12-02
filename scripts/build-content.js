// Turns content/ into static HTML pages under site/ (Vite's root).
// Every word on the site comes from content/; this file only arranges it.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import matter from 'gray-matter';
import { marked } from 'marked';
import { dotArt } from './dot-art.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const C = (...p) => path.join(ROOT, 'content', ...p);
const OUT = path.join(ROOT, 'site');

const site = JSON.parse(fs.readFileSync(C('site.json'), 'utf8'));
const read = (file) => matter(fs.readFileSync(file, 'utf8'));

// Placeholders: {{TODO: what is needed}}. Shown as a quiet dashed marker, counted at build.
const TODO_RE = /\{\{TODO:\s*([^}]*)\}\}/g;
const todos = [];
const drafts = [];
const isTodo = (s) => typeof s === 'string' && /\{\{TODO:/.test(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const SHOW_TODOS = process.env.SHOW_TODOS === '1';
const todo = (html) => html.replace(TODO_RE, (_, t) => {
  t = t.trim();
  if (t === 'in progress') return '<span class="pending">In progress</span>';
  todos.push(t);
  return SHOW_TODOS ? `<span class="ph" title="Placeholder">${t}</span>` : '';
});
// Public build: drop lines that are only a placeholder (or a label left dangling by one),
// and remove inline placeholders, so visitors never see notes-to-self.
const OPEN_TODO = /\{\{TODO:(?!\s*in progress\s*\}\})[^}]*\}\}/;
function scrub(src) {
  if (SHOW_TODOS) return src;
  return src.split('\n').flatMap((line) => {
    if (!OPEN_TODO.test(line)) return [line];
    for (const m of line.match(new RegExp(OPEN_TODO, 'g'))) todos.push(m.replace(TODO_RE, '$1').trim());
    const out = line.replace(new RegExp('\\s*' + OPEN_TODO.source, 'g'), '')
      .replace(/\|\s*,\s*(\w)/g, (_, c) => `| ${c.toUpperCase()}`);
    const text = out.replace(/^\s*(?:[-*]|\d+\.)\s*/, '').replace(/\*\*[^*]*\*\*\s*—\s*$/, '').trim();
    return text ? [out] : [];
  }).join('\n');
}
const t = (s) => todo(esc(s));
const md = (s) => todo(marked.parse(scrub(s)));
const inline = (s) => todo(marked.parseInline(esc(s)));   // *word* = emphasised (ink), rest grey
const plain = (s) => String(s).replace(TODO_RE, '').replace(/\*/g, '').trim();
const arrow = '<svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const btn = (href, label, cls = '') => `<a class="btn ${cls}" href="${href}"><span class="btn-icon" aria-hidden="true">${arrow}</span>${esc(label)}</a>`;

const name = plain(site.name);
const wordmark = name || 'Your Name';
const initials = (name || 'Y N').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

const ORIGIN = `https://${site.domain}`;
function layout({ route, title, description, body, depth = route.split('/').filter(Boolean).length, noindex = false, jsonld = null, app = null, script = null }) {
  const up = '../'.repeat(depth + 1); // site/<route>/index.html -> project root
  const nav = site.nav.filter((n) => !n.primary).map((n) => {
    const cur = n.href === route || (n.href !== '/' && route.startsWith(n.href));
    return `<a href="${n.href}"${cur ? ' aria-current="page"' : ''}>${esc(n.label)}</a>`;
  }).join('');
  const cta = site.nav.find((n) => n.primary);
  const fullTitle = title === 'Home' ? `${wordmark} — ${site.role}` : `${title} — ${wordmark}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1${app ? ', interactive-widget=resizes-content' : ''}">
${noindex ? '<meta name="robots" content="noindex">\n' : `<link rel="canonical" href="${ORIGIN}${route}">\n`}<meta name="theme-color" content="#eeece7">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(plain(description))}">
<meta name="author" content="${esc(wordmark)}">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta property="og:type" content="${route === '/' ? 'profile' : 'website'}">
<meta property="og:site_name" content="${esc(wordmark)}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(plain(description))}">
<meta property="og:url" content="${ORIGIN}${noindex ? '/' : route}">
<meta property="og:image" content="${ORIGIN}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(`${wordmark} — ${site.role}`)}">
<meta name="twitter:card" content="summary_large_image">${jsonld ? `\n<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>` : ''}
<script>${"document.documentElement.classList.add('js')"}</script>
<link rel="stylesheet" href="${up}src/style.css">
${app ? `<link rel="stylesheet" href="${up}${app.css}">
<script type="module" src="${up}${app.js}"></script>` : `<script type="module" src="${up}src/main.js"></script>${script ? `
<script type="module" src="${up}${script}"></script>` : ''}`}
</head>
<body${app ? ' class="app"' : ''}>${app ? `
${body}
</body>
</html>
` : `
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <div class="bar">
    <a class="brand" href="/" aria-label="${esc(wordmark)}, home"><span class="mono-tile" aria-hidden="true">${esc(initials)}</span><span class="brand-name">${esc(wordmark)}</span></a>
    <nav aria-label="Main">${nav}</nav>
    <a class="nav-cta" href="${cta.href}"${route.startsWith(cta.href) ? ' aria-current="page"' : ''}>${esc(cta.label)}</a>
  </div>
</header>
<main id="main" tabindex="-1">
${body}
</main>
${footer(route)}
</body>
</html>
`}`;
}

// Footer: the dot-matrix sign-off, then a panel of links styled like the top bar, at its width.
function footer(route) {
  const onContact = route.startsWith('/contact/');
  const ok = (l) => !isTodo(l.url);
  const col = (h, items, cls = '') => `<div class="foot-col${cls}"><p class="col-h">${esc(h)}</p><ul>${items.join('')}</ul></div>`;
  const li = (href, label, ext) => `<li><a href="${esc(href)}"${ext ? ' rel="me noopener"' : ''}>${esc(label)}</a></li>`;
  const pages = col('Pages', site.nav.map((n) => li(n.href, n.label)), ' wide-only'); // phones: the top nav has these
  const work = col('Projects', projects.map((p) => li(p.href, p.title)), ' wide-only');
  const elsewhere = col('Elsewhere', [
    ...(isTodo(site.email) ? [] : [li(`mailto:${site.email}`, 'Email')]),
    ...(site.resume ? [li(site.resume, 'Resume (PDF)')] : []),
    ...site.links.filter(ok).map((l) => li(l.url, l.label, true)),
  ]);
  return `<footer class="foot${onContact ? ' foot-plain' : ''}">
  ${onContact ? '' : `<div class="wrap">
    <p class="dot-xl"><a href="/contact/">Let’s talk.</a></p>
  </div>`}
  <div class="foot-shell">
    <div class="foot-bar">
      <div class="panel-top">
        <a class="brand" href="/"><span class="mono-tile" aria-hidden="true">${esc(initials)}</span><span>${esc(wordmark)}</span></a>
        <a class="to-top" href="#main">Back to top <span aria-hidden="true">↑</span></a>
      </div>
      <div class="panel-body">
        <nav class="foot-cols" aria-label="Footer">${pages}${work}${elsewhere}</nav>
        ${onContact ? '' : '<a class="pill" href="/contact/">Send me a message <span aria-hidden="true">→</span></a>'}
      </div>
      <div class="panel-bottom">
        <p>${t(site.footer)}</p>
        <p>${t(site.location)} · <span class="clock" data-tz="Asia/Kolkata">IST (UTC+5:30)</span></p>
      </div>
    </div>
  </div>
</footer>`;
}

const pages = [];
function write(route, page, file = path.join(OUT, route, 'index.html')) {
  if (!page.noindex) pages.push(route);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, layout({ route, ...page }));
}

fs.rmSync(OUT, { recursive: true, force: true });

// ---------- projects ----------
const projects = fs.readdirSync(C('projects')).filter((f) => f.endsWith('.md'))
  .map((f) => read(C('projects', f)))
  .sort((a, b) => a.data.order - b.data.order)
  .map((p) => ({ ...p.data, href: `/work/${p.data.slug}/`, body: p.content }));
for (const p of projects) if (p.draft) drafts.push(`work/${p.slug}`);
const ART = { 'self-managing': ['gear', 11], 'spatial-ui': ['cube', 5], petri: ['republic', 9] };
const art = (p) => dotArt(ART[p.slug]?.[0] || 'loop', { seed: ART[p.slug]?.[1] || 3, label: `Dot illustration for ${p.title}` });
const num = (i) => String(i + 1).padStart(2, '0');

const feature = (p, i) => `<section class="feature${i % 2 ? ' flip' : ''}" aria-labelledby="p-${p.slug}">
  <div class="feature-text reveal">
    <p class="kicker"><span class="dot-num">${num(i)}</span> ${esc(p.status)}</p>
    <h2 id="p-${p.slug}" class="statement"><a href="${p.href}">${esc(p.title)}</a> <span class="grey">${esc(p.tagline || '')}</span></h2>
    <p class="feature-sum">${t(p.summary)}</p>
    ${btn(p.href, 'Read more', 'light')}
  </div>
  <div class="feature-art reveal" data-art="${ART[p.slug]?.[0] || ''}" data-seed="${ART[p.slug]?.[1] || 3}">${art(p)}</div>
</section>`;

// Home
const home = read(C('home.md'));
if (site.headlineDraft) drafts.push('headline');
write('/', {
  title: 'Home', description: home.data.description,
  jsonld: { '@context': 'https://schema.org', '@type': 'Person', name: wordmark, jobTitle: site.role, url: ORIGIN,
    address: { '@type': 'PostalAddress', addressCountry: plain(site.location) },
    knowsAbout: site.skills['Professional stack'], sameAs: site.links.filter((l) => !isTodo(l.url)).map((l) => l.url) },
  body: `<section class="hero wrap">
  <p class="kicker in d1">${t(site.role)} · ${t(site.location)}</p>
  <h1 class="dot-hero in d1">${esc(wordmark)}</h1>
  <p class="hero-line in d3">${inline(site.headline)}</p>
  <p class="hero-ctas in d3">${btn('/work/', 'See the work')}<a class="btn-text" href="/contact/">Get in touch</a></p>
</section>
<div class="wrap features">${projects.map(feature).join('')}</div>`,
});

// Work index + project pages
write('/work/', {
  title: 'Work', description: 'Three projects: a self-managing app that fixes its own problems with its own AI, Spatial UI (everyday apps rebuilt as first-person 3D scenes) and Petri, live countries of neural-network citizens.',
  body: `<section class="page-head wrap">
  <p class="kicker in d1">Work</p>
  <h1 class="dot-title in d1">Projects</h1>
  <p class="lede in d2">${inline(site.workIntro)}</p>
</section>
<div class="wrap features">${projects.map(feature).join('')}</div>`,
});
// Live islands in a write-up: <!-- republic:now --> becomes a box its page script fills.
const islands = (html) => html.replace(/<!--\s*republic:(\w+)\s*-->/g, (_, k) => `<div class="rp-island" data-rp="${k}" aria-live="polite"></div>`)
  .replace(/<!--\s*mock:(\w+)\s*-->/g, (_, k) => `<div class="sm-mock" data-mock="${k}"></div>`);  // <!-- mock:flow --> = a mock-up its page script draws
for (const p of projects) {
  write(p.href, {
    title: p.title, description: p.description, script: p.script || null,
    body: `<article>
  <header class="page-head wrap project-head">
    <div>
      <a class="back in d1" href="/work/">← All work</a>
      <p class="kicker in d1">${esc(p.status)}</p>
      <h1 class="title in d1">${esc(p.title)} <span class="grey">${esc(p.tagline || '')}</span></h1>
      <p class="lede in d2">${t(p.summary)}</p>
      ${p.demo ? `<p class="hero-ctas demo-cta in d3">${btn(p.demo, p.demoLabel || 'Try the demo')}</p>` : ''}
    </div>
    <div class="project-art in d2" data-art="${ART[p.slug]?.[0] || ''}" data-seed="${ART[p.slug]?.[1] || 3}">${art(p)}</div>
  </header>
  <div class="prose wrap">${islands(md(p.body))}</div>
</article>`,
  });
}

// Spatial UI: notes demo (a full-height app page, no site header or footer)
write('/work/spatial-ui/demo/', {
  title: 'Spatial UI — Notes demo', description: 'A notes app you use by writing, striking through and erasing on paper, seen in first person. With a plain view of the same app.',
  app: { css: 'src/spatial/demo.css', js: 'src/spatial/demo.js' },
  body: `<div class="sp-app" data-mode="">
  <header class="sp-top">
    <div class="sp-bar">
      <a class="sp-back" href="/work/spatial-ui/">← <span>Spatial UI</span></a>
      <h1 class="sp-title">Notes</h1>
      <div class="sp-modes" role="group" aria-label="View">
        <button type="button" data-mode="3d" aria-pressed="false">Spatial</button>
        <button type="button" data-mode="plain" aria-pressed="false">Plain</button>
      </div>
    </div>
  </header>
  <p class="sp-note" role="status" hidden></p>
  <div class="sp-desk" hidden></div>
  <div class="sp-plain wrap" hidden></div>
  <noscript><p class="sp-note">This demo needs JavaScript.</p></noscript>
</div>`,
});

// Petri: the whole country as a live 3D city (a full-height app page)
write('/work/petri/live/', {
  title: 'Petri — live', description: 'Watch three small countries of neural-network citizens live: a medieval kingdom, an industrial nation and a modern republic, seen from above as a 3D city.',
  app: { css: 'src/republic/live.css', js: 'src/republic/live-app.js' },
  body: `<div class="rv-app">
  <header class="sp-top">
    <div class="sp-bar rv-bar">
      <a class="sp-back" href="/work/petri/">← <span>Petri</span></a>
      <h1 class="sp-title">Petri</h1>
      <div class="sp-modes rv-worlds" role="group" aria-label="World"></div>
    </div>
  </header>
  <div class="rv-stage"><div class="rpl" aria-label="The country, seen from above"></div></div>
  <noscript><p class="sp-note">This view needs JavaScript and WebGL.</p></noscript>
</div>`,
});

// About
const about = read(C('about.md'));
if (about.data.draft) drafts.push('about');
const skills = Object.entries(site.skills).map(([k, v]) =>
  `<h3>${esc(k)}</h3><ul class="tags">${v.map((s) => `<li>${t(s)}</li>`).join('')}</ul>`).join('');
write('/about/', {
  title: about.data.title, description: about.data.description,
  body: `<section class="page-head wrap">
  <p class="kicker in d1">About</p>
  <h1 class="dot-title in d1">About</h1>
</section>
<div class="prose wrap">${md(about.content).replace('<!-- skills -->', skills)}</div>`,
});

// Contact
// The form posts to the Worker at /api/contact (worker/index.js). It stays switched off
// until a Turnstile site key is set in site.json, so it never looks live when it isn't.
function contactForm() {
  const key = site.turnstileSiteKey;
  const off = key ? '' : ' disabled';
  return `<form class="card contact-form" action="/api/contact" method="post" novalidate aria-describedby="form-note">
    <div class="form-head">
      <h2 class="h-md">Send a message</h2>
      <p id="form-note" class="note">${key ? 'It goes straight to my inbox, and I’ll reply by email.' : 'The form isn’t switched on yet. Please use email for now.'}</p>
    </div>
    <div class="form-row">
      <label>Name <input name="name" autocomplete="name" maxlength="100" required${off}></label>
      <label>Email <input name="email" type="email" autocomplete="email" maxlength="200" required${off}></label>
    </div>
    <label>Message <textarea name="message" rows="5" maxlength="5000" required${off}></textarea></label>
    <label class="hp" aria-hidden="true">Company <input name="company" tabindex="-1" autocomplete="off"></label>
    ${key ? `<div class="cf-turnstile" data-sitekey="${esc(key)}" data-theme="light" data-size="flexible"></div>` : ''}
    <div class="form-foot">
      <p class="form-status" role="status" aria-live="polite"></p>
      <button class="btn" type="submit"${off}><span class="btn-icon" aria-hidden="true">${arrow}</span>Send message</button>
    </div>
  </form>${key ? '\n<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>' : ''}`;
}
const contact = read(C('contact.md'));
const email = isTodo(site.email) ? t(site.email) : `<a href="mailto:${esc(site.email)}">${esc(site.email)}</a>`;
const handle = (url) => { try { const u = new URL(url); return u.pathname.replace(/^\/(in\/)?/, '').replace(/\/$/, '').replace(/^@?/, '@'); } catch { return ''; } };
write('/contact/', {
  title: contact.data.title, description: contact.data.description,
  body: `<section class="page-head wrap">
  <p class="kicker in d1">Contact</p>
  <h1 class="dot-title in d1">Contact</h1>
  <div class="lede in d2">${md(contact.content).replace('<!-- contact -->', '')}</div>
</section>
<section class="wrap contact-grid">
  <aside class="contact-side in d2">
    <div class="side-block">
      <p class="cap-label">Email</p>
      <p class="contact-email">${email}</p>
      ${isTodo(site.email) ? '' : `<button class="copy" type="button" data-copy="${esc(site.email)}">Copy address</button>`}
    </div>
    <div class="side-block">
      <p class="cap-label">Elsewhere</p>
      <ul class="elsewhere">${site.links.map((l) => `<li>${isTodo(l.url) ? `${esc(l.label)} <span class="ph">${esc(l.url.replace(TODO_RE, '$1'))}</span>` : `<a href="${esc(l.url)}" rel="me noopener"><span>${esc(l.label)}</span><span class="handle">${esc(handle(l.url))}</span>${arrow}</a>`}</li>`).join('')}</ul>
    </div>
    ${site.resume ? `<div class="side-block">
      <p class="cap-label">Resume</p>
      <ul class="elsewhere"><li><a href="${esc(site.resume)}"><span>Resume</span><span class="handle">PDF</span>${arrow}</a></li></ul>
    </div>` : ''}
    <div class="side-block">
      <p class="cap-label">Based in</p>
      <p class="side-text">${t(site.location)} · IST (UTC+5:30)</p>
    </div>
  </aside>
  ${contactForm()}
</section>`,
});

// Error pages. Cloudflare Pages uses 404.html; nginx (local) maps the rest.
const ERRORS = [
  ['404', 'Page not found', 'This page doesn’t exist, or it has moved.'],
  ['403', 'Access denied', 'You don’t have permission to view this page.'],
  ['500', 'Something went wrong', 'The server hit an error. Please try again in a moment.'],
  ['503', 'Temporarily unavailable', 'The site is down for a moment, likely maintenance. Please try again shortly.'],
];
for (const [code, title, msg] of ERRORS) {
  write(`/${code}`, { title, description: `${title}.`, depth: 0, noindex: true, body: `<section class="page-head wrap"><p class="kicker">Error ${code}</p><h1 class="dot-title">${code}</h1><p class="lede">${esc(msg)}</p><p class="hero-ctas">${btn('/', 'Back home')}<a class="btn-text" href="/contact/">Get in touch</a></p></section>` }, path.join(OUT, `${code}.html`));
}

// ---------- static files (Vite copies site/public/ to the root of dist/) ----------
const PUB = path.join(OUT, 'public');
fs.cpSync(path.join(ROOT, 'public'), PUB, { recursive: true });
const today = new Date().toISOString().slice(0, 10);
fs.writeFileSync(path.join(PUB, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((r) => `  <url><loc>${ORIGIN}${r}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`);
fs.writeFileSync(path.join(PUB, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);
fs.writeFileSync(path.join(PUB, 'site.webmanifest'), JSON.stringify({
  name: `${wordmark} — ${site.role}`, short_name: wordmark, start_url: '/', display: 'minimal-ui',
  background_color: '#eeece7', theme_color: '#eeece7',
  icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }],
}, null, 2));
// Security headers for Cloudflare (served from dist/_headers). The one inline script is allowed by hash.
const inlineJs = "document.documentElement.classList.add('js')";
const jsHash = crypto.createHash('sha256').update(inlineJs).digest('base64');
fs.writeFileSync(path.join(PUB, '_headers'), `/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'sha256-${jsHash}' https://challenges.cloudflare.com https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' https://cloudflareinsights.com; frame-src https://challenges.cloudflare.com; form-action 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Strict-Transport-Security: max-age=31536000
/assets/*
  Cache-Control: public, max-age=31536000, immutable
`);

console.log(`content: ${todos.length} placeholders, drafts to review: ${drafts.join(', ') || 'none'}`);
