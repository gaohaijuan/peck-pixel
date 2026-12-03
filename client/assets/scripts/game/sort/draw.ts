// 果园 Flower Sort 的 game/draw.ts 原样搬来（docs/gameplay-block.md）：只改了 import 路径、类型名（GameUiConfig → SortUiConfig）和图的键名（ui/flower、ui/pot、ui/board → ui/game/s_*，出图前是程序画的占位，换图照键名放 PNG）。
// 花串串的画法（规格 docs/ux/game.md）：花和花盆读 Codex 出的图（ui/flower、ui/pot）；竹竿读图、麻绳结代码画；
// 绳、落点圈、提示框代码画。藤篮、叶托、藤蔓锁、收成花廊、结算花架这些位图道具在 props.ts。
// 画的时候用「设计稿坐标」（y 向下），由 Pen 换成节点坐标（y 向上），所以路径可以直接照设计稿抄。
import { Color, Graphics, Node, Sprite, UITransform } from 'cc';
import type { SortUiConfig } from '../../core/sort/config';
import { sortUi } from './cfg';
import { at, box, hex, img, opacity, slice, text } from '../../ui/kit';
import { frame } from '../../ui/res';

type FlowerCfg = SortUiConfig['flowers'];

/** 颜色混白：k = 0 原色，1 纯白 */
export function lighten(c: Color, k: number): Color {
  return new Color(c.r + (255 - c.r) * k, c.g + (255 - c.g) * k, c.b + (255 - c.b) * k, c.a);
}

export function darken(c: Color, k: number): Color {
  return new Color(c.r * (1 - k), c.g * (1 - k), c.b * (1 - k), c.a);
}

export function alpha(c: Color, a: number): Color {
  return new Color(c.r, c.g, c.b, a);
}

const WHITE = new Color(255, 255, 255, 255);
const KAPPA = 0.5523;

/** 带平移、缩放、旋转的画笔：坐标按设计稿写（y 向下，角度顺时针），落到 Graphics 上时翻成 y 向上 */
class Pen {
  private c: number;
  private s: number;

  constructor(
    readonly g: Graphics,
    private ox = 0,
    private oy = 0,
    private k = 1,
    private deg = 0,
  ) {
    const a = (deg * Math.PI) / 180;
    this.c = Math.cos(a);
    this.s = Math.sin(a);
  }

  private px(x: number, y: number): number {
    return (x * this.c - y * this.s) * this.k + this.ox;
  }

  private py(x: number, y: number): number {
    return (x * this.s + y * this.c) * this.k + this.oy;
  }

  /** 设计稿坐标 (x, y) 在节点里的位置；k 是当前的缩放、deg 是当前的转角（往节点上挂图片子节点用） */
  place(x: number, y: number): { x: number; y: number; k: number; deg: number } {
    return { x: this.px(x, y), y: -this.py(x, y), k: this.k, deg: this.deg };
  }

  /** 在当前画笔里再挪、再缩放、再转 */
  sub(dx: number, dy: number, k = 1, deg = 0): Pen {
    return new Pen(this.g, this.px(dx, dy), this.py(dx, dy), this.k * k, this.deg + deg);
  }

  M(x: number, y: number): this {
    this.g.moveTo(this.px(x, y), -this.py(x, y));
    return this;
  }

  L(x: number, y: number): this {
    this.g.lineTo(this.px(x, y), -this.py(x, y));
    return this;
  }

  C(x1: number, y1: number, x2: number, y2: number, x: number, y: number): this {
    this.g.bezierCurveTo(this.px(x1, y1), -this.py(x1, y1), this.px(x2, y2), -this.py(x2, y2), this.px(x, y), -this.py(x, y));
    return this;
  }

  Q(x1: number, y1: number, x: number, y: number): this {
    this.g.quadraticCurveTo(this.px(x1, y1), -this.py(x1, y1), this.px(x, y), -this.py(x, y));
    return this;
  }

  Z(): this {
    this.g.close();
    return this;
  }

  ellipse(cx: number, cy: number, rx: number, ry: number): this {
    const kx = rx * KAPPA;
    const ky = ry * KAPPA;
    return this.M(cx + rx, cy)
      .C(cx + rx, cy + ky, cx + kx, cy + ry, cx, cy + ry)
      .C(cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy)
      .C(cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry)
      .C(cx + kx, cy - ry, cx + rx, cy - ky, cx + rx, cy)
      .Z();
  }

  circle(cx: number, cy: number, r: number): this {
    return this.ellipse(cx, cy, r, r);
  }

  /** 圆角矩形（x、y 是左上角） */
  rr(x: number, y: number, w: number, h: number, r: number): this {
    r = Math.min(r, w / 2, h / 2);
    return this.M(x + r, y)
      .L(x + w - r, y)
      .Q(x + w, y, x + w, y + r)
      .L(x + w, y + h - r)
      .Q(x + w, y + h, x + w - r, y + h)
      .L(x + r, y + h)
      .Q(x, y + h, x, y + h - r)
      .L(x, y + r)
      .Q(x, y, x + r, y)
      .Z();
  }

  fill(c: Color): this {
    this.g.fillColor = c;
    this.g.fill();
    return this;
  }

  stroke(c: Color, w: number, round = true): this {
    this.g.strokeColor = c;
    this.g.lineWidth = w * this.k;
    this.g.lineCap = round ? Graphics.LineCap.ROUND : Graphics.LineCap.BUTT;
    this.g.lineJoin = Graphics.LineJoin.ROUND;
    this.g.stroke();
    return this;
  }
}

function pen(parent: Node | null, name: string, w = 0, h = 0): Graphics {
  return box(name, parent, w, h).addComponent(Graphics);
}

// ---------------------------------------------------------------- 花

// 花和花盆是 Codex 出的位图（art/approved/board/，切图 client/tools/art/cut_sheet.py，规格 docs/ux/game.md）：
// 每种花同一套画法、外径一样（ui/flower/f_0 …，问号花 f_hidden；种数 = game_ui.json 的 flowers.kinds），花盆同一个造型（ui/pot/pot_0 …，白盆 pot_park）。
// 图里的花占画面 94%，所以节点比要的直径大一点，看到的花正好是 s。

const FLOWER_FILL = 0.94;
/** 花盆图的高宽比 */
export const POT_ASPECT = 162 / 200;

/** 第 color 种花的颜色（绳子、粒子用；和花盆图的颜色一致） */
function kindOf(fc: FlowerCfg, color: number): { petal: string } {
  return fc.kinds[color % fc.kinds.length];
}

/** 存钱罐那根绳的颜色（金色） */
export const COIN_ROPE = '#F2B705';

/** 存钱罐奖励关（docs/01 4.14）：这一关哪种颜色换成金币和存钱罐；-1 = 没有。开局时 gameView 设，下一局开局重设 */
let coinColor = -1;
export function setCoinColor(c: number): void {
  coinColor = c;
}
/** 主题轮换（docs/01 4.18）：这一局的花换成哪种主题造型；'' = 不换。开局时 gameView 设 */
let theme = '';
export function setTheme(t: string): void {
  theme = t;
}
export function currentTheme(): string {
  return theme;
}

/** 这种颜色画成金币 / 存钱罐吗 */
export function isCoin(color: number): boolean {
  return color >= 0 && color === coinColor;
}

/** 颜色号对应第几张花、盆的图（ui/flower/f_<n>、ui/pot/pot_<n>、full_<n>）：有几种花看 game_ui.json 的 flowers.kinds */
export function artIndex(color: number): number {
  return color % sortUi().flowers.kinds.length;
}

function flowerKey(color: number): string {
  if (isCoin(color)) return 'game/s_item_coin';
  if (theme && color >= 0) return `game/theme_${theme}_${artIndex(color)}`;
  return color >= 0 ? `game/s_item_${artIndex(color)}` : 'game/s_item_hidden';
}

/**
 * 一朵花（中心在节点原点，看到的直径 s）：每种颜色各是一种认得出的花（docs/01 第 3 节）。
 * color < 0 = 问号花（灰色的花上一个「?」）
 */
export function drawFlower(parent: Node | null, color: number, s: number, _fc: FlowerCfg, name = 'flower'): Node {
  const n = img(parent, flowerKey(color), s / FLOWER_FILL, s / FLOWER_FILL, name);
  if (color < 0) {
    const q = text(n, '?', Math.round(s * 0.5), { color: hex('#FFFFFF'), outline: hex('#7C8594'), outlineWidth: 4 });
    // 纸袋（f_hidden）是侧着的：正面在图的右下（上面一截是折口、左边一条是侧面），问号放在正面中间（用户 2026-11-30：「纸袋上的问号没居中」）
    at(q.node, s * 0.097, -s * 0.09);
  }
  return n;
}

// ---------------------------------------------------------------- 盆、竹竿、绳

/**
 * 花盆（中心在节点原点，宽 w，高 w × POT_ASPECT）：彩盆肚子上一朵小花，表示要收的花（不靠颜色也认得出）；
 * color < 0 = 暂存绳的白盆，什么都不画
 */
export function drawPot(parent: Node | null, w: number, color: number, fc: FlowerCfg, name = 'pot'): Node {
  const h = w * POT_ASPECT;
  const n = img(parent, isCoin(color) ? 'game/s_cup_coin' : color >= 0 ? `game/s_cup_${artIndex(color)}` : 'game/s_cup_park', w, h, name);
  if (color >= 0) {
    const disc = img(n, 'kit/circle_white', w * 0.44, w * 0.44, 'disc');
    at(disc, 0, -h * 0.14);
    opacity(disc).opacity = 150;
    at(drawFlower(n, color, w * 0.36, fc, 'mark'), 0, -h * 0.14);
  }
  return n;
}

/** 横板图显示的高 = beamH × RAIL_K（上沿对齐 beamH 的上沿，多出来的往下长） */
export const RAIL_K = 1.35;
/**
 * 篮子站在横板上表面的哪儿：从图的上沿往下 RAIL_SEAT × 图高（横板图上面 47% 是看得见的上表面、下面是前沿厚边）。
 * 篮子画在横板前面、篮底落在上表面中间偏后（用户 2026-11-30：「篮子没放在木板上，而是叠到后边去了」）
 */
export const RAIL_SEAT = 0.28;
/** 横板图的下沿比 beamH 的下沿低多少（绳从这里垂下来） */
export function railDrop(h: number): number {
  return h * (RAIL_K - 1);
}

/**
 * 竹竿横梁（中心在节点原点，长 w 粗 h）：竹子是图，每根绳挂的地方（xs）代码画一圈麻绳
 */
export function drawBeam(parent: Node | null, w: number, h: number, _fc: FlowerCfg, _xs: number[], _nodes: number[], name = 'beam'): Node {
  // 横梁是 Codex 出的蜂蜜色木头横架（ui/board/rail，art/briefs/rail-rope.md）：九宫格横向拉，两头圆润的收口不变形；
  // 绳子直接从横梁底下垂下来，不画扎带（用户 2026-11-23：「那个连接也没用」）
  const n = box(name, parent, w, h);
  // 图比 beamH 粗一些、多出来的往下长（上沿不动）：横架要压得住一排盆（beamH 只管花的位置）
  const rh = h * RAIL_K;
  at(slice(n, 'game/s_rail', w, rh, 'rail'), 0, -(rh - h) / 2);
  return n;
}

/** 绳子显示多粗 */
const ROPE_W = 14;

/**
 * 一根绳（顶在节点原点，往下垂 len）：Codex 画的白色扭股绳（ui/board/rope）按长度平铺、不拉伸，
 * 绳尾一个结加一撮流苏（ui/board/rope_end），整根按盆色染色。color < 0 = 白绳
 */
export function drawRope(parent: Node | null, len: number, color: number, fc: FlowerCfg, name = 'line'): Node {
  const c = color < 0 ? hex(fc.parkLine) : isCoin(color) ? hex(COIN_ROPE) : hex(kindOf(fc, color).petal);
  const n = box(name, parent, ROPE_W, len);
  const f = frame('game/s_rope');
  const tw = f ? f.originalSize.width : 48;
  const k = ROPE_W / tw;
  const line = box('cord', n, tw, len / k);
  (line.getComponent(UITransform) as UITransform).setAnchorPoint(0.5, 1);
  line.setScale(k, k, 1);
  const sp = line.addComponent(Sprite);
  sp.type = Sprite.Type.TILED;
  sp.sizeMode = Sprite.SizeMode.CUSTOM;
  sp.spriteFrame = f;
  sp.color = c;
  // 绳尾的结：图的上端留了一小截绳，接在绳的末端；结比绳粗，整体按绳粗的 0.8 缩一点，不抢花的戏
  const ef = frame('game/s_rope_end');
  const ek = k * 0.8;
  const ew = ef ? ef.originalSize.width * ek : ROPE_W * 2;
  const eh = ef ? ef.originalSize.height * ek : ROPE_W * 3;
  const end = img(n, 'game/s_rope_end', ew, eh, 'end');
  (end.getComponent(UITransform) as UITransform).setAnchorPoint(0.5, 1);
  (end.getComponent(Sprite) as Sprite).color = c;
  at(end, 0, -len + 4);
  return n;
}

// ---------------------------------------------------------------- 冰冻、阳光（docs/01 1.6；代码画，半透明的冰用不了品红底抠图）

const ICE = new Color(170, 225, 255, 255);

/** 冰壳：罩在冰冻花上的半透明淡蓝圆角方块，白边、两道斜高光，直径 d */
export function drawIce(parent: Node | null, d: number, name = 'ice'): Node {
  const g = pen(parent, name, d, d);
  const h = d / 2;
  g.fillColor = alpha(ICE, 120);
  g.roundRect(-h, -h, d, d, d * 0.22);
  g.fill();
  g.strokeColor = alpha(WHITE, 210);
  g.lineWidth = Math.max(2, d * 0.045);
  g.roundRect(-h, -h, d, d, d * 0.22);
  g.stroke();
  g.lineCap = Graphics.LineCap.ROUND;
  g.strokeColor = alpha(WHITE, 190);
  g.lineWidth = Math.max(3, d * 0.07);
  g.moveTo(-h * 0.55, h * 0.15);
  g.lineTo(-h * 0.15, h * 0.55);
  g.stroke();
  g.lineWidth = Math.max(2, d * 0.04);
  g.moveTo(-h * 0.6, -h * 0.25);
  g.lineTo(h * 0.25, h * 0.6);
  g.stroke();
  return g.node;
}

/** 麻绳结的颜色（绑在一起的果子，docs/01 1.10）：浅麻色芯、深棕描边 */
export const TWINE = new Color(214, 170, 104, 255);
const TWINE_EDGE = new Color(122, 74, 30, 255);

/**
 * 绑在一起的果子（docs/01 1.10）：两颗果子中间一个麻绳结——两股麻绳交叉缠住上下两颗、中间打个结、垂两根短头。
 * d 是果子直径，gap 是上下两颗中心的距离；节点原点在两颗中间（挂在上面那颗下面 gap/2 处，跟着它一起拖）
 */
export function drawKnot(parent: Node | null, d: number, gap: number, name = 'knot'): Node {
  const g = pen(parent, name, d, gap);
  const w = d * 0.2;
  const h = gap * 0.42;
  const strands = (lw: number, c: Color): void => {
    g.lineWidth = lw;
    g.strokeColor = c;
    g.lineCap = Graphics.LineCap.ROUND;
    g.moveTo(-w, h);
    g.quadraticCurveTo(w * 0.6, 0, -w * 0.9, -h);
    g.moveTo(w, h);
    g.quadraticCurveTo(-w * 0.6, 0, w * 0.9, -h);
    // 两根短头
    g.moveTo(0, -d * 0.04);
    g.lineTo(d * 0.16, -d * 0.16);
    g.moveTo(0, -d * 0.04);
    g.lineTo(-d * 0.12, -d * 0.19);
    g.stroke();
  };
  strands(Math.max(5, d * 0.12), TWINE_EDGE);
  strands(Math.max(3, d * 0.065), TWINE);
  g.fillColor = TWINE_EDGE;
  g.circle(0, 0, d * 0.105);
  g.fill();
  g.fillColor = TWINE;
  g.circle(0, d * 0.01, d * 0.07);
  g.fill();
  return g.node;
}

/** 冰冻盆：盖在盆上的一层半透明冰（宽 w 高 h，中心在节点原点），上沿一溜白霜 */
export function drawFrost(parent: Node | null, w: number, h: number, name = 'frost'): Node {
  const g = pen(parent, name, w, h);
  g.fillColor = alpha(ICE, 140);
  g.roundRect(-w / 2, -h / 2, w, h, h * 0.25);
  g.fill();
  g.strokeColor = alpha(WHITE, 220);
  g.lineWidth = Math.max(2, h * 0.05);
  g.roundRect(-w / 2, -h / 2, w, h, h * 0.25);
  g.stroke();
  g.fillColor = alpha(WHITE, 235);
  for (let k = 0; k < 5; k++) g.circle(-w * 0.36 + (k * w * 0.72) / 4, h / 2 - h * 0.06, h * 0.12);
  g.fill();
  return g.node;
}

/** 阳光盆后面的一圈光：十二道暖黄光芒，直径 d */
export function drawSunGlow(parent: Node | null, d: number, name = 'sun'): Node {
  const g = pen(parent, name, d, d);
  g.fillColor = alpha(new Color(255, 214, 64, 255), 110);
  const r0 = d * 0.3;
  const r1 = d / 2;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const b = a + Math.PI / 12;
    g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    g.lineTo(Math.cos((a + b) / 2) * r1, Math.sin((a + b) / 2) * r1);
    g.lineTo(Math.cos(b) * r0, Math.sin(b) * r0);
    g.close();
  }
  g.fill();
  g.fillColor = alpha(new Color(255, 236, 140, 255), 120);
  g.circle(0, 0, r0);
  g.fill();
  return g.node;
}

// ---------------------------------------------------------------- 落点圈、提示框

/** 落点圈：一圈虚线（8 段弧）加一层很淡的底，直径 d */
export function drawSpot(parent: Node | null, d: number, c: Color, name = 'spot'): Node {
  const g = pen(parent, name, d, d);
  g.fillColor = alpha(WHITE, 120);
  g.circle(0, 0, d / 2);
  g.fill();
  const lw = Math.max(3, d * 0.055);
  const seg = 8;
  g.lineCap = Graphics.LineCap.ROUND;
  for (const [col, width] of [[alpha(darken(c, 0.55), 130), lw + 4], [c, lw]] as const) {
    g.strokeColor = col;
    g.lineWidth = width;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2;
      g.arc(0, 0, d / 2 - lw / 2 - 2, a0, a0 + (Math.PI * 2 * 0.6) / seg, true);
      g.stroke();
    }
  }
  return g.node;
}

/** 提示框：圆角的描边框加一层很淡的底，圈住要拿的那一段花（宽 w 高 h，中心在节点原点） */
export function drawOutline(parent: Node | null, w: number, h: number, c: Color, name = 'outline'): Node {
  const g = pen(parent, name, w, h);
  const p = new Pen(g);
  const r = Math.min(w, h) * 0.46;
  p.rr(-w / 2, -h / 2, w, h, r).fill(alpha(c, 40));
  p.rr(-w / 2, -h / 2, w, h, r).stroke(alpha(darken(c, 0.45), 120), 9);
  p.rr(-w / 2, -h / 2, w, h, r).stroke(c, 5);
  return g.node;
}
