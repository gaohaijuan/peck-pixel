// Twemoji 图案 → 像素画(关卡源文件里的 palette + art)。
// 图案在 tools/twemoji/(来源和授权见那里的 LICENSE.md:CC-BY 4.0,游戏里要署名)。
//
// 做法:
//   1. 用 resvg 把 SVG 放大渲染(每格 8×8 个像素),裁掉四周的透明边;
//   2. 每一格取覆盖率:不到一半就是空格('.'),否则取这一格里出现最多的颜色(Twemoji 是平涂色块,众数就是原色);
//   3. 太接近的颜色并成一种,太少的颜色(不到 minCells 格)并进相邻最多的颜色;
//   4. 外面描一圈深色轮廓(竞品那种“一圈套一圈”的第一圈);
//   5. 和画板底色分不清的颜色并进相近的颜色或推开(standard.ts 的 MIN_COLOR_GAP);
//   6. 颜色不够公式要求的,给面积最大的颜色加一圈边(先暗后亮,像素画常用的明暗),一层一层往里套。

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { BED_COLOR } from '../src/core/config.ts';
import { colorGap, MIN_COLOR_GAP } from '../src/gen/standard.ts';

const SS = 8; // 每格渲染成 SS×SS 个像素再取样
export const OUTLINE = '#3a2a2e'; // 轮廓色:深可可色,不用纯黑
const KEYS = 'abcdefghijmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';

type RGB = [number, number, number];
const hex = (c: RGB): string => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const rgb = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const lum = (c: RGB): number => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

export interface EmojiArtOptions {
  /** 画的边长(宽和高里较大的那个,含轮廓) */
  side: number;
  /** 至少几种颜色(含轮廓) */
  colorsMin: number;
  /** 一种颜色至少几格,少于这个数并进旁边的颜色 */
  minCells?: number;
  /** 不描轮廓(默认描) */
  noOutline?: boolean;
}

export interface EmojiArt {
  palette: Record<string, string>;
  art: string[];
  /** 每种颜色的格子数,按 palette 的键 */
  counts: Record<string, number>;
}

const svgDir = join(import.meta.dirname, 'twemoji');

/** 渲染并裁掉透明边,返回 RGBA 像素 */
function render(code: string, px: number): { w: number; h: number; data: Uint8Array } {
  const svg = readFileSync(join(svgDir, `${code}.svg`), 'utf8');
  const img = new Resvg(svg, { fitTo: { mode: 'width', value: px }, background: 'rgba(0,0,0,0)' }).render();
  const { width: W, height: H } = img;
  const src = new Uint8Array(img.pixels);
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (src[(y * W + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) data.set(src.subarray(((y + y0) * W + x0) * 4, ((y + y0) * W + x0 + w) * 4), y * w * 4);
  return { w, h, data };
}

export function emojiArt(code: string, opt: EmojiArtOptions): EmojiArt {
  const minCells = opt.minCells ?? 6;
  const pad = opt.noOutline ? 0 : 1;
  const inner = opt.side - pad * 2;

  // 1. 先粗渲染一次量出长宽比,再按“较长的一边 = inner 格”精确渲染
  const probe = render(code, 360);
  const aspect = probe.w / probe.h;
  const gw = aspect >= 1 ? inner : Math.max(1, Math.round(inner * aspect));
  const gh = aspect >= 1 ? Math.max(1, Math.round(inner / aspect)) : inner;
  const full = render(code, Math.round((360 * gw * SS) / probe.w));

  // 2. 每格取样
  const W = gw + pad * 2;
  const H = gh + pad * 2;
  const cell: (string | null)[] = new Array(W * H).fill(null);
  for (let cy = 0; cy < gh; cy++) {
    for (let cx = 0; cx < gw; cx++) {
      const xa = Math.floor((cx * full.w) / gw);
      const xb = Math.floor(((cx + 1) * full.w) / gw);
      const ya = Math.floor((cy * full.h) / gh);
      const yb = Math.floor(((cy + 1) * full.h) / gh);
      const tally = new Map<string, number>();
      let solid = 0;
      let total = 0;
      for (let y = ya; y < yb; y++) {
        for (let x = xa; x < xb; x++) {
          total++;
          const o = (y * full.w + x) * 4;
          if (full.data[o + 3] < 160) continue;
          solid++;
          // 量化到 4 位,抗锯齿边上的过渡色不会抢到众数
          const k = hex([full.data[o] & 0xf0 | 8, full.data[o + 1] & 0xf0 | 8, full.data[o + 2] & 0xf0 | 8]);
          tally.set(k, (tally.get(k) ?? 0) + 1);
        }
      }
      if (solid * 2 < total) continue;
      let best = '';
      let bn = -1;
      for (const [k, n] of tally) if (n > bn) [best, bn] = [k, n];
      cell[(cy + pad) * W + cx + pad] = best;
    }
  }

  // 3. 合并颜色
  const counts = (): Map<string, number> => {
    const m = new Map<string, number>();
    for (const c of cell) if (c) m.set(c, (m.get(c) ?? 0) + 1);
    return m;
  };
  const replace = (from: string, to: string): void => {
    for (let i = 0; i < cell.length; i++) if (cell[i] === from) cell[i] = to;
  };
  // 3a. 太接近的并进格子多的那个
  for (let changed = true; changed; ) {
    changed = false;
    const list = [...counts()].sort((a, b) => b[1] - a[1]);
    outer: for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (colorGap(list[i][0], list[j][0]) < MIN_COLOR_GAP) {
          replace(list[j][0], list[i][0]);
          changed = true;
          break outer;
        }
      }
    }
  }
  // 3b. 太少的并进相邻最多的颜色(没有相邻的就并进最接近的)
  for (let changed = true; changed; ) {
    changed = false;
    const m = counts();
    const small = [...m].filter(([, n]) => n < minCells).sort((a, b) => a[1] - b[1])[0];
    if (!small) break;
    const nb = new Map<string, number>();
    for (let i = 0; i < cell.length; i++) {
      if (cell[i] !== small[0]) continue;
      for (const j of [i - 1, i + 1, i - W, i + W]) {
        const c = cell[j];
        if (c && c !== small[0]) nb.set(c, (nb.get(c) ?? 0) + 1);
      }
    }
    let to = [...nb].sort((a, b) => b[1] - a[1])[0]?.[0];
    to ??= [...m.keys()].filter((c) => c !== small[0]).sort((a, b) => colorGap(a, small[0]) - colorGap(b, small[0]))[0];
    if (!to) break;
    replace(small[0], to);
    changed = true;
  }

  // 4. 轮廓
  if (pad) {
    const edge: number[] = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (cell[i]) continue;
        let touch = false;
        for (let dy = -1; dy <= 1 && !touch; dy++) {
          for (let dx = -1; dx <= 1 && !touch; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < W && ny < H && cell[ny * W + nx] && cell[ny * W + nx] !== OUTLINE) touch = true;
          }
        }
        if (touch) edge.push(i);
      }
    }
    for (const i of edge) cell[i] = OUTLINE;
    // 原图里很深的颜色(和轮廓分不清):格子少的并进轮廓;格子多的提亮一点,保住这一层(不然整块都成了轮廓色)
    for (const [c, n] of counts()) {
      if (c === OUTLINE || colorGap(c, OUTLINE) >= MIN_COLOR_GAP) continue;
      const lifted = n >= minCells * 3 ? pickShade(rgb(c), [...counts().keys()].filter((o) => o !== c), 'light') : null;
      replace(c, lifted ?? OUTLINE);
    }
  }

  // 5. 和画板底色太接近的颜色:有现成的相近颜色就并过去(浅灰并进白色),没有就往亮或往暗推开
  for (const [c] of counts()) {
    if (colorGap(c, BED_COLOR) >= MIN_COLOR_GAP) continue;
    const others = [...counts().keys()].filter((o) => o !== c);
    const near = others.filter((o) => o !== OUTLINE && colorGap(o, BED_COLOR) >= MIN_COLOR_GAP).sort((a, b) => colorGap(a, c) - colorGap(b, c))[0];
    if (near && colorGap(near, c) < 100) {
      replace(c, near);
      continue;
    }
    const fixed = pickShade(rgb(c), others, lum(rgb(c)) >= lum(rgb(BED_COLOR)) - 10 ? 'light' : 'dark');
    if (fixed) replace(c, fixed);
  }

  // 6. 颜色不够:给面积最大的颜色加一圈边(贴着轮廓或别的颜色的那一圈),先暗后亮;
  //    同一种颜色最多加两圈,这样一圈套一圈,层数也跟着多了。新颜色要和所有已有颜色分得清
  const rings = new Map<string, number>();
  const tried = new Set<string>();
  while (counts().size < opt.colorsMin) {
    const m = counts();
    const cand = [...m].filter(([c, n]) => c !== OUTLINE && !tried.has(c) && (rings.get(c) ?? 0) < 2 && n >= minCells * 4).sort((a, b) => b[1] - a[1])[0];
    if (!cand) break;
    const [base] = cand;
    tried.add(base);
    const ring: number[] = [];
    for (let i = 0; i < cell.length; i++) {
      if (cell[i] !== base) continue;
      const x = i % W;
      const y = (i / W) | 0;
      const nbs = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
      if (nbs.some((j) => j < 0 || cell[j] !== base)) ring.push(i);
    }
    const done = rings.get(base) ?? 0;
    if (done === 1) {
      // 第二圈只留左上半边,当高光;整圈亮边看上去像生硬的白线
      let sx = 0, sy = 0, n = 0;
      for (let i = 0; i < cell.length; i++) if (cell[i] === base) [sx, sy, n] = [sx + (i % W), sy + ((i / W) | 0), n + 1];
      const cx = sx / n, cy = sy / n;
      const half = ring.filter((i) => (i % W) - cx + (((i / W) | 0) - cy) < 0);
      ring.length = 0;
      ring.push(...half);
    }
    if (ring.length < minCells || m.get(base)! - ring.length < minCells) continue;
    const shade = pickShade(rgb(base), [...m.keys()], done === 0 ? 'dark' : 'light');
    if (!shade) continue;
    for (const i of ring) cell[i] = shade;
    // 剩下的芯子还是 base,允许再加一圈(换个方向)
    rings.set(base, done + 1);
    tried.delete(base);
    tried.add(shade);
  }

  // 7. 最后再查一遍(和 standard.ts 的检查一致):和底色分不清的推开;两两分不清的,把格子少的那个推开,推不开就并掉
  for (let guard = 0; guard < 60; guard++) {
    const list = [...counts()].sort((a, b) => b[1] - a[1]);
    const bad = list.find(([c]) => c !== OUTLINE && colorGap(c, BED_COLOR) < MIN_COLOR_GAP);
    if (bad) {
      const others = list.map(([c]) => c).filter((c) => c !== bad[0]);
      const fixed = pickShade(rgb(bad[0]), others, lum(rgb(bad[0])) >= lum(rgb(BED_COLOR)) - 10 ? 'light' : 'dark');
      const near = others.filter((o) => o !== OUTLINE).sort((a, b) => colorGap(a, bad[0]) - colorGap(b, bad[0]))[0];
      replace(bad[0], fixed ?? near ?? OUTLINE);
      continue;
    }
    let pair: [string, string] | null = null;
    for (let i = 0; i < list.length && !pair; i++) {
      for (let j = i + 1; j < list.length && !pair; j++) if (colorGap(list[i][0], list[j][0]) < MIN_COLOR_GAP) pair = [list[i][0], list[j][0]];
    }
    if (!pair) break;
    const [big, small] = pair;
    const fixed = small === OUTLINE ? null : pickShade(rgb(small), list.map(([c]) => c).filter((c) => c !== small), lum(rgb(small)) > lum(rgb(big)) ? 'light' : 'dark');
    replace(small, fixed ?? big);
  }

  // 输出
  const m = counts();
  const order = [...m].sort((a, b) => (a[0] === OUTLINE ? -1 : b[0] === OUTLINE ? 1 : b[1] - a[1]));
  const keyOf = new Map<string, string>();
  const palette: Record<string, string> = {};
  const outCounts: Record<string, number> = {};
  order.forEach(([c, n], i) => {
    const k = c === OUTLINE ? 'k' : KEYS.replace('k', '')[i];
    keyOf.set(c, k);
    palette[k] = c;
    outCounts[k] = n;
  });
  const art: string[] = [];
  for (let y = 0; y < H; y++) {
    let row = '';
    for (let x = 0; x < W; x++) row += cell[y * W + x] ? keyOf.get(cell[y * W + x]!)! : '.';
    art.push(row);
  }
  return { palette, art, counts: outCounts };
}

/**
 * 在 base 附近找一个和 others、画板底色都分得清的颜色。
 * prefer = 先往哪边找(暗 = 像素画的暗边;亮 = 高光),找不到再试另一边;亮的一头可以一直推到纯白。
 */
function pickShade(base: RGB, others: string[], prefer: 'dark' | 'light' = 'dark'): string | null {
  const ok = (h: string): boolean => colorGap(h, BED_COLOR) >= MIN_COLOR_GAP && others.every((o) => colorGap(h, o) >= MIN_COLOR_GAP);
  const dark: RGB = [40, 20, 30];
  const light: RGB = [255, 255, 255];
  // 先把偏好的那一头找完,再找另一头(交替着找会让“往暗”抢在“往亮”前面,白色被推成灰色)
  for (const target of prefer === 'dark' ? [dark, light] : [light, dark]) {
    for (let t = 0.25; t <= (target === dark ? 0.7 : 1.001); t += 0.05) {
      const h = hex(mix(base, target, t));
      if (ok(h)) return h;
    }
  }
  return null;
}
