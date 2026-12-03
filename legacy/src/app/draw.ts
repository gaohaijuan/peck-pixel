// 外观:所有“长什么样”都在这个文件里。
// 风格 C 彩绘木头(docs/art/style.md):厨房木桌背景、蓝漆框的浅木画板和托盘、橙漆框的等待窝、
// 上漆木头的颜色盒和圆按钮、木头玩具图标——这些是 Codex 出的部件图(kit.ts),读到了就贴图;
// 读不到(老机器)退回下面原来的代码画法。画板上的糖块是一颗颗凸起的豆子,蚂蚁、文字仍由代码画。
// 光一律从左上照下来:东西的上沿亮、下沿有一道深色的“厚度”、底下垫一片软影子。

import { SpriteCache, type Canvasish } from './spriteCache.ts';
import { BED_COLOR } from '../core/config.ts';
import { drawPart, drawSceneBg, drawTinted, hasKit, partSize, type PartName } from './kit.ts';

export type Ctx = CanvasRenderingContext2D;
export type Rect = { x: number; y: number; w: number; h: number };

const SYS_FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","WenQuanYi Micro Hei",system-ui,sans-serif';

export const THEME = {
  skyTop: '#2f9df2',
  skyMid: '#74c8fb',
  skyBottom: '#c9ecff',
  cloud: 'rgba(255,255,255,0.8)',
  /** 托盘区:一块白色的台子,4 条凹下去的跑道 */
  shelf: 'rgba(255,255,255,0.62)',
  shelfEdge: '#ffffff',
  lane: 'rgba(24,108,196,0.2)',
  /** 最底下放道具的深蓝色台子 */
  band: '#2f86e0',
  bandDark: '#1b5fb8',
  bandLight: '#7cc4ff',
  rim: '#fff6e2',
  rimDark: '#d9a55c',
  bed: BED_COLOR,
  ink: '#4a2c1c',
  inkSoft: '#9a7458',
  /** 数字、图标、大字的深色描边 */
  outline: '#2b1a2e',
  /** 蓝色底上的字用的描边 */
  navy: '#103a78',
  pill: '#1c5fb4',
  cream: '#fff7e6',
  creamDark: '#dcb37c',
  button: '#ffc526',
  buttonDark: '#e0850a',
  go: '#59d24b',
  goDark: '#2f9a2c',
  danger: '#ff5a4e',
  dangerDark: '#c8312e',
  pink: '#ff5d9e',
  pinkDark: '#cf2f72',
  orange: '#ffa51f',
  orangeDark: '#d9700a',
  ok: '#3fc94f',
  adBlue: '#2a8cf0',
  white: '#ffffff',
  shadow: 'rgba(12,52,110,0.28)',
  dim: 'rgba(10,30,66,0.66)',
  font: SYS_FONT,
  /** 盒子上的数字:没装上游戏字体时用系统里圆头的粗体 */
  numFont: `ui-rounded,"SF Pro Rounded","Arial Rounded MT Bold","Arial Black","Segoe UI Black",${SYS_FONT}`,
};

// ───────── 字体 ─────────

let customFont = false;

/**
 * 换成游戏自带的两款卡通字体(入口文件在字体装好之后调用,见 tools/build-font.ts)。
 * 数字和字母用 num,中文用 ui;这两款都只有一种粗细,所以之后不再用“加粗”(浏览器硬加粗会糊)。
 */
export function useGameFonts(ui: string, num: string): void {
  THEME.font = `"${num}","${ui}",${SYS_FONT}`;
  THEME.numFont = THEME.font;
  customFont = true;
  sprites.clear();
}

/** 设好字体。要量字宽的地方也用它,保证量的和画的是同一种字 */
export function setFont(ctx: Ctx, size: number, weight = 700, family = THEME.font): void {
  ctx.font = `${customFont ? 400 : weight} ${size}px ${family}`;
}

// ───────── 小工具 ─────────

const shadeCache = new Map<string, string>();
/** 把 #rrggbb 调亮(k>0)或调暗(k<0),k 在 -1..1 */
export function shade(hex: string, k: number): string {
  const key = hex + k;
  let v = shadeCache.get(key);
  if (v) return v;
  const n = parseInt(hex.slice(1), 16);
  const ch = (c: number) => Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k));
  v = `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
  shadeCache.set(key, v);
  return v;
}

/** 亮度 0–255 */
export function luma(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114;
}

// ───────── 显示用的配色 ─────────
// 关卡里存的颜色是从表情图案转来的:偏灰偏暗(连轮廓的“黑”都是深棕灰),而且一幅画里常有好几种很像的颜色
// (披萨的两种黄、两种红)。画出来之前整套重新配色,两个目标:
//   1. 鲜:深而发灰的变纯黑,接近白的变纯白,彩色提鲜;
//   2. 分得开:同一关任意两种颜色在 OKLab(按人眼感觉均匀的颜色空间)里的距离不小于 PALETTE_GAP,
//      和画板底色也要拉开。离得太近就挪:先挪明暗和浓淡,色相最多转 22 度(画还认得出来)。
// 规矩:暖色(红橙黄)不往绿转(黄一偏绿就是芥末色);黄色不轻易变暗(暗黄发绿发脏),让别的颜色让路;
// 暗的黄往橙色转成琥珀色;很浅的颜色(奶油、浅粉)保持浅,不提成纯色。
// 只影响画出来的样子,关卡数据和出题时的颜色检查都用原色。测试见 tests/palette.test.ts。

/** 同一关任意两种颜色至少要差这么多(OKLab 距离;0.02 左右是“刚能看出来”,0.15 是一眼就分得开) */
export const PALETTE_GAP = 0.16;
/** 画里的黑(轮廓) */
const BLACK = '#121212';

type Lab = [number, number, number];
const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number): number => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

/** #rrggbb → OKLab */
export function toLab(hex: string): Lab {
  const n = parseInt(hex.slice(1), 16);
  const r = toLinear((n >> 16) / 255);
  const g = toLinear(((n >> 8) & 255) / 255);
  const b = toLinear((n & 255) / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const q = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * q, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * q, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * q];
}

function labToLinear([L, a, b]: Lab): Lab {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const q = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * q, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * q, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * q];
}

function labToHex(lab: Lab): string {
  return '#' + labToLinear(lab).map((v) => Math.round(Math.max(0, Math.min(1, toGamma(Math.max(0, v)))) * 255).toString(16).padStart(2, '0')).join('');
}

const lch = (L: number, C: number, h: number): Lab => [L, C * Math.cos((h * Math.PI) / 180), C * Math.sin((h * Math.PI) / 180)];
const labDist = (x: Lab, y: Lab): number => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
/** 两种颜色差多少(OKLab 距离) */
export const colorGap = (a: string, b: string): number => labDist(toLab(a), toLab(b));
const hueGap = (a: number, b: number): number => ((a - b + 540) % 360) - 180;

/** 这个明度、这个色相下,屏幕能显示的最浓的颜色有多浓 */
function maxChroma(L: number, h: number): number {
  let lo = 0;
  let hi = 0.4;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (labToLinear(lch(L, mid, h)).every((v) => v >= -0.0005 && v <= 1.0005)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** 暗的黄往橙色转(琥珀、焦糖),不然发绿 */
const hueAim = (h0: number, L: number): number => (h0 > 72 && h0 < 118 && L < 0.82 ? Math.max(58, h0 - (0.82 - L) * 160) : h0);

type Swatch = { fixed?: Lab; hex?: string; grey?: boolean; Lt: number; Ct: number; ht: number; L: number; C: number; h: number };

const paletteCache = new Map<string, string[]>();
/** 一关的整套颜色换成显示用的糖果色(空的位置原样留着) */
export function displayPalette(colors: string[]): string[] {
  const key = colors.join(',');
  const hit = paletteCache.get(key);
  if (hit) return hit;
  const T = PALETTE_GAP;
  const blackish = (hex: string): boolean => {
    const [L, a, b] = toLab(hex);
    return Math.hypot(a, b) < 0.045 && L < 0.36;
  };
  // 好几种接近黑的:最暗的那个当轮廓(纯黑),其余的变深灰
  let blackIdx = -1;
  colors.forEach((c, i) => {
    if (c && blackish(c) && (blackIdx < 0 || toLab(c)[0] < toLab(colors[blackIdx])[0])) blackIdx = i;
  });
  const items: (Swatch | null)[] = colors.map((hex, i) => {
    if (!hex) return null;
    const [L0, a, b] = toLab(hex);
    const C0 = Math.hypot(a, b);
    const h0 = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
    const pin = (out: string): Swatch => ({ fixed: toLab(out), hex: out, Lt: 0, Ct: 0, ht: 0, L: 0, C: 0, h: 0 });
    if (i === blackIdx) return pin(BLACK);
    if (C0 < 0.03 && L0 > 0.95) return pin('#ffffff');
    if (C0 < 0.045) {
      const L = Math.min(0.86, Math.max(0.33, L0));
      return { grey: true, Lt: L, Ct: 0.008, ht: 255, L, C: 0.008, h: 255 };
    }
    const sat = Math.min(1, C0 / Math.max(0.01, maxChroma(L0, h0)));
    const pale = L0 > 0.88 && sat < 0.6;
    // 很浅的颜色再浅一点、淡一点,把“鲜”的位置让给主色
    const Lt = pale ? Math.min(0.97, L0 + 0.05) : Math.min(0.94, Math.max(0.42, L0));
    const h = hueAim(h0, Lt);
    // 很浅的颜色保持浅;其它的提鲜(原来越浓的提得越满)
    const want = pale ? Math.min(maxChroma(Lt, h0) * 0.9, C0 * 0.8) : maxChroma(Lt, h0) * Math.min(0.97, sat * 1.35 + 0.18);
    const Ct = Math.min(want, maxChroma(Lt, h) * 0.97);
    return { Lt, Ct, ht: h0, L: Lt, C: Ct, h };
  });
  const lab = (it: Swatch): Lab => it.fixed ?? lch(it.L, it.C, it.h);
  const bed = toLab(BED_COLOR);
  // 代价 = 和别的颜色挤得多近(重罚)+ 离“理想的糖果色”多远
  const cost = (i: number, L: number, C: number, h: number): number => {
    const it = items[i]!;
    const v = lch(L, C, h);
    let crowd = 0;
    items.forEach((o, j) => {
      if (!o || j === i) return;
      const d = labDist(v, lab(o));
      if (d < T) crowd += (T - d) ** 2;
    });
    const db = labDist(v, bed);
    if (db < T * 0.75) crowd += (T * 0.75 - db) ** 2;
    const dh = hueGap(h, hueAim(it.ht, L)) / 180;
    const yellow = !it.grey && it.ht > 72 && it.ht < 115;
    const darkYellow = yellow && L < it.Lt ? 12 : 1.2;
    return crowd * 400 + (L - it.Lt) ** 2 * darkYellow + (C - it.Ct) ** 2 * (yellow && C < it.Ct ? 8 : 1.5) + dh * dh * (it.grey ? 0 : 3);
  };
  // 一点一点挪:每种颜色试着调亮/调暗、调浓/调淡、转色相,哪一步让代价最小就走哪一步;走不动了步子减半
  let step = 0.02;
  for (let round = 0; round < 600; round++) {
    let moved = false;
    items.forEach((it, i) => {
      if (!it || it.fixed) return;
      let bestCost = cost(i, it.L, it.C, it.h);
      let best: [number, number, number] | null = null;
      const moves: [number, number, number][] = it.grey ? [[step, 0, 0], [-step, 0, 0]] : [[step, 0, 0], [-step, 0, 0], [0, step, 0], [0, -step, 0], [0, 0, step * 120], [0, 0, -step * 120]];
      for (const [dl, dc, dh] of moves) {
        const L = Math.min(it.grey ? 0.86 : 0.95, Math.max(it.grey ? 0.33 : 0.38, it.L + dl));
        const h = (it.h + dh + 360) % 360;
        if (Math.abs(hueGap(h, hueAim(it.ht, L))) > 22) continue;
        if (it.ht < 110 && h > Math.min(100, it.ht + 8) && h < 200) continue;
        const top = maxChroma(L, h) * 0.98;
        const C = it.grey ? it.C : Math.min(top, Math.max(Math.min(it.Ct * 0.6, top), it.C + dc));
        const c = cost(i, L, C, h);
        if (c < bestCost - 1e-9) {
          bestCost = c;
          best = [L, C, h];
        }
      }
      if (best) {
        [it.L, it.C, it.h] = best;
        moved = true;
      }
    });
    if (!moved) {
      step /= 2;
      if (step < 0.0015) break;
    }
  }
  const out = items.map((it, i) => (it ? (it.hex ?? labToHex(lab(it))) : colors[i]));
  paletteCache.set(key, out);
  return out;
}

/** 这个颜色上面该用深色字还是浅色字 */
export function isLight(hex: string): boolean {
  return luma(hex) > 186;
}

export function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

/** 四个角各自决定圆不圆的矩形。mask:1 左上、2 右上、4 右下、8 左下 */
function rrMask(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, mask: number): void {
  const k = (bit: number): number => (mask & bit ? r : 0);
  ctx.beginPath();
  ctx.moveTo(x + k(1), y);
  ctx.arcTo(x + w, y, x + w, y + h, k(2));
  ctx.arcTo(x + w, y + h, x, y + h, k(4));
  ctx.arcTo(x, y + h, x, y, k(8));
  ctx.arcTo(x, y, x + w, y, k(1));
  ctx.closePath();
}

export function fillRR(ctx: Ctx, r: Rect, radius: number, color: string | CanvasGradient): void {
  rr(ctx, r.x, r.y, r.w, r.h, radius);
  ctx.fillStyle = color;
  ctx.fill();
}

function strokeRR(ctx: Ctx, r: Rect, radius: number, color: string | CanvasGradient, width: number): void {
  rr(ctx, r.x, r.y, r.w, r.h, radius);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function vgrad(ctx: Ctx, y0: number, y1: number, stops: [number, string][]): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [at, c] of stops) g.addColorStop(at, c);
  return g;
}

function circle(ctx: Ctx, x: number, y: number, r: number, color: string | CanvasGradient): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

export type TextOpt = { size: number; color?: string; align?: CanvasTextAlign; weight?: number; stroke?: string; strokeW?: number; maxW?: number; font?: string; drop?: number };

/**
 * 画一行字,(x, y) 是这行字的中心。
 * 上下按“字实际占的墨迹”居中(不是按行框),所以放进按钮、盒子里不会偏上偏下。
 */
export function text(ctx: Ctx, s: string, x: number, y: number, o: TextOpt): void {
  let size = o.size;
  const family = o.font ?? THEME.font;
  ctx.textAlign = o.align ?? 'center';
  setFont(ctx, size, o.weight ?? 700, family);
  // 字比框宽就缩小字号,不让字溢出去
  if (o.maxW) {
    const w = ctx.measureText(s).width;
    if (w > o.maxW) {
      size = Math.max(8, (size * o.maxW) / w);
      setFont(ctx, size, o.weight ?? 700, family);
    }
  }
  ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText(s);
  if (m.actualBoundingBoxAscent !== undefined && m.actualBoundingBoxDescent !== undefined && m.actualBoundingBoxAscent + m.actualBoundingBoxDescent > 0) {
    y += (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  } else {
    ctx.textBaseline = 'middle';
  }
  if (o.stroke) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = o.strokeW ?? Math.max(2, size * 0.22);
    ctx.strokeStyle = o.stroke;
    // drop:描边往下错开一点再描一次,字就像贴纸一样有厚度
    if (o.drop) {
      ctx.fillStyle = o.stroke;
      ctx.strokeText(s, x, y + o.drop);
      ctx.fillText(s, x, y + o.drop);
    }
    ctx.strokeText(s, x, y);
  }
  ctx.fillStyle = o.color ?? THEME.ink;
  ctx.fillText(s, x, y);
}

/** 白字 + 深色粗描边 + 下沿厚度:盒子上的数字、按钮上的大字都用它 */
export function stickerText(ctx: Ctx, s: string, x: number, y: number, size: number, opt: { maxW?: number; color?: string; outline?: string; font?: string } = {}): void {
  text(ctx, s, x, y - size * 0.04, {
    size,
    color: opt.color ?? THEME.white,
    stroke: opt.outline ?? THEME.outline,
    strokeW: Math.max(2.5, size * 0.24),
    drop: Math.max(1, size * 0.09),
    weight: 900,
    maxW: opt.maxW,
    font: opt.font ?? THEME.font,
  });
}

/** 多行文字(按 \n 分行),返回占用的高度 */
export function paragraph(ctx: Ctx, s: string, x: number, y: number, lineH: number, o: TextOpt): number {
  const lines = s.split('\n');
  lines.forEach((line, i) => text(ctx, line, x, y + i * lineH, o));
  return lines.length * lineH;
}

// ───────── 离屏小图(糖块、蚂蚁、画板先画进小画布,每帧直接贴,手机上也跑得动) ─────────

let makeCanvas: ((w: number, h: number) => Canvasish) | null = null;
let PR = 1;
/** 约 48MB 封顶(见 spriteCache.ts) */
const sprites = new SpriteCache(12_000_000);

/** 平台把“新建一张离屏画布”的办法和设备像素比交进来(app.ts 调用) */
export function setupDraw(factory: (w: number, h: number) => Canvasish, dpr: number): void {
  makeCanvas = factory;
  if (dpr !== PR) sprites.clear();
  PR = dpr;
}

function sprite(key: string, w: number, h: number, paint: (c: Ctx) => void): Canvasish | null {
  let s = sprites.get(key);
  if (s) return s;
  if (!makeCanvas) return null;
  s = makeCanvas(Math.max(1, Math.ceil(w * PR)), Math.max(1, Math.ceil(h * PR)));
  const c = s.getContext('2d');
  if (!c) return null;
  c.setTransform(PR, 0, 0, PR, 0, 0);
  paint(c);
  sprites.set(key, s);
  return s;
}

function blit(ctx: Ctx, s: Canvasish, x: number, y: number, w: number, h: number): void {
  ctx.drawImage(s as unknown as CanvasImageSource, x, y, w, h);
}

/**
 * 不常变的大件(画板、托盘台、道具台、面板):画一次存成小图,以后直接贴。
 * pad 是四周多留的地方(装软影子);paint 里按 (pad, pad) 为左上角来画。
 */
function cached(ctx: Ctx, key: string, r: Rect, pad: number, paint: (c: Ctx, r: Rect) => void): void {
  const W = r.w + pad * 2;
  const H = r.h + pad * 2;
  const local = { x: pad, y: pad, w: r.w, h: r.h };
  const s = sprite(`${key}|${r.w}x${r.h}`, W, H, (c) => paint(c, local));
  if (s) blit(ctx, s, r.x - pad, r.y - pad, W, H);
  else {
    ctx.save();
    ctx.translate(r.x - pad, r.y - pad);
    paint(ctx, local);
    ctx.restore();
  }
}

/** 给接下来画的东西加一片模糊的软影子(只在画小图时用,贵)。用完要 ctx.restore() */
function softShadow(c: Ctx, color: string, blur: number, dy: number): void {
  c.save();
  c.shadowColor = color;
  c.shadowBlur = blur * PR;
  c.shadowOffsetX = 0;
  c.shadowOffsetY = dy * PR;
}

// ───────── 场景 ─────────

/** 浅木面上的字色(深棕) */
export const INK_WOOD = '#5a3410';

/** 部件底下的落影:同形状往下错开几层、一层比一层淡(不用模糊,便宜) */
function kitShadow(ctx: Ctx, r: Rect, R: number): void {
  for (const [dy, grow, a] of [[6, 0, 0.16], [10, 3, 0.09], [15, 6, 0.05]] as const) {
    fillRR(ctx, { x: r.x - grow, y: r.y + dy - grow, w: r.w + grow * 2, h: r.h + grow * 2 }, R + grow, `rgba(80,40,6,${a})`);
  }
}

/** 装饰小件(小花、方糖):左上角在 (x, y),宽 w,高按原图比例 */
export function drawDeco(ctx: Ctx, name: PartName, x: number, y: number, w: number): void {
  if (!hasKit()) return;
  const s = partSize(name);
  drawPart(ctx, name, x, y, w, (w * s.h) / s.w);
}

/** 托盘每列底下的小木牌(两端各一颗木钉) */
export function drawPill2(ctx: Ctx, r: Rect): void {
  if (hasKit()) drawPart(ctx, 'label_pill', r.x, r.y, r.w, r.h);
}

/** 道具数量角标的小木牌 */
export function drawTag(ctx: Ctx, r: Rect): void {
  if (hasKit()) drawPart(ctx, 'tag_badge', r.x, r.y, r.w, r.h);
}

/** 天空:上深下浅的蓝,正中一团柔光,两边飘几朵云 */
export function drawBackground(ctx: Ctx, w: number, h: number): void {
  if (drawSceneBg(ctx, w, h)) return;
  cached(ctx, 'sky', { x: 0, y: 0, w, h }, 0, (c) => {
    c.fillStyle = vgrad(c, 0, h, [
      [0, THEME.skyTop],
      [0.45, THEME.skyMid],
      [1, THEME.skyBottom],
    ]);
    c.fillRect(0, 0, w, h);
    const glow = c.createRadialGradient(w / 2, h * 0.3, 10, w / 2, h * 0.3, h * 0.55);
    glow.addColorStop(0, 'rgba(255,255,255,0.4)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);
    cloud(c, -24, h * 0.085, 1.15);
    cloud(c, w - 40, h * 0.2, 0.9);
    cloud(c, -40, h * 0.46, 0.85);
    cloud(c, w - 26, h * 0.56, 1);
  });
}

function cloud(ctx: Ctx, x: number, y: number, k: number): void {
  ctx.fillStyle = THEME.cloud;
  ctx.beginPath();
  for (const [dx, dy, r] of [[0, 0, 26], [30, -12, 32], [64, 0, 24], [32, 10, 26]]) {
    ctx.moveTo(x + dx * k + r * k, y + dy * k);
    ctx.arc(x + dx * k, y + dy * k, r * k, 0, Math.PI * 2);
  }
  ctx.fill();
}

/** 画板:厚厚的奶油色托盘(下沿一道焦糖色的厚度 + 软影子),里面是凹下去的画布 */
export function drawFrame(ctx: Ctx, r: Rect, border: number): void {
  if (hasKit()) {
    kitShadow(ctx, r, 22);
    drawPart(ctx, 'panel_blue', r.x - 4, r.y - 4, r.w + 8, r.h + 10);
    return;
  }
  cached(ctx, `frame|${border}`, r, 26, (c, f) => {
    const R = 26;
    const thick = 8;
    softShadow(c, 'rgba(14,62,128,0.4)', 16, 12);
    fillRR(c, { x: f.x, y: f.y + thick, w: f.w, h: f.h }, R, THEME.rimDark);
    c.restore();
    fillRR(c, { x: f.x, y: f.y + thick, w: f.w, h: f.h }, R, vgrad(c, f.y + f.h - 10, f.y + f.h + thick, [[0, '#e3b06a'], [1, '#c98d42']]));
    fillRR(c, f, R, vgrad(c, f.y, f.y + f.h, [[0, '#ffffff'], [1, THEME.rim]]));
    strokeRR(c, { x: f.x + 1, y: f.y + 1, w: f.w - 2, h: f.h - 2 }, R - 1, 'rgba(255,255,255,0.9)', 2);
    const inner = { x: f.x + border, y: f.y + border, w: f.w - border * 2, h: f.h - border * 2 };
    // 画布凹下去:上沿一道暗边,下沿一道亮边
    fillRR(c, { x: inner.x - 1.5, y: inner.y - 1.5, w: inner.w + 3, h: inner.h + 3 }, 17, vgrad(c, inner.y, inner.y + inner.h, [[0, '#cdb48a'], [1, '#f6e6c8']]));
    fillRR(c, inner, 16, THEME.bed);
    c.save();
    rr(c, inner.x, inner.y, inner.w, inner.h, 16);
    c.clip();
    c.fillStyle = vgrad(c, inner.y, inner.y + 14, [[0, 'rgba(120,84,40,0.22)'], [1, 'rgba(120,84,40,0)']]);
    c.fillRect(inner.x, inner.y, inner.w, 14);
    c.restore();
  });
}

/** 托盘区:白色台子,每列一条凹下去的跑道 */
export function drawShelf(ctx: Ctx, r: Rect, lanes: Rect[]): void {
  if (hasKit()) {
    kitShadow(ctx, r, 20);
    drawPart(ctx, 'panel_blue', r.x - 2, r.y - 4, r.w + 4, r.h + 10);
    return;
  }
  cached(ctx, `shelf|${lanes.length}|${lanes[0]?.w ?? 0}`, r, 16, (c, f) => {
    softShadow(c, 'rgba(14,62,128,0.22)', 10, 5);
    fillRR(c, f, 22, THEME.shelf);
    c.restore();
    strokeRR(c, { x: f.x + 1.25, y: f.y + 1.25, w: f.w - 2.5, h: f.h - 2.5 }, 21, THEME.shelfEdge, 2.5);
    for (const l of lanes) {
      const q = { x: l.x - r.x + f.x, y: l.y - r.y + f.y, w: l.w, h: l.h };
      fillRR(c, q, 15, THEME.lane);
      c.save();
      rr(c, q.x, q.y, q.w, q.h, 15);
      c.clip();
      c.fillStyle = vgrad(c, q.y, q.y + 10, [[0, 'rgba(16,80,160,0.22)'], [1, 'rgba(16,80,160,0)']]);
      c.fillRect(q.x, q.y, q.w, 10);
      c.restore();
    }
  });
}

/** 最底下的道具台:深蓝色,上沿一道亮边,面上有淡淡的斜纹 */
export function drawBand(ctx: Ctx, r: Rect): void {
  if (hasKit()) return; // 新风格里道具直接放在桌面上
  cached(ctx, 'band', r, 12, (c, f) => {
    softShadow(c, 'rgba(10,50,110,0.35)', 10, -3);
    fillRR(c, { x: f.x, y: f.y - 5, w: f.w, h: f.h + 5 }, 30, THEME.bandLight);
    c.restore();
    fillRR(c, f, 30, vgrad(c, f.y, f.y + f.h, [[0, THEME.band], [1, THEME.bandDark]]));
    c.save();
    rr(c, f.x, f.y, f.w, f.h, 30);
    c.clip();
    c.strokeStyle = 'rgba(255,255,255,0.06)';
    c.lineWidth = 14;
    for (let x = f.x - f.h; x < f.x + f.w; x += 36) {
      c.beginPath();
      c.moveTo(x, f.y + f.h);
      c.lineTo(x + f.h, f.y);
      c.stroke();
    }
    c.fillStyle = vgrad(c, f.y, f.y + 8, [[0, 'rgba(255,255,255,0.28)'], [1, 'rgba(255,255,255,0)']]);
    c.fillRect(f.x, f.y, f.w, 8);
    c.restore();
  });
}

/** 关卡号底下垫的深蓝色胶囊:下沿有厚度,上沿一道亮边 */
export function drawPill(ctx: Ctx, r: Rect): void {
  if (hasKit()) {
    drawPart(ctx, 'plaque_top', r.x - 6, r.y - 5, r.w + 12, r.h + 12);
    return;
  }
  cached(ctx, 'pill', r, 8, (c, f) => {
    softShadow(c, 'rgba(10,50,110,0.3)', 5, 3);
    fillRR(c, { x: f.x, y: f.y + 3, w: f.w, h: f.h }, f.h / 2, THEME.navy);
    c.restore();
    fillRR(c, f, f.h / 2, vgrad(c, f.y, f.y + f.h, [[0, '#3f8be0'], [1, THEME.pill]]));
    strokeRR(c, { x: f.x + 1, y: f.y + 1, w: f.w - 2, h: f.h - 2 }, f.h / 2 - 1, 'rgba(255,255,255,0.3)', 1.5);
  });
}

/** 进度条:深蓝色的槽 + 绿色糖条(上面一道高光) */
export function drawProgress(ctx: Ctx, r: Rect, f: number): void {
  if (hasKit()) {
    const h = r.h + 5;
    drawPart(ctx, 'progress_track', r.x - 2, r.y - 2.5, r.w + 4, h);
    const fw = Math.max(h, (r.w + 4) * Math.max(0, Math.min(1, f)));
    if (f > 0.002) drawPart(ctx, 'progress_fill', r.x - 2, r.y - 2.5, fw, h);
    return;
  }
  fillRR(ctx, { x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 4 }, r.h / 2 + 2, 'rgba(255,255,255,0.85)');
  fillRR(ctx, r, r.h / 2, THEME.navy);
  const w = Math.max(r.h - 2, (r.w - 2) * Math.max(0, Math.min(1, f)));
  const bar = { x: r.x + 1, y: r.y + 1, w, h: r.h - 2 };
  fillRR(ctx, bar, bar.h / 2, vgrad(ctx, bar.y, bar.y + bar.h, [[0, '#b6ff6b'], [1, '#34c341']]));
  fillRR(ctx, { x: bar.x + 3, y: bar.y + 1.5, w: Math.max(0, bar.w - 6), h: bar.h * 0.3 }, bar.h * 0.15, 'rgba(255,255,255,0.55)');
}

// ───────── 画上的糖块 ─────────

/** 糖块的厚度(像素) */
export function cubeDepth(s: number): number {
  return Math.max(2, Math.round(s * 0.4));
}

/** 糖块的厚度:只在下面没有格子的地方露出来(画的下沿、搬空的洞口上沿)。mask 见 rrMask */
function paintSide(c: Ctx, s: number, color: string, mask = 15): void {
  const d = cubeDepth(s);
  const r = s * 0.3;
  rrMask(c, 0, s * 0.4, s, s * 0.6 + d, r, mask & 12);
  // 黑色糖块的厚度反而要亮一点(一道冷灰的边),不然和顶面糊成一片、看不出厚度
  c.fillStyle = luma(color) < 40 ? '#3a3a44' : shade(color, luma(color) < 60 ? -0.5 : -0.3);
  c.fill();
  // 最底下再压一道更深的边,厚度才有分量
  c.save();
  c.clip();
  c.fillStyle = 'rgba(0,0,0,0.16)';
  c.fillRect(0, s + d * 0.55, s, d);
  c.restore();
}

/**
 * 糖块的顶面,左上角在 (0,0)。
 * 整格平涂、格子之间不留缝,只在四边压一圈很细的明暗线(上、左亮,下、右暗)——
 * 拼起来是一幅干净鲜亮的像素画,凑近看每一格又是一颗有棱角的糖。
 * mask:哪几个角是整幅画的外角(画成圆角),见 rrMask。
 */
function paintFace(c: Ctx, s: number, color: string, ice: boolean, mask = 15): void {
  const r = s * 0.3;
  const lm = luma(color);
  const dark = lm < 40;
  c.save();
  rrMask(c, 0, 0, s, s, r, mask);
  // 豆子之间的缝:同色压暗,整幅画的颜色还是连成一片
  c.fillStyle = dark ? '#000000' : shade(color, lm > 200 ? -0.22 : -0.34);
  c.fill();
  c.clip();
  // 一颗颗凸起的豆子:圆角方块,上亮下暗
  const g = Math.max(0.5, s * 0.07);
  const top = dark ? '#2e2e2e' : shade(color, lm > 200 ? 0.06 : 0.16);
  const bot = dark ? '#0a0a0a' : shade(color, lm > 200 ? -0.1 : -0.16);
  rr(c, g, g, s - g * 2, s - g * 2, s * 0.24);
  c.fillStyle = vgrad(c, g, s - g, [[0, top], [0.45, dark ? '#161616' : color], [1, bot]]);
  c.fill();
  // 左上一小块高光(格子太小就不画,免得发花)
  if (s >= 7) {
    rr(c, s * 0.2, s * 0.16, s * 0.34, Math.max(1, s * 0.13), s * 0.07);
    c.fillStyle = `rgba(255,255,255,${dark ? 0.32 : lm > 200 ? 0.7 : 0.5})`;
    c.fill();
  }
  if (ice) {
    // 冰壳:一层淡蓝 + 两道白色反光
    c.fillStyle = 'rgba(206,238,255,0.7)';
    c.fillRect(0, 0, s, s);
    c.strokeStyle = 'rgba(255,255,255,0.95)';
    c.lineWidth = Math.max(1, s * 0.1);
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(s * 0.22, s * 0.56);
    c.lineTo(s * 0.56, s * 0.22);
    c.moveTo(s * 0.5, s * 0.82);
    c.lineTo(s * 0.82, s * 0.5);
    c.stroke();
    c.strokeStyle = 'rgba(120,190,235,0.9)';
    c.lineWidth = Math.max(1, s * 0.08);
    c.strokeRect(0, 0, s, s);
  }
  c.restore();
}

/** 一整颗单独的糖块(四角都圆,带厚度和一点高光):弹出动画、碎屑、蚂蚁背着的、说明卡上用 */
export function drawCell(ctx: Ctx, x: number, y: number, s: number, color: string, ice: boolean, scale = 1): void {
  const k = s * scale;
  ctx.save();
  ctx.translate(x + (s - k) / 2, y + (s - k) / 2);
  paintSide(ctx, k, color);
  paintFace(ctx, k, color, ice);
  ctx.restore();
}

/** 棋盘:格子下标用 index(x, y) 算(棋盘四周还有一圈跑道和墙,不是 y*w+x) */
type BoardLike = { w: number; h: number; color: ArrayLike<number>; hp: ArrayLike<number>; index(x: number, y: number): number };

/**
 * 整幅画:画进一张离屏画布,画面没变就直接贴。
 * 从下往上三层:落在画板上的软影子 → 露在外面的厚度 → 一格一格的顶面(整幅画的外角是圆的)。
 */
export class BoardPainter {
  private layer: Canvasish | null = null;
  private key = '';

  draw(ctx: Ctx, ox: number, oy: number, cs: number, b: BoardLike, colors: string[], version: number): void {
    const m = cs; // 四周留一格的边,装影子和厚度
    const W = b.w * cs + m * 2;
    const H = b.h * cs + m * 2;
    const key = `${version}|${cs}|${PR}|${b.w}x${b.h}`;
    if (key !== this.key || !this.layer) {
      this.key = key;
      if (!this.layer || this.layer.width !== Math.ceil(W * PR) || this.layer.height !== Math.ceil(H * PR)) {
        this.layer = makeCanvas ? makeCanvas(Math.ceil(W * PR), Math.ceil(H * PR)) : null;
      }
      const c = this.layer?.getContext('2d');
      if (!c) return this.paint(ctx, ox, oy, cs, b, colors);
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, this.layer!.width, this.layer!.height);
      c.setTransform(PR, 0, 0, PR, 0, 0);
      this.paint(c, m, m, cs, b, colors);
    }
    blit(ctx, this.layer!, ox - m, oy - m, W, H);
  }

  private paint(c: Ctx, ox: number, oy: number, cs: number, b: BoardLike, colors: string[]): void {
    const d = cubeDepth(cs);
    const filled = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < b.w && y < b.h && !!b.color[b.index(x, y)];
    // 影子:同一个轮廓往下错开画三遍,一遍比一遍大、一遍比一遍淡,叠出一圈软边(不用模糊,画面一变就要重画,模糊太贵)
    const shadow = (dx: number, dy: number, grow: number, alpha: number): void => {
      c.save();
      c.globalAlpha = alpha;
      c.fillStyle = '#6b4a1e';
      c.beginPath();
      for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (filled(x, y)) c.rect(ox + x * cs + dx - grow, oy + y * cs + d + dy - grow, cs + grow * 2, cs + grow * 2);
      c.fill();
      c.restore();
    };
    shadow(cs * 0.1, cs * 0.12, 0, 0.16);
    shadow(cs * 0.14, cs * 0.22, cs * 0.1, 0.09);
    shadow(cs * 0.18, cs * 0.34, cs * 0.22, 0.05);
    const cell = (kind: 'side' | 'face', x: number, y: number): void => {
      const i = b.index(x, y);
      const color = colors[b.color[i]];
      const ice = kind === 'face' && b.hp[i] > 1;
      // 外角:两条相邻的边外面都没有格子
      const up = filled(x, y - 1);
      const dn = filled(x, y + 1);
      const lf = filled(x - 1, y);
      const rt = filled(x + 1, y);
      const mask = (!up && !lf ? 1 : 0) | (!up && !rt ? 2 : 0) | (!dn && !rt ? 4 : 0) | (!dn && !lf ? 8 : 0);
      const h = kind === 'side' ? cs + d : cs;
      const s = sprite(`${kind}|${color}|${cs}|${ice ? 1 : 0}|${kind === 'side' ? mask & 12 : mask}`, cs, h, (sc) => (kind === 'side' ? paintSide(sc, cs, color, mask) : paintFace(sc, cs, color, ice, mask)));
      if (s) blit(c, s, ox + x * cs, oy + y * cs, cs, h);
      else {
        c.save();
        c.translate(ox + x * cs, oy + y * cs);
        if (kind === 'side') paintSide(c, cs, color, mask);
        else paintFace(c, cs, color, ice, mask);
        c.restore();
      }
    };
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (filled(x, y) && !filled(x, y + 1)) cell('side', x, y);
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (filled(x, y)) cell('face', x, y);
  }
}

// ───────── 蚁穴、窝 ─────────

/** 蚁穴洞口:一圈土 + 黑洞 */
export function drawHole(ctx: Ctx, x: number, y: number, w: number): void {
  if (hasKit()) {
    // 木头小土丘:洞口底边(图高的 94%)对准门口
    const mw = w * 1.35;
    const { w: pw, h: ph } = partSize('nest_mound');
    const mh = (mw * ph) / pw;
    ctx.beginPath();
    ctx.ellipse(x, y + 7, mw * 0.5, mh * 0.16, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(90,50,10,0.22)';
    ctx.fill();
    drawPart(ctx, 'nest_mound', x - mw / 2, y + 7 - mh * 0.97, mw, mh);
    return;
  }
  ctx.beginPath();
  ctx.ellipse(x, y + 4, w * 0.52, w * 0.21, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(12,52,110,0.25)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, y, w * 0.5, w * 0.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = vgrad(ctx, y - w * 0.2, y + w * 0.2, [[0, '#e0a060'], [1, '#a8672e']]);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#7a4418';
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x, y + 1, w * 0.35, w * 0.12, 0, 0, Math.PI * 2);
  ctx.fillStyle = vgrad(ctx, y - w * 0.12, y + w * 0.13, [[0, '#120a08'], [1, '#4a2c16']]);
  ctx.fill();
}

/** 空窝:一个凹下去的小坑(白色的沿,里面上暗下亮) */
export function drawNest(ctx: Ctx, r: Rect, extra: boolean): void {
  if (hasKit()) {
    drawPart(ctx, 'well_orange', r.x, r.y, r.w, r.h + 2);
    return;
  }
  cached(ctx, `nest|${extra ? 1 : 0}`, r, 4, (c, f) => {
    const R = Math.min(16, f.h * 0.3);
    fillRR(c, { x: f.x, y: f.y + 2, w: f.w, h: f.h }, R, 'rgba(255,255,255,0.75)');
    fillRR(c, f, R, THEME.white);
    const q = { x: f.x + 2.5, y: f.y + 2.5, w: f.w - 5, h: f.h - 5 };
    fillRR(c, q, R - 2.5, extra ? vgrad(c, q.y, q.y + q.h, [[0, '#f0b93a'], [1, '#ffe08a']]) : vgrad(c, q.y, q.y + q.h, [[0, '#4d9fe6'], [1, '#8fcbf8']]));
    c.save();
    rr(c, q.x, q.y, q.w, q.h, R - 2.5);
    c.clip();
    c.fillStyle = vgrad(c, q.y, q.y + 9, [[0, 'rgba(8,50,120,0.3)'], [1, 'rgba(8,50,120,0)']]);
    c.fillRect(q.x, q.y, q.w, 9);
    c.restore();
  });
}

/** 锁着的窝:虚线框 + 一枚蓝色“▶ 解锁”贴纸(看一段视频解锁) */
export function drawLockedNest(ctx: Ctx, r: Rect, label: string, pressed: boolean): void {
  if (hasKit()) {
    const dy = pressed ? 2 : 0;
    drawPart(ctx, 'well_locked', r.x, r.y + dy, r.w, r.h);
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2 + dy;
    const size = Math.min(14, r.h * 0.32);
    setFont(ctx, size, 800);
    const tw = ctx.measureText(label).width;
    const icon = size + 8;
    const gap = 3;
    const left = cx - (icon + gap + tw) / 2;
    drawPart(ctx, 'icon_video', left, cy - icon / 2, icon, icon);
    text(ctx, label, left + icon + gap, cy, { size, color: INK_WOOD, align: 'left', weight: 800 });
    return;
  }
  const R = Math.min(15, r.h * 0.3);
  const dy = pressed ? 2 : 0;
  fillRR(ctx, { x: r.x, y: r.y + dy, w: r.w, h: r.h }, R, 'rgba(255,255,255,0.5)');
  rr(ctx, r.x + 1.5, r.y + 1.5 + dy, r.w - 3, r.h - 3, R - 1);
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = THEME.white;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.setLineDash([]);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2 + dy;
  const size = Math.min(15, r.h * 0.34);
  setFont(ctx, size, 800);
  const tw = ctx.measureText(label).width;
  const icon = size + 4;
  const gap = 4;
  const left = cx - (icon + gap + tw) / 2;
  circle(ctx, left + icon / 2, cy, icon / 2, THEME.adBlue);
  drawIcon(ctx, 'ad', left + icon / 2 + 1, cy, icon * 0.55, THEME.white);
  text(ctx, label, left + icon + gap, cy, { size, color: THEME.navy, align: 'left', weight: 800 });
}

// ───────── 糖盒 ─────────

export type CrateLook = {
  color: string;
  label: string;
  hidden?: boolean;
  /** 0–1:后排的盒子画得淡一点 */
  dim?: number;
  /** 最前排、现在能拿 */
  ready?: boolean;
  /** 在窝里但暂时搬不到 */
  waiting?: boolean;
  /** 连体盒里已经派完、在等另一半 */
  done?: boolean;
  /** 兼容旧参数,不再画探头的蚂蚁 */
  peek?: boolean;
  alpha?: number;
  highlight?: number;
};

const MYSTERY = '#9a7cf0';

/**
 * 木头颜色盒着色用的颜色。只有纯黑(画的轮廓色)稍微提一点,让木纹和高光看得见(不能提太多,不然和深灰盒子分不开,见第 18 关);
 * 其它深色(暗红、深棕、墨绿)一律用本色——以前亮度低于 60 的都画成深灰,暗红盒子和黑盒子一模一样(0.1.9 第 10 关)。
 */
export function crateTint(base: string): string {
  return luma(base) < 30 ? '#1b1b1b' : base;
}

/**
 * 一个糖盒(托盘里和窝里都用它):厚实的果冻方块。
 * 从下往上:软影子 → 深色的厚度 → 上亮下暗的顶面 → 上沿一圈亮边、顶上一片反光;外面一圈同色系的深色细描边。
 * 数字是白字粗黑边的贴纸字。
 */
export function drawCrate(ctx: Ctx, r: Rect, look: CrateLook, t: number): void {
  const base = look.hidden ? MYSTERY : look.color;
  const dim = look.dim ?? 0;
  const dark = luma(base) < 60;
  const pale = luma(base) > 215;
  ctx.save();
  ctx.globalAlpha = (look.alpha ?? 1) * (1 - dim * 0.5);
  const thick = Math.max(4, Math.round(r.h * 0.17));
  const R = Math.min(r.w, r.h) * 0.28;
  const faceH = r.h - thick;
  const edge = shade(base, dark ? -0.6 : -0.55);
  if (hasKit()) {
    // 上漆的木头盒子:灰木头按颜色着色(木纹和明暗保留)
    fillRR(ctx, { x: r.x + 2, y: r.y + thick + 3, w: r.w - 4, h: faceH }, R, 'rgba(70,36,8,0.24)');
    drawTinted(ctx, 'box_neutral', crateTint(base), r.x - 2, r.y - 2, r.w + 4, r.h + 5);
  } else {
  // 影子
  fillRR(ctx, { x: r.x + 1, y: r.y + thick + 4, w: r.w - 2, h: faceH }, R, 'rgba(12,44,96,0.22)');
  // 外描边(顶面 + 厚度的整个轮廓)
  fillRR(ctx, { x: r.x - 1.5, y: r.y - 1.5, w: r.w + 3, h: r.h + 3 }, R + 1.5, edge);
  // 厚度
  fillRR(ctx, { x: r.x, y: r.y + thick, w: r.w, h: faceH }, R, shade(base, dark ? -0.45 : -0.32));
  // 顶面
  const lift = dark ? 0.26 : pale ? 0 : 0.2;
  fillRR(ctx, { x: r.x, y: r.y, w: r.w, h: faceH }, R, vgrad(ctx, r.y, r.y + faceH, [[0, shade(base, lift)], [0.55, base], [1, shade(base, pale ? -0.1 : -0.06)]]));
  // 上沿一圈亮边(往下渐渐消失)+ 顶上一片反光
  rr(ctx, r.x + 2, r.y + 2, r.w - 4, faceH - 4, R - 2);
  ctx.strokeStyle = vgrad(ctx, r.y, r.y + faceH * 0.75, [[0, `rgba(255,255,255,${dark ? 0.45 : 0.7})`], [1, 'rgba(255,255,255,0)']]);
  ctx.lineWidth = 2;
  ctx.stroke();
  fillRR(ctx, { x: r.x + r.w * 0.12, y: r.y + faceH * 0.1, w: r.w * 0.76, h: faceH * 0.2 }, faceH * 0.1, `rgba(255,255,255,${dark ? 0.16 : 0.26})`);
  }
  const cx = r.x + r.w / 2;
  const cy = r.y + faceH * 0.52;
  const size = Math.min(faceH * 0.66, r.w * 0.46);
  if (look.done) {
    // 对勾用线画,不依赖字体里有没有“✓”
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [color, width, dy] of [[THEME.outline, size * 0.42, size * 0.07], [THEME.outline, size * 0.42, 0], [THEME.white, size * 0.2, 0]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(cx - size * 0.38, cy + dy);
      ctx.lineTo(cx - size * 0.1, cy + size * 0.28 + dy);
      ctx.lineTo(cx + size * 0.4, cy - size * 0.3 + dy);
      ctx.stroke();
    }
  } else if (dim > 0.15) {
    // 后排:数字不描边,用深一号的同色,不抢前排的眼
    text(ctx, look.hidden ? '?' : look.label, cx, cy, { size: size * 0.92, color: dark ? shade(base, 0.45) : shade(base, -0.5), weight: 900, maxW: r.w - 8, font: THEME.numFont });
  } else {
    stickerText(ctx, look.hidden ? '?' : look.label, cx, cy, size, { maxW: r.w - 12, font: THEME.numFont });
  }
  if (look.waiting) {
    // 等着的盒子冒“…”,让玩家一眼看出是哪几个在占窝
    const bx = r.x + r.w - 9;
    const by = r.y - 5 + Math.sin(t * 3) * 1.5;
    fillRR(ctx, { x: bx - 14, y: by - 8, w: 28, h: 17 }, 8.5, THEME.outline);
    fillRR(ctx, { x: bx - 12.5, y: by - 6.5, w: 25, h: 14 }, 7, THEME.white);
    for (let i = -1; i <= 1; i++) circle(ctx, bx + i * 6, by + 0.5, 2, THEME.inkSoft);
  }
  if (look.highlight) {
    rr(ctx, r.x - 5, r.y - 5, r.w + 10, r.h + 10, R + 5);
    ctx.strokeStyle = `rgba(255,222,60,${look.highlight})`;
    ctx.lineWidth = 4.5;
    ctx.stroke();
  }
  ctx.restore();
}

/** 连体盒之间的绳子:深色描边 + 红白相间的糖果绳 */
export function drawChain(ctx: Ctx, a: Rect, b: Rect, alpha: number): void {
  const x0 = a.x + a.w - 4;
  const x1 = b.x + 4;
  const y0 = a.y + a.h * 0.45;
  const y1 = b.y + b.h * 0.45;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  ctx.strokeStyle = THEME.outline;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.strokeStyle = THEME.white;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#ff4f66';
  ctx.setLineDash([4, 4]);
  ctx.stroke();
  ctx.restore();
}

// ───────── 蚂蚁 ─────────

/** 一段身体:径向渐变(左上亮、边上暗)+ 深一号的描边 */
function blob(c: Ctx, x: number, y: number, rx: number, ry: number, color: string, edgeW: number): void {
  const g = c.createRadialGradient(x - rx * 0.3, y - ry * 0.35, Math.max(0.1, Math.min(rx, ry) * 0.1), x, y, Math.max(rx, ry) * 1.05);
  g.addColorStop(0, shade(color, 0.55));
  g.addColorStop(0.45, color);
  g.addColorStop(1, shade(color, -0.32));
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = g;
  c.fill();
  c.lineWidth = edgeW;
  c.strokeStyle = shade(color, -0.62);
  c.stroke();
}

// 侧面的小蚂蚁(照风格锚图 art/style/anchor*.png):大圆脑袋、大眼睛、红脸蛋、两根带小球的触角、圆肚子、六条细腿,
// 回程把糖块背在背上。只朝左或朝右(往上下走时按左右分量选),不跟着路转,所以永远是正的。
const ANT_AX = 1.55; // 胸口在小图里的位置(以 R 为单位)
const ANT_AY = 1.4;
const ANT_W = 3.0;
const ANT_H = 2.35;

/** 画一只朝右的侧面蚂蚁,胸口在 (0,0)。phase:走路相位(0..2π) */
function paintAnt(c: Ctx, R: number, base: string, phase: number): void {
  // 深色的蚂蚁提亮一点,不然在深色糖块上只剩一团黑
  const dark = luma(base) < 70;
  const color = dark ? shade(base, 0.28) : base;
  const edgeC = dark ? '#000000' : shade(color, -0.6);
  const edge = Math.max(1, R * 0.12);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  // 腿:远处三条(淡)在身子后面,近处三条在前面;三角步态两组交替
  const leg = (ax: number, group: number, near: boolean): void => {
    const sw = Math.sin(phase + group * Math.PI);
    const lift = Math.max(0, -Math.cos(phase + group * Math.PI)) * 0.14;
    c.strokeStyle = near ? edgeC : shade(edgeC, 0.25);
    c.lineWidth = Math.max(1.1, R * 0.15);
    c.beginPath();
    c.moveTo(ax * R, 0.22 * R);
    c.lineTo((ax + 0.12 + sw * 0.12) * R, (0.52 - lift) * R);
    c.lineTo((ax + 0.02 + sw * 0.26) * R, (0.84 - lift) * R);
    c.stroke();
  };
  [-0.32, -0.08, 0.16].forEach((ax, i) => leg(ax + 0.06, (i + 1) % 2, false));
  // 肚子、胸、头
  blob(c, -0.78 * R, 0.02 * R, 0.62 * R, 0.54 * R, color, edge);
  blob(c, -0.06 * R, 0.1 * R, 0.3 * R, 0.27 * R, color, edge);
  [-0.32, -0.08, 0.16].forEach((ax, i) => leg(ax, i % 2, true));
  // 触角(先画,头压在根上)
  c.strokeStyle = edgeC;
  c.lineWidth = Math.max(1, R * 0.11);
  for (const [bx, tx, k] of [[0.42, 0.5, 0], [0.7, 0.98, 1]] as const) {
    const wig = Math.sin(phase * 0.5 + k * 1.7) * 0.06;
    c.beginPath();
    c.moveTo(bx * R, -0.55 * R);
    c.quadraticCurveTo((bx + 0.02) * R, -1.0 * R, (tx + wig) * R, -1.16 * R);
    c.stroke();
    circle(c, (tx + wig) * R, -1.16 * R, R * 0.13, edgeC);
    circle(c, (tx + wig - 0.03) * R, -1.19 * R, R * 0.07, shade(color, 0.3));
  }
  blob(c, 0.62 * R, -0.2 * R, 0.58 * R, 0.56 * R, color, edge);
  // 肚子和头上的反光
  c.fillStyle = 'rgba(255,255,255,0.5)';
  c.beginPath();
  c.ellipse(-0.98 * R, -0.24 * R, 0.2 * R, 0.1 * R, -0.5, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.ellipse(0.42 * R, -0.5 * R, 0.17 * R, 0.09 * R, -0.6, 0, Math.PI * 2);
  c.fill();
  // 大眼睛:白眼珠 + 黑眼仁 + 一点反光;下面一抹红脸蛋、一道小笑嘴
  c.beginPath();
  c.ellipse(0.86 * R, -0.3 * R, 0.25 * R, 0.29 * R, 0, 0, Math.PI * 2);
  c.fillStyle = THEME.white;
  c.fill();
  c.lineWidth = Math.max(0.8, R * 0.07);
  c.strokeStyle = edgeC;
  c.stroke();
  circle(c, 0.94 * R, -0.27 * R, 0.14 * R, '#1a1016');
  circle(c, 0.9 * R, -0.33 * R, 0.05 * R, THEME.white);
  c.beginPath();
  c.ellipse(0.78 * R, 0.08 * R, 0.13 * R, 0.08 * R, 0, 0, Math.PI * 2);
  c.fillStyle = 'rgba(255,110,140,0.55)';
  c.fill();
  c.beginPath();
  c.arc(1.0 * R, 0.02 * R, 0.1 * R, 0.2, Math.PI - 0.6);
  c.lineWidth = Math.max(0.8, R * 0.07);
  c.strokeStyle = edgeC;
  c.stroke();
}

/**
 * 一只蚂蚁(侧面)。(x, y) 是胸口,r 是身体大小,dir 是走的方向(弧度,只用来定朝左还是朝右),walk 是走路相位。
 * color 是它的身体颜色(= 它要搬的颜色);carry:回程背着的东西(0 空手,1 一块糖,2 冰碴)。
 */
export function drawCritter(ctx: Ctx, x: number, y: number, r: number, color: string, dir: number, walk: number, carry: 0 | 1 | 2, scale = 1): void {
  const R = r * scale;
  const face = Math.cos(dir) >= -0.05 ? 1 : -1;
  // 走路时身子上下颠一点
  const bob = Math.abs(Math.sin(walk)) * R * 0.06;
  // 软影子
  ctx.beginPath();
  ctx.ellipse(x - face * R * 0.2, y + R * 0.86, R * 1.25, R * 0.28, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(70,36,8,0.2)';
  ctx.fill();
  const frame = (((Math.floor((walk / (Math.PI * 2)) * 8) % 8) + 8) % 8) as number;
  const rq = Math.round(r * 2) / 2;
  const W = ANT_W * rq;
  const H = ANT_H * rq;
  const s = sprite(`ant2|${color}|${rq}|${frame}`, W, H, (c) => {
    c.translate(ANT_AX * rq, ANT_AY * rq);
    paintAnt(c, rq, color, (frame / 8) * Math.PI * 2);
  });
  ctx.save();
  ctx.translate(x, y - bob);
  ctx.scale(face * scale * (r / rq), scale * (r / rq));
  if (s) blit(ctx, s, -ANT_AX * rq, -ANT_AY * rq, W, H);
  else paintAnt(ctx, rq, color, walk);
  ctx.restore();
  // 背着的糖块:压在肚子上方(不跟着翻,光照方向不变)
  if (carry) {
    const k = R * 1.0;
    const cx = x - face * R * 0.62;
    const cy = y - bob - R * 0.72;
    if (carry === 1) drawCell(ctx, cx - k / 2, cy - k / 2, k, color, false);
    else {
      ctx.beginPath();
      ctx.moveTo(cx, cy - k * 0.55);
      ctx.lineTo(cx + k * 0.45, cy);
      ctx.lineTo(cx, cy + k * 0.5);
      ctx.lineTo(cx - k * 0.45, cy);
      ctx.closePath();
      ctx.fillStyle = 'rgba(220,244,255,0.95)';
      ctx.fill();
      ctx.strokeStyle = '#8cc8ea';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}

// ───────── 卡片、缩略图 ─────────

/**
 * 一幅像素画的缩略图,居中放进 r。silhouette = 还没收集到,只画一个剪影。
 * 格子够大时也画出糖块的厚度(下沿一道深色)。
 */
export function drawArt(ctx: Ctx, r: Rect, art: string[], palette: Record<string, string>, silhouette = false): void {
  const h = art.length;
  const w = art[0]?.length ?? 0;
  if (!w || !h) return;
  const cs = Math.min(r.w / w, r.h / (h + 0.4));
  const ox = r.x + (r.w - cs * w) / 2;
  const oy = r.y + (r.h - cs * (h + 0.4)) / 2;
  const d = cs >= 3 ? cs * 0.4 : 0;
  const keys = Object.keys(palette);
  const shown = displayPalette(keys.map((k) => palette[k]));
  // 多画半个像素,格子之间不露缝
  const k = cs + 0.5;
  for (let pass = d ? 0 : 1; pass < 2; pass++) {
    for (let y = 0; y < h; y++) {
      const row = art[y];
      for (let x = 0; x < w; x++) {
        const ch = row[x];
        if (ch === '.') continue;
        const color = silhouette ? '#c9d6e4' : shown[keys.indexOf(ch)];
        if (pass === 0) {
          if (art[y + 1]?.[x] && art[y + 1][x] !== '.') continue;
          ctx.fillStyle = silhouette ? '#a9b9cb' : shade(color, -0.36);
          ctx.fillRect(ox + x * cs, oy + y * cs + d, k, k);
        } else {
          ctx.fillStyle = color;
          ctx.fillRect(ox + x * cs, oy + y * cs, k, k);
        }
      }
    }
  }
}

/** 收藏卡:白卡片 + 软影子 + 细边;glow = 背后一圈金光 */
export function drawCard(ctx: Ctx, r: Rect, glow = false): void {
  if (glow) {
    const g = ctx.createRadialGradient(r.x + r.w / 2, r.y + r.h / 2, r.w * 0.2, r.x + r.w / 2, r.y + r.h / 2, r.w * 0.85);
    g.addColorStop(0, 'rgba(255,214,90,0.9)');
    g.addColorStop(1, 'rgba(255,214,90,0)');
    ctx.fillStyle = g;
    ctx.fillRect(r.x - r.w * 0.35, r.y - r.h * 0.35, r.w * 1.7, r.h * 1.7);
  }
  fillRR(ctx, { x: r.x, y: r.y + 6, w: r.w, h: r.h }, 18, 'rgba(12,52,110,0.2)');
  fillRR(ctx, { x: r.x - 1.5, y: r.y - 1.5, w: r.w + 3, h: r.h + 6 }, 19, '#b9cfe4');
  fillRR(ctx, r, 18, vgrad(ctx, r.y, r.y + r.h, [[0, '#ffffff'], [1, '#f1f8ff']]));
}

// ───────── 按钮、面板、图标 ─────────

/** primary 绿色主按钮 / ghost 奶油色次按钮 / danger 红 / gold 金黄 / tile 道具按钮 / back 左上角 */
export type ButtonKind = 'primary' | 'ghost' | 'wood' | 'danger' | 'tile' | 'back' | 'gold';

const BUTTON: Record<ButtonKind, [string, string]> = {
  primary: [THEME.go, THEME.goDark],
  ghost: [THEME.cream, THEME.creamDark],
  wood: [THEME.cream, THEME.creamDark],
  danger: [THEME.danger, THEME.dangerDark],
  tile: [THEME.cream, THEME.creamDark],
  back: [THEME.pink, THEME.pinkDark],
  gold: [THEME.button, THEME.buttonDark],
};

/** 按钮上的字该是什么样:彩色按钮白字描边,奶油色按钮深色字 */
/** 新风格里哪种按钮用哪块部件图(没有的退回代码画) */
const KIT_BUTTON: Partial<Record<ButtonKind, 'btn_primary' | 'btn_secondary'>> = { primary: 'btn_primary', gold: 'btn_primary', ghost: 'btn_secondary', wood: 'btn_secondary', tile: 'btn_secondary' };

export function buttonInk(kind: ButtonKind): { color: string; outline?: string } {
  const kb = hasKit() ? KIT_BUTTON[kind] : undefined;
  if (kb === 'btn_primary') return { color: THEME.white, outline: '#0d3e7a' };
  if (kb === 'btn_secondary') return { color: INK_WOOD };
  if (kind === 'ghost' || kind === 'wood' || kind === 'tile') return { color: '#7a4a22' };
  return { color: THEME.white, outline: shade(BUTTON[kind][1], -0.4) };
}

/** 按钮底下厚度的高度(按下去时整块往下沉这么多再减 1) */
export const BUTTON_LIP = 6;

/** 糖果按钮:深色细描边,下沿一道厚度,上半截一道亮光,按下去时整块往下沉 */
export function drawButton(ctx: Ctx, r: Rect, kind: ButtonKind, pressed: boolean, disabled = false): void {
  const kb = hasKit() ? KIT_BUTTON[kind] : undefined;
  if (kb) {
    // 部件图的正面在上面约 3/4,厚边在下面;和代码画的按钮一样,按下去整块往下沉
    const d = pressed ? BUTTON_LIP - 2 : 0;
    const part = disabled ? (`${kb}_disabled` as const) : kb;
    drawPart(ctx, part, r.x - 2, r.y - 3 + d, r.w + 4, r.h + 6 - d);
    return;
  }
  const [face, lip] = BUTTON[kind];
  const rad = kind === 'back' ? Math.min(16, r.h * 0.34) : Math.min(18, r.h / 2);
  const lipH = BUTTON_LIP;
  const d = pressed ? lipH - 2 : 0;
  ctx.save();
  if (disabled) ctx.globalAlpha = 0.5;
  fillRR(ctx, { x: r.x + 1, y: r.y + 5, w: r.w - 2, h: r.h }, rad, THEME.shadow);
  fillRR(ctx, { x: r.x - 1.5, y: r.y - 1.5 + d, w: r.w + 3, h: r.h + 3 - d }, rad + 1.5, shade(lip, -0.42));
  fillRR(ctx, { x: r.x, y: r.y + lipH, w: r.w, h: r.h - lipH }, rad, lip);
  const top = { x: r.x, y: r.y + d, w: r.w, h: r.h - lipH };
  fillRR(ctx, top, rad, vgrad(ctx, top.y, top.y + top.h, [[0, shade(face, 0.22)], [0.6, face], [1, shade(face, -0.06)]]));
  rr(ctx, top.x + 2, top.y + 2, top.w - 4, top.h - 4, rad - 2);
  ctx.strokeStyle = vgrad(ctx, top.y, top.y + top.h * 0.8, [[0, 'rgba(255,255,255,0.75)'], [1, 'rgba(255,255,255,0)']]);
  ctx.lineWidth = 2;
  ctx.stroke();
  fillRR(ctx, { x: top.x + 7, y: top.y + 4, w: top.w - 14, h: Math.max(4, top.h * 0.26) }, rad * 0.6, 'rgba(255,255,255,0.28)');
  ctx.restore();
}

/** 圆形糖果按钮(道具、加速):深色细描边 + 厚度 + 一圈白色内边。返回按下时往下沉的距离 */
export function drawRoundButton(ctx: Ctx, cx: number, cy: number, R: number, face: string, lip: string, pressed: boolean, disabled = false): number {
  if (hasKit()) {
    // 蓝漆圈的木头圆按钮:图里正面圆心在 44% 高处,圆按钮整体宽约 2.3R
    const d = pressed ? 3 : 0;
    const w = R * 2.3;
    const { w: pw, h: ph } = partSize('btn_round');
    const h = (w * ph) / pw;
    ctx.save();
    if (disabled) ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.ellipse(cx, cy + h * 0.5, w * 0.42, w * 0.12, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(80,40,6,0.25)';
    ctx.fill();
    drawPart(ctx, pressed ? 'btn_round_pressed' : 'btn_round', cx - w / 2, cy - h * 0.47 + d, w, h);
    ctx.restore();
    return d;
  }
  const lipH = Math.max(4, R * 0.16);
  const d = pressed ? lipH - 1.5 : 0;
  ctx.save();
  if (disabled) ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.ellipse(cx, cy + lipH + R * 0.72, R * 0.95, R * 0.42, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(6,30,80,0.3)';
  ctx.fill();
  // 描边:顶面和厚度连成的一整块
  ctx.beginPath();
  ctx.arc(cx, cy + d, R + 2, Math.PI, 0);
  ctx.arc(cx, cy + lipH, R + 2, 0, Math.PI);
  ctx.closePath();
  ctx.fillStyle = shade(lip, -0.45);
  ctx.fill();
  circle(ctx, cx, cy + lipH, R, lip);
  const g = ctx.createRadialGradient(cx - R * 0.3, cy + d - R * 0.45, R * 0.1, cx, cy + d, R * 1.05);
  g.addColorStop(0, shade(face, 0.6));
  g.addColorStop(0.65, face);
  g.addColorStop(1, shade(face, -0.12));
  circle(ctx, cx, cy + d, R, g);
  ctx.beginPath();
  ctx.arc(cx, cy + d, R - 2.5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
  return d;
}

/** 弹窗面板:奶白色的板子,外面一圈厚厚的蓝边(深色描边 + 下沿厚度),底下一大片软影子 */
export function drawPanel(ctx: Ctx, r: Rect): void {
  if (hasKit()) {
    kitShadow(ctx, r, 30);
    drawPart(ctx, 'panel_blue', r.x - 4, r.y - 4, r.w + 8, r.h + 12);
    return;
  }
  cached(ctx, 'panel', r, 30, (c, f) => {
    const R = 30;
    const rim = 7;
    softShadow(c, 'rgba(4,20,56,0.5)', 22, 12);
    fillRR(c, { x: f.x - 2, y: f.y - 2, w: f.w + 4, h: f.h + 12 }, R + 2, THEME.navy);
    c.restore();
    fillRR(c, { x: f.x, y: f.y + 8, w: f.w, h: f.h }, R, '#1f6cc6');
    fillRR(c, f, R, vgrad(c, f.y, f.y + f.h, [[0, '#6fc0ff'], [1, '#3a94ee']]));
    strokeRR(c, { x: f.x + 1.5, y: f.y + 1.5, w: f.w - 3, h: f.h - 3 }, R - 1.5, 'rgba(255,255,255,0.55)', 2);
    const inner = { x: f.x + rim, y: f.y + rim, w: f.w - rim * 2, h: f.h - rim * 2 };
    fillRR(c, { x: inner.x - 1.5, y: inner.y - 1.5, w: inner.w + 3, h: inner.h + 3 }, R - rim + 1.5, '#1f6cc6');
    fillRR(c, inner, R - rim, vgrad(c, inner.y, inner.y + inner.h, [[0, '#ffffff'], [1, '#fff5e3']]));
  });
}

/** 弹窗标题的丝带牌:两边各一条小尾巴,中间一块厚实的牌子 */
export function drawRibbon(ctx: Ctx, r: Rect, color: string, edge: string): void {
  cached(ctx, `ribbon|${color}`, r, 22, (c, f) => {
    const ink = shade(edge, -0.5);
    const lip = 6;
    const R = 17;
    // 尾巴(压在牌子后面,矮一截)
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? f.x - 14 : f.x + f.w + 14;
      const x1 = side < 0 ? f.x + 16 : f.x + f.w - 16;
      const top = f.y + 13;
      const bot = f.y + f.h + 5;
      c.beginPath();
      c.moveTo(x0, top);
      c.lineTo(x1, top);
      c.lineTo(x1, bot);
      c.lineTo(x0, bot);
      c.lineTo(x0 + side * -9, (top + bot) / 2);
      c.closePath();
      c.lineJoin = 'round';
      c.lineWidth = 3;
      c.strokeStyle = ink;
      c.stroke();
      c.fillStyle = shade(edge, -0.12);
      c.fill();
    }
    softShadow(c, 'rgba(4,20,56,0.35)', 8, 5);
    fillRR(c, { x: f.x - 1.5, y: f.y - 1.5, w: f.w + 3, h: f.h + 3 }, R + 1.5, ink);
    c.restore();
    fillRR(c, { x: f.x, y: f.y + lip, w: f.w, h: f.h - lip }, R, edge);
    const top = { x: f.x, y: f.y, w: f.w, h: f.h - lip };
    fillRR(c, top, R, vgrad(c, top.y, top.y + top.h, [[0, shade(color, 0.3)], [0.6, color], [1, shade(color, -0.05)]]));
    rr(c, top.x + 2, top.y + 2, top.w - 4, top.h - 4, R - 2);
    c.strokeStyle = vgrad(c, top.y, top.y + top.h * 0.8, [[0, 'rgba(255,255,255,0.8)'], [1, 'rgba(255,255,255,0)']]);
    c.lineWidth = 2;
    c.stroke();
    fillRR(c, { x: top.x + 10, y: top.y + 5, w: top.w - 20, h: top.h * 0.24 }, 6, 'rgba(255,255,255,0.25)');
  });
}

export function drawStar(ctx: Ctx, x: number, y: number, R: number, on: boolean): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? R * 0.5 : R;
    ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, R * 0.3);
  ctx.strokeStyle = on ? '#b3600a' : '#aebccb';
  ctx.stroke();
  ctx.fillStyle = on ? vgrad(ctx, y - R, y + R, [[0, '#fff06b'], [1, '#ffaa12']]) : '#dfe7ef';
  ctx.fill();
  if (on) {
    ctx.beginPath();
    ctx.ellipse(x - R * 0.22, y - R * 0.3, R * 0.24, R * 0.13, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fill();
  }
}

/** 四角闪光(盒子派完、方块搬走时冒出来) */
export function drawSparkle(ctx: Ctx, x: number, y: number, R: number, color: string): void {
  ctx.beginPath();
  ctx.moveTo(x, y - R);
  ctx.quadraticCurveTo(x, y, x + R, y);
  ctx.quadraticCurveTo(x, y, x, y + R);
  ctx.quadraticCurveTo(x, y, x - R, y);
  ctx.quadraticCurveTo(x, y, x, y - R);
  ctx.fillStyle = color;
  ctx.fill();
}

export type IconName = 'back' | 'pause' | 'bulb' | 'sound' | 'mute' | 'slot' | 'grab' | 'barrage' | 'vacuum' | 'ad' | 'lock' | 'speed' | 'album' | 'gift' | 'close';

/** 单色图标:以 (x, y) 为中心、边长 s 的方框里 */
export function drawIcon(ctx: Ctx, name: IconName, x: number, y: number, s: number, color = THEME.ink): void {
  const u = s / 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, s * 0.11);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  switch (name) {
    case 'back':
      ctx.moveTo(u * 0.4, -u * 0.7);
      ctx.lineTo(-u * 0.5, 0);
      ctx.lineTo(u * 0.4, u * 0.7);
      ctx.stroke();
      break;
    case 'pause':
      rr(ctx, -u * 0.6, -u * 0.7, u * 0.42, u * 1.4, u * 0.2);
      ctx.fill();
      rr(ctx, u * 0.18, -u * 0.7, u * 0.42, u * 1.4, u * 0.2);
      ctx.fill();
      break;
    case 'bulb':
      ctx.arc(0, -u * 0.2, u * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-u * 0.25, u * 0.4, u * 0.5, u * 0.35);
      break;
    case 'sound':
    case 'mute':
      ctx.moveTo(-u * 0.7, -u * 0.25);
      ctx.lineTo(-u * 0.3, -u * 0.25);
      ctx.lineTo(u * 0.15, -u * 0.7);
      ctx.lineTo(u * 0.15, u * 0.7);
      ctx.lineTo(-u * 0.3, u * 0.25);
      ctx.lineTo(-u * 0.7, u * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      if (name === 'sound') {
        ctx.arc(u * 0.2, 0, u * 0.5, -0.7, 0.7);
      } else {
        ctx.moveTo(u * 0.4, -u * 0.35);
        ctx.lineTo(u * 0.9, u * 0.35);
        ctx.moveTo(u * 0.9, -u * 0.35);
        ctx.lineTo(u * 0.4, u * 0.35);
      }
      ctx.stroke();
      break;
    case 'ad':
      // 小小的“▶”,表示要看一段视频
      ctx.moveTo(-u * 0.4, -u * 0.6);
      ctx.lineTo(u * 0.6, 0);
      ctx.lineTo(-u * 0.4, u * 0.6);
      ctx.closePath();
      ctx.fill();
      break;
    case 'lock':
      rr(ctx, -u * 0.55, -u * 0.05, u * 1.1, u * 0.85, u * 0.18);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -u * 0.1, u * 0.36, Math.PI, 0);
      ctx.stroke();
      break;
    case 'speed':
      // 两个并排的“▶”:快进
      for (const dx of [-0.45, 0.25]) {
        ctx.moveTo(u * (dx - 0.35), -u * 0.6);
        ctx.lineTo(u * (dx + 0.45), 0);
        ctx.lineTo(u * (dx - 0.35), u * 0.6);
        ctx.closePath();
      }
      ctx.fill();
      break;
    case 'album':
      // 一本打开的册子
      ctx.moveTo(0, -u * 0.45);
      ctx.quadraticCurveTo(-u * 0.45, -u * 0.75, -u * 0.9, -u * 0.55);
      ctx.lineTo(-u * 0.9, u * 0.6);
      ctx.quadraticCurveTo(-u * 0.45, u * 0.4, 0, u * 0.7);
      ctx.quadraticCurveTo(u * 0.45, u * 0.4, u * 0.9, u * 0.6);
      ctx.lineTo(u * 0.9, -u * 0.55);
      ctx.quadraticCurveTo(u * 0.45, -u * 0.75, 0, -u * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = Math.max(1, s * 0.07);
      ctx.moveTo(0, -u * 0.4);
      ctx.lineTo(0, u * 0.6);
      ctx.stroke();
      break;
    case 'gift':
      ctx.fillRect(-u * 0.75, -u * 0.15, u * 1.5, u * 0.95);
      ctx.fillRect(-u * 0.9, -u * 0.45, u * 1.8, u * 0.35);
      ctx.beginPath();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(-u * 0.12, -u * 0.45, u * 0.24, u * 1.25);
      ctx.beginPath();
      ctx.fillStyle = color;
      ctx.ellipse(-u * 0.3, -u * 0.62, u * 0.3, u * 0.17, -0.5, 0, Math.PI * 2);
      ctx.ellipse(u * 0.3, -u * 0.62, u * 0.3, u * 0.17, 0.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'close':
      ctx.moveTo(-u * 0.5, -u * 0.5);
      ctx.lineTo(u * 0.5, u * 0.5);
      ctx.moveTo(u * 0.5, -u * 0.5);
      ctx.lineTo(-u * 0.5, u * 0.5);
      ctx.stroke();
      break;
    default:
      ctx.restore();
      drawToolIcon(ctx, name, x, y, s);
      return;
  }
  ctx.restore();
}

/** 先描一圈深色粗边再填色:彩色图标的统一画法 */
function inked(ctx: Ctx, path: () => void, fill: string | CanvasGradient, w: number): void {
  path();
  ctx.lineWidth = w;
  ctx.strokeStyle = THEME.outline;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** 几块形状拼成一个东西:先全部描深色粗边,再全部填色——里面的接缝被盖住,只剩一圈外轮廓 */
function union(ctx: Ctx, paths: (() => void)[], fill: string | CanvasGradient, w: number): void {
  ctx.lineWidth = w;
  ctx.strokeStyle = THEME.outline;
  for (const p of paths) {
    p();
    ctx.stroke();
  }
  ctx.fillStyle = fill;
  for (const p of paths) {
    p();
    ctx.fill();
  }
}

/**
 * 彩色的道具图标(放在圆形按钮里):提示灯泡、加个窝、随手拿、弹弓、大胃王、加速。
 * 每个都是深色粗描边 + 渐变填色 + 一点高光,和盒子上的贴纸字同一个画风。
 */
const KIT_ICON: Partial<Record<IconName, PartName>> = {
  bulb: 'icon_bulb',
  slot: 'icon_slot_plus',
  grab: 'icon_hand',
  barrage: 'icon_sling',
  vacuum: 'icon_chomper',
  lock: 'icon_lock',
  ad: 'icon_video',
  speed: 'icon_skip',
  pause: 'icon_pause',
  album: 'icon_album',
  gift: 'icon_gift',
};

export function drawToolIcon(ctx: Ctx, name: IconName, x: number, y: number, s: number): void {
  const part = KIT_ICON[name];
  if (part && hasKit()) {
    const k = s * 1.12;
    drawPart(ctx, part, x - k / 2, y - k / 2, k, k);
    return;
  }
  const u = s / 2;
  const ow = Math.max(2.2, s * 0.085);
  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (name) {
    case 'bulb': {
      // 灯泡:黄色玻璃泡 + 银色螺口 + 五道光
      for (const a of [-2.75, -2.2, -1.57, -0.94, -0.39]) {
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * u * 0.8, -u * 0.2 + Math.sin(a) * u * 0.8);
        ctx.lineTo(Math.cos(a) * u * 1.02, -u * 0.2 + Math.sin(a) * u * 1.02);
        ctx.lineWidth = ow * 1.9;
        ctx.strokeStyle = THEME.outline;
        ctx.stroke();
        ctx.lineWidth = ow * 0.9;
        ctx.strokeStyle = '#ffd21f';
        ctx.stroke();
      }
      inked(ctx, () => rr(ctx, -u * 0.27, u * 0.36, u * 0.54, u * 0.5, u * 0.14), vgrad(ctx, u * 0.36, u * 0.86, [[0, '#e3e9f0'], [1, '#8794a4']]), ow);
      ctx.strokeStyle = '#5d6877';
      ctx.lineWidth = Math.max(1, ow * 0.45);
      for (const yy of [0.58, 0.72]) {
        ctx.beginPath();
        ctx.moveTo(-u * 0.2, u * yy);
        ctx.lineTo(u * 0.2, u * (yy - 0.05));
        ctx.stroke();
      }
      inked(ctx, () => {
        ctx.beginPath();
        ctx.arc(0, -u * 0.2, u * 0.56, Math.PI * 0.72, Math.PI * 2.28);
        ctx.quadraticCurveTo(u * 0.3, u * 0.3, u * 0.25, u * 0.46);
        ctx.lineTo(-u * 0.25, u * 0.46);
        ctx.quadraticCurveTo(-u * 0.3, u * 0.3, -u * 0.36, u * 0.23);
        ctx.closePath();
      }, vgrad(ctx, -u * 0.76, u * 0.46, [[0, '#fff9a0'], [0.6, '#ffd92e'], [1, '#ffab12']]), ow);
      // 灯丝 + 左上角的高光
      ctx.strokeStyle = '#e88400';
      ctx.lineWidth = Math.max(1.2, ow * 0.55);
      ctx.beginPath();
      ctx.moveTo(-u * 0.14, u * 0.3);
      ctx.lineTo(-u * 0.14, -u * 0.02);
      ctx.lineTo(0, u * 0.12);
      ctx.lineTo(u * 0.14, -u * 0.02);
      ctx.lineTo(u * 0.14, u * 0.3);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-u * 0.24, -u * 0.42, u * 0.11, u * 0.2, 0.6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fill();
      break;
    }
    case 'slot': {
      // 加个窝:一个蓝色的小窝 + 右上角一枚绿色的“+”
      inked(ctx, () => rr(ctx, -u * 0.88, -u * 0.34, u * 1.42, u * 1.12, u * 0.32), vgrad(ctx, -u * 0.34, u * 0.78, [[0, '#c6ebff'], [1, '#56aef2']]), ow);
      fillRR(ctx, { x: -u * 0.66, y: -u * 0.1, w: u * 0.98, h: u * 0.62 }, u * 0.2, 'rgba(18,84,168,0.42)');
      fillRR(ctx, { x: -u * 0.66, y: u * 0.02, w: u * 0.98, h: u * 0.5 }, u * 0.2, 'rgba(255,255,255,0.35)');
      inked(ctx, () => {
        ctx.beginPath();
        ctx.arc(u * 0.5, -u * 0.44, u * 0.46, 0, Math.PI * 2);
      }, vgrad(ctx, -u * 0.9, u * 0.02, [[0, '#9cf27a'], [1, '#2fae36']]), ow);
      ctx.strokeStyle = THEME.white;
      ctx.lineWidth = u * 0.18;
      ctx.beginPath();
      ctx.moveTo(u * 0.26, -u * 0.44);
      ctx.lineTo(u * 0.74, -u * 0.44);
      ctx.moveTo(u * 0.5, -u * 0.68);
      ctx.lineTo(u * 0.5, -u * 0.2);
      ctx.stroke();
      break;
    }
    case 'grab': {
      // 随手拿:一只竖着食指的白手套,蓝色袖口
      inked(ctx, () => rr(ctx, -u * 0.36, u * 0.56, u * 0.98, u * 0.38, u * 0.12), vgrad(ctx, u * 0.56, u * 0.94, [[0, '#6cbcff'], [1, '#2a82e6']]), ow);
      const glove = [
        () => rr(ctx, -u * 0.4, -u * 0.98, u * 0.36, u * 1.2, u * 0.18),
        () => rr(ctx, -u * 0.04, -u * 0.34, u * 0.27, u * 0.6, u * 0.13),
        () => rr(ctx, u * 0.21, -u * 0.3, u * 0.27, u * 0.6, u * 0.13),
        () => rr(ctx, u * 0.46, -u * 0.22, u * 0.25, u * 0.56, u * 0.12),
        () => rr(ctx, -u * 0.82, -u * 0.04, u * 0.6, u * 0.32, u * 0.16),
        () => rr(ctx, -u * 0.44, -u * 0.12, u * 1.15, u * 0.82, u * 0.3),
      ];
      union(ctx, glove, vgrad(ctx, -u, u * 0.7, [[0, '#ffffff'], [1, '#e4ecf7']]), ow * 2);
      // 指缝
      ctx.strokeStyle = '#aab8cc';
      ctx.lineWidth = Math.max(1, ow * 0.5);
      ctx.beginPath();
      for (const fx of [-0.04, 0.22, 0.46]) {
        ctx.moveTo(u * fx, -u * 0.16);
        ctx.lineTo(u * fx, u * 0.08);
      }
      ctx.stroke();
      break;
    }
    case 'barrage': {
      // 弹弓:木头 Y 形叉 + 红色皮筋 + 一颗橙色的弹丸
      const fork = (): void => {
        ctx.beginPath();
        ctx.moveTo(0, u * 0.9);
        ctx.lineTo(0, u * 0.14);
        ctx.quadraticCurveTo(-u * 0.5, -u * 0.02, -u * 0.56, -u * 0.72);
        ctx.moveTo(0, u * 0.14);
        ctx.quadraticCurveTo(u * 0.5, -u * 0.02, u * 0.56, -u * 0.72);
      };
      fork();
      ctx.lineWidth = u * 0.34 + ow * 2;
      ctx.strokeStyle = THEME.outline;
      ctx.stroke();
      ctx.lineWidth = u * 0.34;
      ctx.strokeStyle = '#d98b3c';
      ctx.stroke();
      ctx.save();
      ctx.translate(-u * 0.05, -u * 0.02);
      fork();
      ctx.lineWidth = u * 0.1;
      ctx.strokeStyle = '#f7c07c';
      ctx.stroke();
      ctx.restore();
      // 握把上缠的两道绳
      ctx.strokeStyle = '#8a4a16';
      ctx.lineWidth = u * 0.09;
      for (const yy of [0.5, 0.68]) {
        ctx.beginPath();
        ctx.moveTo(-u * 0.16, u * yy);
        ctx.lineTo(u * 0.16, u * (yy + 0.06));
        ctx.stroke();
      }
      const band = (): void => {
        ctx.beginPath();
        ctx.moveTo(-u * 0.56, -u * 0.66);
        ctx.quadraticCurveTo(0, u * 0.06, u * 0.56, -u * 0.66);
      };
      band();
      ctx.lineWidth = u * 0.14 + ow * 1.4;
      ctx.strokeStyle = THEME.outline;
      ctx.stroke();
      ctx.lineWidth = u * 0.14;
      ctx.strokeStyle = '#ff4f5e';
      ctx.stroke();
      inked(ctx, () => {
        ctx.beginPath();
        ctx.arc(0, -u * 0.3, u * 0.22, 0, Math.PI * 2);
      }, vgrad(ctx, -u * 0.52, -u * 0.08, [[0, '#ffd257'], [1, '#ff8a1f']]), ow);
      circle(ctx, -u * 0.07, -u * 0.38, u * 0.06, 'rgba(255,255,255,0.9)');
      break;
    }
    case 'vacuum': {
      // 大胃王:张着大嘴的紫色圆脑袋,嘴边一颗糖
      inked(ctx, () => rr(ctx, u * 0.5, -u * 0.17, u * 0.36, u * 0.36, u * 0.09), vgrad(ctx, -u * 0.17, u * 0.19, [[0, '#ff9cc4'], [1, '#ff4f8e']]), ow);
      const bx = -u * 0.14;
      inked(ctx, () => {
        ctx.beginPath();
        ctx.arc(bx, 0, u * 0.76, 0.52, Math.PI * 2 - 0.52);
        ctx.lineTo(bx + u * 0.12, 0);
        ctx.closePath();
      }, vgrad(ctx, -u * 0.76, u * 0.76, [[0, '#d7b3ff'], [0.55, '#a172f2'], [1, '#7340d6']]), ow);
      // 上下各一颗小白牙
      ctx.fillStyle = THEME.white;
      ctx.strokeStyle = THEME.outline;
      ctx.lineWidth = Math.max(1, ow * 0.5);
      for (const side of [-1, 1]) {
        const tx = bx + u * 0.46;
        const ty = side * u * 0.2;
        ctx.beginPath();
        ctx.moveTo(tx - u * 0.1, ty - side * u * 0.05);
        ctx.lineTo(tx + u * 0.08, ty + side * u * 0.07);
        ctx.lineTo(tx - u * 0.02, ty - side * u * 0.16);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      circle(ctx, bx - u * 0.02, -u * 0.38, u * 0.21, THEME.outline);
      circle(ctx, bx - u * 0.02, -u * 0.38, u * 0.16, THEME.white);
      circle(ctx, bx + u * 0.04, -u * 0.38, u * 0.09, '#1a1016');
      circle(ctx, bx + u * 0.01, -u * 0.42, u * 0.035, THEME.white);
      ctx.beginPath();
      ctx.ellipse(bx - u * 0.38, -u * 0.36, u * 0.1, u * 0.2, 0.7, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.fill();
      break;
    }
    case 'speed': {
      inked(ctx, () => {
        ctx.beginPath();
        for (const dx of [-0.44, 0.24]) {
          ctx.moveTo(u * (dx - 0.3), -u * 0.62);
          ctx.lineTo(u * (dx + 0.5), 0);
          ctx.lineTo(u * (dx - 0.3), u * 0.62);
          ctx.closePath();
        }
      }, vgrad(ctx, -u * 0.62, u * 0.62, [[0, '#fff27a'], [0.5, '#ffc21f'], [1, '#ff9a12']]), ow);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = Math.max(1, ow * 0.5);
      ctx.beginPath();
      for (const dx of [-0.44, 0.24]) {
        ctx.moveTo(u * (dx - 0.16), -u * 0.36);
        ctx.lineTo(u * (dx + 0.12), -u * 0.14);
      }
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}
