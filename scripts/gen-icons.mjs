// Generates /public/icon-192.png and /public/icon-512.png using only Node.js built-ins.
// Run once: node scripts/gen-icons.mjs
import { deflateSync } from 'zlib';
import { writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dir = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(__dir, '..', 'public');

// CRC32 table
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c;
}
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}

/**
 * Creates a solid PNG with a centered rounded-rect "logo mark" style design.
 * Background: #060810 — Accent: #2460E8
 */
function makePng(size) {
  const bg  = [6, 8, 16];       // #060810
  const acc = [36, 96, 232];    // #2460E8
  const accHi = [85, 133, 255]; // #5585FF — lighter accent for inner square

  const pad = Math.round(size * 0.18);     // outer padding
  const inner = size - pad * 2;            // inner logo mark size
  const borderR = Math.round(inner * 0.22); // rounded corner radius of logo mark

  // Each scanline: filter byte (0) + size * 3 bytes (RGB)
  const raw = Buffer.alloc(size * (1 + size * 3));

  for (let y = 0; y < size; y++) {
    const base = y * (1 + size * 3);
    raw[base] = 0; // filter none

    for (let x = 0; x < size; x++) {
      // Local coords relative to inner square
      const lx = x - pad;
      const ly = y - pad;

      let r, g, b;

      // Is the pixel inside the rounded rectangle?
      const inRect = lx >= 0 && lx < inner && ly >= 0 && ly < inner;
      let inRounded = false;
      if (inRect) {
        // corner check
        const corners = [
          [borderR, borderR],
          [inner - borderR - 1, borderR],
          [borderR, inner - borderR - 1],
          [inner - borderR - 1, inner - borderR - 1],
        ];
        const nearCorner = corners.find(([cx, cy]) => lx <= cx + borderR && lx >= cx - borderR && ly <= cy + borderR && ly >= cy - borderR);
        if (nearCorner) {
          const [cx, cy] = nearCorner;
          const dx = lx - cx, dy = ly - cy;
          inRounded = dx * dx + dy * dy <= borderR * borderR;
        } else {
          inRounded = true;
        }
      }

      if (inRounded) {
        // Inner highlight square (60% of logo mark, centered)
        const ipad = Math.round(inner * 0.2);
        const hlx = lx - ipad;
        const hly = ly - ipad;
        const hSize = inner - ipad * 2;
        if (hlx >= 0 && hlx < hSize && hly >= 0 && hly < hSize) {
          r = accHi[0]; g = accHi[1]; b = accHi[2];
        } else {
          r = acc[0]; g = acc[1]; b = acc[2];
        }
      } else {
        r = bg[0]; g = bg[1]; b = bg[2];
      }

      const o = base + 1 + x * 3;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), // PNG signature
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

writeFileSync(join(PUBLIC, 'icon-192.png'), makePng(192));
writeFileSync(join(PUBLIC, 'icon-512.png'), makePng(512));

console.log('✓ public/icon-192.png');
console.log('✓ public/icon-512.png');
