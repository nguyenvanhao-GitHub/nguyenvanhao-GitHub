import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'profile', 'config.json');
const DATA_PATH = path.join(ROOT, 'profile', 'data', 'github.json');
const CARDS_DIR = path.join(ROOT, 'profile', 'cards');
const README_PATH = path.join(ROOT, 'README.md');
const FONT_REGULAR_PATH = path.join(ROOT, 'profile', 'fonts', 'JetBrainsMono-Regular.ttf');
const FONT_BOLD_PATH = path.join(ROOT, 'profile', 'fonts', 'JetBrainsMono-Bold.ttf');

const [configRaw, fontRegularBuf, fontBoldBuf] = await Promise.all([
  fs.readFile(CONFIG_PATH, 'utf8'),
  fs.readFile(FONT_REGULAR_PATH),
  fs.readFile(FONT_BOLD_PATH)
]);
const config = JSON.parse(configRaw);

let fetchedData = null;
try {
  fetchedData = JSON.parse(await fs.readFile(DATA_PATH, 'utf8'));
} catch {
  fetchedData = null;
}

const isLiveData = Boolean(fetchedData);
const githubData = fetchedData ?? buildSampleData(config.username);

// ---------------------------------------------------------------------------
// Helpers: XML escaping, hashing, colour blending, seeded PRNG
// ---------------------------------------------------------------------------
function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function shortHash(text) {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 7);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16)
  ];
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + [clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function mixHex(c1, c2, t) {
  const [r1, g1, b1] = hexToRgb(c1);
  const [r2, g2, b2] = hexToRgb(c2);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

function sevenShades(squares) {
  // 0: empty, 1..6: 6 accent shades from faint to full
  const [s0, s1, s2, s3, s4] = squares;
  return [
    s0,
    s1,
    mixHex(s1, s2, 0.5),
    s2,
    mixHex(s2, s3, 0.5),
    s3,
    s4
  ];
}

function formatNum(n) {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function formatDateShort(iso) {
  if (!iso) return '—';
  const d = new Date(iso + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

function wrapText(text, maxChars) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ' ' + w;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// ---------------------------------------------------------------------------
// Sample data (used strictly when profile/data/github.json does not exist)
// ---------------------------------------------------------------------------
function buildSampleData(username) {
  const rand = mulberry32(20261224);
  const weeks = [];
  const totalWeeks = 53;
  const endDate = new Date('2026-12-24T00:00:00Z');
  const startDate = new Date(endDate);
  startDate.setUTCDate(endDate.getUTCDate() - (totalWeeks * 7 - 1));

  // Inject a clear 19-day longest streak and a 6-day current streak
  const streakStartIdx = 220;
  const streakLen = 19;
  const totalDays = totalWeeks * 7;

  let totalContributions = 0;
  for (let w = 0; w < totalWeeks; w++) {
    const contributionDays = [];
    for (let d = 0; d < 7; d++) {
      const idx = w * 7 + d;
      const dt = new Date(startDate);
      dt.setUTCDate(startDate.getUTCDate() + idx);
      const iso = dt.toISOString().slice(0, 10);

      let count = 0;
      if (idx >= streakStartIdx && idx < streakStartIdx + streakLen) {
        count = 3 + Math.floor(rand() * 8);
      } else if (idx >= totalDays - 6) {
        count = 2 + Math.floor(rand() * 5);
      } else {
        const r = rand();
        if (r > 0.58) count = 1 + Math.floor(rand() * 3);
        if (r > 0.84) count = 4 + Math.floor(rand() * 6);
        if (r > 0.95) count = 10 + Math.floor(rand() * 5);
      }
      totalContributions += count;
      contributionDays.push({ date: iso, contributionCount: count, weekday: d });
    }
    weeks.push({ contributionDays });
  }

  const flatDays = weeks.flatMap((w) => w.contributionDays);
  const longestStart = flatDays[streakStartIdx].date;
  const longestEnd = flatDays[streakStartIdx + streakLen - 1].date;
  const currentStart = flatDays[totalDays - 6].date;
  const currentEnd = flatDays[totalDays - 1].date;

  return {
    sample: true,
    username,
    stats: {
      commits: 412,
      prs: 28,
      issues: 19,
      stars: 34,
      repos: 14,
      followers: 18
    },
    languages: [
      { name: 'Java', pct: 48 },
      { name: 'TypeScript', pct: 24 },
      { name: 'JavaScript', pct: 13 },
      { name: 'HTML', pct: 8 },
      { name: 'CSS', pct: 4 },
      { name: 'SQL', pct: 3 }
    ],
    calendar: {
      totalContributions,
      weeks,
      currentStreak: { count: 6, start: currentStart, end: currentEnd },
      longestStreak: { count: streakLen, start: longestStart, end: longestEnd }
    }
  };
}

// ---------------------------------------------------------------------------
// Font subsetting cache (JetBrains Mono Regular & Bold -> base64 woff2)
// ---------------------------------------------------------------------------
const fontCache = new Map();

async function buildFontStyle(usedText) {
  const uniqueChars = [...new Set((' ' + usedText).split(''))].sort().join('');
  let entry = fontCache.get(uniqueChars);
  if (!entry) {
    const [regWoff2, boldWoff2] = await Promise.all([
      subsetFont(fontRegularBuf, uniqueChars, { targetFormat: 'woff2' }),
      subsetFont(fontBoldBuf, uniqueChars, { targetFormat: 'woff2' })
    ]);
    entry = {
      regular: regWoff2.toString('base64'),
      bold: boldWoff2.toString('base64')
    };
    fontCache.set(uniqueChars, entry);
  }
  return `
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 400;
  src: url('data:font/woff2;base64,${entry.regular}') format('woff2');
}
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 700;
  src: url('data:font/woff2;base64,${entry.bold}') format('woff2');
}`;
}

// ---------------------------------------------------------------------------
// Simple Icons + clean line-icon fallbacks
// ---------------------------------------------------------------------------
const iconBySlug = new Map();
for (const val of Object.values(simpleIcons)) {
  if (val && typeof val === 'object' && val.slug && val.path) {
    iconBySlug.set(val.slug.toLowerCase(), val.path);
  }
}

const LINE_ICONS = {
  java: `
    <path d="M5 11h10v4a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4v-4Z" />
    <path d="M15 12h2a2 2 0 0 1 0 4h-2" />
    <path d="M4 21h14" />
    <path d="M8 7c0-1.5 1.5-2 1.5-3.5" />
    <path d="M12 7c0-1.5 1.5-2 1.5-3.5" />
  `,
  linkedin: `
    <rect x="3" y="3" width="18" height="18" rx="3" />
    <path d="M8 11v6" />
    <circle cx="8" cy="8" r="0.8" fill="currentColor" />
    <path d="M12 17v-6" />
    <path d="M12 13a2.5 2.5 0 0 1 5 0v4" />
  `,
  css: `
    <path d="M4 3h16l-1.6 15L12 21l-6.4-3L4 3Z" />
    <path d="M8 8h8l-.5 4H9.5" />
    <path d="M9.5 12l.4 3 2.1.7 2.1-.7.3-3" />
  `,
  default: `
    <rect x="3" y="3" width="18" height="18" rx="3" />
    <path d="M9 9l-3 3 3 3" />
    <path d="M15 9l3 3-3 3" />
  `
};

function renderIcon(slug, x, y, size, color) {
  const key = String(slug || '').toLowerCase();
  const siPath = iconBySlug.get(key);
  const scale = size / 24;
  if (siPath) {
    return `<g transform="translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${scale.toFixed(4)})"><path d="${siPath}" fill="${color}" /></g>`;
  }
  const line = LINE_ICONS[key] || LINE_ICONS.default;
  return `<g transform="translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${scale.toFixed(4)})" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" color="${color}">${line}</g>`;
}

// ---------------------------------------------------------------------------
// 5x7 Pixel Font for Header Name (A-Z, 0-9, space, hyphen, underscore)
// ---------------------------------------------------------------------------
const PIXEL_FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  ' ': ['000', '000', '000', '000', '000', '000', '000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000']
};

// ---------------------------------------------------------------------------
// Photo -> 40x40 face mosaic matrix using sharp
// ---------------------------------------------------------------------------
async function loadPhotoMosaic() {
  const photoPath = path.resolve(ROOT, config.photo);
  const size = 40;
  const { data } = await sharp(photoPath)
    .resize(size, size, { fit: 'cover', position: 'attention' })
    .grayscale()
    .normalize()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Sample border pixels to estimate plain background luminance
  const borderVals = [];
  for (let i = 0; i < size; i++) {
    borderVals.push(data[i]); // top
    borderVals.push(data[(size - 1) * size + i]); // bottom
    borderVals.push(data[i * size]); // left
    borderVals.push(data[i * size + (size - 1)]); // right
  }
  borderVals.sort((a, b) => a - b);
  const bgMedian = borderVals[Math.floor(borderVals.length / 2)];
  const bgStd = Math.sqrt(
    borderVals.reduce((s, v) => s + (v - bgMedian) ** 2, 0) / borderVals.length
  );
  const hasPlainBg = bgStd < 38;

  // Build 40x40 grid of { lum: 0..255, isBg: boolean }
  const grid = [];
  for (let r = 0; r < size; r++) {
    const row = [];
    for (let c = 0; c < size; c++) {
      const lum = data[r * size + c];
      const dx = (c - (size - 1) / 2) / (size / 2);
      const dy = (r - (size - 1) / 2) / (size / 2);
      const dist = Math.sqrt(dx * dx + dy * dy);
      const nearBg = hasPlainBg && Math.abs(lum - bgMedian) < 22 && dist > 0.62;
      row.push({ lum, isBg: nearBg || dist > 1.28 });
    }
    grid.push(row);
  }
  return grid;
}

const photoGrid = await loadPhotoMosaic();

// ---------------------------------------------------------------------------
// SVG Wrapper Helper
// ---------------------------------------------------------------------------
async function wrapSvg({ width, height, theme, styles, body, usedText }) {
  const fontCss = await buildFontStyle(usedText);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">
  <style>
${fontCss}
    text { font-family: 'JetBrains Mono', monospace; }
${styles}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
    }
  </style>
  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="14" fill="${theme.card}" stroke="${theme.border}" stroke-width="2" />
${body}
</svg>
`;
}

function sampleBadge(x, y, theme) {
  return `
  <g transform="translate(${x}, ${y})">
    <rect x="0" y="0" width="96" height="22" rx="5" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1" />
    <rect x="8" y="7" width="8" height="8" rx="2" fill="${theme.squares[3]}" />
    <text x="22" y="15" font-size="10.5" fill="${theme.secondary}">Sample data</text>
  </g>`;
}

// ---------------------------------------------------------------------------
// 1. HEADER CARD (1280 x 420)
// ---------------------------------------------------------------------------
async function renderHeader(mode) {
  const theme = config.theme[mode];
  const shades = sevenShades(theme.squares);
  const width = 1280;
  const height = 420;

  // Left: 40x40 face mosaic (7px square + 1.5px gap = 8.5px pitch -> 338.5px)
  const cell = 7;
  const gap = 1.5;
  const pitch = cell + gap;
  const ox = 42;
  const oy = 41;

  const faceRects = [];
  for (let r = 0; r < 40; r++) {
    for (let c = 0; c < 40; c++) {
      const px = photoGrid[r][c];
      let shadeIdx = 0;
      if (!px.isBg) {
        const norm = px.lum / 255; // 0 = dark, 1 = bright
        // Flip shades between light and dark mode so face always reads naturally
        const intensity = mode === 'light' ? (1 - norm) : norm;
        shadeIdx = 1 + Math.min(5, Math.floor(intensity * 6));
      }
      const x = (ox + c * pitch).toFixed(1);
      const y = (oy + r * pitch).toFixed(1);
      const delay = ((r + c) * 0.016).toFixed(2);
      faceRects.push(
        `<rect class="m" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="1.6" fill="${shades[shadeIdx]}" style="animation-delay:${delay}s" />`
      );
    }
  }

  // Right: 5x7 pixel font name on a contribution-graph grid
  const rawName = (config.shortName || 'DEV').toUpperCase().slice(0, 8);
  const glyphCols = [];
  for (let i = 0; i < rawName.length; i++) {
    const ch = rawName[i];
    const glyph = PIXEL_FONT_5X7[ch] || PIXEL_FONT_5X7[' '];
    const gw = glyph[0].length;
    for (let c = 0; c < gw; c++) {
      const colBits = [];
      for (let r = 0; r < 7; r++) colBits.push(glyph[r][c] === '1');
      glyphCols.push(colBits);
    }
    if (i < rawName.length - 1) {
      glyphCols.push([false, false, false, false, false, false, false]);
    }
  }

  const gridCols = Math.max(44, glyphCols.length + 4);
  const gridRows = 11;
  const colOffset = Math.floor((gridCols - glyphCols.length) / 2);
  const rowOffset = 2;

  const gx = 424;
  const gy = 54;
  const gCell = 14.5;
  const gGap = 3.5;
  const gPitch = gCell + gGap;

  const rand = mulberry32(4207);
  const nameRects = [];
  for (let r = 0; r < gridRows; r++) {
    for (let c = 0; c < gridCols; c++) {
      const x = (gx + c * gPitch).toFixed(1);
      const y = (gy + r * gPitch).toFixed(1);
      const gc = c - colOffset;
      const gr = r - rowOffset;
      const isLetter = gc >= 0 && gc < glyphCols.length && gr >= 0 && gr < 7 && glyphCols[gc][gr];

      // Initial random contribution graph level
      const rVal = rand();
      const bgLevel = rVal < 0.56 ? 0 : rVal < 0.85 ? 1 : 2;
      const bgFill = theme.squares[bgLevel];

      if (isLetter) {
        const delay = (0.35 + c * 0.032).toFixed(2);
        const sweepDelay = (1.6 + c * 0.035 + r * 0.02).toFixed(2);
        nameRects.push(
          `<rect x="${x}" y="${y}" width="${gCell}" height="${gCell}" rx="3" fill="${bgFill}" />`,
          `<rect class="lt" x="${x}" y="${y}" width="${gCell}" height="${gCell}" rx="3" fill="${theme.squares[4]}" style="animation-delay:${delay}s" />`,
          `<rect class="sw" x="${x}" y="${y}" width="${gCell}" height="${gCell}" rx="3" fill="${mode === 'dark' ? '#FFFFFF' : '#FFF4F2'}" style="animation-delay:${sweepDelay}s" />`
        );
      } else {
        const delay = ((c * 0.012 + r * 0.02)).toFixed(2);
        nameRects.push(
          `<rect class="bgq" x="${x}" y="${y}" width="${gCell}" height="${gCell}" rx="3" fill="${bgFill}" style="animation-delay:${delay}s" />`
        );
      }
    }
  }

  const roleLines = wrapText(config.role, 56);
  const roleY = 296;
  const roleSvg = roleLines
    .map((line, i) => `<text class="fade" x="424" y="${roleY + i * 28}" font-size="19" font-weight="700" fill="${theme.text}" style="animation-delay:${(1.1 + i * 0.15).toFixed(2)}s">${esc(line)}</text>`)
    .join('\n  ');

  const metaY = roleY + roleLines.length * 28 + 18;
  const metaText = `${config.location}   ·   @${config.username}`;

  const styles = `
    .m { animation: popIn 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
    .bgq { animation: bgFade 12s ease-in-out infinite; }
    .lt { animation: letterLit 12s ease-in-out infinite; }
    .sw { opacity: 0; animation: sweepGlow 12s ease-in-out infinite; }
    .fade { animation: textIn 12s ease-in-out infinite; }
    @keyframes popIn {
      0%, 2% { opacity: 0; }
      12%, 85% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
    @keyframes bgFade {
      0% { opacity: 0.25; }
      10%, 84% { opacity: 1; }
      94%, 100% { opacity: 0.25; }
    }
    @keyframes letterLit {
      0%, 6% { opacity: 0; }
      16%, 84% { opacity: 1; }
      92%, 100% { opacity: 0; }
    }
    @keyframes sweepGlow {
      0%, 24% { opacity: 0; }
      30% { opacity: 0.55; }
      37%, 100% { opacity: 0; }
    }
    @keyframes textIn {
      0%, 8% { opacity: 0; }
      18%, 85% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
  `;

  const body = `
  <rect x="34" y="33" width="354" height="354" rx="10" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.5" />
  <g>${faceRects.join('')}</g>
  <g>${nameRects.join('')}</g>
  ${roleSvg}
  <g class="fade" style="animation-delay:1.4s">
    <rect x="424" y="${metaY - 12}" width="10" height="10" rx="2" fill="${theme.squares[3]}" />
    <text x="444" y="${metaY - 2}" font-size="14" fill="${theme.secondary}">${esc(metaText)}</text>
  </g>
`;

  return wrapSvg({
    width,
    height,
    theme,
    styles,
    body,
    usedText: config.role + metaText
  });
}

// ---------------------------------------------------------------------------
// 2. ABOUT CARD (git log --graph, 1280 x 268)
// ---------------------------------------------------------------------------
async function renderAbout(mode) {
  const theme = config.theme[mode];
  const entries = config.about.slice(0, 4);
  const width = 1280;
  const rowH = 44;
  const startY = 82;
  const height = startY + entries.length * rowH + 22;

  const lineTop = startY - 6;
  const lineBottom = startY + (entries.length - 1) * rowH - 6;
  const lineLen = Math.max(1, lineBottom - lineTop);

  const usedParts = ['$ git log --graph --oneline', '(HEAD -> main)'];
  const rowsSvg = entries.map((item, idx) => {
    const y = startY + idx * rowH;
    const hash = shortHash(`${item.message}|${item.date}`);
    const delay = (0.25 + idx * 0.28).toFixed(2);
    const isHead = idx === 0;
    const msgX = isHead ? 320 : 178;

    usedParts.push(hash, item.message, item.date);

    return `
  <g class="commit" style="animation-delay:${delay}s">
    <rect x="42" y="${y - 12}" width="12" height="12" rx="3" fill="${isHead ? theme.squares[4] : theme.squares[2]}" stroke="${theme.card}" stroke-width="2" />
    <text x="74" y="${y - 1}" font-size="14" font-weight="700" fill="${theme.squares[3]}">${esc(hash)}</text>
    ${isHead ? `
    <rect x="150" y="${y - 17}" width="154" height="22" rx="5" fill="${theme.squares[0]}" stroke="${theme.squares[3]}" stroke-width="1.2" />
    <text x="160" y="${y - 2}" font-size="12.5" font-weight="700" fill="${theme.squares[4]}">(HEAD -&gt; main)</text>` : ''}
    <text x="${msgX}" y="${y - 1}" font-size="14.5" fill="${theme.text}">${esc(item.message)}</text>
    <text x="1236" y="${y - 1}" font-size="13" fill="${theme.secondary}" text-anchor="end">${esc(item.date)}</text>
  </g>`;
  }).join('');

  const styles = `
    .branch { stroke-dasharray: ${lineLen}; stroke-dashoffset: 0; animation: drawLine 12s ease-in-out infinite; }
    .commit { animation: commitIn 12s ease-in-out infinite; }
    @keyframes drawLine {
      0%, 2% { stroke-dashoffset: ${lineLen}; }
      20%, 84% { stroke-dashoffset: 0; }
      93%, 100% { stroke-dashoffset: ${lineLen}; }
    }
    @keyframes commitIn {
      0%, 2% { opacity: 0; transform: translateX(-8px); }
      12%, 85% { opacity: 1; transform: translateX(0); }
      93%, 100% { opacity: 0; transform: translateX(-8px); }
    }
  `;

  const body = `
  <rect x="38" y="28" width="10" height="10" rx="2" fill="${theme.squares[3]}" />
  <text x="58" y="38" font-size="13" font-weight="700" fill="${theme.secondary}">$ git log --graph --oneline</text>
  <line x1="48" y1="${lineTop}" x2="48" y2="${lineBottom}" stroke="${theme.squares[2]}" stroke-width="3" stroke-linecap="round" class="branch" />
  ${rowsSvg}
`;

  return wrapSvg({
    width,
    height,
    theme,
    styles,
    body,
    usedText: usedParts.join('')
  });
}

// ---------------------------------------------------------------------------
// 3. STACK CARD (8 square tiles per row, 1280 wide)
// ---------------------------------------------------------------------------
async function renderStack(mode) {
  const theme = config.theme[mode];
  const tools = config.stack.slice(0, 16);
  const cols = 8;
  const rows = Math.ceil(tools.length / cols);
  const tileW = 136;
  const tileH = 104;
  const gapX = 16;
  const gapY = 16;
  const padX = 40;
  const startY = 66;
  const width = 1280;
  const height = startY + rows * tileH + (rows - 1) * gapY + 34;

  const usedParts = ['TECH STACK', `${tools.length} tools`];

  const tilesSvg = tools.map((tool, i) => {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const x = padX + c * (tileW + gapX);
    const y = startY + r * (tileH + gapY);
    const delay = (0.1 + i * 0.08).toFixed(2);
    const accentColor = theme.squares[3 + (i % 2)];
    usedParts.push(tool.name);

    return `
  <g class="tile" style="animation-delay:${delay}s; transform-origin:${x + tileW / 2}px ${y + tileH / 2}px">
    <rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="10" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1.4" />
    <rect x="${x + 10}" y="${y + 10}" width="6" height="6" rx="1.5" fill="${accentColor}" />
    ${renderIcon(tool.icon, x + (tileW - 32) / 2, y + 20, 32, theme.text)}
    <text x="${x + tileW / 2}" y="${y + 82}" font-size="12.5" font-weight="700" fill="${theme.text}" text-anchor="middle">${esc(tool.name)}</text>
  </g>`;
  }).join('');

  const styles = `
    .tile { animation: flipTile 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
    @keyframes flipTile {
      0%, 2% { opacity: 0; transform: scaleX(0.15) scaleY(0.85); }
      11%, 85% { opacity: 1; transform: scaleX(1) scaleY(1); }
      93%, 100% { opacity: 0; transform: scaleX(0.15) scaleY(0.85); }
    }
  `;

  const body = `
  <rect x="40" y="28" width="10" height="10" rx="2" fill="${theme.squares[3]}" />
  <text x="60" y="38" font-size="13" font-weight="700" fill="${theme.secondary}">TECH STACK</text>
  <text x="1240" y="38" font-size="12.5" fill="${theme.secondary}" text-anchor="end">${tools.length} tools</text>
  ${tilesSvg}
`;

  return wrapSvg({
    width,
    height,
    theme,
    styles,
    body,
    usedText: usedParts.join('')
  });
}

// ---------------------------------------------------------------------------
// 4. STATS CARD (half width 630 x 330, stacked block towers on log scale)
// ---------------------------------------------------------------------------
async function renderStats(mode) {
  const theme = config.theme[mode];
  const width = 630;
  const height = 330;

  const s = githubData.stats;
  const items = [
    { label: 'Commits', value: s.commits },
    { label: 'PRs', value: s.prs },
    { label: 'Issues', value: s.issues },
    { label: 'Stars', value: s.stars },
    { label: 'Repos', value: s.repos }
  ];

  const maxBlocks = 10;
  const blockW = 54;
  const blockH = 14;
  const blockGap = 4;
  const baseY = 266;
  const colSpacing = 110;
  const startX = 68;

  const usedParts = ['STATS', isLiveData ? '' : 'Sample data', 'log scale'];
  const towersSvg = items.map((item, colIdx) => {
    const x = startX + colIdx * colSpacing;
    const val = Math.max(0, Number(item.value) || 0);
    // Log scale so small numbers (1, 2, 14) still show visible towers
    const blocks = val === 0 ? 1 : Math.max(2, Math.min(maxBlocks, Math.round(Math.log10(val + 1) * 3.4)));
    const valStr = formatNum(val);
    usedParts.push(item.label, valStr);

    const blockRects = [];
    for (let b = 0; b < maxBlocks; b++) {
      const y = baseY - (b + 1) * (blockH + blockGap);
      if (b < blocks) {
        const shadeIdx = Math.min(4, 1 + Math.floor((b / Math.max(1, blocks - 1)) * 3.4));
        const fill = val === 0 ? theme.squares[0] : theme.squares[shadeIdx];
        const delay = (0.15 + colIdx * 0.14 + b * 0.06).toFixed(2);
        blockRects.push(
          `<rect class="blk" x="${x}" y="${y}" width="${blockW}" height="${blockH}" rx="3.5" fill="${fill}" style="animation-delay:${delay}s" />`
        );
      } else {
        blockRects.push(
          `<rect x="${x}" y="${y}" width="${blockW}" height="${blockH}" rx="3.5" fill="${theme.squares[0]}" opacity="0.35" />`
        );
      }
    }

    const numY = baseY - blocks * (blockH + blockGap) - 8;
    const numDelay = (0.25 + colIdx * 0.14 + blocks * 0.06).toFixed(2);

    return `
  <g>
    ${blockRects.join('\n    ')}
    <text class="num" x="${x + blockW / 2}" y="${numY}" font-size="14" font-weight="700" fill="${theme.text}" text-anchor="middle" style="animation-delay:${numDelay}s">${esc(valStr)}</text>
    <text x="${x + blockW / 2}" y="${baseY + 24}" font-size="12.5" fill="${theme.secondary}" text-anchor="middle">${esc(item.label)}</text>
  </g>`;
  }).join('');

  const styles = `
    .blk { animation: dropIn 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
    .num { animation: popNum 12s ease-in-out infinite; }
    @keyframes dropIn {
      0%, 2% { opacity: 0; transform: translateY(-18px); }
      10%, 85% { opacity: 1; transform: translateY(0); }
      93%, 100% { opacity: 0; transform: translateY(-10px); }
    }
    @keyframes popNum {
      0%, 4% { opacity: 0; }
      14%, 85% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
  `;

  const body = `
  <rect x="30" y="26" width="10" height="10" rx="2" fill="${theme.squares[3]}" />
  <text x="50" y="36" font-size="13" font-weight="700" fill="${theme.secondary}">STATS</text>
  ${isLiveData
    ? `<text x="600" y="36" font-size="11.5" fill="${theme.secondary}" text-anchor="end">log scale</text>`
    : sampleBadge(504, 20, theme)}
  ${towersSvg}
`;

  return wrapSvg({
    width,
    height,
    theme,
    styles,
    body,
    usedText: usedParts.join('')
  });
}

// ---------------------------------------------------------------------------
// 5. LANGUAGES CARD (half width 630 x 330, 10x10 grid = 1% per square)
// ---------------------------------------------------------------------------
async function renderLanguages(mode) {
  const theme = config.theme[mode];
  const width = 630;
  const height = 330;

  // Normalize top 6 languages to sum to exactly 100 squares
  const rawLangs = (githubData.languages || []).slice(0, 6);
  const totalPct = rawLangs.reduce((s, l) => s + l.pct, 0) || 100;
  const langs = rawLangs.map((l) => ({
    name: l.name,
    raw: (l.pct / totalPct) * 100,
    count: Math.floor((l.pct / totalPct) * 100)
  }));
  let rem = 100 - langs.reduce((s, l) => s + l.count, 0);
  const byFrac = [...langs].sort((a, b) => (b.raw - b.count) - (a.raw - a.count));
  for (let i = 0; i < rem && i < byFrac.length; i++) byFrac[i].count += 1;

  // Cohesive 6-color palette derived from the theme squares
  const langPalette = mode === 'light'
    ? [theme.squares[4], theme.squares[3], theme.squares[2], '#C84B31', theme.squares[1], '#8C5A54']
    : [theme.squares[4], theme.squares[3], theme.squares[2], '#FF8A65', theme.squares[1], '#8E5B58'];

  const cellAssignments = [];
  langs.forEach((l, idx) => {
    for (let k = 0; k < l.count; k++) cellAssignments.push(idx);
  });
  while (cellAssignments.length < 100) cellAssignments.push(0);

  const gx = 36;
  const gy = 72;
  const cell = 19;
  const gap = 3.5;
  const pitch = cell + gap;

  const gridRects = [];
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = (gx + c * pitch).toFixed(1);
    const y = (gy + r * pitch).toFixed(1);
    const color = langPalette[cellAssignments[i] % langPalette.length];
    const delay = (0.08 + i * 0.018).toFixed(2);
    gridRects.push(
      `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3.5" fill="${theme.squares[0]}" />`,
      `<rect class="lq" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3.5" fill="${color}" style="animation-delay:${delay}s" />`
    );
  }

  const usedParts = ['LANGUAGES', isLiveData ? '' : 'Sample data', '1 square = 1%'];
  const legendSvg = langs.map((l, idx) => {
    const ly = 84 + idx * 36;
    const color = langPalette[idx % langPalette.length];
    const pctStr = `${l.count}%`;
    const delay = (0.3 + idx * 0.14).toFixed(2);
    usedParts.push(l.name, pctStr);
    return `
  <g class="leg" style="animation-delay:${delay}s">
    <rect x="292" y="${ly - 12}" width="14" height="14" rx="3" fill="${color}" />
    <text x="316" y="${ly}" font-size="14" font-weight="700" fill="${theme.text}">${esc(l.name)}</text>
    <text x="594" y="${ly}" font-size="13.5" fill="${theme.secondary}" text-anchor="end">${esc(pctStr)}</text>
  </g>`;
  }).join('');

  const styles = `
    .lq { animation: fillSq 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
    .leg { animation: legIn 12s ease-in-out infinite; }
    @keyframes fillSq {
      0%, 2% { opacity: 0; }
      10%, 85% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
    @keyframes legIn {
      0%, 4% { opacity: 0; }
      14%, 85% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
  `;

  const body = `
  <rect x="30" y="26" width="10" height="10" rx="2" fill="${theme.squares[3]}" />
  <text x="50" y="36" font-size="13" font-weight="700" fill="${theme.secondary}">LANGUAGES</text>
  ${isLiveData
    ? `<text x="600" y="36" font-size="11.5" fill="${theme.secondary}" text-anchor="end">1 square = 1%</text>`
    : sampleBadge(504, 20, theme)}
  <g>${gridRects.join('')}</g>
  ${legendSvg}
`;

  return wrapSvg({
    width,
    height,
    theme,
    styles,
    body,
    usedText: usedParts.join('')
  });
}

// ---------------------------------------------------------------------------
// 6. STREAK CARD (1280 x 264, full year graph + longest streak highlight)
// ---------------------------------------------------------------------------
async function renderStreak(mode) {
  const theme = config.theme[mode];
  const width = 1280;
  const height = 264;

  const cal = githubData.calendar;
  const weeks = (cal.weeks || []).slice(-53);
  const longest = cal.longestStreak || { count: 0, start: null, end: null };
  const current = cal.currentStreak || { count: 0, start: null, end: null };

  const allCounts = weeks.flatMap((w) => w.contributionDays.map((d) => d.contributionCount));
  const maxCount = Math.max(1, ...allCounts);

  const gx = 40;
  const gy = 84;
  const cell = 12;
  const gap = 3;
  const pitch = cell + gap;

  let streakOrder = 0;
  const dayRects = [];
  for (let w = 0; w < weeks.length; w++) {
    const days = weeks[w].contributionDays;
    for (let d = 0; d < days.length; d++) {
      const day = days[d];
      const x = (gx + w * pitch).toFixed(1);
      const y = (gy + d * pitch).toFixed(1);
      const c = day.contributionCount || 0;
      const lvl = c === 0 ? 0 : Math.min(3, 1 + Math.floor((c / maxCount) * 2.9));
      const baseDelay = (w * 0.02 + d * 0.015).toFixed(2);

      const inLongest = longest.start && longest.end && day.date >= longest.start && day.date <= longest.end && c > 0;
      dayRects.push(
        `<rect class="day" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${theme.squares[lvl]}" style="animation-delay:${baseDelay}s" />`
      );
      if (inLongest) {
        const sDelay = (1.35 + streakOrder * 0.08).toFixed(2);
        streakOrder += 1;
        dayRects.push(
          `<rect class="stq" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${theme.squares[4]}" style="animation-delay:${sDelay}s" />`
        );
      }
    }
  }

  const firstDate = weeks[0]?.contributionDays[0]?.date;
  const lastWeek = weeks[weeks.length - 1];
  const lastDate = lastWeek?.contributionDays[lastWeek.contributionDays.length - 1]?.date;

  const totalStr = formatNum(cal.totalContributions || 0);
  const totalRange = `${formatDateShort(firstDate)} – ${formatDateShort(lastDate)}`;
  const curStr = `${current.count || 0} days`;
  const curRange = current.count > 0 ? `${formatDateShort(current.start)} – ${formatDateShort(current.end)}` : 'No active streak';
  const longStr = `${longest.count || 0} days`;
  const longRange = longest.count > 0 ? `${formatDateShort(longest.start)} – ${formatDateShort(longest.end)}` : '—';

  const usedParts = [
    'CONTRIBUTIONS & STREAK',
    isLiveData ? '' : 'Sample data',
    'Less', 'More', 'Longest streak highlighted',
    'TOTAL', totalStr, totalRange,
    'CURRENT STREAK', curStr, curRange,
    'LONGEST STREAK', longStr, longRange
  ];

  const styles = `
    .day { animation: dayIn 12s ease-in-out infinite; }
    .stq { animation: streakLit 12s ease-in-out infinite; }
    .stat { animation: statIn 12s ease-in-out infinite; }
    @keyframes dayIn {
      0%, 2% { opacity: 0; }
      10%, 85% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
    @keyframes streakLit {
      0%, 8% { opacity: 0; }
      18%, 85% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
    @keyframes statIn {
      0%, 4% { opacity: 0; }
      15%, 85% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
  `;

  const legendX = 40;
  const legendY = 212;
  const legendSquares = theme.squares
    .map((c, i) => `<rect x="${legendX + 42 + i * 16}" y="${legendY - 10}" width="12" height="12" rx="2.5" fill="${c}" />`)
    .join('');

  const body = `
  <rect x="40" y="28" width="10" height="10" rx="2" fill="${theme.squares[3]}" />
  <text x="60" y="38" font-size="13" font-weight="700" fill="${theme.secondary}">CONTRIBUTIONS &amp; STREAK</text>
  ${isLiveData ? '' : sampleBadge(1144, 22, theme)}

  <g>${dayRects.join('')}</g>

  <text x="${legendX}" y="${legendY}" font-size="11.5" fill="${theme.secondary}">Less</text>
  ${legendSquares}
  <text x="${legendX + 128}" y="${legendY}" font-size="11.5" fill="${theme.secondary}">More</text>
  <rect x="${legendX + 186}" y="${legendY - 10}" width="12" height="12" rx="2.5" fill="${theme.squares[4]}" />
  <text x="${legendX + 206}" y="${legendY}" font-size="11.5" fill="${theme.secondary}">Longest streak highlighted</text>

  <line x1="864" y1="68" x2="864" y2="232" stroke="${theme.border}" stroke-width="1.5" />

  <g class="stat" style="animation-delay:0.4s">
    <text x="894" y="84" font-size="11" font-weight="700" fill="${theme.secondary}">TOTAL</text>
    <text x="894" y="108" font-size="22" font-weight="700" fill="${theme.text}">${esc(totalStr)}</text>
    <text x="1030" y="106" font-size="11.5" fill="${theme.secondary}">${esc(totalRange)}</text>
  </g>

  <g class="stat" style="animation-delay:0.7s">
    <text x="894" y="144" font-size="11" font-weight="700" fill="${theme.secondary}">CURRENT STREAK</text>
    <text x="894" y="168" font-size="22" font-weight="700" fill="${theme.text}">${esc(curStr)}</text>
    <text x="1030" y="166" font-size="11.5" fill="${theme.secondary}">${esc(curRange)}</text>
  </g>

  <g class="stat" style="animation-delay:1.0s">
    <text x="894" y="204" font-size="11" font-weight="700" fill="${theme.squares[3]}">LONGEST STREAK</text>
    <text x="894" y="228" font-size="22" font-weight="700" fill="${theme.squares[4]}">${esc(longStr)}</text>
    <text x="1030" y="226" font-size="11.5" fill="${theme.secondary}">${esc(longRange)}</text>
  </g>
`;

  return wrapSvg({
    width,
    height,
    theme,
    styles,
    body,
    usedText: usedParts.join('')
  });
}

// ---------------------------------------------------------------------------
// 7a. PROJECTS HEADING CARD (1280 x 72)
// ---------------------------------------------------------------------------
async function renderProjectsHeading(mode) {
  const theme = config.theme[mode];
  const width = 1280;
  const height = 72;
  const count = config.projects.length;
  const rightText = `0${count} featured repositories`;

  const dots = [];
  for (let i = 0; i < 8; i++) {
    const fill = theme.squares[Math.min(4, Math.floor(i / 2) + 1)];
    dots.push(
      `<rect class="sq" x="${1128 + i * 14}" y="30" width="10" height="10" rx="2" fill="${fill}" style="animation-delay:${(0.1 + i * 0.08).toFixed(2)}s" />`
    );
  }

  const styles = `
    .sq { animation: sqPop 12s ease-in-out infinite; }
    @keyframes sqPop {
      0%, 2% { opacity: 0; }
      10%, 86% { opacity: 1; }
      94%, 100% { opacity: 0; }
    }
  `;

  const body = `
  <rect x="40" y="31" width="10" height="10" rx="2" fill="${theme.squares[3]}" />
  <text x="60" y="41" font-size="14" font-weight="700" fill="${theme.text}">PROJECTS</text>
  <text x="160" y="41" font-size="13" fill="${theme.secondary}">${esc(rightText)}</text>
  ${dots.join('')}
`;

  return wrapSvg({
    width,
    height,
    theme,
    styles,
    body,
    usedText: 'PROJECTS' + rightText
  });
}

// ---------------------------------------------------------------------------
// 7b. PROJECT CARD (half width 630 x 198, one per repo)
// ---------------------------------------------------------------------------
async function renderProjectCard(project, idx, mode) {
  const theme = config.theme[mode];
  const width = 630;
  const height = 198;

  const descLines = wrapText(project.description, 56).slice(0, 2);
  const tags = (project.tags || []).slice(0, 3);
  const usedParts = [project.name, project.language, ...descLines, ...tags, '->'];

  // Corner 3x3 animated square motif
  const motif = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const lvl = ((r + c + idx) % 4) + 1;
      const delay = (0.15 + (r + c) * 0.09).toFixed(2);
      motif.push(
        `<rect class="pq" x="${560 + c * 13}" y="${24 + r * 13}" width="9" height="9" rx="2" fill="${theme.squares[lvl]}" style="animation-delay:${delay}s" />`
      );
    }
  }

  let tagX = 32;
  const tagsSvg = tags.map((tag, ti) => {
    const tw = Math.max(54, tag.length * 8 + 20);
    const tx = tagX;
    tagX += tw + 8;
    const delay = (0.35 + ti * 0.1).toFixed(2);
    return `
  <g class="pt" style="animation-delay:${delay}s">
    <rect x="${tx}" y="146" width="${tw}" height="24" rx="5" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1" />
    <text x="${tx + tw / 2}" y="162" font-size="11.5" fill="${theme.secondary}" text-anchor="middle">${esc(tag)}</text>
  </g>`;
  }).join('');

  const styles = `
    .pq { animation: pPop 12s ease-in-out infinite; }
    .pt { animation: pFade 12s ease-in-out infinite; }
    @keyframes pPop {
      0%, 2% { opacity: 0; }
      12%, 85% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
    @keyframes pFade {
      0%, 4% { opacity: 0; }
      14%, 85% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
  `;

  const body = `
  <g>${motif.join('')}</g>
  <rect x="32" y="30" width="12" height="12" rx="3" fill="${theme.squares[4]}" class="pq" style="animation-delay:0.1s" />
  <text x="54" y="42" font-size="18" font-weight="700" fill="${theme.text}" class="pt" style="animation-delay:0.15s">${esc(project.name)}</text>
  ${descLines.map((line, li) =>
    `<text x="32" y="${80 + li * 22}" font-size="13.5" fill="${theme.secondary}" class="pt" style="animation-delay:${(0.22 + li * 0.08).toFixed(2)}s">${esc(line)}</text>`
  ).join('\n  ')}
  ${tagsSvg}
  <g class="pt" style="animation-delay:0.55s">
    <rect x="492" y="152" width="10" height="10" rx="2.5" fill="${theme.squares[3]}" />
    <text x="508" y="161" font-size="12.5" font-weight="700" fill="${theme.text}">${esc(project.language)}</text>
  </g>
`;

  return wrapSvg({
    width,
    height,
    theme,
    styles,
    body,
    usedText: usedParts.join('')
  });
}

// ---------------------------------------------------------------------------
// 8. LINK BUTTON CARD (300 x 88, one per link)
// ---------------------------------------------------------------------------
async function renderLinkCard(link, idx, mode) {
  const theme = config.theme[mode];
  const width = 300;
  const height = 88;

  const delay = (0.1 + idx * 0.14).toFixed(2);
  const usedParts = [link.name, link.handle];

  const styles = `
    .lb { animation: linkPop 12s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
    @keyframes linkPop {
      0%, 2% { opacity: 0; transform: translateY(6px); }
      12%, 86% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0; transform: translateY(6px); }
    }
  `;

  const body = `
  <g class="lb" style="animation-delay:${delay}s">
    <rect x="16" y="18" width="52" height="52" rx="10" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1.2" />
    ${renderIcon(link.icon, 29, 31, 26, theme.squares[4])}
    <text x="82" y="42" font-size="15.5" font-weight="700" fill="${theme.text}">${esc(link.name)}</text>
    <text x="82" y="62" font-size="11.5" fill="${theme.secondary}">${esc(link.handle)}</text>
    <rect x="272" y="39" width="10" height="10" rx="2.5" fill="${theme.squares[3]}" />
  </g>
`;

  return wrapSvg({
    width,
    height,
    theme,
    styles,
    body,
    usedText: usedParts.join('')
  });
}

// ---------------------------------------------------------------------------
// 9. FOOTER CARD (1280 x 110, git push origin main + square bar + status)
// ---------------------------------------------------------------------------
async function renderFooter(mode) {
  const theme = config.theme[mode];
  const width = 1280;
  const height = 110;

  const cmd = '$ git push origin main';
  const doneMsg = 'Everything up-to-date';
  const totalSquares = 36;
  const sqX = 300;
  const sqY = 48;
  const sqSize = 13;
  const sqGap = 4;

  const barRects = [];
  for (let i = 0; i < totalSquares; i++) {
    const x = sqX + i * (sqSize + sqGap);
    const lvl = 1 + Math.min(3, Math.floor((i / totalSquares) * 4));
    const delay = (0.2 + i * 0.045).toFixed(2);
    barRects.push(
      `<rect x="${x}" y="${sqY}" width="${sqSize}" height="${sqSize}" rx="3" fill="${theme.squares[0]}" />`,
      `<rect class="bar" x="${x}" y="${sqY}" width="${sqSize}" height="${sqSize}" rx="3" fill="${theme.squares[lvl]}" style="animation-delay:${delay}s" />`
    );
  }

  const styles = `
    .bar { animation: barFill 12s ease-in-out infinite; }
    .done { animation: doneShow 12s ease-in-out infinite; }
    @keyframes barFill {
      0%, 2% { opacity: 0; }
      8%, 85% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
    @keyframes doneShow {
      0%, 16% { opacity: 0; }
      24%, 85% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
  `;

  const body = `
  <rect x="40" y="50" width="10" height="10" rx="2" fill="${theme.squares[3]}" />
  <text x="60" y="60" font-size="14.5" font-weight="700" fill="${theme.text}">${esc(cmd)}</text>
  <g>${barRects.join('')}</g>
  <g class="done">
    <rect x="954" y="48" width="14" height="14" rx="3" fill="${theme.squares[4]}" />
    <text x="978" y="60" font-size="14.5" font-weight="700" fill="${theme.squares[4]}">${esc(doneMsg)}</text>
  </g>
`;

  return wrapSvg({
    width,
    height,
    theme,
    styles,
    body,
    usedText: cmd + doneMsg
  });
}

// ---------------------------------------------------------------------------
// Render all cards (light & dark) and write README.md
// ---------------------------------------------------------------------------
await fs.mkdir(CARDS_DIR, { recursive: true });

const jobs = [];
for (const mode of ['light', 'dark']) {
  jobs.push(
    { file: `header-${mode}.svg`, fn: () => renderHeader(mode) },
    { file: `about-${mode}.svg`, fn: () => renderAbout(mode) },
    { file: `stack-${mode}.svg`, fn: () => renderStack(mode) },
    { file: `stats-${mode}.svg`, fn: () => renderStats(mode) },
    { file: `languages-${mode}.svg`, fn: () => renderLanguages(mode) },
    { file: `streak-${mode}.svg`, fn: () => renderStreak(mode) },
    { file: `projects-heading-${mode}.svg`, fn: () => renderProjectsHeading(mode) },
    { file: `footer-${mode}.svg`, fn: () => renderFooter(mode) }
  );
  config.projects.slice(0, 4).forEach((proj, idx) => {
    jobs.push({ file: `project-${idx}-${mode}.svg`, fn: () => renderProjectCard(proj, idx, mode) });
  });
  config.links.slice(0, 4).forEach((link, idx) => {
    jobs.push({ file: `link-${idx}-${mode}.svg`, fn: () => renderLinkCard(link, idx, mode) });
  });
}

for (const job of jobs) {
  const svg = await job.fn();
  await fs.writeFile(path.join(CARDS_DIR, job.file), svg, 'utf8');
}

function pictureTag(baseName, alt, widthAttr) {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${baseName}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${baseName}-dark.svg"><img alt="${esc(alt)}" src="profile/cards/${baseName}-dark.svg" width="${widthAttr}"></picture>`;
}

const p = config.projects.slice(0, 4);
const l = config.links.slice(0, 4);

const readme = `<!-- Auto-generated by profile/render.mjs — edit profile/config.json instead -->

<p align="center">
  ${pictureTag('header', `${config.fullName} — ${config.role}`, '100%')}
</p>

<p align="center">
  ${pictureTag('about', `About ${config.fullName} as git log`, '100%')}
</p>

<p align="center">
  ${pictureTag('stack', `Tech stack of ${config.fullName}`, '100%')}
</p>

<p align="center">
  ${pictureTag('stats', `GitHub stats for ${config.username}`, '49%')}
  ${pictureTag('languages', `Top languages for ${config.username}`, '49%')}
</p>

<p align="center">
  ${pictureTag('streak', `Contribution graph and streak for ${config.username}`, '100%')}
</p>

<p align="center">
  ${pictureTag('projects-heading', 'Featured projects', '100%')}
</p>

<p align="center">
  <a href="${esc(p[0].url)}">${pictureTag('project-0', `${p[0].name} — ${p[0].description}`, '49%')}</a>
  <a href="${esc(p[1].url)}">${pictureTag('project-1', `${p[1].name} — ${p[1].description}`, '49%')}</a>
</p>

<p align="center">
  <a href="${esc(p[2].url)}">${pictureTag('project-2', `${p[2].name} — ${p[2].description}`, '49%')}</a>
  <a href="${esc(p[3].url)}">${pictureTag('project-3', `${p[3].name} — ${p[3].description}`, '49%')}</a>
</p>

<p align="center">
  ${l.map((item, idx) => `<a href="${esc(item.url)}">${pictureTag(`link-${idx}`, `${item.name}: ${item.handle}`, '23%')}</a>`).join('\n  ')}
</p>

<p align="center">
  ${pictureTag('footer', 'git push origin main — Everything up-to-date', '100%')}
</p>
`;

await fs.writeFile(README_PATH, readme, 'utf8');
console.log(`Rendered ${jobs.length} SVG cards (${isLiveData ? 'live GitHub data' : 'sample data'}) and updated README.md.`);
