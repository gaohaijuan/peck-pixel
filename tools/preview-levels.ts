// npm run preview [-- --from 6 --to 10 --cols 5 --scale 8 --out 路径.png --src 源文件目录]
// 把 levels/src/*.json 里的画排成一张总览图(默认写到 levels/preview.png),用来检查“画认不认得出来”。
// 每幅画左上角的小数字是关卡号;结冰的格子上有一个白点。不依赖任何图像库,PNG 是自己编码的。

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { BED_COLOR } from '../src/core/config.ts';
import type { LevelDef } from '../src/core/types.ts';

const root = join(import.meta.dirname, '..');
const arg = (name: string, fallback: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const from = Number(arg('from', '1'));
const to = Number(arg('to', '9999'));
const cols = Number(arg('cols', '5'));
const scale = Number(arg('scale', '8'));
const out = arg('out', join(root, 'levels/preview.png'));
const srcDir = arg('src', join(root, 'levels/src'));

const defs = readdirSync(srcDir)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(srcDir, f), 'utf8')) as LevelDef)
  .filter((d) => d.id >= from && d.id <= to);
if (!defs.length) throw new Error('没有符合条件的关卡');

const PAD = 14;
const tileW = Math.max(...defs.map((d) => d.art[0].length)) * scale + PAD * 2;
const tileH = Math.max(...defs.map((d) => d.art.length)) * scale + PAD * 2;
const W = tileW * Math.min(cols, defs.length);
const H = tileH * Math.ceil(defs.length / cols);
const img = new Uint8Array(W * H * 3);

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
function box(x: number, y: number, w: number, h: number, c: [number, number, number]): void {
  for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) {
    for (let i = Math.max(0, x); i < Math.min(W, x + w); i++) img.set(c, (j * W + i) * 3);
  }
}

// 3×5 的小数字
const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];
function label(x: number, y: number, text: string): void {
  [...text].forEach((ch, k) => {
    const d = DIGITS[Number(ch)];
    for (let i = 0; i < 15; i++) if (d[i] === '1') box(x + k * 8 + (i % 3) * 2, y + Math.floor(i / 3) * 2, 2, 2, [255, 255, 255]);
  });
}

box(0, 0, W, H, [58, 50, 46]);
defs.forEach((d, n) => {
  const w = d.art[0].length;
  const h = d.art.length;
  const x0 = (n % cols) * tileW + Math.floor((tileW - w * scale) / 2);
  const y0 = Math.floor(n / cols) * tileH + Math.floor((tileH - h * scale) / 2);
  box(x0 - 2, y0 - 2, w * scale + 4, h * scale + 4, rgb(BED_COLOR));
  d.art.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      // 每格留 1 像素的缝,和游戏里一块一块糖的样子接近
      box(x0 + x * scale, y0 + y * scale, scale - 1, scale - 1, rgb(d.palette[ch]));
      if (d.ice?.[y]?.[x] === '#') box(x0 + x * scale + (scale >> 1) - 1, y0 + y * scale + (scale >> 1) - 1, 2, 2, [255, 255, 255]);
    }),
  );
  label((n % cols) * tileW + 3, Math.floor(n / cols) * tileH + 2, String(d.id));
});

// ───────── PNG ─────────
function chunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr.set([8, 2, 0, 0, 0], 8); // 8 位、RGB
const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y++) raw.set(img.subarray(y * W * 3, (y + 1) * W * 3), y * (W * 3 + 1) + 1);
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array(0))]));
console.log(`${out}  ${W}×${H}  ${defs.length} 幅`);
