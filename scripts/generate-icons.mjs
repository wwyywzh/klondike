import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const iconsDir = path.resolve(__dirname, '../public/icons');
fs.mkdirSync(iconsDir, { recursive: true });

// Precompute CRC32 table for PNG chunk encoding
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * (stride + 1);
    const srcOffset = y * stride;
    raw[rowOffset] = 1; // PNG Sub filter
    for (let i = 0; i < stride; i += 1) {
      const cur = rgba[srcOffset + i];
      const left = i < 4 ? 0 : rgba[srcOffset + i - 4];
      raw[rowOffset + 1 + i] = (cur - left) & 0xff;
    }
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sdRoundedRect(px, py, hw, hh, r) {
  const qx = Math.abs(px) - hw + r;
  const qy = Math.abs(py) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function blend(dst, r, g, b, a) {
  const alpha = Math.max(0, Math.min(1, a));
  const inv = 1 - alpha;
  dst[0] = r * alpha + dst[0] * inv;
  dst[1] = g * alpha + dst[1] * inv;
  dst[2] = b * alpha + dst[2] * inv;
  dst[3] = alpha + dst[3] * inv;
}

function inHeart(x, y) {
  // Normalized heart centered around (0,0), pointing downward (+y)
  const hx = x / 0.56;
  const hy = -(y + 0.04) / 0.56;
  const v = hx * hx + hy * hy - 1;
  return v * v * v - hx * hx * hy * hy * hy <= 0;
}

function inSpade(x, y) {
  // Inverted heart for spade crown + stem
  const sx = x / 0.52;
  const sy = (y - 0.05) / 0.48;
  const v = sx * sx + sy * sy - 1;
  if (v * v * v - sx * sx * sy * sy * sy <= 0) return true;
  if (y > 0.14 && y < 0.54 && Math.abs(x) < (y - 0.1) * 0.48) return true;
  return false;
}

function sampleIcon(u, v, { maskable = false }) {
  // u, v in [-1, 1]
  const color = [0, 0, 0, 0];

  const bgDist = maskable ? -1 : sdRoundedRect(u, v, 0.96, 0.96, 0.36);
  const bgAlpha = maskable ? 1 : 1 - smoothstep(-0.01, 0.01, bgDist);
  if (bgAlpha <= 0) return [0, 0, 0, 0];

  // Radial emerald felt gradient
  const rd = Math.hypot(u, v + 0.18);
  const t = Math.max(0, Math.min(1, rd / 1.32));
  const bgR = 26 * (1 - t) + 7 * t;
  const bgG = 132 * (1 - t) + 52 * t;
  const bgB = 69 * (1 - t) + 27 * t;
  blend(color, bgR, bgG, bgB, bgAlpha);

  // Subtle gold inner rim
  if (!maskable) {
    const rimDist = Math.abs(sdRoundedRect(u, v, 0.87, 0.87, 0.31)) - 0.012;
    if (rimDist < 0.01) {
      const ra = (1 - smoothstep(-0.006, 0.01, rimDist)) * 0.52;
      blend(color, 232, 198, 108, ra * bgAlpha);
    }
  }

  const cardScale = maskable ? 0.72 : 0.96;
  const cu = u / cardScale;
  const cv = v / cardScale;

  // Helper to paint a rotated card with shadow + symbol
  const drawCard = (cx, cy, angle, suit) => {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const dx = cu - cx;
    const dy = cv - cy;
    const lx = dx * cos + dy * sin;
    const ly = -dx * sin + dy * cos;

    // Drop shadow
    const shDist = sdRoundedRect(lx, ly - 0.05, 0.35, 0.49, 0.075);
    if (shDist < 0.14) {
      const shA = (1 - smoothstep(-0.02, 0.14, shDist)) * 0.42;
      blend(color, 3, 20, 10, shA * bgAlpha);
    }

    // Card border + white face
    const d = sdRoundedRect(lx, ly, 0.34, 0.48, 0.07);
    if (d < 0.01) {
      const ca = 1 - smoothstep(-0.008, 0.01, d);
      blend(color, 214, 222, 228, ca);
      const inner = sdRoundedRect(lx, ly, 0.322, 0.462, 0.06);
      if (inner < 0.008) {
        const ia = 1 - smoothstep(-0.008, 0.008, inner);
        const shade = suit === 'heart' ? 255 : 247;
        blend(color, shade, shade === 255 ? 255 : 249, shade === 255 ? 255 : 251, ia);
      }

      // Corner bar motif (crisp indicator)
      if (lx > -0.26 && lx < -0.11 && ly > -0.4 && ly < -0.29) {
        const cr = suit === 'heart' ? 208 : 28;
        const cg = suit === 'heart' ? 34 : 36;
        const cb = suit === 'heart' ? 46 : 42;
        blend(color, cr, cg, cb, 0.85 * ca);
      }

      // Center pip symbol
      const px = lx / 0.36;
      const py = (ly - 0.02) / 0.36;
      if (suit === 'heart' && inHeart(px, py)) {
        blend(color, 208, 34, 46, ca);
      } else if (suit === 'spade' && inSpade(px, py)) {
        blend(color, 24, 34, 40, ca);
      }
    }
  };

  drawCard(-0.17, 0.03, -0.22, 'spade');
  drawCard(0.14, 0.0, 0.18, 'heart');

  return color;
}

function renderPng(size, opts = {}) {
  const rgba = Buffer.alloc(size * size * 4);
  const sub = 2; // 2x2 supersampling for crisp anti-aliased curves
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < sub; sy += 1) {
        for (let sx = 0; sx < sub; sx += 1) {
          const u = ((x + (sx + 0.5) / sub) / size) * 2 - 1;
          const v = ((y + (sy + 0.5) / sub) / size) * 2 - 1;
          const px = sampleIcon(u, v, opts);
          r += px[0];
          g += px[1];
          b += px[2];
          a += px[3];
        }
      }
      const inv = 1 / (sub * sub);
      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(Math.max(0, Math.min(255, r * inv)));
      rgba[idx + 1] = Math.round(Math.max(0, Math.min(255, g * inv)));
      rgba[idx + 2] = Math.round(Math.max(0, Math.min(255, b * inv)));
      rgba[idx + 3] = Math.round(Math.max(0, Math.min(255, a * inv * 255)));
    }
  }
  return encodePng(size, size, rgba);
}

const targets = [
  { file: 'apple-touch-icon.png', size: 180, maskable: true },
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'icon-maskable-512.png', size: 512, maskable: true },
];

for (const t of targets) {
  const png = renderPng(t.size, { maskable: t.maskable });
  const outPath = path.join(iconsDir, t.file);
  fs.writeFileSync(outPath, png);
  console.log(`Generated ${t.file} (${png.length} bytes)`);
}
