// 果园 Flower Sort 的 game/props.ts 原样搬来（docs/gameplay-block.md）：只改了 import 路径、类型名（GameUiConfig → SortUiConfig）和图的键名（ui/flower、ui/pot、ui/board → ui/game/s_*，出图前是程序画的占位，换图照键名放 PNG）。
// 场地道具和结算花架（Codex 出的位图，ui/board/*；原图和提示词在 art/raw 之外的 art/approved/board/，规格 docs/ux/game.md、result.md）：
// 竹竿、满盆的花、收成花廊（九宫格底板 + 页签 + 一格格的盆）、藤蔓锁（叶丛 + 木牌）、吉祥物。花用 draw.ts 的 drawFlower（同一套图）。
import { Node, Sprite } from 'cc';
import type { SortUiConfig } from '../../core/sort/config';
import { at, box, hex, img, opacity, slice, text } from '../../ui/kit';
import { artIndex, currentTheme, drawFlower, isCoin, POT_ASPECT } from './draw';

type FlowerCfg = SortUiConfig['flowers'];

/** 各张图的高宽比（切图后量的） */
export const BEAM_ASPECT = 120 / 1200;
const VINE_ASPECT = 306 / 192;
const PLAQUE_ASPECT = 197 / 192;
export const TAB_ASPECT = 179 / 600;

/**
 * 满盆的花（Codex 出图 ui/pot/full_<颜色号>）：和绳上的盆同一个造型，盆里开满这种花。
 * potW 是盆沿的宽（和绳上的盆一样宽）；图里盆沿宽占图宽的 159/256，盆底在图高的 0.975
 */
const FULL_K = 256 / 159;
const FULL_BOTTOM = 0.975;
export function drawFullPot(parent: Node | null, color: number, potW: number, name = 'fullPot'): Node {
  const s = potW * FULL_K;
  // 主题轮换：满盆用「同色的盆 + 三个主题造型」拼（收猫得一盆猫，不是一盆花）
  if (currentTheme() && !isCoin(color) && color >= 0) return themedFullPot(parent, color, s, potW, name);
  return img(parent, isCoin(color) ? 'game/s_full_coin' : `game/s_full_${artIndex(color)}`, s, s, name);
}

/** 主题满盆：和满盆图一样大（s × s），盆沿宽 potW、盆底在图高的 FULL_BOTTOM，盆口上面堆三个主题造型 */
function themedFullPot(parent: Node | null, color: number, s: number, potW: number, name: string): Node {
  const n = box(name, parent, s, s);
  const potH = potW * POT_ASPECT;
  const bottom = s / 2 - s * FULL_BOTTOM;
  const rim = bottom + potH;
  const k = potW * 0.62;
  const key = `game/theme_${currentTheme()}_${artIndex(color)}`;
  at(img(n, key, k, k, 'l'), -k * 0.52, rim + k * 0.22);
  at(img(n, key, k, k, 'r'), k * 0.52, rim + k * 0.22);
  at(img(n, key, k, k, 'm'), 0, rim + k * 0.62);
  at(img(n, `game/s_cup_${artIndex(color)}`, potW, potH, 'pot'), 0, bottom + potH / 2);
  return n;
}

/** 满盆的图中心比盆底高多少（盆底对齐时用） */
export function fullPotLift(potW: number): number {
  return potW * FULL_K * (FULL_BOTTOM - 0.5);
}

/**
 * 收成花廊的一格（盆底在节点原点，盆沿宽 w）：还没收到是一个淡淡的空盆，收到了是那种花的满盆。
 * 传 into 就在已有的节点上重画（收到时原地换画）
 */
export function propSlot(parent: Node | null, w: number, color = -1, into: Node | null = null): Node {
  const n = into ?? box('slot', parent, w, w);
  n.destroyAllChildren();
  if (color >= 0) at(drawFullPot(n, color, w), 0, fullPotLift(w));
  else {
    const h = w * (176 / 200);
    const e = img(n, 'game/s_cup_park', w, h, 'empty');
    at(e, 0, h / 2);
    opacity(e).opacity = 110;
  }
  return n;
}

/**
 * 藤蔓锁（docs/01 的「藤蔓锁」）：叶丛一团团叠满整根绳，中间挂一块木牌。木牌上：指定颜色的锁画那种花，
 * 不限颜色的锁（color < 0，累计收够 need 盆）写盆数。
 * 节点原点是绳的列中心；ys 是每一格的中心 y（从上到下），plaqueY 是木牌的 y，colW、flower 是列宽和花的直径
 */
export function propVine(parent: Node, ys: number[], top: number, colW: number, flower: number, plaqueY: number, color: number, need: number, fc: FlowerCfg): Node {
  const n = box('lock', parent, colW, 10);
  const w = colW * 0.86;
  const h = w * VINE_ASPECT;
  // 从竹竿下面一直叠到最后一格：每团叶子之间压一半，左右翻着放，看起来是一整根藤
  const bottom = ys[ys.length - 1] - flower * 0.45;
  const step = h * 0.5;
  let i = 0;
  for (let y = top - h * 0.4; y > bottom; y -= step, i++) {
    const v = img(n, 'game/s_vine', w, h, `v${i}`);
    at(v, (i % 2 ? 1 : -1) * colW * 0.03, y);
    if (i % 2) v.setScale(-1, 1, 1);
  }
  const ps = flower * 1.02;
  const plaque = img(n, 'game/s_plaque', ps, ps * PLAQUE_ASPECT, 'plaque');
  at(plaque, 0, plaqueY);
  if (color >= 0) at(drawFlower(plaque, color, ps * 0.6, fc, 'need'), 0, -ps * 0.02);
  else at(text(plaque, String(need), Math.round(ps * 0.46), { color: hex('#7A4A1E'), outline: null }).node, 0, -ps * 0.02);
  return n;
}

/** 收成花廊的底板（九宫格拉伸，中心在节点原点） */
export function propShelf(parent: Node, w: number, h: number): Node {
  return slice(parent, 'game/s_shelf', w, h, 'shelf');
}

/** 收成花廊上方居中的页签（中心在节点原点，宽 w） */
export function propTab(parent: Node, w: number): Node {
  return img(parent, 'game/s_tab', w, w * TAB_ASPECT, 'tab');
}

/** 吉祥物（小刺猬园丁，结算页用）：pose 只有 cheer 欢呼（挥手、沮丧两张没地方用，删了）；宽高 s，中心在节点原点 */
export function propMascot(parent: Node, pose: 'cheer', s: number): Node {
  const n = img(parent, `card/m_${pose}`, s, s, 'mascot');
  (n.getComponent(Sprite) as Sprite).sizeMode = Sprite.SizeMode.CUSTOM;
  return n;
}
