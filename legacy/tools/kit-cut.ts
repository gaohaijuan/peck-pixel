// npm run kit —— 把 Codex 出的部件图(art/kit-src/set1..5.png,品红底)拆成游戏用的图集。
//
// 1. 去底:从图边往里灌水,接近品红的连成一片就是底,被围住的纯品红也算;贴着底的一圈半透明像素按“品红掺了多少”算透明度,颜色取里面的邻居(去掉品红边)。
// 2. 拆件:剩下的像素按 8 连通分块,彼此离得很近(< MERGE 像素)的块并成一个部件(灯泡的光芒、暂停的两条竖杠、虚线框的一段段)。
// 3. 认件:按“先行后列”排好,依次对上 PARTS 里每组的名字;数目对不上就报错停下(说明图变了,要人看)。
// 4. 缩放:按 kit.json 的高度等比缩到 3 倍逻辑像素(盒子类部件按宽度),九宫边按部件大小的比例算。
// 5. 打包:颜色存一张 JPEG(透明处用邻近颜色铺满,免得压缩出彩边),透明度存一张灰度 PNG;游戏里合成。
//    背景 set5 单独存 JPEG。透明度图是白色 + 透明通道。输出到 src/art/,并写 src/art/kit.json(每个部件在图集里的位置、九宫边、可写区)。
//
// 只做取色、抠底、缩放、排版,不改画(工作室基线 03 第 1 节)。

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(root, 'art/kit-src');
const OUT = join(root, 'src/art');
const MERGE = 36;

type Img = { w: number; h: number; d: Uint8Array };
const load = (f: string): Img => {
  const p = PNG.sync.read(readFileSync(join(SRC, f)));
  return { w: p.width, h: p.height, d: new Uint8Array(p.data) };
};

/** 品红程度:纯品红约 255,普通颜色在 100 以下(紫色小怪约 110) */
const mag = (r: number, g: number, b: number): number => Math.min(r, b) - g;

function key(img: Img): Img {
  const { w, h, d } = img;
  const bg = new Uint8Array(w * h);
  const stack: number[] = [];
  const isBg = (i: number): boolean => mag(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) > 150 && d[i * 4 + 1] < 120;
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const i = stack.pop()!;
    if (bg[i] || !isBg(i)) continue;
    bg[i] = 1;
    const x = i % w;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    if (i >= w) stack.push(i - w);
    if (i < w * (h - 1)) stack.push(i + w);
  }
  // 被部件围住的品红(锁环、齿轮中间、弹弓叉里)也是底:颜色明显是品红就算
  for (let i = 0; i < w * h; i++) if (!bg[i] && mag(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) > 170 && d[i * 4 + 1] < 100) bg[i] = 1;
  const out = new Uint8Array(d);
  for (let i = 0; i < w * h; i++) {
    if (bg[i]) {
      out[i * 4 + 3] = 0;
      continue;
    }
    // 贴着底的一圈:按品红掺入的多少给半透明,颜色换成离底更远的邻居
    const x = i % w;
    const nearBg = (x > 0 && bg[i - 1]) || (x < w - 1 && bg[i + 1]) || (i >= w && bg[i - w]) || (i < w * (h - 1) && bg[i + w]);
    if (!nearBg) continue;
    const m = mag(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    const a = Math.max(0, Math.min(1, 1 - (m - 40) / 120));
    out[i * 4 + 3] = Math.round(255 * a);
    for (const j of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]) {
      if (j < 0 || j >= w * h || bg[j]) continue;
      if (mag(d[j * 4], d[j * 4 + 1], d[j * 4 + 2]) < 60) {
        out[i * 4] = d[j * 4];
        out[i * 4 + 1] = d[j * 4 + 1];
        out[i * 4 + 2] = d[j * 4 + 2];
        break;
      }
    }
  }
  return { w, h, d: out };
}

type Box = { x0: number; y0: number; x1: number; y1: number; n: number };

function blobs(img: Img): Box[] {
  const { w, h, d } = img;
  const seen = new Uint8Array(w * h);
  const boxes: Box[] = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || d[s * 4 + 3] < 32) continue;
    const b: Box = { x0: w, y0: h, x1: 0, y1: 0, n: 0 };
    const st = [s];
    seen[s] = 1;
    while (st.length) {
      const i = st.pop()!;
      const x = i % w;
      const y = (i / w) | 0;
      b.n++;
      if (x < b.x0) b.x0 = x;
      if (x > b.x1) b.x1 = x;
      if (y < b.y0) b.y0 = y;
      if (y > b.y1) b.y1 = y;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (!seen[j] && d[j * 4 + 3] >= 32) {
            seen[j] = 1;
            st.push(j);
          }
        }
    }
    if (b.n >= 30) boxes.push(b);
  }
  // 离得近的并成一个
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const c = boxes[j];
        const gx = Math.max(0, Math.max(a.x0, c.x0) - Math.min(a.x1, c.x1));
        const gy = Math.max(0, Math.max(a.y0, c.y0) - Math.min(a.y1, c.y1));
        if (gx < MERGE && gy < MERGE) {
          boxes[i] = { x0: Math.min(a.x0, c.x0), y0: Math.min(a.y0, c.y0), x1: Math.max(a.x1, c.x1), y1: Math.max(a.y1, c.y1), n: a.n + c.n };
          boxes.splice(j, 1);
          merged = true;
          break outer;
        }
      }
  }
  // 先行后列:中心 y 相差不到半个高度算同一行
  boxes.sort((a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2);
  const rows: Box[][] = [];
  for (const b of boxes) {
    const row = rows[rows.length - 1];
    const cy = (b.y0 + b.y1) / 2;
    if (row && Math.abs(cy - (row[0].y0 + row[0].y1) / 2) < (row[0].y1 - row[0].y0) / 2) row.push(b);
    else rows.push([b]);
  }
  return rows.flatMap((r) => r.sort((a, b) => a.x0 - b.x0));
}

function crop(img: Img, b: Box, pad = 2): Img {
  const x0 = Math.max(0, b.x0 - pad);
  const y0 = Math.max(0, b.y0 - pad);
  const x1 = Math.min(img.w - 1, b.x1 + pad);
  const y1 = Math.min(img.h - 1, b.y1 + pad);
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) d.set(img.d.subarray(((y0 + y) * img.w + x0) * 4, ((y0 + y) * img.w + x0 + w) * 4), y * w * 4);
  return { w, h, d };
}

/** 面积平均缩小(颜色按透明度加权,不会把透明处的颜色混进来) */
function resize(img: Img, w: number, h: number): Img {
  const d = new Uint8Array(w * h * 4);
  const sx = img.w / w;
  const sy = img.h / h;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      const ax0 = x * sx, ax1 = (x + 1) * sx, ay0 = y * sy, ay1 = (y + 1) * sy;
      for (let yy = Math.floor(ay0); yy < Math.ceil(ay1); yy++)
        for (let xx = Math.floor(ax0); xx < Math.ceil(ax1); xx++) {
          const wx = Math.min(ax1, xx + 1) - Math.max(ax0, xx);
          const wy = Math.min(ay1, yy + 1) - Math.max(ay0, yy);
          const k = wx * wy;
          const i = (Math.min(img.h - 1, yy) * img.w + Math.min(img.w - 1, xx)) * 4;
          const al = img.d[i + 3] / 255;
          r += img.d[i] * al * k; g += img.d[i + 1] * al * k; b += img.d[i + 2] * al * k; a += al * k; n += k;
        }
      const o = (y * w + x) * 4;
      if (a > 0) { d[o] = r / a; d[o + 1] = g / a; d[o + 2] = b / a; }
      d[o + 3] = Math.round((a / n) * 255);
    }
  return { w, h, d };
}

// 每组从左到右、从上到下的部件名;fit:按高(h)还是按宽(w)缩到目标像素;nine:九宫边占短边的比例 [左上右下]
type Spec = { name: string; fit: 'h' | 'w'; px: number; nine?: [number, number, number, number]; face?: [number, number, number, number] };
const PARTS: Spec[][] = [
  [
    { name: 'panel_blue', fit: 'w', px: 360, nine: [0.2, 0.2, 0.2, 0.22], face: [0.075, 0.075, 0.075, 0.1] },
    { name: 'well_orange', fit: 'w', px: 180, nine: [0.3, 0.3, 0.3, 0.32], face: [0.14, 0.14, 0.14, 0.17] },
    { name: 'well_locked', fit: 'w', px: 180, nine: [0.3, 0.3, 0.3, 0.3], face: [0.14, 0.14, 0.14, 0.14] },
    { name: 'plaque_top', fit: 'h', px: 150, nine: [0.75, 0.42, 0.75, 0.46], face: [0.5, 0.22, 0.5, 0.26] },
    { name: 'progress_track', fit: 'h', px: 42, nine: [0.5, 0.48, 0.5, 0.5], face: [0.2, 0.2, 0.2, 0.2] },
    { name: 'progress_fill', fit: 'h', px: 42, nine: [0.5, 0.48, 0.5, 0.5] },
    { name: 'tag_badge', fit: 'h', px: 66, nine: [0.45, 0.45, 0.45, 0.5], face: [0.18, 0.15, 0.18, 0.22] },
    { name: 'label_pill', fit: 'h', px: 66, nine: [0.95, 0.45, 0.95, 0.5], face: [0.75, 0.15, 0.75, 0.22] },
  ],
  [
    { name: 'btn_round', fit: 'w', px: 180 },
    { name: 'btn_round_pressed', fit: 'w', px: 180 },
    { name: 'btn_primary', fit: 'h', px: 156, nine: [0.5, 0.38, 0.5, 0.5], face: [0.15, 0.12, 0.15, 0.24] },
    { name: 'btn_primary_pressed', fit: 'h', px: 156, nine: [0.5, 0.38, 0.5, 0.5], face: [0.15, 0.12, 0.15, 0.24] },
    { name: 'btn_primary_disabled', fit: 'h', px: 156, nine: [0.5, 0.38, 0.5, 0.5], face: [0.15, 0.12, 0.15, 0.24] },
    { name: 'btn_secondary', fit: 'h', px: 156, nine: [0.5, 0.38, 0.5, 0.5], face: [0.15, 0.12, 0.15, 0.24] },
    { name: 'btn_secondary_pressed', fit: 'h', px: 156, nine: [0.5, 0.38, 0.5, 0.5], face: [0.15, 0.12, 0.15, 0.24] },
    { name: 'btn_secondary_disabled', fit: 'h', px: 156, nine: [0.5, 0.38, 0.5, 0.5], face: [0.15, 0.12, 0.15, 0.24] },
  ],
  ['pause', 'skip', 'video', 'bulb', 'slot_plus', 'hand', 'sling', 'chomper', 'lock', 'gear', 'album', 'gift', 'star'].map((n) => ({ name: 'icon_' + n, fit: 'w' as const, px: 150 })),
  [
    { name: 'deco_flower_l', fit: 'w', px: 120 },
    { name: 'deco_flower_r', fit: 'w', px: 120 },
    { name: 'deco_sugar', fit: 'w', px: 90 },
    { name: 'nest_mound', fit: 'w', px: 300 },
    { name: 'box_neutral', fit: 'w', px: 210, nine: [0.3, 0.28, 0.3, 0.34], face: [0.09, 0.08, 0.09, 0.2] },
  ],
];

type Out = { name: string; img: Img; nine?: number[]; face?: number[] };
const parts: Out[] = [];
PARTS.forEach((specs, si) => {
  const img = key(load(`set${si + 1}.png`));
  const found = blobs(img);
  if (found.length !== specs.length) {
    console.error(`set${si + 1}: 找到 ${found.length} 个部件,应该是 ${specs.length} 个`, found.map((b) => `${b.x0},${b.y0}-${b.x1},${b.y1}`));
    process.exit(1);
  }
  specs.forEach((s, k) => {
    const c = crop(img, found[k]);
    // 图标:先放进正方形画布再缩,四周留白相等,主体在中心
    let src = c;
    if (s.name.startsWith('icon_')) {
      const side = Math.round(Math.max(c.w, c.h) * 1.08);
      const d = new Uint8Array(side * side * 4);
      const ox = ((side - c.w) / 2) | 0;
      const oy = ((side - c.h) / 2) | 0;
      for (let y = 0; y < c.h; y++) d.set(c.d.subarray(y * c.w * 4, (y + 1) * c.w * 4), ((oy + y) * side + ox) * 4);
      src = { w: side, h: side, d };
    }
    const k2 = s.fit === 'h' ? s.px / src.h : s.px / src.w;
    const w = Math.max(1, Math.round(src.w * k2));
    const h = Math.max(1, Math.round(src.h * k2));
    const out = resize(src, w, h);
    const m = Math.min(w, h);
    parts.push({
      name: s.name,
      img: out,
      nine: s.nine?.map((f) => Math.round(f * m)),
      face: s.face ? [Math.round(s.face[0] * m), Math.round(s.face[1] * m), w - Math.round(s.face[2] * m), h - Math.round(s.face[3] * m)] : undefined,
    });
  });
});

// 货架式打包
const AW = 2048;
let x = 0, y = 0, rowH = 0;
const rects: Record<string, { x: number; y: number; w: number; h: number; nine?: number[]; face?: number[] }> = {};
for (const p of [...parts].sort((a, b) => b.img.h - a.img.h)) {
  // 部件之间留 6px 空:缩放取样会往外多读一两个像素,挨太近会把邻居的颜色渗进来(颜色盒边上出现细线)
  if (x + p.img.w + 6 > AW) { x = 0; y += rowH + 6; rowH = 0; }
  rects[p.name] = { x, y, w: p.img.w, h: p.img.h, nine: p.nine, face: p.face };
  x += p.img.w + 6;
  rowH = Math.max(rowH, p.img.h);
}
const AH = y + rowH;
const color = new Uint8Array(AW * AH * 4);
const alpha = { data: new Uint8Array(AW * AH) };
for (const p of parts) {
  const r = rects[p.name];
  for (let yy = 0; yy < r.h; yy++)
    for (let xx = 0; xx < r.w; xx++) {
      const s = (yy * r.w + xx) * 4;
      const o = ((r.y + yy) * AW + r.x + xx);
      color[o * 4] = p.img.d[s]; color[o * 4 + 1] = p.img.d[s + 1]; color[o * 4 + 2] = p.img.d[s + 2]; color[o * 4 + 3] = 255;
      alpha.data[o] = p.img.d[s + 3];
    }
}
// 透明处往外铺邻近颜色(几圈就够,JPEG 8×8 块不会把底色混进边缘)
for (let pass = 0; pass < 6; pass++) {
  const prev = new Uint8Array(color);
  for (let i = 0; i < AW * AH; i++) {
    if (alpha.data[i] > 8) continue;
    const xx = i % AW;
    for (const j of [i - 1, i + 1, i - AW, i + AW]) {
      if (j < 0 || j >= AW * AH || (j % AW === 0 && xx === AW - 1) || alpha.data[j] <= 8) continue;
      color[i * 4] = prev[j * 4]; color[i * 4 + 1] = prev[j * 4 + 1]; color[i * 4 + 2] = prev[j * 4 + 2];
      alpha.data[i] = Math.max(alpha.data[i], 1); // 只做标记,下面清零
      break;
    }
  }
}
for (let i = 0; i < AW * AH; i++) if (alpha.data[i] === 1) alpha.data[i] = 0;

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'kit.jpg'), jpeg.encode({ data: Buffer.from(color), width: AW, height: AH }, 86).data);
// 透明度图:白色 + 透明通道,游戏里用 destination-in 直接套在颜色图上(不用逐像素读写,微信也支持)
const mask = new PNG({ width: AW, height: AH });
for (let i = 0; i < AW * AH; i++) {
  mask.data[i * 4] = mask.data[i * 4 + 1] = mask.data[i * 4 + 2] = 255;
  mask.data[i * 4 + 3] = alpha.data[i];
}
writeFileSync(join(OUT, 'kit-a.png'), PNG.sync.write(mask));

// 背景
const bg = load('set5.png');
const BW = 720;
const BH = Math.round((bg.h * BW) / bg.w);
const bgs = resize({ ...bg, d: bg.d.map((v, i) => (i % 4 === 3 ? 255 : v)) as Uint8Array }, BW, BH);
writeFileSync(join(OUT, 'bg_game.jpg'), jpeg.encode({ data: Buffer.from(bgs.d), width: BW, height: BH }, 80).data);

// 颜色盒着色的增益:灰木头正面的平均亮度的倒数(正片叠底后乘回来,颜色就和色板一样鲜)
const box = parts.find((p) => p.name === 'box_neutral')!.img;
let sum = 0, n = 0;
for (let yy = Math.round(box.h * 0.15); yy < box.h * 0.7; yy++)
  for (let xx = Math.round(box.w * 0.15); xx < box.w * 0.85; xx++) {
    const i = (yy * box.w + xx) * 4;
    if (box.d[i + 3] < 250) continue;
    sum += (box.d[i] * 0.3 + box.d[i + 1] * 0.59 + box.d[i + 2] * 0.11) / 255;
    n++;
  }
const tintGain = Math.round((n / sum) * 1000) / 1000;
writeFileSync(join(OUT, 'kit.json'), JSON.stringify({ scale: 3, w: AW, h: AH, tintGain, parts: rects, bg: { w: BW, h: BH } }, null, 1) + '\n');
console.log(`图集 ${AW}×${AH},${parts.length} 个部件;背景 ${BW}×${BH}`);
