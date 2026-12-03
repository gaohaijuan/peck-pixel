// 蚂蚁搬糖的数据结构（docs/01 第 1–3 节、docs/levels-format.md 第 6 节）。纯类型，不依赖引擎。
import type { LevelBase } from '../../../core/gameplay';

/**
 * 方块色的字符：第 k 个字符 = 主题表 pieces[k]（config/theme.json），所有关卡共用同一套颜色。
 * 关卡里 art 的每个字符就是一格方糖的颜色，'.' 是空格。运行时颜色编号 = 下标 + 1（0 = 空）
 */
export const CHARS = '0123456789ab';
/** 运行时一共有几种颜色（编号 1..N_COLORS） */
export const N_COLORS = CHARS.length;

/** 托盘里的一个盒子：c 是颜色字符，n 是盒里几只蚂蚁 = 能搬几口 */
export interface CrateDef {
  c: string;
  n: number;
  /** 问号盒：排到最前排才翻开 */
  hidden?: boolean;
  /** 连体盒：同一个编号的两个盒子连在一起（相邻两列的同一排） */
  chain?: number;
}

/** 一关（config/game/antsort/levels/level_XXXX.json） */
export interface AntLevel extends LevelBase {
  /** 造型名（关卡画的英文名，art/raw/levels/figures_XX.json 里的） */
  name: string;
  /** 像素画：一行一个字符串，字符见 CHARS，'.' 空 */
  art: string[];
  /** 冰块遮罩：和 art 同尺寸，'#' = 这一格结冰（要搬两口） */
  ice?: string[];
  /** 托盘：trayCols 列，每列下标 0 是最前排 */
  tray: CrateDef[][];
  /** 参考解：依次拿第几列（每拿一个等蚂蚁忙完） */
  solution?: number[];
}

// ---------------------------------------------------------------- 运行时

export interface Crate {
  id: number;
  /** 颜色编号（1 起） */
  c: number;
  /** 还没出发的蚂蚁数 */
  n: number;
  total: number;
  hidden: boolean;
  /** 连体盒编号，0 = 不是 */
  chain: number;
  /** 离下一只蚂蚁出发还有几个 tick */
  cd: number;
}

export interface Critter {
  id: number;
  c: number;
  crateId: number;
  /** 目标格（画板下标） */
  target: number;
  /** 从门口到目标格的路径（画板下标）；回程原路返回 */
  path: number[];
  /** 已走路程（格） */
  p: number;
  /** 总路程（格） */
  len: number;
  phase: 'out' | 'bite' | 'back';
  wait: number;
  /** 回程背着的东西：0 空手，1 方糖，2 冰碴 */
  carry: 0 | 1 | 2;
}

export type GameStatus = 'playing' | 'won' | 'stuck';

/** 规则核心发给界面的事件（界面每帧取走播动画；规则不依赖它） */
export type CoreEvent =
  | { t: 'pick'; crate: Crate; col: number; row: number }
  | { t: 'reveal'; crate: Crate }
  | { t: 'dispatch'; critter: Critter; slot: number }
  | { t: 'bite'; cell: number; c: number; removed: boolean }
  | { t: 'home'; critter: Critter }
  | { t: 'crateEmpty'; crate: Crate }
  | { t: 'crateLeave'; crate: Crate; slot: number }
  | { t: 'zap'; cell: number; c: number; by: 'barrage' | 'vacuum' }
  | { t: 'slotAdded' }
  | { t: 'undo' }
  | { t: 'won' }
  | { t: 'stuck' };
