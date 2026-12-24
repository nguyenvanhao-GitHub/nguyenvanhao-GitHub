import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CARDS_DIR = path.resolve(__dirname, 'cards');

const files = (await fs.readdir(CARDS_DIR)).filter((f) => f.endsWith('.svg')).sort();
if (files.length === 0) {
  console.error('No SVG files found in profile/cards/. Run `npm run render` first.');
  process.exit(1);
}

let failures = 0;

for (const file of files) {
  const fullPath = path.join(CARDS_DIR, file);
  const svg = await fs.readFile(fullPath, 'utf8');
  const errors = [];

  if (!svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>')) {
    errors.push('Missing XML declaration');
  }
  if (/<script\b/i.test(svg)) {
    errors.push('Contains forbidden <script> tag');
  }
  if (/:hover\b/i.test(svg)) {
    errors.push('Contains forbidden :hover rule');
  }
  if (/url\(\s*['"]?https?:/i.test(svg) || /href=['"]https?:/i.test(svg)) {
    errors.push('Contains external URL reference');
  }
  if (!svg.includes('data:font/woff2;base64,')) {
    errors.push('Missing embedded base64 JetBrains Mono font');
  }
  if (!svg.includes('prefers-reduced-motion')) {
    errors.push('Missing prefers-reduced-motion media query');
  }

  try {
    const meta = await sharp(Buffer.from(svg)).metadata();
    if (!meta.width || !meta.height) {
      errors.push('Could not read SVG dimensions via sharp');
    }
  } catch (err) {
    errors.push(`XML/SVG parse error: ${err.message}`);
  }

  if (errors.length > 0) {
    failures += 1;
    console.error(`FAIL ${file}: ${errors.join('; ')}`);
  } else {
    const kb = (Buffer.byteLength(svg, 'utf8') / 1024).toFixed(1);
    console.log(`OK   ${file} (${kb} KB)`);
  }
}

console.log(`\nChecked ${files.length} SVG cards: ${files.length - failures} passed, ${failures} failed.`);
if (failures > 0) process.exit(1);
