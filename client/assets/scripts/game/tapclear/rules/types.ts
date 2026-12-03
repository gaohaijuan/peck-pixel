// 示例玩法「点消方块」的数据结构（docs/01 第 1–3 节；玩法块，换玩法时整块替换，docs/gameplay-block.md）。
// 规则一句话：点一组两个以上相连的同色方块就消掉，上面的落下、顶上补新的；用规定步数收够目标就过关。
import type { LevelBase } from '../../../core/gameplay';

/** 格子里是什么：空洞（不属于棋盘）、空、颜色 0–5、木箱（障碍，旁边消除时砸开）、炸弹（大组合成，点了炸 3×3） */
export const VOID = -2;
export const EMPTY = -1;
export const CRATE = 100;
export const BOMB = 101;

export const MAX_COLORS = 6;
export const MIN_SIDE = 4;
export const MAX_W = 9;
export const MAX_H = 11;

export type Goal = { kind: 'color'; color: number; count: number } | { kind: 'crate'; count: number };

export interface DemoLevel extends LevelBase {
  w: number;
  h: number;
  /** 几种颜色（补块从这几种里随机） */
  colors: number;
  /** 步数 */
  moves: number;
  goals: Goal[];
  /**
   * 开局摆法（从上到下一行一个字符串）：0–5 或 r b y g p o = 颜色，# = 木箱，. = 空洞，? = 随机。
   * 不给 = 全部随机（按 seed）
   */
  layout?: string[];
  /** 一次消掉至少几块就在点的位置生出炸弹；0 = 这关没有炸弹 */
  special: number;
  /** 复活加几步 */
  revive: number;
  /** 星级：剩余步数占总步数的比例到 star3 三星、到 star2 两星，过关至少一星 */
  star3: number;
  star2: number;
}

export interface GoalState {
  kind: 'color' | 'crate';
  color: number;
  need: number;
  got: number;
}

export interface DemoState {
  level: DemoLevel;
  w: number;
  h: number;
  cells: number[];
  movesLeft: number;
  goals: GoalState[];
  /** 补块随机数的状态（mulberry32），存在局面里：续局、撤销、机器人克隆都带着它，补出来的块一样 */
  rng: number;
  steps: number;
  revived: number;
  status: 'playing' | 'won' | 'lost';
}

/** 字符 → 格子 */
export const CHAR_CELL: Record<string, number> = { '.': VOID, '#': CRATE, '*': BOMB, r: 0, b: 1, y: 2, g: 3, p: 4, o: 5, '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5 };
/** 格子 → 字符（导出关卡用） */
export function cellChar(c: number): string {
  if (c === VOID) return '.';
  if (c === CRATE) return '#';
  if (c === BOMB) return '*';
  if (c >= 0 && c < MAX_COLORS) return String(c);
  return '?';
}

/** 示例玩法的默认颜色（像素图转关卡时按最近的颜色归类；和主题表 pieces 的默认值一致） */
export const DEMO_COLORS = ['#FF4757', '#2E9BFF', '#FFC21A', '#2FCB55', '#A259FF', '#FF7A12'];
