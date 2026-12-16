/**
 * 像素级验证：测量截图中文字与背景框的实际边界。
 *
 * 做法：读取 PNG，在指定区域内找「非背景像素」的行范围，
 * 与框的几何范围对比，判断文字是否落在框内且垂直居中。
 *
 * 用法: node tools/_verify_pixels.mjs <png> <设计x> <设计y> <设计w> <设计h> <说明>
 */
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';

const [pngPath, dx, dy, dw, dh, label] = process.argv.slice(2);

/** 极简 PNG 解码（只处理 8-bit RGBA/RGB，够用） */
function decodePNG(buf) {
  let pos = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') break;
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 1;
  const bpp = channels * (bitDepth / 8);
  const stride = width * bpp;
  const out = Buffer.alloc(width * height * channels);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride);
    const cur = Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
      }
      cur[x] = v & 0xff;
    }
    cur.copy(out, y * stride);
    prev = cur;
  }
  return {width, height, channels, data: out};
}

const img = decodePNG(readFileSync(pngPath));
// 设计坐标 -> 像素坐标（画布 1198x674 @ 偏移 28,33）
const SX = 1198.046875 / 1280;
const SY = 673.90625 / 720;
const OX = 27.9765625, OY = 33.09375;

const px = OX + (+dx) * SX;
const py = OY + (+dy) * SY;
const pw = (+dw) * SX;
const ph = (+dh) * SY;

const get = (x, y) => {
  const i = (Math.round(y) * img.width + Math.round(x)) * img.channels;
  return [img.data[i], img.data[i + 1], img.data[i + 2]];
};

// 采样框内每一行：统计与「框底色」不同的像素数
const bg = get(px + pw - 4, py + ph / 2);
let top = -1, bottom = -1;
for (let y = Math.floor(py); y < Math.ceil(py + ph); y++) {
  let diff = 0;
  for (let x = Math.floor(px + 2); x < Math.ceil(px + pw - 2); x++) {
    const c = get(x, y);
    if (Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]) > 60) diff++;
  }
  if (diff > 3) {
    if (top < 0) top = y;
    bottom = y;
  }
}

console.log(`=== ${label} ===`);
console.log(`  设计框 y=${dy}..${+dy + +dh}  ->  像素 y=${py.toFixed(0)}..${(py + ph).toFixed(0)}`);
if (top < 0) {
  console.log('  框内未检测到文字像素');
} else {
  const marginTop = top - py;
  const marginBottom = (py + ph) - bottom;
  const textH = bottom - top + 1;
  console.log(`  文字像素 y=${top}..${bottom} (高 ${textH})`);
  console.log(`  距框顶 ${marginTop.toFixed(0)}px / 距框底 ${marginBottom.toFixed(0)}px`);
  console.log(`  垂直居中偏差 ${(marginTop - marginBottom).toFixed(0)}px`);
  const inside = top >= py - 1 && bottom <= py + ph + 1;
  console.log(`  ${inside ? '[PASS] 文字在框内' : '[FAIL] 文字溢出框外'}`);
}
