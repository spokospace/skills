/**
 * Renders the covers of the skill sets: one layout, one color and one scene per set.
 * Run by hand; the pictures are committed.
 *
 *   npm i --no-save playwright sharp      # outside the repository, then NODE_PATH=<there>/node_modules
 *   npx playwright install chromium       # in the same place, once
 *   node docs/covers/render.mjs [set]     # hub, seo or laravel; all three without an argument
 *
 * Per set: <set>-light.webp and <set>-dark.webp (3:2, for README and portfolio) and
 * <set>-social.png (2:1, the size GitHub asks for in Settings > Social preview).
 * Needs the Inter and JetBrains Mono fonts installed.
 *
 * To add a set: one entry in SETS and one scene. The code and the crawl on the
 * pictures are examples, but the rule names and advice are the skills' own.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const sharp = require('sharp');

const HERE = dirname(fileURLToPath(import.meta.url));
const logo = (name) => readFileSync(join(HERE, 'logos', `${name}.svg`), 'utf8');

/* Accent per theme: `a` is text and lines, `from`/`to` the gradient of the title and chips. */
const COLORS = {
  blue: {
    light: { a: '#0b74b0', from: '#2ba5ea', to: '#0b74b0', bg: '#f7f9fc', glow: '#bfe3fb' },
    dark: { a: '#5bb8f7', from: '#5cc3ff', to: '#0d87cd', bg: '#030620', glow: '#0a3f8f' },
  },
  violet: {
    light: { a: '#6d28d9', from: '#8b5cf6', to: '#5b21d6', bg: '#faf8ff', glow: '#ddd2ff' },
    dark: { a: '#b39dff', from: '#c4b0ff', to: '#7c3aed', bg: '#0b0520', glow: '#3f1d95' },
  },
  coral: {
    light: { a: '#c5341a', from: '#ff6a45', to: '#c5341a', bg: '#fdf8f5', glow: '#ffd9c8' },
    dark: { a: '#ff8d6b', from: '#ff9a72', to: '#e8472a', bg: '#180806', glow: '#7a2412' },
  },
};

const THEMES = {
  light: { ink: '#0d1220', muted: '#4b5567', panel: '#ffffff', line: 'rgba(13,18,32,.13)', soft: 'rgba(13,18,32,.05)', grid: 'rgba(13,18,32,.045)', shadow: 'rgba(30,40,70,.24)', bad: '#c81e2b', warn: '#9a5b00', good: '#0a7a50', chip: '#ffffff' },
  dark: { ink: '#ffffff', muted: '#b4bed0', panel: 'rgba(10,14,30,.93)', line: 'rgba(255,255,255,.17)', soft: 'rgba(255,255,255,.06)', grid: 'rgba(255,255,255,.035)', shadow: 'rgba(0,0,0,.6)', bad: '#ff7180', warn: '#fbbf4a', good: '#4ade9d', chip: '#0a0e1e' },
};

const SETS = {
  hub: {
    color: 'blue', title: 'Skills', text: 'Skills for coding agents<br>in three sets: <b>SEO, Laravel</b><br>and <b>project work</b>.',
    chips: [], scene: hubScene, space: true,
    foot: [['claude', 'Works in', 'Claude Code'], ['openai', 'Works in', 'Codex']],
  },
  seo: {
    color: 'violet', title: 'SEO Skills', text: 'Audit a live site, check a deploy,<br>review content and <b>filter Search<br>Console</b> with your coding agent.',
    chips: ['/site-seo-audit', '/page-quality-review', '/seo-deploy-check', '/gsc-regex'], scene: seoScene,
    foot: [['claude', 'Works in', 'Claude Code'], ['openai', 'Works in', 'Codex']],
  },
  laravel: {
    color: 'coral', title: 'Laravel Skills', text: 'Filament v5 code that runs, and<br><b>seven specialist reviews</b><br>before you open a pull request.',
    chips: ['/laravel-review', null, '/filament-v5'], scene: laravelScene,
    ascii: { logo: 'laravel', words: 'laravel-review·filament-v5·' },
    foot: [['laravel', 'Built for', 'Laravel'], ['filament', 'Built for', 'Filament v5', 'wide']],
  },
};

/* The frame of the cards on spoko.space: a thin outline, and the accent on the outside of
   the two cut corners. */
function frame(width, height, cut, stub) {
  const w = width - 1, h = height - 1;
  // One shape per corner: on the card's edge inside, `out` pixels wide along the cut, tapering to nothing at both ends.
  const out = 5, bend = cut - out * (Math.SQRT2 - 1);
  const corner = [[cut + stub, 0], [cut, 0], [0, cut], [0, cut + stub], [-out, bend], [bend, -out]];
  const shape = (place) => `<path class="accent" d="M${corner.map(([x, y]) => place(x, y).join(' ')).join('L')}Z"/>`;
  return `<svg class="frame" viewBox="0 0 ${width} ${height}"><path class="outline" d="M1 1H${w - cut}L${w} ${cut + 1}V${h}H${cut + 1}L1 ${h - cut}Z"/>
    ${shape((x, y) => [width - x, y])}${shape((x, y) => [x, height - y])}</svg>`;
}

/* Three sets as three cards of one deck, each in its own color. */
function hubScene(theme) {
  const card = (color, icon, title, skills) => {
    const c = COLORS[color][theme];
    return `<div class="set" style="--c:${c.a};--f:${c.from};--t:${c.to}">${frame(730, 220, 36, 34)}<i>${logo(icon)}</i><div><h3>${title}</h3><p>${skills}</p></div></div>`;
  };
  return `<div class="deck">
    ${card('violet', 'world-search', 'SEO', 'site audits, deploy checks,<br>content reviews')}
    ${card('coral', 'code', 'Laravel + Filament', 'code reviews and<br>Filament v5 conventions')}
    ${card('blue', 'checklist', 'Project work', 'specs, mockups, issues,<br>visual checks')}
  </div>`;
}

/* A crawl: the pages of a site as a tree, with the ones search engines stumble over. */
function seoScene() {
  const nodes = [
    { x: 400, y: 60, label: '/', from: null },
    { x: 130, y: 210, label: '/blog/', from: 0 }, { x: 400, y: 210, label: '/shop/', from: 0 }, { x: 670, y: 210, label: '/en/', from: 0 },
    { x: 60, y: 365, from: 1 }, { x: 200, y: 365, from: 1, state: 'warn', label: 'noindex' },
    { x: 330, y: 365, from: 2 }, { x: 470, y: 365, from: 2, state: 'bad', label: '404' },
    { x: 600, y: 365, from: 3 }, { x: 740, y: 365, from: 3 },
  ];
  const lines = nodes.filter((n) => n.from !== null).map((n) => {
    const p = nodes[n.from], m = (p.y + n.y) / 2;
    return `<path class="${n.state ?? ''}" d="M${p.x} ${p.y}C${p.x} ${m} ${n.x} ${m} ${n.x} ${n.y}"/>`;
  }).join('');
  const dots = nodes.map((n) => `<g class="${n.state ?? ''}"><circle cx="${n.x}" cy="${n.y}" r="${n.from === null ? 25 : 18}"/>${n.label ? `<text ${n.state ? `x="${n.x}" y="${n.y + 53}"` : `class="side" x="${n.x + 36}" y="${n.y - 8}"`}>${n.label}</text>` : ''}</g>`).join('');
  return `<div class="crawl"><svg viewBox="0 0 800 430">${lines}${dots}</svg>
    <ul><li class="bad"><b>sitemap-http-error</b><span>list only final addresses</span></li>
    <li class="warn"><b>sitemap-noindex</b><span>“index this” and “do not” at once</span></li></ul></div>`;
}

/* A review of a change: real entries of the checklists as a diff. */
function laravelScene() {
  const row = (kind, code) => `<div class="${kind}"><s>${{ del: '−', add: '+', ctx: '' }[kind]}</s><code>${code}</code></div>`;
  return `<div class="diff"><h4>ProductController.php</h4>
    ${row('ctx', '$products = Product::query()')}
    ${row('add', '&nbsp;&nbsp;-&gt;with(<em>\'category\'</em>)')}
    ${row('ctx', '&nbsp;&nbsp;-&gt;paginate(20)')}
    ${row('add', '&nbsp;&nbsp;-&gt;withQueryString();')}
    <p class="bad"><b>High</b> N+1, filters lost on page 2</p>
    <h4>ProductResource.php</h4>
    ${row('del', 'use Filament\\Tables\\Actions\\EditAction;')}
    ${row('add', 'use Filament\\Actions\\EditAction;')}
    <p class="note"><b>v5</b> Tables\\Actions no longer exists</p></div>`;
}

/* A logo written with the names of the skills, in a field of drifting characters: runs in the page. */
async function drawAscii({ svg, words, ink, accent, height }) {
  const CELL_W = 13, CELL_H = 23, SIZE = Math.min(height * 0.95, 1000), LEFT = 900, TOP = (height - SIZE) / 2 - height * 0.03;
  const image = new Image();
  image.src = `data:image/svg+xml,${encodeURIComponent(svg.replace('<svg', '<svg width="960" height="960"'))}`;
  await image.decode();
  const cols = Math.ceil(1920 / CELL_W), rows = Math.ceil(height / CELL_H);
  // The logo is sampled once per cell, so its lines come out as whole characters.
  const small = new OffscreenCanvas(cols * 4, rows * 4).getContext('2d');
  small.drawImage(image, (LEFT / CELL_W) * 4, (TOP / CELL_H) * 4, (SIZE / CELL_W) * 4, (SIZE / CELL_H) * 4);
  const pixels = small.getImageData(0, 0, cols * 4, rows * 4).data;
  const covered = (x, y) => {
    let sum = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) sum += pixels[((y * 4 + j) * cols * 4 + x * 4 + i) * 4 + 3];
    return sum / (16 * 255);
  };
  const canvas = document.querySelector('canvas'), out = canvas.getContext('2d');
  canvas.width = 3840; canvas.height = height * 2; out.scale(2, 2);
  out.textBaseline = 'middle';
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const fade = Math.min(1, Math.max(0, (x * CELL_W - 1000) / 300)), on = covered(x, y);
    const wave = Math.sin(x * 0.055 + y * 0.21) + Math.sin(x * 0.031 - y * 0.33 + 2) + Math.sin(y * 0.52 + x * 0.012);
    const level = Math.floor(((wave + 3) / 6) * 7);
    const mark = on > 0.3;
    out.font = `${mark ? 700 : 400} 20px 'JetBrains Mono'`;
    out.fillStyle = mark ? accent : ink;
    out.globalAlpha = mark ? 0.95 : fade * 0.2;
    out.fillText(mark ? words[(x + y * 5) % words.length] : '  .:~=+*'[level], x * CELL_W, y * CELL_H + CELL_H / 2);
  }
}

/* The game from the hero of spoko.space, stopped in a good moment: runs in the page.
   Sprites, fighter and colors are the site's own (src/scripts/spaceArt.ts there). */
async function drawSpace({ height, light }) {
  const CRAB = ['00100000100', '00010001000', '00111111100', '01101110110', '11111111111', '10111111101', '10100000101', '00011011000'];
  const OCTOPUS = ['000011110000', '001111111100', '011111111110', '111001001111', '111111111111', '000110011000', '001101101100', '110000000011'];
  const SQUID = ['00100100', '01111110', '11111111', '11011011', '11111111', '00111100', '01000010', '00100100'];
  const COLOR = light ? new Map([[CRAB, '#0f9f97'], [OCTOPUS, '#8a93a3'], [SQUID, '#2f9e3b']]) : new Map([[CRAB, '#46e0d8'], [OCTOPUS, '#a3a9b5'], [SQUID, '#5fe06a']]);
  const canvas = document.querySelector('canvas'), sky = canvas.getContext('2d');
  let out = sky;
  canvas.width = 3840; canvas.height = height * 2; out.scale(2, 2);
  const at = (y, wideY) => (height < 1100 ? wideY : y);
  let state = 7; // fixed, so every run gives the same sky
  const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < height / 4; i++) {
    const size = 1.5 + random() * 3.5, x = random() * 1920, y = random() * height;
    // A star next to a letter reads as a period, so the text keeps a clear sky.
    if ((x > 90 && x < 700 && y > at(200, 100) && y < at(770, 640)) || (x > 90 && x < 1030 && y > height - at(240, 190) && y < height - at(130, 70))) continue;
    // Nor may one stick to the invader between the title and the cards, or to the ship.
    if ([[738, at(441, 315)], [165, at(925, 712)]].some(([cx, cy]) => Math.abs(x - cx) < 70 && Math.abs(y - cy) < 55)) continue;
    out.fillStyle = light ? `rgba(30,52,84,${size / 14})` : `rgba(226,237,250,${size / 6})`;
    out.fillRect(x, y, size, size);
  }
  const invader = (sprite, x, y, k, alpha = 0.95) => {
    out.fillStyle = out.shadowColor = COLOR.get(sprite); out.globalAlpha = alpha; out.shadowBlur = light ? 0 : 22;
    sprite.forEach((row, j) => [...row].forEach((cell, i) => { if (cell === '1') out.fillRect(x + (i - row.length / 2) * k, y + (j - 4) * k, k, k); }));
    out.globalAlpha = 1; out.shadowBlur = 0;
  };
  invader(OCTOPUS, 738, at(441, 315), 4.5, 0.8);
  invader(SQUID, 505, at(95, 62), 4, 0.8); invader(OCTOPUS, 1335, at(120, 48), 5); invader(CRAB, 1800, at(165, 78), 5);
  invader(CRAB, 1250, at(1150, 892), 4.5, 0.8); invader(OCTOPUS, 1735, at(1090, 880), 4, 0.7);
  // The chase is next to the text, so it is dimmed as in the hero; on a layer of its own, or the ship's parts show through each other.
  const layer = document.createElement('canvas');
  layer.width = canvas.width; layer.height = canvas.height; out = layer.getContext('2d'); out.scale(2, 2);
  // As in the hero: the ship comes in from the left, almost level, and its few shots fade with distance.
  const hit = { x: 800, y: at(880, 688) }, ship = { x: 165, y: at(925, 712) };
  const angle = Math.atan2(hit.y - ship.y, hit.x - ship.x);
  out.fillStyle = out.strokeStyle = out.shadowColor = COLOR.get(CRAB); out.shadowBlur = light ? 0 : 24; out.lineWidth = 3;
  out.globalAlpha = 0.6; out.beginPath(); out.arc(hit.x, hit.y, 34, 0, 7); out.stroke(); out.globalAlpha = 1;
  for (let i = 0; i < 18; i++) {
    const a = random() * 6.28, d = 8 + random() * 44, size = 4 + random() * 5;
    out.fillRect(hit.x + Math.cos(a) * d - size / 2, hit.y + Math.sin(a) * d - size / 2, size, size);
  }
  out.strokeStyle = light ? '#1f86e0' : '#5bb6ff'; out.shadowColor = '#5bb6ff'; out.lineCap = 'round';
  out.lineWidth = 4;
  for (let shot = 0; shot < 5; shot++) {
    const d = 75 + shot * 62;
    out.globalAlpha = 0.9 - shot * 0.17;
    out.beginPath(); out.moveTo(ship.x + Math.cos(angle) * d, ship.y + Math.sin(angle) * d);
    out.lineTo(ship.x + Math.cos(angle) * (d + 18), ship.y + Math.sin(angle) * (d + 18)); out.stroke();
  }
  out.globalAlpha = 1;
  out.shadowBlur = 0; out.translate(ship.x, ship.y); out.rotate(angle); out.scale(2.9, 2.9);
  const shape = (color, points) => { out.fillStyle = color; out.beginPath(); points.forEach(([x, y]) => out.lineTo(x, y)); out.closePath(); out.fill(); };
  shape('rgba(120,200,255,.55)', [[-10, -3.1], [-19, 0], [-10, 3.1]]);
  shape('#1f86e0', [[1, -3], [-7, -12], [-11, -11], [-6, -3]]);
  shape('#1f86e0', [[1, 3], [-7, 12], [-11, 11], [-6, 3]]);
  out.shadowColor = 'rgba(57,160,244,.7)'; out.shadowBlur = 26;
  shape('#39a0f4', [[15, 0], [2, -4.5], [-9, -4], [-12, -2.5], [-12, 2.5], [-9, 4], [2, 4.5]]);
  out.shadowBlur = 0; out.fillStyle = '#dff0ff'; out.beginPath(); out.ellipse(2.5, 0, 3, 2, 0, 0, 7); out.fill();
  sky.setTransform(1, 0, 0, 1, 0, 0); sky.globalAlpha = light ? 0.55 : 0.5; sky.drawImage(layer, 0, 0);
}

function html(set, theme, height) {
  const t = THEMES[theme], c = COLORS[set.color][theme], wide = height < 1100;
  return `<!doctype html><meta charset="utf-8"><style>
  *{margin:0;box-sizing:border-box}
  body{width:1920px;height:${height}px;overflow:hidden;position:relative;font-family:Inter,sans-serif;color:${t.ink};
    background:radial-gradient(1100px 900px at 78% 46%,${c.glow},transparent 72%),${c.bg}}
  body:before{content:'';position:absolute;inset:0;background:linear-gradient(${t.grid} 2px,transparent 2px) 0 0/64px 64px,linear-gradient(90deg,${t.grid} 2px,transparent 2px) 0 0/64px 64px}
  .left{position:absolute;left:116px;top:${wide ? 120 : 224}px;width:840px}
  .eyebrow{font-size:25px;font-weight:600;letter-spacing:.24em;text-transform:uppercase;color:${t.muted}}
  h1{font-size:${wide ? 112 : 118}px;line-height:1.02;font-weight:800;letter-spacing:-.045em;margin:34px 0 40px;white-space:nowrap}
  h1 span{display:block;padding-bottom:.12em;background:linear-gradient(100deg,${c.from},${c.to});-webkit-background-clip:text;color:transparent}
  .text{font-size:38px;line-height:1.46;color:${t.muted}} .text b{color:${t.ink};font-weight:700}
  .foot{position:absolute;left:116px;bottom:${wide ? 96 : 150}px;display:flex;align-items:center}
  .foot>div{display:flex;align-items:center;gap:22px;padding-right:44px;margin-right:44px;border-right:2px solid ${t.line}}
  .foot>div:last-child{border:0;margin:0;padding:0}
  .foot small{display:block;font-size:19px;font-weight:600;letter-spacing:.17em;text-transform:uppercase;color:${t.muted};margin-bottom:7px}
  .foot strong{font-size:33px;font-weight:700;letter-spacing:-.02em;white-space:nowrap}
  .foot i svg{height:58px;width:58px;display:block;color:${t.ink}} .foot i svg:not([fill]) {fill:currentColor}
  .foot i.wide svg{width:84px;height:84px;margin:-13px 0}
  .foot .made svg{height:40px;width:220px;display:block;color:${t.ink}}
  .stage{position:absolute;left:1010px;top:${wide ? 92 : 236}px;width:820px;transform-origin:50% 40%;
    transform:${wide ? 'scale(.93) ' : ''}perspective(2600px) rotateY(-9deg) rotateX(3deg) rotate(3deg)}
  .panel{filter:drop-shadow(0 36px 60px ${t.shadow})}
  .panel>div{position:relative;height:690px;padding:58px 52px;background:${t.panel};clip-path:polygon(0 0,calc(100% - 54px) 0,100% 54px,100% 100%,54px 100%,0 calc(100% - 54px))}
  .panel>div>*{position:relative}
  .chip{position:absolute;font:700 31px 'JetBrains Mono',monospace;padding:17px 28px;color:${theme === 'dark' ? '#04101a' : '#fff'};white-space:nowrap;
    background:${theme === 'dark' ? `linear-gradient(100deg,${c.from},${c.a})` : c.a};clip-path:polygon(0 0,calc(100% - 16px) 0,100% 16px,100% 100%,16px 100%,0 calc(100% - 16px))}
  .chip.c0{left:-44px;top:-34px}.chip.c1{right:-30px;bottom:-34px}.chip.c2{left:-70px;bottom:-34px}.chip.c3{right:-36px;top:84px}
  .panel>.deck{padding:0;height:720px;background:none;clip-path:none;display:flex;flex-direction:column;gap:30px}
  .frame{position:absolute!important;inset:0;width:100%!important;height:100%!important;fill:none;overflow:visible}
  .frame .outline{stroke:${t.line};stroke-width:2;fill:none}.frame .accent{fill:var(--c,${c.a});stroke:none}
  .set{flex:none;height:220px;display:flex;align-items:center;gap:38px;padding:0 44px;position:relative}
  .set:before{content:'';position:absolute;inset:0;z-index:-1;background:${theme === 'dark' ? '#0a0e1e' : '#fff'};clip-path:polygon(0 0,calc(100% - 36px) 0,100% 36px,100% 100%,36px 100%,0 calc(100% - 36px))}
  .set:nth-child(1){margin:0 90px 0 0}.set:nth-child(2){margin:0 45px}.set:nth-child(3){margin:0 0 0 90px}
  .set i{flex:none;width:112px;height:112px;display:grid;place-items:center;color:${theme === 'dark' ? '#04101a' : '#fff'};background:linear-gradient(135deg,var(--f),var(--t));clip-path:polygon(0 0,calc(100% - 20px) 0,100% 20px,100% 100%,20px 100%,0 calc(100% - 20px))}
  .set i svg{width:66px;height:66px}.set h3{font-size:42px;letter-spacing:-.03em;margin-bottom:8px;white-space:nowrap}.set p{font-size:28px;line-height:1.36;color:${t.muted};white-space:nowrap}
  .crawl svg{width:100%;display:block}.crawl path{fill:none;stroke:${t.line};stroke-width:4}.crawl circle{fill:${c.a}}
  .crawl text{font:600 25px 'JetBrains Mono',monospace;fill:${t.muted};text-anchor:middle}
  .crawl .side{text-anchor:start}.crawl .bad circle{fill:${t.bad}}.crawl .bad text{fill:${t.bad}}.crawl path.bad{stroke:${t.bad}}.crawl .warn circle{fill:${t.warn}}.crawl .warn text{fill:${t.warn}}.crawl path.warn{stroke:${t.warn}}
  .crawl ul{list-style:none;padding:0;margin-top:22px}.crawl li{display:flex;align-items:baseline;gap:22px;padding:11px 0;border-top:2px solid ${t.line};white-space:nowrap}
  .crawl b{font:700 27px 'JetBrains Mono',monospace}.crawl li.bad b{color:${t.bad}}.crawl li.warn b{color:${t.warn}}.crawl span{font-size:25px;color:${t.muted}}
  .diff h4{font:600 26px 'JetBrains Mono',monospace;color:${t.muted};padding:4px 0 16px}
  .diff div{display:flex;font:500 27px/1.75 'JetBrains Mono',monospace;margin:0 -52px;padding:0 52px;white-space:nowrap;font-variant-ligatures:none}.diff s{text-decoration:none;width:34px;font-weight:700}
  .diff code{font:inherit}.diff em{font-style:normal;color:${t.warn}}.diff .add{background:${t.good}22}.diff .add s{color:${t.good}}.diff .del{background:${t.bad}22}.diff .del s{color:${t.bad}}
  .diff p{font-size:28px;font-weight:600;margin:18px 0 38px}.diff p b{display:inline-block;font-size:23px;padding:6px 14px;margin-right:14px;color:${theme === 'dark' ? '#04101a' : '#fff'};background:${t.bad}}.diff p.note b{background:${c.a}}
  canvas{position:absolute;inset:0;width:100%;height:100%}
  .on-ascii .stage{left:1130px;top:${wide ? 268 : 500}px;width:820px;transform:${wide ? 'scale(.68)' : 'scale(.74)'} perspective(2600px) rotateY(-9deg) rotateX(3deg) rotate(3deg)}
  </style><body${set.ascii ? ' class="on-ascii"' : ''}>${set.ascii || set.space ? '<canvas></canvas>' : ''}
  <div class="left"><div class="eyebrow">Agent skills</div><h1>Spoko<span>${set.title}</span></h1><div class="text">${set.text}</div></div>
  <div class="stage"><div class="panel">${set.scene(theme)}${set.space ? '' : frame(820, 690, 54, 44)}</div>${set.chips.map((s, i) => (s ? `<div class="chip c${i}">${s}</div>` : '')).join('')}</div>
  <div class="foot">${set.foot.map(([icon, label, name, cls = '']) => `<div><i class="${cls}">${logo(icon)}</i><span><small>${label}</small><strong>${name}</strong></span></div>`).join('')}
    <div class="made"><span><small>Made by</small>${logo('spoko-space')}</span></div></div>`;
}

const wanted = process.argv[2] ? [process.argv[2]] : Object.keys(SETS);
const unknown = wanted.find((name) => !Object.hasOwn(SETS, name));
if (unknown) throw new Error(`Unknown set "${unknown}": use ${Object.keys(SETS).join(', ')}`);

const browser = await chromium.launch();
await Promise.all(wanted.flatMap((name) => [['light', 1280], ['dark', 1280], ['social', 960]].map(async ([kind, height]) => {
  const page = await browser.newPage({ viewport: { width: 1920, height } });
  await page.setContent(html(SETS[name], kind === 'light' ? 'light' : 'dark', height));
  await page.evaluate(() => document.fonts.ready);
  const { ascii, space, color } = SETS[name], theme = kind === 'light' ? 'light' : 'dark';
  if (ascii) await page.evaluate(drawAscii, { svg: logo(ascii.logo), words: ascii.words, ink: THEMES[theme].ink, accent: COLORS[color][theme].a, height });
  if (space) await page.evaluate(drawSpace, { height, light: theme === 'light' });
  const picture = sharp(await page.screenshot());
  const file = join(HERE, `${name}-${kind}.${kind === 'social' ? 'png' : 'webp'}`);
  await (kind === 'social' ? picture.resize(1280, 640).png({ compressionLevel: 9 }) : picture.webp({ quality: 88 })).toFile(file);
  console.log(file);
})));
await browser.close();
