#!/usr/bin/env node
'use strict';

// Writes sample.png at the repo root: a warm abstract composition in five
// flat colors, for the README screenshot. Zero dependencies (zlib is in
// Node), fully deterministic, so the image is self-generated in-repo and
// CC0 rather than downloaded from anywhere.
//
//   node tools/make-sample.js
//
// The terracotta is #BA593C on purpose: its relative luminance is 0.17910,
// the point where max(black, white) contrast bottoms out at 4.58:1. It is
// the worst case for the on-swatch label rule, so the screenshot shows it.

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const WIDTH = 960;
const HEIGHT = 640;
const SS = 3;              // supersampling factor, for clean edges

const CREAM     = [242, 228, 204];
const TERRACOTTA = [186, 89, 60];   // L = 0.17910
const OCHRE     = [226, 168, 62];
const OLIVE     = [106, 126, 82];
const INK       = [42, 30, 24];

// Colour at one sample point, in composition order: later shapes paint over
// earlier ones. Coordinates are in image pixels (may be fractional).
function shadeAt(x, y) {
  // Bottom band.
  if (y >= 556) { return INK; }

  // Right-hand block.
  if (x >= 700 && x < 936 && y >= 318 && y < 556) { return OLIVE; }

  // Ochre disc, painted over the terracotta one.
  const dx2 = x - 648, dy2 = y - 236;
  if (dx2 * dx2 + dy2 * dy2 < 168 * 168) { return OCHRE; }

  // Terracotta disc.
  const dx1 = x - 336, dy1 = y - 296;
  if (dx1 * dx1 + dy1 * dy1 < 224 * 224) { return TERRACOTTA; }

  // A single ink rule, for the typographic feel.
  if (y >= 92 && y < 100 && x >= 64 && x < 896) { return INK; }

  return CREAM;
}

function render() {
  // One filter byte (0 = None) then RGB triples, per scanline.
  const stride = WIDTH * 3 + 1;
  const raw = Buffer.alloc(stride * HEIGHT);
  const inv = 1 / (SS * SS);

  for (let y = 0; y < HEIGHT; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < WIDTH; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = shadeAt(x + (sx + 0.5) / SS, y + (sy + 0.5) / SS);
          r += c[0]; g += c[1]; b += c[2];
        }
      }
      const i = rowStart + 1 + x * 3;
      raw[i]     = Math.round(r * inv);
      raw[i + 1] = Math.round(g * inv);
      raw[i + 2] = Math.round(b * inv);
    }
  }
  return raw;
}

// --- minimal PNG container -------------------------------------------

const CRC_TABLE = (function () {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) { c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); }
    t[n] = c;
  }
  return t;
}());

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) { c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, body) {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(body.length, 0);
  const name = Buffer.from(type, 'ascii');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([name, body])), 0);
  return Buffer.concat([head, name, body, tail]);
}

function png(raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(WIDTH, 0);
  ihdr.writeUInt32BE(HEIGHT, 4);
  ihdr[8] = 8;    // bit depth
  ihdr[9] = 2;    // colour type: truecolour RGB
  ihdr[10] = 0;   // deflate
  ihdr[11] = 0;   // adaptive filtering
  ihdr[12] = 0;   // no interlace
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const out = path.join(__dirname, '..', 'sample.png');
fs.writeFileSync(out, png(render()));
process.stdout.write('wrote ' + out + '\n');
