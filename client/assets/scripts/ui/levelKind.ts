// 三种关卡的标识（docs/09）：普通关、难关、超难关（关卡索引 config/game/levels.json 里每关写着 kind）。
// 难度起伏、颜色、图标、奖励都挂在关卡类型上；顶栏、开局横幅、选关页、主页的开始键、结算页都从这里取样式
import { Color, Node } from 'cc';
import type { LevelKind } from '../core/gameplay';
import * as Meta from '../core/meta/meta';
import * as Settle from '../core/meta/settle';
import { App } from '../services/app';
import { tr } from './i18n';
import { at, box, hex, img, plate, resizePlate, text, textWidth } from './kit';

export type { LevelKind };

export interface KindStyle {
  /** 小牌子的底（三宫格，./run.sh theme 生成的 f_tag_*）；图标 icon/kind_* */
  tag: string;
  /** 选关页的圆牌 */
  node: string;
  icon: string;
  /** 顶栏关卡号的描边 */
  outline: Color;
  label: string;
  banner: string;
}

export const KIND_STYLE: Record<'hard' | 'boss', KindStyle> = {
  hard: { tag: 'skin/f_tag_hard', node: 'skin/f_node_orange', icon: 'icon/kind_hard', outline: hex('#8F2A13'), label: 'UI_CHALLENGE_TAG', banner: 'UI_BANNER_HARD' },
  boss: { tag: 'skin/f_tag_boss', node: 'skin/f_node_purple', icon: 'icon/kind_boss', outline: hex('#4A2C7A'), label: 'UI_TAG_SUPER', banner: 'UI_BANNER_SUPER' },
};

/** 第 level 关是哪一种（关卡索引里写着） */
export function levelKind(level: number): LevelKind {
  return App.config.kindOf(Meta.levelFile(level, App.config.levelCount));
}

/** 这一关过关给几个金币：玩法给了（关卡的 reward.coins）用它；economy.json 配了 coinsPerPot 按目标数（排序玩法的盆数）算；都没有按 levelCoins / challengeCoins / bossCoins */
export function kindCoins(kind: LevelKind, coins?: number, pots = 0): number {
  return Settle.baseCoins(App.config.eco, kind, pots, coins);
}

/** 关卡的目标数（排序玩法的 target = 要收几盆；别的玩法没有就是 0） */
export function potsOf(lv: unknown): number {
  if (typeof lv !== 'object' || lv === null) return 0;
  const t = (lv as { target?: unknown }).target;
  return typeof t === 'number' ? t : 0;
}

/** 小牌子：纯色圆头小条，左边白色图标、右边白字；宽度跟着字走 */
export function kindTag(parent: Node, kind: 'hard' | 'boss', h = 40, name = 'kindTag'): Node {
  const st = KIND_STYLE[kind];
  const n = plate(parent, st.tag, h * 3, h, name);
  const fs = Math.round(h * 0.55);
  const label = text(n, tr(st.label), fs, { align: 'left', outline: null });
  const ic = h * 0.82;
  const pad = h * 0.32;
  const w = Math.ceil(pad + ic + 6 + textWidth(label) + pad * 1.2);
  resizePlate(n, w, h);
  at(img(n, st.icon, ic, ic, 'icon'), -w / 2 + pad + ic / 2, 0);
  at(label.node, -w / 2 + pad + ic + 6, 1);
  return n;
}

/** 开局横幅：大图标 + 「困难关卡！」+ 一行「过关 60 金币」（doubled：首次通关金币翻倍，写翻倍后的数），同色的长条 */
export function kindBanner(parent: Node, kind: 'hard' | 'boss', coins?: number, doubled = false, pots = 0): Node {
  const st = KIND_STYLE[kind];
  const n = box('kindBanner', parent, 640, 150);
  const bar = plate(n, st.tag, 640, 150, 'bar');
  const title = text(bar, tr(st.banner), 48, { align: 'left', outline: null });
  const c = kindCoins(kind, coins, pots) * (doubled ? 2 : 1);
  const sub = text(bar, doubled ? tr('UI_BANNER_COINS_X2', c) : tr('UI_BANNER_COINS', c), 26, { align: 'left', outline: null });
  const w = Math.max(520, Math.ceil(64 + 20 + Math.max(textWidth(title), textWidth(sub)) + 96));
  resizePlate(bar, w, 150);
  const left = -w / 2 + 48;
  at(img(bar, st.icon, 64, 64, 'icon'), left + 32, 0);
  at(title.node, left + 64 + 20, 20);
  at(sub.node, left + 64 + 20, -34);
  return n;
}
