// 主题表（config/theme.json）：一款游戏的全部界面颜色、部件形状和图片键都在这一张表里（docs/theme.md）。
// 换一套主题 = 改这张表 → ./run.sh theme（按它重画全部界面部件和占位图，tools/art/skin.ts）→ 运行时文字颜色、背景、棋盘、
// 粒子颜色也从这张表取（ui/theme.ts）。纯逻辑：只有类型、默认值、校验和颜色运算，不依赖引擎。

/** 一个光源从左上照下来（docs/polish.md 第 1 节）：所有部件上亮下暗、影子落右下 */
export interface ThemeShape {
  /** 部件圆角 = 高度 × radius（按钮、面板、格子同一个比例） */
  radius: number;
  /** 下沿厚度 = 高度 × thick（按钮按下时顶面沉下去这么多） */
  thick: number;
  /** 倒角亮边/暗边的宽度 = 高度 × bevel */
  bevel: number;
  /** 软影子：模糊半径、往右、往下错开（都 × 高度），不透明度；颜色是 palette.shadow（背景色相、更暗，不用纯黑） */
  shadow: { blur: number; dx: number; dy: number; alpha: number };
  /** 顶面竖向渐变：顶部提亮、底部压暗多少（-1..1） */
  gradient: { top: number; bottom: number };
  /** 左上高光：柔光不透明度、小亮点不透明度；gloss = 顶部光泽带（大块面板、按钮） */
  highlight: { soft: number; dot: number; gloss: number };
}

export interface ThemePalette {
  /** 页面背景竖向渐变（上、下）和背景上缓慢飘的装饰（云、圆点） */
  bgTop: string;
  bgBottom: string;
  bgDeco: string;
  /** 局内棋盘（深色盘面：加亮混合的闪光在深色上才亮得起来）和格子 */
  board: string;
  boardEdge: string;
  cell: string;
  /** 白卡/面板/弹窗的顶面、厚边、上面的字（正文、次要）、内嵌格子 */
  panel: string;
  panelEdge: string;
  panelInk: string;
  panelSub: string;
  inset: string;
  /** 顶栏/局内信息条（半透明深色胶囊）和上面的字 */
  hud: string;
  hudInk: string;
  /** 深色底上白字的描边、字影 */
  outline: string;
  /** 软影子、弹窗压暗的颜色（背景色相、低饱和、很暗） */
  shadow: string;
  dim: string;
  /** 强调色（金币数、标题、星星）、好/坏（对勾、红点、警告） */
  accent: string;
  gold: string;
  good: string;
  bad: string;
}

export type ButtonColor = 'green' | 'blue' | 'yellow' | 'red' | 'gray' | 'purple';

export interface Theme {
  /** 主题名（只作说明） */
  name: string;
  palette: ThemePalette;
  /** 按钮顶面颜色；侧面、字影按它自动加深 */
  buttons: Record<ButtonColor, string>;
  /** 稀有度颜色（收藏卡框、开箱光） */
  rarity: Record<'common' | 'uncommon' | 'rare' | 'epic' | 'legend', string>;
  /** 玩法元素的颜色（示例玩法的方块；换玩法后玩法块按需取用，界面上的目标图标、粒子也用它） */
  pieces: string[];
  /** 彩纸颜色（满饱和、满亮度） */
  confetti: string[];
  shape: ThemeShape;
  /** 按钮手感、弹窗动效（不给 = THEME_MOTION 的默认值，照糖果屋量的） */
  motion?: Partial<ThemeMotion>;
  /** 加载页、首页的背景图键（resources/ui 下，没有 = 用 palette 画的渐变 + 装饰）、Logo 键 */
  images: { homeBg: string | null; logo: string | null };
}

/** 按钮按下回弹、弹窗出现的手感（秒、倍数） */
export interface ThemeMotion {
  press: number;
  pressIn: number;
  pressOut: number;
  /** 松开回弹的过冲（outBack 的系数） */
  overshoot: number;
  popupFrom: number;
  popupIn: number;
  popupFade: number;
  /** 弹窗压暗的不透明度（0–255，颜色是 palette.dim） */
  dimAlpha: number;
}

/** 默认手感：糖果屋（Sweet Triple）的 kit.gd 量出来的（docs/theme.md 第 5 节） */
export const THEME_MOTION: ThemeMotion = { press: 0.93, pressIn: 0.06, pressOut: 0.1, overshoot: 1.7, popupFrom: 0.7, popupIn: 0.22, popupFade: 0.15, dimAlpha: 153 };

export function motionOf(t: Theme): ThemeMotion {
  const m = t.motion ?? {};
  const out = { ...THEME_MOTION };
  for (const k of Object.keys(THEME_MOTION) as (keyof ThemeMotion)[]) if (typeof m[k] === 'number') out[k] = m[k] as number;
  return out;
}

// ---------------------------------------------------------------- 颜色运算（#RRGGBB）

export function parseHex(hex: string): [number, number, number] {
  const s = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(s)) throw new Error(`不是 #RRGGBB 颜色：${hex}`);
  const n = parseInt(s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function toHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** k > 0 往白里调，k < 0 往黑里调（-1..1） */
export function shade(hex: string, k: number): string {
  const [r, g, b] = parseHex(hex);
  const f = (c: number): number => (k >= 0 ? c + (255 - c) * k : c * (1 + k));
  return toHex(f(r), f(g), f(b));
}

export function mix(a: string, b: string, t: number): string {
  const x = parseHex(a);
  const y = parseHex(b);
  return toHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
}

/** 感知亮度 0–255 */
export function luma(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return r * 0.299 + g * 0.587 + b * 0.114;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

/**
 * 色阶做“色相偏移”（docs/polish.md 第 1 节）：亮的一级往暖色（黄，60°）偏、暗的一级往冷色（蓝，240°）偏，每级最多 maxDeg 度；
 * 比单纯加黑加白更鲜活。k 同 shade
 */
export function tone(hex: string, k: number, maxDeg = 14): string {
  const [r, g, b] = parseHex(shade(hex, k));
  const [h, s, l] = rgbToHsl(r, g, b);
  if (s < 0.12) return toHex(r, g, b);
  const goal = k >= 0 ? 60 : 240;
  let diff = ((goal - h + 540) % 360) - 180;
  const step = Math.min(Math.abs(diff), maxDeg * Math.min(1, Math.abs(k) * 2.5));
  diff = Math.sign(diff) * step;
  const [nr, ng, nb] = hslToRgb(h + diff, s, l);
  return toHex(nr, ng, nb);
}

/** 两个颜色的 RGB 距离（同屏主体色要拉开，出题检查用 60 作阈值） */
export function distance(a: string, b: string): number {
  const x = parseHex(a);
  const y = parseHex(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

/** 0xRRGGBB（粒子、Cocos Color 用） */
export function hexToInt(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return (r << 16) | (g << 8) | b;
}

// ---------------------------------------------------------------- 校验

/** 主题表有没有毛病：缺字段、颜色写错、形状参数出界、主体色太接近（返回问题清单，空 = 没问题） */
export function validateTheme(raw: unknown): string[] {
  const errs: string[] = [];
  if (typeof raw !== 'object' || raw === null) return ['主题表不是对象'];
  const t = raw as Partial<Theme>;
  const color = (where: string, v: unknown): void => {
    if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) errs.push(`${where} 不是 #RRGGBB：${String(v)}`);
  };
  const PAL: (keyof ThemePalette)[] = ['bgTop', 'bgBottom', 'bgDeco', 'board', 'boardEdge', 'cell', 'panel', 'panelEdge', 'panelInk', 'panelSub', 'inset', 'hud', 'hudInk', 'outline', 'shadow', 'dim', 'accent', 'gold', 'good', 'bad'];
  if (!t.palette) errs.push('缺 palette');
  else for (const k of PAL) color(`palette.${k}`, t.palette[k]);
  const BTN: ButtonColor[] = ['green', 'blue', 'yellow', 'red', 'gray', 'purple'];
  if (!t.buttons) errs.push('缺 buttons');
  else for (const k of BTN) color(`buttons.${k}`, t.buttons[k]);
  if (!t.rarity) errs.push('缺 rarity');
  else for (const k of ['common', 'uncommon', 'rare', 'epic', 'legend'] as const) color(`rarity.${k}`, t.rarity[k]);
  if (!Array.isArray(t.pieces) || t.pieces.length < 3) errs.push('pieces 至少 3 种颜色');
  else {
    t.pieces.forEach((c, i) => color(`pieces[${i}]`, c));
    for (let i = 0; i < t.pieces.length; i++)
      for (let j = i + 1; j < t.pieces.length; j++)
        if (/^#[0-9a-fA-F]{6}$/.test(t.pieces[i]) && /^#[0-9a-fA-F]{6}$/.test(t.pieces[j]) && distance(t.pieces[i], t.pieces[j]) < 60)
          errs.push(`pieces[${i}] 和 pieces[${j}] 太像（RGB 距离 < 60），同屏分不清`);
  }
  if (!Array.isArray(t.confetti) || t.confetti.length < 3) errs.push('confetti 至少 3 种颜色');
  else t.confetti.forEach((c, i) => color(`confetti[${i}]`, c));
  const s = t.shape;
  if (!s) errs.push('缺 shape');
  else {
    const range = (where: string, v: unknown, lo: number, hi: number): void => {
      if (typeof v !== 'number' || !(v >= lo && v <= hi)) errs.push(`${where} 要在 ${lo}–${hi} 之间：${String(v)}`);
    };
    range('shape.radius', s.radius, 0, 0.5);
    range('shape.thick', s.thick, 0, 0.3);
    range('shape.bevel', s.bevel, 0, 0.2);
    range('shape.shadow.blur', s.shadow?.blur, 0, 0.6);
    range('shape.shadow.dx', s.shadow?.dx, -0.3, 0.3);
    range('shape.shadow.dy', s.shadow?.dy, -0.3, 0.3);
    range('shape.shadow.alpha', s.shadow?.alpha, 0, 1);
    range('shape.gradient.top', s.gradient?.top, -1, 1);
    range('shape.gradient.bottom', s.gradient?.bottom, -1, 1);
    range('shape.highlight.soft', s.highlight?.soft, 0, 1);
    range('shape.highlight.dot', s.highlight?.dot, 0, 1);
    range('shape.highlight.gloss', s.highlight?.gloss, 0, 1);
    // 光从左上来：影子必须落在右下
    if (s.shadow && (s.shadow.dx < 0 || s.shadow.dy < 0)) errs.push('shape.shadow 的 dx、dy 不能是负的：光从左上来，影子落右下');
  }
  if (t.motion !== undefined) {
    const m = t.motion as Record<string, unknown>;
    for (const k of Object.keys(m)) if (k !== '_comment' && !(k in THEME_MOTION)) errs.push(`motion.${k} 不认识`);
    if (typeof m.press === 'number' && !(m.press > 0.5 && m.press <= 1)) errs.push(`motion.press 要在 0.5–1 之间：${m.press}`);
    for (const k of ['pressIn', 'pressOut', 'popupIn', 'popupFade'])
      if (m[k] !== undefined && !(typeof m[k] === 'number' && (m[k] as number) >= 0 && (m[k] as number) <= 1)) errs.push(`motion.${k} 要在 0–1 秒之间：${String(m[k])}`);
    if (m.dimAlpha !== undefined && !(typeof m.dimAlpha === 'number' && m.dimAlpha >= 0 && m.dimAlpha <= 255)) errs.push(`motion.dimAlpha 要在 0–255 之间：${String(m.dimAlpha)}`);
  }
  if (!t.images) errs.push('缺 images');
  return errs;
}

/** 按钮侧面（厚度）和按钮字影的颜色：顶面往冷、暗里走 */
export function buttonSide(face: string): string {
  return tone(face, -0.36);
}

/** 深色/浅色要单独照顾（docs/polish.md 第 1 节）：深色块高光加强，浅色块暗边加强 */
export function materialBias(face: string): { highlight: number; edge: number } {
  const L = luma(face);
  if (L < 70) return { highlight: 1.6, edge: 0.8 };
  if (L > 200) return { highlight: 0.8, edge: 1.6 };
  return { highlight: 1, edge: 1 };
}
