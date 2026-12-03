import type { Tier } from './config.ts';

// ───────── 关卡数据(levels/src/*.json 与 src/levels/levels.json 共用同一结构) ─────────

/** 托盘里的一个盒子。c 是调色板的键(单个字符),n 是这一盒有几只蚂蚁 = 能搬几次。 */
export type CrateDef = {
  c: string;
  n: number;
  /** 问号盒:到最前排才显出颜色 */
  hidden?: boolean;
  /** 连体盒:同一个编号的两个盒子连在一起(必须在相邻两列的同一排) */
  chain?: number;
};

/** 生成托盘用的参数,见 docs/LEVEL_FORMAT.md */
/** 生成托盘用的参数。都可以不写:不写就按公式(src/gen/formula.ts)来。见 docs/LEVEL_FORMAT.md */
export type GenParams = {
  /** 随机种子,不写就用关卡号 */
  seed?: number;
  /** 每盒大小范围 [最小, 最大] */
  crate?: [number, number];
  mystery?: number;
  chains?: number;
};

export type LevelStats = {
  crates: number;
  bites: number;
  /** 从画框到画心一共几层 */
  layers: number;
  /** 谨慎型机器人通关率(0–1) */
  cautious: number;
  /** 谨慎型搬完不到 35% 就堵死的局占的比例(0–1;难关要 ≤ 70%) */
  early: number;
  /** 推演型机器人通关率(0–1) */
  lookahead: number;
  /** 乱点(随便拿)的通关率(0–1) */
  random: number;
  /** 呆板点法(死盯一列 ×4、一排一排扫 ×2)能过几种(0–6) */
  rote: number;
  /** 验证过的通关顺序里,同时占用槽位的最大值 */
  peakSlots: number;
};

export type LevelDef = {
  id: number;
  name: string;
  /** 难度值 0–95。源文件一般不写,由公式按关卡号算;写了就以写的为准 */
  difficulty?: number;
  /** 档位(显示给玩家)。由难度值算出来,源文件不用写 */
  tier: Tier;
  /** 这一关用哪些机关。源文件一般不写,按公式里的编排表来 */
  mechanics?: ('mystery' | 'chain' | 'ice')[];
  /** 顿悟点:玩家想通以后会说的那句话。写不出来的关要重做。 */
  aha: string;
  /** 手画的关卡(docs/art/level-art-standard.md):按调色板原色显示,不走界面的自动配色(displayPalette) */
  handmade?: boolean;
  /** 调色板:键是单个字符,值是 #rrggbb。'.' 保留给空格子。 */
  palette: Record<string, string>;
  /** 像素画,每行一个字符串,字符是调色板的键,'.' 表示空 */
  art: string[];
  /** 冰块遮罩,和 art 同尺寸,'#' 表示这一格结冰(要搬两次) */
  ice?: string[];
  /** 第一次出现的新玩法,开局弹说明卡。源文件不用写,按编排表来 */
  intro?: 'mystery' | 'chain' | 'ice';
  gen?: GenParams;
  /** 托盘:4 列,每列从最前排往后排 */
  tray?: CrateDef[][];
  /** 以下由 tools/build-levels.ts 写入 */
  solution?: number[];
  stats?: LevelStats;
};

// ───────── 运行时 ─────────

export type Crate = {
  id: number;
  /** 颜色编号(1 起,0 是空) */
  c: number;
  /** 还没出发的蚂蚁数 */
  n: number;
  total: number;
  hidden: boolean;
  /** 连体盒编号,0 表示不是连体盒 */
  chain: number;
  /** 距离下一只蚂蚁出发还有几个 tick */
  cd: number;
};

export type Critter = {
  id: number;
  c: number;
  crateId: number;
  /** 目标格(棋盘下标) */
  target: number;
  /** 从门口到目标格的路径(棋盘下标);回程原路返回 */
  path: number[];
  /** 已走路程(格) */
  p: number;
  /** 总路程(格)= GATE_WALK + path.length - 1 */
  len: number;
  phase: 'out' | 'bite' | 'back';
  wait: number;
  /** 回程背着的东西:0 空手,1 方块,2 冰碴 */
  carry: 0 | 1 | 2;
};

export type GameStatus = 'playing' | 'won' | 'stuck';

export type BoosterKind = 'slot' | 'grab' | 'barrage' | 'vacuum';

/** 核心发给界面的事件。界面每帧取走,用来播动画和音效;核心逻辑不依赖它。 */
export type GameEvent =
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
