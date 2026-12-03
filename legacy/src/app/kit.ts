// 部件库(风格 C 彩绘木头,docs/art/style.md):Codex 出的部件图,经 tools/kit-cut.ts 拆成一张图集。
// 颜色图(JPEG)+ 透明度图(白色 PNG)在启动时合成一张离屏图集;部件按 kit.json 里的位置贴,
// 有九宫边的按九宫拉伸。图集是 3 倍逻辑像素,九宫边按 1/3 换算成逻辑像素。
// 图没读到(老机器、读图失败)时 hasKit() 为 false,draw.ts 退回原来的代码画法。

// 图片和 kit.json 由入口(app.ts)传进来:这个文件会被测试引用,测试里读不了图片。

import { SpriteCache, releaseCanvas, type Canvasish } from './spriteCache.ts';

type Ctx = CanvasRenderingContext2D;
type PartMeta = { x: number; y: number; w: number; h: number; nine?: number[]; face?: number[] };
export type PartName =
  | 'panel_blue' | 'well_orange' | 'well_locked' | 'plaque_top' | 'progress_track' | 'progress_fill' | 'tag_badge' | 'label_pill'
  | 'btn_round' | 'btn_round_pressed'
  | 'btn_primary' | 'btn_primary_pressed' | 'btn_primary_disabled' | 'btn_secondary' | 'btn_secondary_pressed' | 'btn_secondary_disabled'
  | 'icon_pause' | 'icon_skip' | 'icon_video' | 'icon_bulb' | 'icon_slot_plus' | 'icon_hand' | 'icon_sling' | 'icon_chomper' | 'icon_lock' | 'icon_gear' | 'icon_album' | 'icon_gift' | 'icon_star'
  | 'deco_flower_l' | 'deco_flower_r' | 'deco_sugar' | 'nest_mound' | 'box_neutral';
export type KitMeta = { scale: number; w: number; h: number; tintGain: number; parts: Record<string, PartMeta>; bg: { w: number; h: number } };
export type KitAssets = { color: string; mask: string; bg: string; meta: KitMeta };

let meta: KitMeta = { scale: 3, w: 0, h: 0, tintGain: 1, parts: {}, bg: { w: 1, h: 1 } };
let PARTS = meta.parts as Record<PartName, PartMeta>;
let SCALE = 3;

let atlas: Canvasish | null = null;
let bg: CanvasImageSource | null = null;
let make: ((w: number, h: number) => Canvasish) | null = null;
let PR = 1;
/** 约 16MB 封顶(见 spriteCache.ts) */
const tints = new SpriteCache(4_000_000);

export function setupKit(factory: (w: number, h: number) => Canvasish, dpr: number): void {
  make = factory;
  if (dpr !== PR) tints.clear();
  PR = dpr;
}

export async function loadKit(load: (src: string) => Promise<CanvasImageSource | null>, assets: KitAssets): Promise<boolean> {
  if (!make) return false;
  meta = assets.meta;
  PARTS = meta.parts as Record<PartName, PartMeta>;
  SCALE = meta.scale;
  try {
    const [color, mask, back] = await Promise.all([load(assets.color), load(assets.mask), load(assets.bg)]);
    if (!color || !mask) return false;
    const c = make(meta.w, meta.h);
    const x = c.getContext('2d');
    if (!x) return false;
    x.drawImage(color, 0, 0);
    x.globalCompositeOperation = 'destination-in';
    x.drawImage(mask, 0, 0);
    x.globalCompositeOperation = 'source-over';
    atlas = c;
    bg = back;
    return true;
  } catch {
    return false;
  }
}

export const hasKit = (): boolean => atlas !== null;

/** 部件原本的逻辑尺寸 */
export function partSize(name: PartName): { w: number; h: number } {
  const p = PARTS[name];
  return { w: p.w / SCALE, h: p.h / SCALE };
}

/** 部件正面可写区,换算到画在 (x, y, w, h) 时的位置(九宫部件按边距换算) */
export function partFace(name: PartName, x: number, y: number, w: number, h: number): { x: number; y: number; w: number; h: number } {
  const p = PARTS[name];
  if (!p.face) return { x, y, w, h };
  const k = nineScale(p, w, h);
  const [l, t, r, b] = [p.face[0], p.face[1], p.w - p.face[2], p.h - p.face[3]].map((v) => (v / SCALE) * k);
  return { x: x + l, y: y + t, w: w - l - r, h: h - t - b };
}

function nineScale(p: PartMeta, w: number, h: number): number {
  if (!p.nine) return 1;
  const [l, t, r, b] = p.nine.map((v) => v / SCALE);
  return Math.min(1, w / (l + r), h / (t + b));
}

/** 贴一个部件;有九宫边的拉伸到 w×h(四角不变形),没有的直接缩放 */
export function drawPart(ctx: Ctx, name: PartName, x: number, y: number, w: number, h: number, src: Canvasish | null = atlas, sx0 = -1, sy0 = -1): void {
  if (!src) return;
  const p = PARTS[name];
  const ox = sx0 < 0 ? p.x : sx0;
  const oy = sy0 < 0 ? p.y : sy0;
  const img = src as unknown as CanvasImageSource;
  if (!p.nine) {
    ctx.drawImage(img, ox, oy, p.w, p.h, x, y, w, h);
    return;
  }
  const [l, t, r, b] = p.nine;
  const k = nineScale(p, w, h);
  const dl = (l / SCALE) * k, dt = (t / SCALE) * k, dr = (r / SCALE) * k, db = (b / SCALE) * k;
  const sx = [ox, ox + l, ox + p.w - r];
  const sw = [l, p.w - l - r, r];
  const sy = [oy, oy + t, oy + p.h - b];
  const sh = [t, p.h - t - b, b];
  const dx = [x, x + dl, x + w - dr];
  const dw = [dl, w - dl - dr, dr];
  const dy = [y, y + dt, y + h - db];
  const dh = [dt, h - dt - db, db];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      if (dw[j] <= 0 || dh[i] <= 0) continue;
      // 多盖 0.5px,接缝处不露底
      ctx.drawImage(img, sx[j], sy[i], sw[j], sh[i], dx[j], dy[i], dw[j] + (j < 2 ? 0.5 : 0), dh[i] + (i < 2 ? 0.5 : 0));
    }
}

/**
 * 着色的部件(颜色盒):灰色木头 × 颜色(正片叠底)保留木纹和明暗,再用原图透明度裁边。
 * 每种颜色、每个尺寸画一次缓存起来。
 */
export function drawTinted(ctx: Ctx, name: PartName, color: string, x: number, y: number, w: number, h: number): void {
  if (!atlas || !make) return;
  const key = `${name}|${color}|${Math.round(w * PR)}x${Math.round(h * PR)}`;
  let c = tints.get(key);
  if (!c) {
    const cw = Math.max(1, Math.ceil(w * PR));
    const ch = Math.max(1, Math.ceil(h * PR));
    // 先把灰木头完整画进一张临时图(九宫是 9 块拼的,不能直接拿来做 destination-in,否则每块会把前一块裁掉)
    const gray = make(cw, ch);
    const gx = gray.getContext('2d');
    c = make(cw, ch);
    const x2 = c.getContext('2d');
    if (!gx || !x2) return;
    gx.setTransform(PR, 0, 0, PR, 0, 0);
    drawPart(gx, name, 0, 0, w, h);
    const g = gray as unknown as CanvasImageSource;
    x2.drawImage(g, 0, 0);
    x2.globalCompositeOperation = 'multiply';
    x2.fillStyle = color;
    x2.fillRect(0, 0, cw, ch);
    // 灰木头的平均亮度不到 1,叠底后颜色变暗:用“相加”把结果再叠一遍,乘回 tintGain 倍(正面平均回到色板原色)
    const extra = meta.tintGain - 1;
    if (extra > 0) {
      // 先拷一份再叠(不直接把画布画到自己身上,微信不一定支持)
      gx.setTransform(1, 0, 0, 1, 0, 0);
      gx.globalCompositeOperation = 'copy';
      gx.drawImage(c as unknown as CanvasImageSource, 0, 0);
      x2.globalCompositeOperation = 'lighter';
      x2.globalAlpha = Math.min(1, extra);
      x2.drawImage(g, 0, 0);
      x2.globalAlpha = 1;
      // 灰木头原图还要用来提亮和裁边,重画回去
      // 整张清空(按实际像素清,逻辑尺寸乘 PR 不是整数时最右一列会漏掉,留下一道细线)
      gx.globalCompositeOperation = 'source-over';
      gx.setTransform(1, 0, 0, 1, 0, 0);
      gx.clearRect(0, 0, cw, ch);
      gx.setTransform(PR, 0, 0, PR, 0, 0);
      drawPart(gx, name, 0, 0, w, h);
    }
    // 一点点亮漆反光
    x2.globalCompositeOperation = 'screen';
    x2.globalAlpha = 0.07;
    x2.drawImage(g, 0, 0);
    x2.globalAlpha = 1;
    x2.globalCompositeOperation = 'destination-in';
    x2.drawImage(g, 0, 0);
    releaseCanvas(gray); // 临时图用完马上还内存
    tints.set(key, c);
  }
  ctx.drawImage(c as unknown as CanvasImageSource, x, y, w, h);
}

/** 场景背景:按“铺满”缩放,上下居中偏上(上面是窗户和糖罐,下面是桌面,裁掉的是桌面) */
export function drawSceneBg(ctx: Ctx, w: number, h: number): boolean {
  if (!bg) return false;
  const iw = meta.bg.w;
  const ih = meta.bg.h;
  const k = Math.max(w / iw, h / ih);
  const dw = iw * k;
  const dh = ih * k;
  ctx.drawImage(bg, (w - dw) / 2, 0, dw, dh);
  return true;
}
