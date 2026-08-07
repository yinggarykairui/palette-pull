#!/usr/bin/env node
'use strict';

// Writes sample.png at the repo root: a warm, shaded composition for the
// README screenshot. Zero dependencies (zlib is in Node), fully
// deterministic, so the image is self-generated in-repo and CC0 rather than
// downloaded from anywhere.
//
//   node tools/make-sample.js
//
// The point of the sample is to demonstrate extraction, so it must not be
// five flat fills in the five colours that come out — that only proves the
// app can echo its own input. Every region here is shaded: a directional
// light across the discs, vertical gradients in the field and the block, a
// woven texture in the olive, and a fine grain over everything. The file
// holds thousands of distinct RGB values, and the 4-bit histogram
// and the spread pick have to do real work to get five out of it.
//
// The terracotta anchor is picked so the colour that comes *out* is #B9593C,
// relative luminance 0.17785 — a hair off L = 0.1791288, where max(black,
// white) contrast bottoms out at 4.583:1. It is the near-worst case for the
// on-swatch label rule, so the screenshot shows the rule working where it is
// tightest, at 4.608:1. Nudging the anchor further does not move it: the
// 4-bit bin caps the red channel at 191.
//
// Determinism: arithmetic, Math.floor/round/abs and Math.sqrt (exactly
// specified by IEEE 754) only. No Math.sin/cos/pow, whose precision is
// implementation-defined, and no clock or randomness anywhere — the same
// bytes come out of every run, on every machine.

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const WIDTH = 960;
const HEIGHT = 640;
const SS = 3;              // supersampling factor, for clean edges

// Warm anchors. The shading moves each of these toward a warm highlight or a
// warm shadow rather than toward white or black, so nothing goes chalky or
// grey and the whole plate stays in one light.
const CREAM_TOP = [247, 239, 222];
const CREAM_BOT = [234, 219, 190];
const TERRACOTTA = [190, 91, 62];
const OCHRE      = [226, 168, 62];
const OLIVE      = [106, 126, 82];
const INK        = [42, 30, 24];

const HIGHLIGHT = [255, 242, 216];
const SHADOW    = [46, 32, 26];

const HORIZON = 556;

function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

// k > 0 lifts toward the warm highlight, k < 0 sinks toward the warm shadow.
function tone(c, k) {
  if (k >= 0) { return mix(c, HIGHLIGHT, k > 1 ? 1 : k); }
  return mix(c, SHADOW, -k > 1 ? 1 : -k);
}

function smoothstep(edge0, edge1, x) {
  let t = (x - edge0) / (edge1 - edge0);
  if (t < 0) { t = 0; } else if (t > 1) { t = 1; }
  return t * t * (3 - 2 * t);
}

// Triangle wave on [0,1), period `p`. Replaces a sine: same gentle ripple,
// but pure arithmetic, so it is bit-identical everywhere.
function ripple(v, p) {
  let t = v / p;
  t = t - Math.floor(t);
  return t < 0.5 ? (4 * t - 1) : (3 - 4 * t);   // -1 .. 1
}

// Light comes from the upper left, at (-1,-1)/sqrt(2).
const INV_SQRT2 = 1 / Math.sqrt(2);

// Colour at one sample point, in composition order: later shapes paint over
// earlier ones. Coordinates are in image pixels (may be fractional).
function shadeAt(x, y) {
  // --- ground band: the plate rests on it, so it is the darkest thing here.
  if (y >= HORIZON) {
    const across = (x / WIDTH) - 0.5;                    // -0.5 .. 0.5
    const down = smoothstep(HORIZON, HEIGHT, y);
    return tone(INK, 0.10 - 0.16 * across - 0.09 * down);
  }

  // --- olive block, from the horizon up. Vertical gradient plus a weave.
  if (x >= 700 && x < 936 && y >= 318 && y < HORIZON) {
    const up = 1 - smoothstep(318, HORIZON, y);
    const weave = 0.011 * ripple(x, 9) + 0.007 * ripple(y, 6);
    return tone(OLIVE, -0.05 + 0.13 * up + weave);
  }

  // --- ochre disc, painted over the terracotta one.
  const dx2 = x - 648, dy2 = y - 236, r2 = 168;
  if (dx2 * dx2 + dy2 * dy2 < r2 * r2) {
    const lit = -(dx2 + dy2) * INV_SQRT2 / r2;           // -1 .. 1
    const d = Math.sqrt(dx2 * dx2 + dy2 * dy2) / r2;
    return tone(OCHRE, 0.10 * lit - 0.07 * d * d * d);
  }

  // --- terracotta disc, the largest form.
  const dx1 = x - 336, dy1 = y - 300, r1 = 224;
  if (dx1 * dx1 + dy1 * dy1 < r1 * r1) {
    const lit = -(dx1 + dy1) * INV_SQRT2 / r1;
    const d = Math.sqrt(dx1 * dx1 + dy1 * dy1) / r1;
    return tone(TERRACOTTA, 0.115 * lit - 0.085 * d * d * d);
  }

  // --- a single ink rule, for the typographic feel.
  if (y >= 92 && y < 100 && x >= 64 && x < 896) {
    return tone(INK, 0.12 - 0.20 * ((x - 64) / 832));
  }

  // --- the field behind everything: a warm vertical gradient, warmed again
  //     a little toward the left where the light is.
  const field = mix(CREAM_TOP, CREAM_BOT, smoothstep(0, HORIZON, y));
  return tone(field, 0.030 - 0.055 * (x / WIDTH));
}

// An 8x8 ordered dither, +/- 1.5 of a level, read at a different phase per
// channel. It does two jobs: it stops the wide gradients banding, and it is
// most of the reason the file holds thousands of distinct RGB values rather
// than the ~1300 the smooth shading alone produces. Ordered rather than
// random because a repeating pattern costs about a quarter as many bytes on
// disk for the same effect.
const DITHER = (function () {
  const m = [
     0, 32,  8, 40,  2, 34, 10, 42,
    48, 16, 56, 24, 50, 18, 58, 26,
    12, 44,  4, 36, 14, 46,  6, 38,
    60, 28, 52, 20, 62, 30, 54, 22,
     3, 35, 11, 43,  1, 33,  9, 41,
    51, 19, 59, 27, 49, 17, 57, 25,
    15, 47,  7, 39, 13, 45,  5, 37,
    63, 31, 55, 23, 61, 29, 53, 21
  ];
  return m.map(function (v) { return (v / 63 - 0.5) * 3; });
}());

function dither(x, y) { return DITHER[(y & 7) * 8 + (x & 7)]; }

// The image, as tightly packed RGB triples with no filter bytes.
function render() {
  const stride = WIDTH * 3;
  const pix = Buffer.alloc(stride * HEIGHT);
  const inv = 1 / (SS * SS);

  for (let y = 0; y < HEIGHT; y++) {
    const rowStart = y * stride;
    for (let x = 0; x < WIDTH; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = shadeAt(x + (sx + 0.5) / SS, y + (sy + 0.5) / SS);
          r += c[0]; g += c[1]; b += c[2];
        }
      }
      // Dither last, at pixel resolution: supersampling would average it out.
      const i = rowStart + x * 3;
      pix[i]     = clamp8(r * inv + dither(x, y));
      pix[i + 1] = clamp8(g * inv + dither(x + 3, y));
      pix[i + 2] = clamp8(b * inv + dither(x + 6, y + 5));
    }
  }
  return pix;
}

// Scanlines with the None filter in front of each. Sub/Up/Paeth were tried
// and all three come out larger on this image: differencing a dithered
// gradient doubles the noise it has to encode.
function scanlines(pix) {
  const stride = WIDTH * 3;
  const out = Buffer.alloc((stride + 1) * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) {
    out[y * (stride + 1)] = 0;
    pix.copy(out, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return out;
}

function clamp8(v) {
  const n = Math.round(v);
  return n < 0 ? 0 : n > 255 ? 255 : n;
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
    chunk('IDAT', zlib.deflateSync(scanlines(raw), { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const out = path.join(__dirname, '..', 'sample.png');
const raw = render();
fs.writeFileSync(out, png(raw));

// A one-line report, because "thousands of distinct RGB values" is the whole
// point of this file and it should be checkable without another tool.
const seen = new Set();
for (let i = 0; i < raw.length; i += 3) {
  seen.add((raw[i] << 16) | (raw[i + 1] << 8) | raw[i + 2]);
}
process.stdout.write('wrote ' + out + ' — ' + seen.size + ' distinct RGB values\n');
