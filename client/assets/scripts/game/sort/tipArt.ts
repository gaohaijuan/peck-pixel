// 果园 game/tipArt.ts 原样搬来（只改 import 和配置的取法：App.config.ui → sortUi()）。
// 新玩法说明的配图（docs/09 第 9 节「玩法说明」、docs/01 的「新玩法说明」）：不出新图，用场上同一套贴图
// （横板、绳、篮子、水果、纸袋、藤蔓锁、冰、阳光）拼一小块场地，一个说明一幅。弹窗和设置里的玩法说明共用
import { Color, Graphics, Node, tween } from 'cc';
import { sortUi } from './cfg';
import { at, box } from '../../ui/kit';
import { drawBeam, drawFlower, drawFrost, drawIce, drawKnot, drawPot, drawRope, drawSunGlow, POT_ASPECT, RAIL_K, RAIL_SEAT, railDrop } from './draw';
import { propVine } from './props';

/** 一根绳：x 是列中心；fruit 从上往下（-1 是纸袋）；pot 是篮子颜色；ice 是冻住的格；lock 是藤蔓锁（color < 0 写 need） */
interface Col {
  x: number;
  cap: number;
  pot: number;
  fruit: number[];
  ice?: number[];
  frozenPot?: boolean;
  sun?: boolean;
  /** 绑结：上面那颗的下标 */
  tie?: number[];
  lock?: { color: number; need: number };
}

/** 一排场地的尺寸：f 是水果直径，其余按场上的比例（config/game_ui.json 的 board）推出来 */
function geo(f: number) {
  const b = sortUi().board;
  const cellH = f * b.cellOfFlower;
  const potW = f * 1.4;
  const beamH = f * 0.42;
  return { f, cellH, potW, potH: potW * POT_ASPECT, beamH, colW: f / b.flowerOfCol, ropeTop: f * 0.3, tail: cellH * b.tailOfCell };
}
type Geo = ReturnType<typeof geo>;

/** 一排的高度（篮子顶到最长那根绳的绳尾） */
function rowH(g: Geo, cap: number): number {
  return g.potH + g.beamH + g.ropeTop + g.cellH * cap + g.tail;
}

/** 画一排：top 是篮子顶的 y；返回每根绳第 k 格的 y */
function row(parent: Node, cols: Col[], g: Geo, top: number): (k: number) => number {
  const fc = sortUi().flowers;
  const beamY = top - g.potH - g.beamH / 2;
  const potY = beamY + g.beamH / 2 - g.beamH * RAIL_K * RAIL_SEAT + g.potH / 2;
  const cellY = (k: number): number => beamY - g.beamH / 2 - g.ropeTop - g.cellH / 2 - k * g.cellH;
  const xs = cols.map((c) => c.x);
  const w = Math.max(...xs) - Math.min(...xs) + g.colW;
  at(drawBeam(parent, w, g.beamH, fc, xs, []), (Math.max(...xs) + Math.min(...xs)) / 2, beamY);
  for (const c of cols) {
    const root = box('col', parent, g.colW, 10);
    at(root, c.x, 0);
    const ropeTop = beamY - g.beamH / 2 - railDrop(g.beamH) + 3;
    const len = ropeTop - (cellY(c.cap - 1) - g.cellH / 2 - g.tail);
    if (c.sun) {
      const sun = drawSunGlow(root, g.potW * sortUi().board.sunGlow);
      at(sun, 0, potY);
      tween(sun).by(8, { angle: -360 }).repeatForever().start();
    }
    at(drawRope(root, len, c.pot, fc), 0, ropeTop);
    const pot = drawPot(root, g.potW, c.pot, fc);
    at(pot, 0, potY);
    if (c.frozenPot) at(drawFrost(pot, g.potW * 0.92, g.potH * 0.8), 0, 0);
    const nodes = c.fruit.map((col, k) => {
      const n = drawFlower(root, col, g.f, fc, `f${k}`);
      at(n, 0, cellY(k));
      if (c.ice?.includes(k)) drawIce(n, g.f * 1.04);
      return n;
    });
    for (const k of c.tie ?? []) if (nodes[k]) at(drawKnot(nodes[k], g.f, g.cellH), 0, -g.cellH / 2);
    if (c.lock) {
      const ys = Array.from({ length: c.cap }, (_, k) => cellY(k));
      propVine(root, ys, beamY - g.beamH / 2 - railDrop(g.beamH), g.colW, g.f, cellY(Math.floor((c.cap - 1) / 2)), c.lock.color, c.lock.need, fc);
    }
  }
  return cellY;
}

const ARROW = new Color(255, 255, 255, 255);
const ARROW_EDGE = new Color(122, 74, 30, 255);

/** 弧形箭头（从 a 到 b，bend 是弧顶离连线中点多远，正数鼓向 a→b 的左手边；both 两头都有箭头），白芯棕边，和场上的提示同色系 */
function arrow(parent: Node, ax: number, ay: number, bx: number, by: number, bend: number, both = false): Node {
  const n = box('arrow', parent, 10, 10);
  const g = n.addComponent(Graphics);
  // 弧顶往连线的左法线方向（从 a 看向 b 的左手边）鼓 bend
  const L = Math.hypot(bx - ax, by - ay) || 1;
  const mx = (ax + bx) / 2 - ((by - ay) / L) * bend;
  const my = (ay + by) / 2 + ((bx - ax) / L) * bend;
  const head = (tx: number, ty: number, fx: number, fy: number, s: number): void => {
    const a = Math.atan2(ty - fy, tx - fx);
    g.moveTo(tx, ty);
    g.lineTo(tx - s * Math.cos(a - 0.5), ty - s * Math.sin(a - 0.5));
    g.moveTo(tx, ty);
    g.lineTo(tx - s * Math.cos(a + 0.5), ty - s * Math.sin(a + 0.5));
  };
  const stroke = (w: number, c: Color): void => {
    g.lineWidth = w;
    g.strokeColor = c;
    g.lineCap = Graphics.LineCap.ROUND;
    g.lineJoin = Graphics.LineJoin.ROUND;
    g.moveTo(ax, ay);
    g.quadraticCurveTo(mx, my, bx, by);
    head(bx, by, mx, my, 18);
    if (both) head(ax, ay, mx, my, 18);
    g.stroke();
  };
  stroke(12, ARROW_EDGE);
  stroke(6, ARROW);
  return n;
}

/** 配图能用的最大范围（宽 × 高），中心在节点原点 */
export const TIP_ART_W = 400;
export const TIP_ART_H = 210;

/** 说明 key 对应的配图；没有配图的 key 返回 null（调用方用星星） */
export function tipArt(parent: Node, key: string): Node | null {
  const n = box(`art_${key}`, parent, TIP_ART_W, TIP_ART_H);
  const top = TIP_ART_H / 2;
  switch (key) {
    case 'TIP_DRAG': {
      // 右边绳尾的苹果拖到左边苹果下面：左边就挂满了
      const g = geo(42);
      const y = row(n, [{ x: -75, cap: 2, pot: 0, fruit: [0] }, { x: 75, cap: 2, pot: 1, fruit: [1, 0] }], g, top);
      arrow(n, 75 - g.f * 0.6, y(1), -75 + g.f * 0.6, y(1), -34);
      break;
    }
    case 'TIP_HIDDEN': {
      // 绳尾的纸袋只能挪到空绳
      const g = geo(42);
      const y = row(n, [{ x: -75, cap: 2, pot: 2, fruit: [2, -1] }, { x: 75, cap: 2, pot: 3, fruit: [] }], g, top);
      arrow(n, -75 + g.f * 0.6, y(1), 75 - g.f * 0.3, y(0), 34);
      break;
    }
    case 'TIP_LOCK': {
      // 左边收一篮葡萄，右边牌子上画着葡萄的藤蔓锁就开
      const g = geo(42);
      row(n, [{ x: -75, cap: 2, pot: 4, fruit: [4, 4] }, { x: 75, cap: 2, pot: 5, fruit: [], lock: { color: 4, need: 1 } }], g, top);
      break;
    }
    case 'TIP_LOCK_COUNT': {
      const g = geo(42);
      row(n, [{ x: -75, cap: 2, pot: 1, fruit: [1, 1] }, { x: 75, cap: 2, pot: 6, fruit: [], lock: { color: -1, need: 3 } }], g, top);
      break;
    }
    case 'TIP_SWAP': {
      // 两串接不上的水果对调
      const g = geo(42);
      const y = row(n, [{ x: -75, cap: 2, pot: 0, fruit: [0, 2] }, { x: 75, cap: 2, pot: 2, fruit: [3, 1] }], g, top);
      arrow(n, -75 + g.f * 0.6, y(1), 75 - g.f * 0.6, y(1), 30, true);
      break;
    }
    case 'TIP_ICE': {
      // 冻住的水果和篮子收不了；右边发光的阳光篮装满就全化
      const g = geo(42);
      row(n, [{ x: -75, cap: 2, pot: 7, fruit: [7, 3], ice: [1], frozenPot: true }, { x: 75, cap: 2, pot: 3, fruit: [3], sun: true }], g, top);
      break;
    }
    case 'TIP_TIE': {
      // 绳尾绑着的一对混色果子只能一起挪：挪到空绳上麻绳就断
      const g = geo(34);
      const y = row(n, [{ x: -75, cap: 3, pot: 3, fruit: [3, 5, 1], tie: [1] }, { x: 75, cap: 3, pot: 5, fruit: [] }], g, top);
      arrow(n, -75 + g.f * 0.6, y(1.5), 75 - g.f * 0.3, y(0.5), 34);
      break;
    }
    case 'TIP_CAP': {
      // 长短不一的绳，各自挂满就收
      const g = geo(34);
      row(n, [{ x: -110, cap: 1, pot: 8, fruit: [8] }, { x: 0, cap: 2, pot: 5, fruit: [5, 5] }, { x: 110, cap: 3, pot: 9, fruit: [9, 9] }], g, top);
      break;
    }
    case 'TIP_ROWS': {
      // 上下两排，跨排也能挪
      const g = geo(22);
      const h = rowH(g, 2);
      const gap = (TIP_ART_H - 2 * h) / 2;
      const y1 = row(n, [{ x: -60, cap: 2, pot: 6, fruit: [6, 1] }, { x: 60, cap: 2, pot: 4, fruit: [4] }], g, top);
      const y2 = row(n, [{ x: -60, cap: 2, pot: 1, fruit: [1] }, { x: 60, cap: 2, pot: 8, fruit: [8, 8] }], g, top - h - gap);
      arrow(n, -60 - g.f * 0.7, y1(1), -60 - g.f * 0.7, y2(1) + g.f * 0.2, -26);
      break;
    }
    default:
      n.destroy();
      return null;
  }
  return n;
}
