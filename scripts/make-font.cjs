// One-off: converts an EMS single-line SVG font into the compact JSON the Spatial UI
// notes demo draws with. Usage: node scripts/make-font.cjs <EMSTech.svg> src/spatial/hand-font.json
const fs = require('node:fs');
const [src, out] = process.argv.slice(2);
const svg = fs.readFileSync(src, 'utf8');
const dec = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'");
const defAdv = Number(/<font[^>]*horiz-adv-x="([\d.]+)"/.exec(svg)[1]);
const g = {};
for (const m of svg.matchAll(/<glyph\s+([^>]*?)\/?>/g)) {
  const attr = (n) => (new RegExp(`${n}="([^"]*)"`).exec(m[1]) || [])[1];
  const u = attr('unicode'); if (u == null) continue;
  const ch = dec(u); if ([...ch].length !== 1) continue;
  const adv = Math.round(Number(attr('horiz-adv-x') ?? defAdv));
  const strokes = [];
  for (const part of (attr('d') || '').split('M').map((s) => s.trim()).filter(Boolean)) {
    const nums = part.replace(/L/g, ' ').trim().split(/\s+/).map(Number);
    strokes.push(nums.map((n) => Math.round(n)));
  }
  g[ch] = [adv, strokes];
}
const name = /font-family="([^"]+)"/.exec(svg)[1], xHeight = Number(/x-height="([\d.]+)"/.exec(svg)[1]);
fs.writeFileSync(out, JSON.stringify({ name, license: 'SIL Open Font License 1.1 — see FONT-LICENSE.txt', xHeight, adv: defAdv, g }));
console.log(Object.keys(g).length, 'glyphs');
