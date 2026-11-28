// 外观:所有“长什么样”都在这个文件里,全部用代码画(不读图片)。
// 风格:野餐布上的蚂蚁搬糖——红白格子布、浅木托盘、半透明的糖块、彩色小纸盒、饼干做的窝。
// 配色集中在 THEME,整体换风格先改这里。

import { BED_COLOR } from '../core/config.ts';

export type Ctx = CanvasRenderingContext2D;
export type Rect = { x: number; y: number; w: number; h: number };

export const THEME = {
  skyTop: '#cdeeff',
  skyBottom: '#eaf8e0',
  grass: '#9ed67c',
  grassDark: '#86c765',
  cloth: '#fbf1dc',
  clothStripe: 'rgba(226,92,78,0.42)',
  wood: '#c98f55',
  woodDark: '#a8703f',
  woodLight: '#e0ad73',
  paper: '#fff8e7',
  bed: BED_COLOR,
  ink: '#5a3d2b',
  inkSoft: '#8a6a52',
  straw: '#f3d98f',
  strawDark: '#d9b860',
  button: '#ffd45c',
  buttonDark: '#e0a92e',
  buttonGhost: '#fff1cf',
  danger: '#f0624d',
  ok: '#58b368',
  white: '#ffffff',
  shadow: 'rgba(60,35,15,0.22)',
  dim: 'rgba(48,30,16,0.55)',
  font: '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","WenQuanYi Micro Hei",system-ui,sans-serif',
};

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

/** 这个颜色上面该用深色字还是浅色字 */
export function isLight(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  return (n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 186;
}

export function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

export function fillRR(ctx: Ctx, r: Rect, radius: number, color: string): void {
  rr(ctx, r.x, r.y, r.w, r.h, radius);
  ctx.fillStyle = color;
  ctx.fill();
}

export type TextOpt = { size: number; color?: string; align?: CanvasTextAlign; weight?: number; stroke?: string; strokeW?: number; maxW?: number };

export function text(ctx: Ctx, s: string, x: number, y: number, o: TextOpt): void {
  let size = o.size;
  ctx.textAlign = o.align ?? 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${o.weight ?? 700} ${size}px ${THEME.font}`;
  // 字比框宽就缩小字号,不让字溢出去
  if (o.maxW) {
    const w = ctx.measureText(s).width;
    if (w > o.maxW) {
      size = Math.max(8, (size * o.maxW) / w);
      ctx.font = `${o.weight ?? 700} ${size}px ${THEME.font}`;
    }
  }
  if (o.stroke) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = o.strokeW ?? Math.max(2, size * 0.22);
    ctx.strokeStyle = o.stroke;
    ctx.strokeText(s, x, y);
  }
  ctx.fillStyle = o.color ?? THEME.ink;
  ctx.fillText(s, x, y);
}

/** 多行文字(按 \n 分行),返回占用的高度 */
export function paragraph(ctx: Ctx, s: string, x: number, y: number, lineH: number, o: TextOpt): number {
  const lines = s.split('\n');
  lines.forEach((line, i) => text(ctx, line, x, y + i * lineH, o));
  return lines.length * lineH;
}

// ───────── 场景 ─────────

/** 野餐布:奶油底 + 红色横竖条纹叠出格子,角上露出两丛草 */
export function drawBackground(ctx: Ctx, w: number, h: number, _groundY: number): void {
  ctx.fillStyle = THEME.cloth;
  ctx.fillRect(0, 0, w, h);
  const T = 44;
  ctx.fillStyle = THEME.clothStripe;
  for (let x = -T / 4; x < w; x += T) ctx.fillRect(x, 0, T / 2, h);
  for (let y = -T / 4; y < h; y += T) ctx.fillRect(0, y, w, T / 2);
  grassTuft(ctx, -6, h * 0.36, 1);
  grassTuft(ctx, w + 6, h * 0.58, -1);
}

/** 一丛草叶,从 (x, y) 往屏幕里面长;dir = 1 朝右,-1 朝左 */
function grassTuft(ctx: Ctx, x: number, y: number, dir: number): void {
  const blades: [number, number, number][] = [[0, 46, 0.5], [6, 58, 0.25], [14, 40, 0.75], [3, 30, 1.0]];
  for (const [i, [dx, len, lean]] of blades.entries()) {
    ctx.beginPath();
    ctx.moveTo(x + dir * dx, y + 10);
    ctx.quadraticCurveTo(x + dir * (dx + len * lean * 0.5), y - len * 0.5, x + dir * (dx + len * lean), y - len * 0.8);
    ctx.quadraticCurveTo(x + dir * (dx + 6 + len * lean * 0.4), y - len * 0.4, x + dir * (dx + 10), y + 10);
    ctx.closePath();
    ctx.fillStyle = i % 2 ? '#7cc35a' : '#5fae48';
    ctx.fill();
  }
}

/** 画板:厚木托盘(带投影和高光)+ 奶油色板面。r 是木框外沿 */
export function drawFrame(ctx: Ctx, r: Rect, border: number): void {
  fillRR(ctx, { x: r.x, y: r.y + 6, w: r.w, h: r.h }, 22, THEME.shadow);
  const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
  g.addColorStop(0, '#e9bd84');
  g.addColorStop(1, '#cf975c');
  fillRR(ctx, r, 22, g as unknown as string);
  rr(ctx, r.x + 2, r.y + 2, r.w - 4, r.h - 4, 20);
  ctx.strokeStyle = 'rgba(255,240,210,0.7)';
  ctx.lineWidth = 2;
  ctx.stroke();
  const inner = { x: r.x + border, y: r.y + border, w: r.w - border * 2, h: r.h - border * 2 };
  fillRR(ctx, { x: inner.x, y: inner.y - 1, w: inner.w, h: inner.h }, 14, '#b98550');
  fillRR(ctx, { x: inner.x, y: inner.y + 1, w: inner.w, h: inner.h - 1 }, 14, THEME.paper);
}

/** 蚂蚁走的跑道:画外面一圈焦糖色虚线。pic 是画本身,cs 是一格多大 */
export function drawTrack(ctx: Ctx, pic: Rect, cs: number): void {
  const m = cs * 0.5;
  rr(ctx, pic.x - m, pic.y - m, pic.w + m * 2, pic.h + m * 2, cs * 0.8);
  ctx.setLineDash([cs * 0.5, cs * 0.45]);
  ctx.strokeStyle = 'rgba(176,122,66,0.5)';
  ctx.lineWidth = Math.max(1.5, cs * 0.12);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** 画外面那圈凸起的细木条(画在格子上面,只压住画的边缘外侧) */
export function drawPictureFrame(ctx: Ctx, pic: Rect, cs: number): void {
  const band = Math.max(2.5, cs * 0.28);
  rr(ctx, pic.x - band / 2 - 2, pic.y - band / 2 - 2, pic.w + band + 4, pic.h + band + 4, band);
  ctx.strokeStyle = '#d9a86c';
  ctx.lineWidth = band;
  ctx.stroke();
  rr(ctx, pic.x - band - 2, pic.y - band - 2, pic.w + band * 2 + 4, pic.h + band * 2 + 4, band * 1.4);
  ctx.strokeStyle = 'rgba(120,75,35,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** 窝和托盘下面的台面:直接露出野餐布,不画东西 */
export function drawCounter(_ctx: Ctx, _r: Rect): void {}

/** 托盘:深一点的木托盘,内沿有一道暗边,看起来是凹进去的 */
export function drawTrayBed(ctx: Ctx, r: Rect): void {
  fillRR(ctx, { x: r.x, y: r.y + 4, w: r.w, h: r.h }, 18, THEME.shadow);
  fillRR(ctx, r, 18, '#b9814a');
  fillRR(ctx, { x: r.x + 6, y: r.y + 6, w: r.w - 12, h: r.h - 12 }, 13, '#8f5f33');
  fillRR(ctx, { x: r.x + 6, y: r.y + 9, w: r.w - 12, h: r.h - 15 }, 13, '#a46f3f');
}

/** 文字底下垫的奶油色长条(关卡名、还剩几块) */
export function drawPlate(ctx: Ctx, r: Rect): void {
  const rad = r.h / 2;
  fillRR(ctx, { x: r.x, y: r.y + 3, w: r.w, h: r.h }, rad, 'rgba(150,95,45,0.45)');
  fillRR(ctx, r, rad, THEME.paper);
  rr(ctx, r.x + 1, r.y + 1, r.w - 2, r.h - 2, rad - 1);
  ctx.strokeStyle = '#e2c38e';
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** 角标底(数量):薄荷绿小圆片 */
export function drawBadgeBase(ctx: Ctx, x: number, y: number, R: number): boolean {
  ctx.beginPath();
  ctx.arc(x, y + 1.5, R, 0, Math.PI * 2);
  ctx.fillStyle = '#2f8f6b';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, R, 0, Math.PI * 2);
  ctx.fillStyle = '#4cc08f';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = THEME.white;
  ctx.stroke();
  return true;
}

/** 画板的底(画下面那一块,格子被搬走后露出来) */
export function drawBed(ctx: Ctx, r: Rect): void {
  fillRR(ctx, r, 4, THEME.bed);
}

/** 画上的一格:一颗糖块(圆角方块,左上亮、右下暗,角上一点反光) */
export function drawCell(ctx: Ctx, x: number, y: number, s: number, color: string, ice: boolean, scale = 1): void {
  const g = Math.max(0.5, s * 0.05);
  const d = (s * (1 - scale)) / 2;
  const px = x + g + d;
  const py = y + g + d;
  const ps = s * scale - g * 2;
  ctx.fillStyle = shade(color, -0.22);
  ctx.fillRect(px, py, ps, ps);
  ctx.fillStyle = color;
  ctx.fillRect(px, py, ps * 0.88, ps * 0.86);
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(px, py, ps * 0.88, ps * 0.2);
  if (ps >= 6) {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(px + ps * 0.14, py + ps * 0.12, ps * 0.2, ps * 0.14);
  }
  if (ice) drawIce(ctx, px, py, ps, s);
}

/** 冰壳:一层淡蓝 + 两道白色反光 */
function drawIce(ctx: Ctx, px: number, py: number, ps: number, s: number): void {
  ctx.fillStyle = 'rgba(214,240,255,0.62)';
  ctx.fillRect(px, py, ps, ps);
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = Math.max(1, s * 0.09);
  ctx.beginPath();
  ctx.moveTo(px + ps * 0.2, py + ps * 0.55);
  ctx.lineTo(px + ps * 0.55, py + ps * 0.2);
  ctx.moveTo(px + ps * 0.5, py + ps * 0.8);
  ctx.lineTo(px + ps * 0.8, py + ps * 0.5);
  ctx.stroke();
}

/** 蚁穴:一个小土丘,洞口正对 (x, y) */
export function drawHole(ctx: Ctx, x: number, y: number, w: number): void {
  ctx.fillStyle = THEME.shadow;
  ctx.beginPath();
  ctx.ellipse(x, y + w * 0.12, w * 0.62, w * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b07a48';
  ctx.beginPath();
  ctx.ellipse(x, y + w * 0.08, w * 0.58, w * 0.3, 0, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c99260';
  ctx.beginPath();
  ctx.ellipse(x - w * 0.12, y - w * 0.06, w * 0.28, w * 0.1, -0.2, Math.PI, 0);
  ctx.fill();
  for (const [dx, dy] of [[-0.38, 0.02], [0.32, -0.04], [0.42, 0.06], [-0.2, -0.14]]) {
    ctx.fillStyle = '#946238';
    ctx.beginPath();
    ctx.arc(x + dx * w, y + dy * w, w * 0.035, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#3d2817';
  ctx.beginPath();
  ctx.ellipse(x, y + 1, w * 0.24, w * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** 空槽位(一个窝):一块圆饼干,中间一圈虚线,撒几粒巧克力豆 */
export function drawNest(ctx: Ctx, r: Rect, extra: boolean): void {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2 + 2;
  const R = Math.min(r.w, r.h * 1.15) / 2;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 3, R, R * 0.82, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#c08a4e';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, cy, R, R * 0.82, 0, 0, Math.PI * 2);
  ctx.fillStyle = extra ? '#f6d48a' : '#e8b872';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, cy, R * 0.7, R * 0.56, 0, 0, Math.PI * 2);
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = 'rgba(140,90,40,0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#7a4a2a';
  for (const [dx, dy] of [[-0.78, -0.12], [0.8, 0.1], [-0.3, 0.62], [0.42, -0.6]]) {
    ctx.beginPath();
    ctx.arc(cx + dx * R, cy + dy * R * 0.82, Math.max(1.5, R * 0.07), 0, Math.PI * 2);
    ctx.fill();
  }
}

export type CrateLook = {
  color: string;
  label: string;
  hidden?: boolean;
  /** 0–1:后排的盒子画得暗一点 */
  dim?: number;
  /** 最前排、现在能拿 */
  ready?: boolean;
  /** 在窝里但暂时搬不到 */
  waiting?: boolean;
  /** 连体盒里已经派完、在等另一半 */
  done?: boolean;
  /** 盒口探出一只蚂蚁(能拿的前排、正在派蚂蚁的窝) */
  peek?: boolean;
  alpha?: number;
  highlight?: number;
};

/** 一个盒子(托盘里和窝里都用它) */
export function drawCrate(ctx: Ctx, r: Rect, look: CrateLook, t: number): void {
  const base = look.hidden ? '#9a8bb8' : look.color;
  ctx.save();
  ctx.globalAlpha = look.alpha ?? 1;
  const { cy, size } = drawBox(ctx, r, look, base);
  if (look.done) {
    // 对勾用线画,不依赖字体里有没有“✓”
    const cx = r.x + r.w / 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [color, width] of [[shade(base, -0.55), size * 0.42], [THEME.white, size * 0.2]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(cx - size * 0.38, cy);
      ctx.lineTo(cx - size * 0.1, cy + size * 0.28);
      ctx.lineTo(cx + size * 0.4, cy - size * 0.3);
      ctx.stroke();
    }
  } else {
    text(ctx, look.hidden ? '?' : look.label, r.x + r.w / 2, cy, {
      size,
      color: THEME.white,
      stroke: shade(base, -0.6),
      strokeW: Math.max(2, size * 0.16),
      weight: 800,
      maxW: r.w - 10,
    });
  }
  if (look.waiting) {
    // 等着的盒子冒“…”,让玩家一眼看出是哪几个在占窝
    const bx = r.x + r.w - 9;
    const by = r.y - 4 + Math.sin(t * 3) * 1.5;
    fillRR(ctx, { x: bx - 13, y: by - 8, w: 26, h: 15 }, 7, THEME.white);
    ctx.fillStyle = THEME.inkSoft;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(bx + i * 6, by - 0.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (look.highlight) {
    rr(ctx, r.x - 5, r.y - 5, r.w + 10, r.h + 10, 14);
    ctx.strokeStyle = `rgba(255,212,92,${look.highlight})`;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * 小纸盒:盒口(里面是暗的)→ 探头的蚂蚁 → 前壁 → 两片往外翻的盒盖。返回数字的中心高度和字号。
 * 盒子上半截 18% 留给盒盖和探头,数字写在前壁中间。
 */
function drawBox(ctx: Ctx, r: Rect, look: CrateLook, base: string): { cy: number; size: number } {
  const color = look.dim ? shade(base, -look.dim * 0.9) : base;
  const top = r.y + r.h * 0.2;
  const lip = Math.max(3, r.h * 0.1);
  const body = { x: r.x, y: top, w: r.w, h: r.h - (top - r.y) };
  // 盒口
  fillRR(ctx, { x: body.x + 2, y: top - lip * 0.6, w: body.w - 4, h: lip * 2 }, 6, shade(color, -0.55));
  if (look.peek) drawPeekAnt(ctx, r.x + r.w / 2, top, Math.min(r.w, r.h) * 0.2, base);
  // 前壁:底部一道深色边当厚度
  fillRR(ctx, { x: body.x, y: body.y + lip * 0.5, w: body.w, h: body.h - lip * 0.5 }, 8, shade(color, -0.32));
  fillRR(ctx, { x: body.x, y: body.y + lip * 0.5, w: body.w, h: body.h - lip * 0.5 - 4 }, 8, color);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(body.x + 4, body.y + lip * 0.5 + 2, body.w - 8, Math.max(2, body.h * 0.12));
  // 两片盒盖,往外翻
  ctx.fillStyle = shade(color, 0.18);
  for (const side of [-1, 1]) {
    const ex = side < 0 ? body.x + 2 : body.x + body.w - 2;
    ctx.beginPath();
    ctx.moveTo(ex, top + lip * 0.5);
    ctx.lineTo(ex + side * r.w * 0.1, top - lip * 0.9);
    ctx.lineTo(ex - side * r.w * 0.26, top - lip * 0.6);
    ctx.lineTo(ex - side * r.w * 0.24, top + lip * 0.5);
    ctx.closePath();
    ctx.fill();
  }
  if (look.ready) {
    rr(ctx, r.x - 1.5, top - 1.5, r.w + 3, body.h + 3, 10);
    ctx.strokeStyle = THEME.white;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  return { cy: body.y + body.h * 0.55, size: Math.min(body.h * 0.52, r.w * 0.42) };
}

/** 从盒口探出来的蚂蚁:圆脑袋、两只眼睛、两根触角、头顶一顶这个颜色的小帽子 */
function drawPeekAnt(ctx: Ctx, x: number, y: number, R: number, hat: string): void {
  ctx.strokeStyle = '#4a2c18';
  ctx.lineWidth = Math.max(1, R * 0.14);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const side of [-1, 1]) {
    ctx.moveTo(x + side * R * 0.3, y - R * 0.9);
    ctx.quadraticCurveTo(x + side * R * 0.6, y - R * 1.7, x + side * R * 1.0, y - R * 1.75);
  }
  ctx.stroke();
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x + side * R * 1.0, y - R * 1.75, R * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = '#4a2c18';
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(x, y - R * 0.3, R, 0, Math.PI * 2);
  ctx.fillStyle = '#8a5530';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, y - R * 1.05, R * 0.62, R * 0.32, 0, Math.PI, 0);
  ctx.fillStyle = hat;
  ctx.fill();
  ctx.fillRect(x - R * 0.85, y - R * 1.08, R * 1.7, R * 0.16);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x + side * R * 0.38, y - R * 0.35, R * 0.26, 0, Math.PI * 2);
    ctx.fillStyle = THEME.white;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + side * R * 0.38, y - R * 0.3, R * 0.14, 0, Math.PI * 2);
    ctx.fillStyle = '#2a1a10';
    ctx.fill();
  }
}

/** 连体盒之间的绳子 */
export function drawChain(ctx: Ctx, a: Rect, b: Rect, alpha: number): void {
  const x0 = a.x + a.w - 2;
  const x1 = b.x + 2;
  const y0 = a.y + a.h * 0.55;
  const y1 = b.y + b.h * 0.55;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.strokeStyle = '#f6e3b4';
  ctx.lineWidth = 3;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.restore();
}

/**
 * 一只蚂蚁(俯视)。(x, y) 是胸口,r 是身体大小,dir 是朝向(弧度),walk 是走路相位。
 * color 是它头上小帽子的颜色(= 它要搬的颜色);carry:举着的糖块颜色(回程)或 null。
 */
export function drawCritter(ctx: Ctx, x: number, y: number, r: number, color: string, dir: number, walk: number, carry: string | null, scale = 1): void {
  const R = r * scale;
  const fx = Math.cos(dir);
  const fy = Math.sin(dir);
  const px = -fy;
  const py = fx;
  const body = '#7a4a2a';
  // 六条腿:三对,走路时左右交替前后摆
  ctx.strokeStyle = '#4a2c18';
  ctx.lineWidth = Math.max(0.8, R * 0.13);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = -1; i <= 1; i++) {
    for (const side of [-1, 1]) {
      const swing = Math.sin(walk + (i + side) * 1.6) * R * 0.28;
      const bx = x + fx * i * R * 0.25;
      const by = y + fy * i * R * 0.25;
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + px * side * R * 1.05 + fx * (i * R * 0.5 + swing), by + py * side * R * 1.05 + fy * (i * R * 0.5 + swing));
    }
  }
  // 两根触角
  const hx = x + fx * R * 0.78;
  const hy = y + fy * R * 0.78;
  for (const side of [-1, 1]) {
    ctx.moveTo(hx + fx * R * 0.3, hy + fy * R * 0.3);
    ctx.lineTo(hx + fx * R * 0.85 + px * side * R * 0.45, hy + fy * R * 0.85 + py * side * R * 0.45);
  }
  ctx.stroke();
  // 腹、胸、头三节;肚子上一点高光
  ctx.fillStyle = body;
  for (const [k, rad] of [[-0.95, 0.62], [0, 0.36], [0.78, 0.46]] as const) {
    ctx.beginPath();
    ctx.arc(x + fx * R * k, y + fy * R * k, R * rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,220,180,0.35)';
  ctx.beginPath();
  ctx.arc(x - fx * R * 1.05 + px * R * 0.18, y - fy * R * 1.05 + py * R * 0.18, R * 0.2, 0, Math.PI * 2);
  ctx.fill();
  // 小帽子 = 这只蚂蚁的颜色
  ctx.beginPath();
  ctx.arc(hx - fx * R * 0.06, hy - fy * R * 0.06, R * 0.36, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = Math.max(0.8, R * 0.1);
  ctx.strokeStyle = shade(color, -0.45);
  ctx.stroke();
  // 举着的糖块
  if (carry) {
    const s = R * 1.05;
    const cx = hx + fx * R * 0.55;
    const cy = hy + fy * R * 0.55;
    ctx.fillStyle = carry;
    ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(cx - s * 0.35, cy - s * 0.35, s * 0.25, s * 0.2);
    ctx.strokeStyle = 'rgba(60,35,15,0.5)';
    ctx.lineWidth = Math.max(0.8, R * 0.1);
    ctx.strokeRect(cx - s / 2, cy - s / 2, s, s);
  }
}

// ───────── 按钮、面板、图标 ─────────

/** primary 蜂蜜黄 / ghost 奶油 / wood 木头 / danger 红 / tile 底部道具的方块按钮 / back 左上角返回 */
export type ButtonKind = 'primary' | 'ghost' | 'wood' | 'danger' | 'tile' | 'back';

export function drawButton(ctx: Ctx, r: Rect, kind: ButtonKind, pressed: boolean, disabled = false): void {
  const face = { primary: THEME.button, ghost: THEME.buttonGhost, wood: THEME.woodLight, danger: THEME.danger, tile: THEME.buttonGhost, back: THEME.woodLight }[kind];
  const lip = { primary: THEME.buttonDark, ghost: '#d8c08f', wood: THEME.woodDark, danger: '#b9412f', tile: '#d8c08f', back: THEME.woodDark }[kind];
  const rad = kind === 'back' ? r.h / 2 : kind === 'tile' ? 16 : Math.min(14, r.h / 2);
  const d = pressed ? 3 : 0;
  ctx.save();
  if (disabled) ctx.globalAlpha = 0.5;
  fillRR(ctx, { x: r.x, y: r.y + 5, w: r.w, h: r.h - 3 }, rad, THEME.shadow);
  fillRR(ctx, { x: r.x, y: r.y + 4, w: r.w, h: r.h - 4 }, rad, lip);
  fillRR(ctx, { x: r.x, y: r.y + d, w: r.w, h: r.h - 4 }, rad, face);
  // 上半截一道亮光,像糖果一样
  fillRR(ctx, { x: r.x + 4, y: r.y + d + 3, w: r.w - 8, h: Math.max(4, (r.h - 4) * 0.3) }, rad * 0.7, 'rgba(255,255,255,0.35)');
  ctx.restore();
}

export function drawPanel(ctx: Ctx, r: Rect): void {
  fillRR(ctx, { x: r.x, y: r.y + 6, w: r.w, h: r.h }, 20, 'rgba(40,22,8,0.35)');
  fillRR(ctx, r, 20, THEME.woodDark);
  fillRR(ctx, { x: r.x + 5, y: r.y + 5, w: r.w - 10, h: r.h - 10 }, 16, THEME.paper);
}

export function drawStar(ctx: Ctx, x: number, y: number, R: number, on: boolean): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? R * 0.45 : R;
    ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fillStyle = on ? '#ffc93c' : '#e6dcc4';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = on ? '#d99412' : '#cbbf9f';
  ctx.stroke();
}

export type IconName = 'back' | 'bulb' | 'sound' | 'mute' | 'slot' | 'grab' | 'barrage' | 'vacuum' | 'ad' | 'lock';

/** 图标:以 (x, y) 为中心、边长 s 的方框里 */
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
    case 'slot':
      rr(ctx, -u * 0.8, -u * 0.5, u * 1.6, u * 1.0, u * 0.3);
      ctx.setLineDash([s * 0.14, s * 0.1]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(-u * 0.35, 0);
      ctx.lineTo(u * 0.35, 0);
      ctx.moveTo(0, -u * 0.35);
      ctx.lineTo(0, u * 0.35);
      ctx.stroke();
      break;
    case 'grab':
      // 一只手:手掌 + 四根手指
      rr(ctx, -u * 0.5, -u * 0.1, u * 1.0, u * 0.9, u * 0.3);
      ctx.fill();
      for (let i = 0; i < 4; i++) {
        rr(ctx, -u * 0.5 + i * u * 0.27, -u * 0.8 + (i === 0 || i === 3 ? u * 0.15 : 0), u * 0.2, u * 0.9, u * 0.1);
        ctx.fill();
      }
      break;
    case 'barrage':
      // 弹弓:Y 形叉 + 皮筋
      ctx.moveTo(0, u * 0.85);
      ctx.lineTo(0, u * 0.1);
      ctx.lineTo(-u * 0.6, -u * 0.7);
      ctx.moveTo(0, u * 0.1);
      ctx.lineTo(u * 0.6, -u * 0.7);
      ctx.stroke();
      ctx.beginPath();
      ctx.lineWidth = Math.max(1, s * 0.06);
      ctx.moveTo(-u * 0.6, -u * 0.7);
      ctx.lineTo(0, -u * 0.25);
      ctx.lineTo(u * 0.6, -u * 0.7);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -u * 0.25, u * 0.16, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'vacuum':
      // 大胃王:圆脑袋 + 张开的扁嘴
      ctx.arc(-u * 0.15, 0, u * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.fillStyle = '#f39a2e';
      ctx.moveTo(u * 0.3, -u * 0.25);
      ctx.lineTo(u * 0.95, -u * 0.5);
      ctx.lineTo(u * 0.5, 0);
      ctx.lineTo(u * 0.95, u * 0.5);
      ctx.lineTo(u * 0.3, u * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.fillStyle = THEME.white;
      ctx.arc(-u * 0.05, -u * 0.2, u * 0.13, 0, Math.PI * 2);
      ctx.fill();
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
  }
  ctx.restore();
}
