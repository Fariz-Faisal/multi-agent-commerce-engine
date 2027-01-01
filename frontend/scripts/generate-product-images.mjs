/**
 * Generates one illustrated product picture per seed product.
 *
 *   node scripts/generate-product-images.mjs
 *
 * Reads database/seeds/products.json and writes public/images/products/<slug>.svg.
 * Each picture is drawn from the product itself: its category decides the
 * device shape, the colour in its specifications decides the body colour,
 * and the brand and model decide details such as camera layout, watch shape
 * or console style. The drawings are original, so they carry no licence terms.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const products = JSON.parse(fs.readFileSync(path.resolve(here, '../../database/seeds/products.json'), 'utf8'));
const outDir = path.resolve(here, '../public/images/products');
fs.mkdirSync(outDir, { recursive: true });

export const slugify = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const BODY = {
  black: '#23272f', gray: '#6b7280', silver: '#cfd4db', blue: '#3c6db5', white: '#eef0f3',
  purple: '#a690e6', green: '#79cfa4', pink: '#f2a9c8',
};
const TINT = {
  smartphones: ['#dcf3ef', '#f4fbfa'], laptops: ['#e0eaff', '#f5f8ff'], headphones: ['#fdf0d5', '#fffaf0'],
  smartwatches: ['#fde4f0', '#fff6fa'], tablets: ['#e6e4ff', '#f7f6ff'], cameras: ['#ffe4e8', '#fff7f8'],
  televisions: ['#dcf1fc', '#f4fbff'], gaming: ['#ede4ff', '#f9f6ff'],
};
const WALL = [
  ['#14b8a6', '#3b82f6'], ['#8b5cf6', '#ec4899'], ['#f97316', '#f43f5e'], ['#0ea5e9', '#6366f1'],
  ['#22c55e', '#0ea5e9'], ['#f59e0b', '#ef4444'], ['#6366f1', '#14b8a6'],
];

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.max(0, Math.min(255, Math.round(c + (amount > 0 ? (255 - c) * amount : c * amount))));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map(f).map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

function frame(p, inner, defs = '') {
  const [a, b] = TINT[p.category] || ['#eceff3', '#f8f9fb'];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" role="img" aria-label="${esc(p.name)}">
<defs>
  <radialGradient id="bg" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="${b}"/><stop offset="1" stop-color="${a}"/></radialGradient>
  <radialGradient id="floor" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#1a2233" stop-opacity=".28"/><stop offset="1" stop-color="#1a2233" stop-opacity="0"/></radialGradient>
  <linearGradient id="gloss" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/></linearGradient>
  ${defs}
</defs>
<rect width="800" height="600" fill="url(#bg)"/>
<circle cx="660" cy="110" r="120" fill="#fff" opacity=".35"/>
<circle cx="120" cy="500" r="90" fill="#fff" opacity=".25"/>
${inner}
</svg>\n`;
}

function wallpaper(id, seed) {
  const [c1, c2] = WALL[seed % WALL.length];
  return `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>`;
}

const bodyColor = (p, fallback) => BODY[p.specs?.color] || fallback;
const ink = (c) => (parseInt(c.slice(1, 3), 16) * 0.3 + parseInt(c.slice(3, 5), 16) * 0.59 + parseInt(c.slice(5, 7), 16) * 0.11 > 150 ? '#4b5563' : '#e5e7eb');

// ------------------------------------------------------------------ devices
function phone(p) {
  const c = bodyColor(p, BODY.black);
  const s = hash(p.name);
  const b = p.brand.toLowerCase();
  let cams;
  if (b === 'apple') {
    cams = `<rect x="468" y="132" width="92" height="92" rx="22" fill="${shade(c, -0.12)}" stroke="${shade(c, 0.2)}" stroke-width="2"/>
      <circle cx="492" cy="156" r="17" fill="#111827" stroke="#9ca3af" stroke-width="3"/><circle cx="536" cy="200" r="17" fill="#111827" stroke="#9ca3af" stroke-width="3"/>
      <circle cx="540" cy="152" r="5" fill="#fef3c7"/>`;
  } else if (b === 'samsung') {
    cams = [0, 1, 2].map((i) => `<circle cx="490" cy="${150 + i * 40}" r="15" fill="#111827" stroke="#9ca3af" stroke-width="3"/>`).join('') + `<circle cx="522" cy="152" r="5" fill="#fef3c7"/>`;
  } else if (s % 2) {
    cams = `<circle cx="505" cy="175" r="44" fill="${shade(c, -0.15)}" stroke="${shade(c, 0.25)}" stroke-width="3"/>
      <circle cx="488" cy="160" r="14" fill="#111827"/><circle cx="522" cy="160" r="14" fill="#111827"/><circle cx="505" cy="193" r="12" fill="#111827"/>`;
  } else {
    cams = `<rect x="462" y="128" width="84" height="120" rx="20" fill="${shade(c, -0.15)}" stroke="${shade(c, 0.25)}" stroke-width="2"/>
      <circle cx="488" cy="158" r="15" fill="#111827" stroke="#9ca3af" stroke-width="2"/><circle cx="488" cy="202" r="15" fill="#111827" stroke="#9ca3af" stroke-width="2"/><circle cx="524" cy="158" r="6" fill="#111827"/><circle cx="524" cy="184" r="4" fill="#fef3c7"/>`;
  }
  return frame(p, `
  <ellipse cx="400" cy="530" rx="230" ry="26" fill="url(#floor)"/>
  <g transform="rotate(8 520 320)">
    <rect x="440" y="110" width="210" height="420" rx="36" fill="${c}"/>
    <rect x="440" y="110" width="210" height="420" rx="36" fill="url(#gloss)"/>
    ${cams}
    <text x="545" y="460" text-anchor="middle" font-family="Arial, sans-serif" font-size="20" font-weight="700" letter-spacing="3" fill="${ink(c)}" opacity=".7">${esc(p.brand.toUpperCase())}</text>
  </g>
  <g transform="rotate(-6 300 320)">
    <rect x="180" y="95" width="220" height="440" rx="38" fill="${shade(c, -0.35)}"/>
    <rect x="190" y="105" width="200" height="420" rx="30" fill="url(#wp)"/>
    <rect x="265" y="117" width="50" height="14" rx="7" fill="#0b0f19"/>
    <text x="290" y="215" text-anchor="middle" font-family="Arial, sans-serif" font-size="54" font-weight="300" fill="#fff">10:08</text>
    <text x="290" y="245" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" fill="#fff" opacity=".85">Friday, 1 January</text>
    <g fill="#fff" opacity=".9">${[0, 1, 2, 3].map((i) => `<rect x="${212 + i * 44}" y="440" width="34" height="34" rx="10" opacity=".55"/>`).join('')}</g>
    <rect x="190" y="105" width="200" height="420" rx="30" fill="url(#gloss)"/>
  </g>`, wallpaper('wp', s));
}

function laptop(p) {
  const c = bodyColor(p, BODY.gray);
  const s = hash(p.name);
  const gaming = /gaming|rog|tuf|legion|loq|victus|nitro|strix/i.test(p.name);
  const glow = gaming ? `<rect x="230" y="432" width="340" height="38" rx="6" fill="url(#rgb)" opacity=".55"/>` : '';
  return frame(p, `
  <ellipse cx="400" cy="520" rx="300" ry="24" fill="url(#floor)"/>
  <rect x="170" y="110" width="460" height="300" rx="18" fill="${shade(c, -0.4)}"/>
  <rect x="186" y="126" width="428" height="268" rx="8" fill="url(#wp)"/>
  <g opacity=".9">
    <rect x="206" y="150" width="150" height="90" rx="10" fill="#fff" opacity=".22"/>
    <rect x="370" y="150" width="224" height="40" rx="10" fill="#fff" opacity=".18"/>
    <rect x="370" y="200" width="224" height="40" rx="10" fill="#fff" opacity=".12"/>
    <rect x="206" y="352" width="388" height="28" rx="10" fill="#fff" opacity=".2"/>
  </g>
  <rect x="186" y="126" width="428" height="268" rx="8" fill="url(#gloss)"/>
  <path d="M120 420 H680 L650 490 H150 Z" fill="${c}"/>
  <path d="M120 420 H680 L676 432 H124 Z" fill="${shade(c, 0.25)}"/>
  ${glow}
  <g fill="${shade(c, -0.25)}">${Array.from({ length: 3 }, (_, r) => Array.from({ length: 14 }, (_, i) => `<rect x="${222 + i * 25 - r * 6}" y="${438 + r * 12}" width="20" height="8" rx="2"/>`).join('')).join('')}</g>
  <rect x="340" y="474" width="120" height="10" rx="4" fill="${shade(c, -0.15)}"/>
  <text x="400" y="404" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="700" letter-spacing="3" fill="#9ca3af">${esc(p.brand.toUpperCase())}</text>`,
  wallpaper('wp', s) + (gaming ? `<linearGradient id="rgb" x1="0" x2="1"><stop offset="0" stop-color="#ef4444"/><stop offset=".33" stop-color="#8b5cf6"/><stop offset=".66" stop-color="#3b82f6"/><stop offset="1" stop-color="#22c55e"/></linearGradient>` : ''));
}

function headphones(p) {
  const c = bodyColor(p, BODY.black);
  const type = p.specs?.type || (/buds|airpods|airbud/i.test(p.name) ? 'earbuds' : 'over-ear');
  if (type === 'earbuds') {
    const round = p.brand === 'Apple';
    return frame(p, `
    <ellipse cx="400" cy="510" rx="240" ry="22" fill="url(#floor)"/>
    <rect x="250" y="250" width="300" height="230" rx="${round ? 70 : 60}" fill="${c}"/>
    <path d="M250 330 H550" stroke="${shade(c, -0.25)}" stroke-width="4"/>
    <rect x="250" y="250" width="300" height="230" rx="${round ? 70 : 60}" fill="url(#gloss)"/>
    <circle cx="400" cy="395" r="6" fill="#22c55e"/>
    ${[310, 490].map((x, i) => `<g transform="rotate(${i ? 18 : -18} ${x} 190)">
      <ellipse cx="${x}" cy="170" rx="46" ry="52" fill="${shade(c, 0.08)}"/>
      <ellipse cx="${x}" cy="170" rx="46" ry="52" fill="url(#gloss)"/>
      <ellipse cx="${x}" cy="160" rx="20" ry="16" fill="${shade(c, -0.3)}"/>
      ${round ? `<rect x="${x - 12}" y="205" width="24" height="70" rx="12" fill="${shade(c, 0.08)}"/>` : ''}
    </g>`).join('')}
    <text x="400" y="445" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" font-weight="700" letter-spacing="3" fill="${ink(c)}" opacity=".7">${esc(p.brand.toUpperCase())}</text>`);
  }
  const big = type === 'over-ear';
  const accent = /hyperx|quantum/i.test(p.name) ? '#ef4444' : shade(c, 0.35);
  return frame(p, `
  <ellipse cx="400" cy="520" rx="240" ry="24" fill="url(#floor)"/>
  <path d="M225 330 C225 120 575 120 575 330" fill="none" stroke="${shade(c, -0.2)}" stroke-width="34" stroke-linecap="round"/>
  <path d="M240 300 C250 150 550 150 560 300" fill="none" stroke="${shade(c, 0.2)}" stroke-width="8" stroke-linecap="round" opacity=".6"/>
  ${[250, 550].map((x) => `
    <rect x="${x - (big ? 70 : 58)}" y="${big ? 290 : 305}" width="${big ? 140 : 116}" height="${big ? 190 : 150}" rx="${big ? 66 : 56}" fill="${c}"/>
    <rect x="${x - (big ? 70 : 58)}" y="${big ? 290 : 305}" width="${big ? 140 : 116}" height="${big ? 190 : 150}" rx="${big ? 66 : 56}" fill="url(#gloss)"/>
    <rect x="${x - 40}" y="${big ? 330 : 335}" width="80" height="${big ? 110 : 90}" rx="40" fill="${shade(c, -0.25)}"/>
    <circle cx="${x}" cy="${big ? 385 : 380}" r="10" fill="${accent}"/>`).join('')}
  <text x="400" y="560" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" font-weight="700" letter-spacing="3" fill="#6b7280">${esc(p.brand.toUpperCase())}</text>`);
}

function watch(p) {
  const c = bodyColor(p, BODY.black);
  const s = hash(p.name);
  const square = p.brand === 'Apple' || /\bfit\b|\bband\b|\bbip\b|venu sq|ultra watch|r-012/i.test(p.name);
  const slim = /\bband\b|\bfit\b/i.test(p.name);
  const strap = p.specs?.color === 'pink' ? '#f472b6' : shade(c, -0.1);
  const w = slim ? 120 : 210; const h = slim ? 230 : 250;
  const face = square
    ? `<rect x="${400 - w / 2}" y="${300 - h / 2}" width="${w}" height="${h}" rx="${slim ? 40 : 56}" fill="${shade(c, 0.1)}"/>
       <rect x="${400 - w / 2 + 12}" y="${300 - h / 2 + 12}" width="${w - 24}" height="${h - 24}" rx="${slim ? 30 : 46}" fill="#0b0f19"/>`
    : `<circle cx="400" cy="300" r="128" fill="${shade(c, 0.1)}"/><circle cx="400" cy="300" r="112" fill="#0b0f19"/>`;
  const [c1, c2] = WALL[s % WALL.length];
  return frame(p, `
  <ellipse cx="400" cy="540" rx="170" ry="20" fill="url(#floor)"/>
  <rect x="${400 - (slim ? 44 : 70)}" y="40" width="${slim ? 88 : 140}" height="520" rx="${slim ? 40 : 60}" fill="${strap}"/>
  <g fill="${shade(strap, -0.2)}">${[90, 120, 480, 510].map((y) => `<circle cx="400" cy="${y}" r="6"/>`).join('')}</g>
  ${face}
  <rect x="${400 + (square ? w / 2 : 126)}" y="270" width="14" height="44" rx="6" fill="${shade(c, 0.2)}"/>
  <circle cx="400" cy="300" r="${slim ? 38 : 70}" fill="none" stroke="${c1}" stroke-width="${slim ? 8 : 12}" stroke-dasharray="${slim ? 180 : 330} 600" transform="rotate(-90 400 300)" stroke-linecap="round"/>
  <circle cx="400" cy="300" r="${slim ? 26 : 52}" fill="none" stroke="${c2}" stroke-width="${slim ? 8 : 12}" stroke-dasharray="${slim ? 100 : 220} 600" transform="rotate(-90 400 300)" stroke-linecap="round"/>
  <text x="400" y="${slim ? 308 : 312}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${slim ? 20 : 32}" font-weight="600" fill="#fff">10:08</text>
  <rect x="${400 - w / 2}" y="${300 - h / 2}" width="${w}" height="${h}" rx="50" fill="url(#gloss)" opacity="${square ? 1 : 0}"/>`);
}

function tablet(p) {
  const c = bodyColor(p, BODY.gray);
  const s = hash(p.name);
  return frame(p, `
  <ellipse cx="400" cy="525" rx="300" ry="22" fill="url(#floor)"/>
  <g transform="rotate(-4 400 300)">
    <rect x="150" y="110" width="500" height="380" rx="30" fill="${c}"/>
    <rect x="166" y="126" width="468" height="348" rx="18" fill="url(#wp)"/>
    <g fill="#fff">
      ${Array.from({ length: 4 }, (_, r) => Array.from({ length: 6 }, (_, i) => `<rect x="${200 + i * 70}" y="${160 + r * 70}" width="46" height="46" rx="12" opacity="${0.25 + ((i + r + s) % 3) * 0.12}"/>`).join('')).join('')}
      <rect x="290" y="440" width="220" height="8" rx="4" opacity=".7"/>
    </g>
    <rect x="166" y="126" width="468" height="348" rx="18" fill="url(#gloss)"/>
  </g>
  <g transform="rotate(62 650 420)"><rect x="560" y="410" width="230" height="16" rx="8" fill="#f3f4f6" stroke="#d1d5db"/><path d="M790 410 l24 8 -24 8z" fill="#9ca3af"/></g>`, wallpaper('wp', s));
}

function camera(p) {
  const c = bodyColor(p, BODY.black);
  const n = p.name.toLowerCase();
  if (/gopro|action|insta360/.test(n)) {
    const insta = /insta360/.test(n);
    return frame(p, `
    <ellipse cx="400" cy="500" rx="180" ry="20" fill="url(#floor)"/>
    <rect x="${insta ? 330 : 270}" y="${insta ? 110 : 190}" width="${insta ? 140 : 260}" height="${insta ? 380 : 270}" rx="30" fill="${c}"/>
    <rect x="${insta ? 330 : 270}" y="${insta ? 110 : 190}" width="${insta ? 140 : 260}" height="${insta ? 380 : 270}" rx="30" fill="url(#gloss)"/>
    <circle cx="${insta ? 400 : 455}" cy="${insta ? 190 : 300}" r="${insta ? 52 : 64}" fill="#111827" stroke="#4b5563" stroke-width="10"/>
    <circle cx="${insta ? 400 : 455}" cy="${insta ? 190 : 300}" r="${insta ? 26 : 30}" fill="url(#lens)"/>
    ${insta ? '<rect x="350" y="300" width="100" height="120" rx="12" fill="#0b0f19"/>' : '<rect x="300" y="230" width="90" height="60" rx="10" fill="#0b0f19"/><circle cx="330" cy="400" r="12" fill="#ef4444"/>'}
    <text x="400" y="${insta ? 470 : 440}" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="700" letter-spacing="2" fill="#e5e7eb" opacity=".8">${esc(p.brand.toUpperCase())}</text>`,
    `<radialGradient id="lens" cx="35%" cy="35%"><stop offset="0" stop-color="#93c5fd"/><stop offset=".5" stop-color="#1e3a8a"/><stop offset="1" stop-color="#0b0f19"/></radialGradient>`);
  }
  if (/pocket/.test(n)) {
    return frame(p, `
    <ellipse cx="400" cy="540" rx="120" ry="18" fill="url(#floor)"/>
    <rect x="345" y="230" width="110" height="310" rx="40" fill="${shade(c, -0.2)}"/>
    <rect x="365" y="300" width="70" height="90" rx="10" fill="#0b0f19"/><circle cx="400" cy="440" r="14" fill="#4b5563"/>
    <rect x="340" y="120" width="120" height="100" rx="30" fill="${shade(c, -0.1)}"/>
    <circle cx="400" cy="170" r="36" fill="#111827" stroke="#6b7280" stroke-width="6"/><circle cx="400" cy="170" r="16" fill="url(#lens)"/>`,
    `<radialGradient id="lens" cx="35%" cy="35%"><stop offset="0" stop-color="#93c5fd"/><stop offset=".5" stop-color="#1e3a8a"/><stop offset="1" stop-color="#0b0f19"/></radialGradient>`);
  }
  const instax = /instax/.test(n);
  const body = instax ? '#a5c8f0' : c;
  const dslr = /2000d|d7500|g85|r6|r50/.test(n);
  return frame(p, `
  <ellipse cx="400" cy="520" rx="280" ry="24" fill="url(#floor)"/>
  <path d="M170 220 h120 l30 -50 h130 l30 50 h150 a30 30 0 0 1 30 30 v200 a30 30 0 0 1 -30 30 h-460 a30 30 0 0 1 -30 -30 v-200 a30 30 0 0 1 30 -30z" fill="${body}"/>
  ${dslr ? `<rect x="140" y="220" width="90" height="260" rx="30" fill="${shade(body, -0.25)}"/>` : ''}
  <path d="M170 220 h120 l30 -50 h130 l30 50 h150 a30 30 0 0 1 30 30 v200 a30 30 0 0 1 -30 30 h-460 a30 30 0 0 1 -30 -30 v-200 a30 30 0 0 1 30 -30z" fill="url(#gloss)"/>
  ${c === BODY.silver ? '<rect x="140" y="220" width="520" height="70" rx="20" fill="#d1d5db" opacity=".9"/>' : ''}
  <circle cx="420" cy="350" r="${instax ? 80 : 118}" fill="${shade(body, -0.35)}"/>
  <circle cx="420" cy="350" r="${instax ? 62 : 96}" fill="#111827" stroke="#374151" stroke-width="8"/>
  <circle cx="420" cy="350" r="${instax ? 34 : 56}" fill="url(#lens)"/>
  <circle cx="400" cy="330" r="12" fill="#fff" opacity=".5"/>
  <rect x="560" y="190" width="60" height="22" rx="6" fill="${shade(body, -0.3)}"/>
  <text x="385" y="202" text-anchor="middle" font-family="Arial, sans-serif" font-size="18" font-weight="800" letter-spacing="2" fill="${instax ? '#1e3a8a' : '#f3f4f6'}">${esc(p.brand.toUpperCase())}</text>`,
  `<radialGradient id="lens" cx="35%" cy="35%"><stop offset="0" stop-color="#93c5fd"/><stop offset=".45" stop-color="#1e3a8a"/><stop offset="1" stop-color="#0b0f19"/></radialGradient>`);
}

function tv(p) {
  const s = hash(p.name);
  const [c1, c2] = WALL[s % WALL.length];
  return frame(p, `
  <ellipse cx="400" cy="520" rx="300" ry="22" fill="url(#floor)"/>
  <rect x="90" y="80" width="620" height="370" rx="12" fill="#111827"/>
  <rect x="100" y="90" width="600" height="350" rx="6" fill="url(#sky)"/>
  <circle cx="560" cy="170" r="42" fill="#fde68a" opacity=".95"/>
  <path d="M100 360 L230 230 L320 310 L430 200 L560 330 L700 250 V440 H100 Z" fill="${shade(c1, -0.35)}" opacity=".9"/>
  <path d="M100 400 L260 300 L380 370 L520 290 L700 380 V440 H100 Z" fill="${shade(c2, -0.45)}"/>
  <rect x="100" y="90" width="600" height="350" rx="6" fill="url(#gloss)"/>
  <text x="400" y="445" text-anchor="middle" font-family="Arial, sans-serif" font-size="9" font-weight="700" letter-spacing="2" fill="#9ca3af">${esc(p.brand.toUpperCase())}</text>
  <path d="M300 450 L280 500 H520 L500 450 Z" fill="#374151"/>
  <rect x="250" y="495" width="300" height="12" rx="6" fill="#1f2937"/>`,
  `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c2}"/><stop offset="1" stop-color="${c1}"/></linearGradient>`);
}

function gaming(p) {
  const n = p.name.toLowerCase();
  const c = bodyColor(p, BODY.black);
  if (/playstation 5/.test(n)) {
    const pro = /pro/.test(n);
    return frame(p, `
    <ellipse cx="400" cy="530" rx="200" ry="22" fill="url(#floor)"/>
    <g transform="translate(400 520) scale(1.55 1) translate(-400 -520)">
    <path d="M300 90 Q330 80 350 100 L350 520 Q320 530 290 515 Z" fill="#f3f4f6" stroke="#d1d5db" stroke-width="2"/>
    <rect x="350" y="96" width="100" height="424" rx="10" fill="#111827"/>
    ${pro ? '<g stroke="#374151" stroke-width="3">' + [150, 200, 250, 300, 350, 400].map((y) => `<line x1="360" y1="${y}" x2="440" y2="${y}"/>`).join('') + '</g>' : ''}
    <path d="M450 100 Q470 80 500 90 L510 515 Q480 530 450 520 Z" fill="#f9fafb" stroke="#d1d5db" stroke-width="2"/>
    ${/digital/.test(n) ? '' : '<rect x="455" y="420" width="8" height="70" rx="4" fill="#d1d5db"/>'}
    <circle cx="400" cy="140" r="6" fill="#60a5fa"/>
    </g>`);
  }
  if (/xbox series/.test(n)) {
    const x = /series x/.test(n);
    return frame(p, x ? `
    <ellipse cx="400" cy="530" rx="200" ry="22" fill="url(#floor)"/>
    <rect x="300" y="110" width="200" height="410" rx="14" fill="#1f2937"/>
    <rect x="300" y="110" width="200" height="410" rx="14" fill="url(#gloss)"/>
    <circle cx="400" cy="140" r="70" fill="#111827"/>
    <g fill="#22c55e" opacity=".9">${Array.from({ length: 30 }, (_, i) => `<circle cx="${400 + Math.cos(i) * (20 + (i % 5) * 9)}" cy="${140 + Math.sin(i) * (20 + (i % 5) * 9)}" r="3"/>`).join('')}</g>
    <circle cx="330" cy="490" r="8" fill="#e5e7eb"/>` : `
    <ellipse cx="400" cy="520" rx="260" ry="22" fill="url(#floor)"/>
    <rect x="190" y="180" width="420" height="320" rx="20" fill="#f3f4f6" stroke="#d1d5db" stroke-width="2"/>
    <circle cx="470" cy="300" r="80" fill="#1f2937"/>
    <g fill="#4b5563">${Array.from({ length: 24 }, (_, i) => `<circle cx="${470 + Math.cos(i) * (18 + (i % 4) * 14)}" cy="${300 + Math.sin(i) * (18 + (i % 4) * 14)}" r="4"/>`).join('')}</g>
    <circle cx="230" cy="460" r="8" fill="#9ca3af"/>`);
  }
  if (/switch|steam deck/.test(n)) {
    const deck = /steam/.test(n); const lite = /lite/.test(n);
    const left = deck ? '#2b2f36' : lite ? '#fbbf24' : '#00b7e3'; const right = deck ? '#2b2f36' : lite ? '#fbbf24' : '#ff4f4f';
    return frame(p, `
    <ellipse cx="400" cy="470" rx="320" ry="22" fill="url(#floor)"/>
    <rect x="110" y="190" width="120" height="250" rx="50" fill="${left}"/>
    <rect x="570" y="190" width="120" height="250" rx="50" fill="${right}"/>
    <rect x="200" y="190" width="400" height="250" rx="${deck ? 30 : 14}" fill="#1f2937"/>
    <rect x="225" y="210" width="350" height="210" rx="8" fill="url(#wp)"/>
    <circle cx="170" cy="260" r="24" fill="#111827"/><circle cx="630" cy="340" r="24" fill="#111827"/>
    <g fill="#111827">${[[630, 240], [610, 265], [650, 265], [630, 290]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r="10"/>`).join('')}</g>
    <g fill="#111827"><rect x="155" y="330" width="30" height="10" rx="3"/><rect x="165" y="320" width="10" height="30" rx="3"/></g>
    <rect x="225" y="210" width="350" height="210" rx="8" fill="url(#gloss)"/>`, wallpaper('wp', hash(p.name)));
  }
  if (/controller|dualsense|8bitdo/.test(n)) {
    const body = /dualsense/.test(n) ? '#f3f4f6' : c;
    return frame(p, `
    <ellipse cx="400" cy="500" rx="260" ry="22" fill="url(#floor)"/>
    <path d="M250 200 Q400 170 550 200 Q650 220 670 380 Q680 470 610 470 Q560 470 530 400 H270 Q240 470 190 470 Q120 470 130 380 Q150 220 250 200 Z" fill="${body}" stroke="${shade(body, -0.15)}" stroke-width="3"/>
    <path d="M250 200 Q400 170 550 200 Q650 220 670 380 Q680 470 610 470 Q560 470 530 400 H270 Q240 470 190 470 Q120 470 130 380 Q150 220 250 200 Z" fill="url(#gloss)"/>
    ${/dualsense/.test(n) ? '<path d="M330 205 Q400 190 470 205 L460 300 H340 Z" fill="#111827"/><path d="M345 300 H455" stroke="#60a5fa" stroke-width="4"/>' : ''}
    <circle cx="320" cy="340" r="32" fill="#111827"/><circle cx="480" cy="340" r="32" fill="#111827"/>
    <g fill="#111827"><rect x="210" y="270" width="60" height="18" rx="5"/><rect x="231" y="249" width="18" height="60" rx="5"/></g>
    ${[['#22c55e', 580, 300], ['#ef4444', 610, 270], ['#3b82f6', 550, 270], ['#eab308', 580, 240]].map(([col, a, b]) => `<circle cx="${a}" cy="${b}" r="14" fill="${/xbox/.test(n) ? col : '#374151'}"/>`).join('')}`);
  }
  if (/mouse|deathadder/.test(n)) {
    return frame(p, `
    <ellipse cx="400" cy="520" rx="170" ry="20" fill="url(#floor)"/>
    <path d="M400 110 C520 110 540 250 530 380 C520 480 470 510 400 510 C330 510 280 480 270 380 C260 250 280 110 400 110 Z" fill="${c}"/>
    <path d="M400 110 C520 110 540 250 530 380 C520 480 470 510 400 510 C330 510 280 480 270 380 C260 250 280 110 400 110 Z" fill="url(#gloss)"/>
    <path d="M400 110 V250" stroke="${shade(c, 0.3)}" stroke-width="4"/>
    <rect x="388" y="150" width="24" height="60" rx="12" fill="${shade(c, 0.2)}"/>
    <path d="M320 420 Q400 460 480 420" stroke="url(#rgb)" stroke-width="10" fill="none" stroke-linecap="round"/>`,
    `<linearGradient id="rgb" x1="0" x2="1"><stop offset="0" stop-color="#22c55e"/><stop offset=".5" stop-color="#3b82f6"/><stop offset="1" stop-color="#ec4899"/></linearGradient>`);
  }
  // keyboard
  return frame(p, `
  <ellipse cx="400" cy="470" rx="330" ry="22" fill="url(#floor)"/>
  <rect x="90" y="220" width="620" height="230" rx="20" fill="${c}"/>
  <rect x="90" y="220" width="620" height="230" rx="20" fill="url(#gloss)"/>
  <g>${Array.from({ length: 5 }, (_, r) => Array.from({ length: 15 }, (_, i) => `<rect x="${112 + i * 39}" y="${240 + r * 40}" width="33" height="33" rx="5" fill="${shade(c, 0.12)}" stroke="url(#rgb)" stroke-width="2"/>`).join('')).join('')}</g>`,
  `<linearGradient id="rgb" x1="0" x2="1"><stop offset="0" stop-color="#ef4444"/><stop offset=".33" stop-color="#eab308"/><stop offset=".66" stop-color="#3b82f6"/><stop offset="1" stop-color="#a855f7"/></linearGradient>`);
}

const DRAW = { smartphones: phone, laptops: laptop, headphones, smartwatches: watch, tablets: tablet, cameras: camera, televisions: tv, gaming };

let count = 0;
for (const p of products) {
  const draw = DRAW[p.category];
  if (!draw) continue;
  fs.writeFileSync(path.join(outDir, `${slugify(p.name)}.svg`), draw(p));
  count += 1;
}
console.log(`Wrote ${count} product pictures to ${path.relative(process.cwd(), outDir)}`);
