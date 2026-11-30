// Draws the app icons (a white microphone on saffron) as PNG files, with no
// image libraries. Run: npm run icons

import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

const SAFFRON = [154, 79, 0];
const WHITE = [255, 255, 255];

// Shapes in a 0..1 square, kept inside the maskable safe zone.
function isMic(x, y) {
  const capsule = Math.hypot(x - 0.5, y - Math.min(Math.max(y, 0.32), 0.47)) <= 0.105;
  const d = Math.hypot(x - 0.5, y - 0.47);
  const cradle = y >= 0.47 && d >= 0.165 && d <= 0.205;
  const stem = Math.abs(x - 0.5) <= 0.022 && y >= 0.66 && y <= 0.75;
  const base = Math.abs(x - 0.5) <= 0.11 && y >= 0.73 && y <= 0.77;
  return capsule || cradle || stem || base;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

function png(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let inside = 0; // 3x3 sampling for smooth edges
      for (let i = 0; i < 9; i++) inside += isMic((px + (i % 3 + 0.5) / 3) / size, (py + (Math.floor(i / 3) + 0.5) / 3) / size);
      const at = py * (size * 3 + 1) + 1 + px * 3;
      for (let c = 0; c < 3; c++) raw[at + c] = Math.round(SAFFRON[c] + ((WHITE[c] - SAFFRON[c]) * inside) / 9);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

for (const size of [192, 512]) writeFileSync(new URL(`../public/icons/icon-${size}.png`, import.meta.url), png(size));
console.log('icons written');
