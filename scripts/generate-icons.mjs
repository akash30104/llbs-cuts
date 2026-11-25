import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const BUILD_DIR = path.resolve(import.meta.dirname, '..', 'build');
fs.mkdirSync(BUILD_DIR, { recursive: true });

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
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
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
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
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderIconRgba(size) {
  const buf = Buffer.alloc(size * size * 4);
  const pad = size * 0.08;
  const radius = size * 0.22;

  const distRoundedRect = (x, y, rx, ry, rw, rh, rad) => {
    const cx = Math.max(rx + rad, Math.min(x, rx + rw - rad));
    const cy = Math.max(ry + rad, Math.min(y, ry + rh - rad));
    const dx = x - cx;
    const dy = y - cy;
    const inside = x >= rx + rad && x <= rx + rw - rad && y >= ry && y <= ry + rh;
    const inside2 = y >= ry + rad && y <= ry + rh - rad && x >= rx && x <= rx + rw;
    if (inside || inside2) return -1;
    return Math.hypot(dx, dy) - rad;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const d = distRoundedRect(x, y, pad, pad, size - 2 * pad, size - 2 * pad, radius);
      if (d > 1.2) {
        buf[idx + 3] = 0;
        continue;
      }
      const alpha = d <= 0 ? 1 : Math.max(0, 1 - d / 1.2);
      const t = (x + y) / (2 * size);
      // Indigo -> Violet gradient
      let r = Math.round(79 + t * (124 - 79));
      let g = Math.round(70 + t * (58 - 70));
      let b = Math.round(229 + t * (237 - 229));

      // Draw crisp play-frame + crop-bracket emblem in white
      const nx = x / size;
      const ny = y / size;

      // Inner dark cinema frame
      const inFrame = nx >= 0.25 && nx <= 0.75 && ny >= 0.28 && ny <= 0.72;
      const onBorder =
        inFrame &&
        (nx < 0.29 || nx > 0.71 || ny < 0.32 || ny > 0.68);
      // Play triangle inside frame
      const inPlay =
        nx >= 0.43 &&
        nx <= 0.62 &&
        Math.abs(ny - 0.5) <= 0.13 * (1 - (nx - 0.43) / 0.19);
      // Amber trim bar at bottom
      const inTrimBar = nx >= 0.25 && nx <= 0.75 && ny >= 0.77 && ny <= 0.81;

      if (onBorder || inPlay) {
        r = 255;
        g = 255;
        b = 255;
      } else if (inFrame) {
        r = 24;
        g = 24;
        b = 44;
      } else if (inTrimBar) {
        r = 251;
        g = 191;
        b = 36;
      }

      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = Math.round(alpha * 255);
    }
  }
  return buf;
}

// 1. 1024x1024 PNG
const png1024 = encodePng(1024, 1024, renderIconRgba(1024));
const iconPngPath = path.join(BUILD_DIR, 'icon.png');
fs.writeFileSync(iconPngPath, png1024);
console.log('Wrote', iconPngPath);

// 2. macOS .icns via iconutil
if (process.platform === 'darwin') {
  const iconsetDir = path.join(BUILD_DIR, 'icon.iconset');
  fs.rmSync(iconsetDir, { recursive: true, force: true });
  fs.mkdirSync(iconsetDir, { recursive: true });
  const sizes = [
    ['icon_16x16.png', 16],
    ['icon_16x16@2x.png', 32],
    ['icon_32x32.png', 32],
    ['icon_32x32@2x.png', 64],
    ['icon_128x128.png', 128],
    ['icon_128x128@2x.png', 256],
    ['icon_256x256.png', 256],
    ['icon_256x256@2x.png', 512],
    ['icon_512x512.png', 512],
    ['icon_512x512@2x.png', 1024],
  ];
  for (const [name, sz] of sizes) {
    const out = path.join(iconsetDir, name);
    execFileSync('sips', ['-z', String(sz), String(sz), iconPngPath, '--out', out], {
      stdio: 'ignore',
    });
  }
  const icnsPath = path.join(BUILD_DIR, 'icon.icns');
  execFileSync('iconutil', ['-c', 'icns', iconsetDir, '-o', icnsPath]);
  fs.rmSync(iconsetDir, { recursive: true, force: true });
  console.log('Wrote', icnsPath);
}

// 3. Windows .ico (PNG-encoded multi-size ICO)
const icoSizes = [16, 32, 48, 64, 256];
const icoPngs = icoSizes.map((sz) => encodePng(sz, sz, renderIconRgba(sz)));
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2); // ICON
header.writeUInt16LE(icoSizes.length, 4);

let offset = 6 + icoSizes.length * 16;
const dirEntries = [];
for (let i = 0; i < icoSizes.length; i++) {
  const sz = icoSizes[i];
  const data = icoPngs[i];
  const entry = Buffer.alloc(16);
  entry[0] = sz === 256 ? 0 : sz;
  entry[1] = sz === 256 ? 0 : sz;
  entry[2] = 0;
  entry[3] = 0;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(data.length, 8);
  entry.writeUInt32LE(offset, 12);
  dirEntries.push(entry);
  offset += data.length;
}
const icoPath = path.join(BUILD_DIR, 'icon.ico');
fs.writeFileSync(icoPath, Buffer.concat([header, ...dirEntries, ...icoPngs]));
console.log('Wrote', icoPath);
