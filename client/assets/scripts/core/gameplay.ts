// 外壳和玩法块（assets/scripts/game/）之间的约定（docs/gameplay-block.md）。换玩法 = 整块换掉 game/ 和 config/game/，
// 实现这里的接口；外壳（页面、外围系统、结算、复活、庆祝、导入工具、体检、录屏）一行不改。
// 纯类型 + 少量纯函数，不依赖引擎。规则层（GameRules）也必须是纯逻辑：工具在 Node 里直接跑它。

export type LevelKind = 'normal' | 'hard' | 'boss';

/** 一关里外壳要知道的东西（其余字段玩法自己定） */
export interface LevelBase {
  id: number;
  kind: LevelKind;
  /** 局内随机（补块、洗牌）的种子：同一关每次开局一样，参考解才能重放 */
  seed: number;
  /** 首次通关发的奖励（玩法数值表的「发奖」列）；不给 = 外壳按关卡类型给 economy.json 的默认值 */
  reward?: { coins?: number };
  /** 目标过关率（随手玩的机器人，0–1）；level-pick、game-tuner 按它挑候选、判偏难偏易。叫 pass 不叫 target：玩法自己常有 target 字段（排序玩法的“收几篮”） */
  pass?: number;
  /** 参考解（按这个顺序操作一定能过，level-verify 逐关重放）；元素是玩法自己的“一步” */
  solution?: unknown[];
  /** 这一关用了哪些机制（game-tuner 的重复度检查、首发说明用） */
  mechanics?: string[];
}

/** 局面推进后产生的事件：界面只按事件播动画，不自己推导规则 */
export interface GameEvent {
  type: string;
  [k: string]: unknown;
}

export type RoundStatus = 'playing' | 'won' | 'lost';

/** 一局打完交给外壳的结果 */
export interface RoundResult {
  won: boolean;
  /** 输的原因（文案键 UI_LOSE_<REASON>） */
  reason?: string;
  /** 0–3 星：玩法给（比如剩余步数），不给 = 外壳按用了几个道具算（core/meta/stars.ts） */
  stars?: number;
  /** 结算展示的数字（剩余步数、得分……），键是文案键后缀 RESULT_<KEY> */
  stats: Record<string, number>;
}

/** 玩法自己的存档块（和外壳存档分开存、各自带版本号，docs/04 第 6 节） */
export interface GameSaveBlock {
  id: string;
  v: number;
  data: Record<string, unknown>;
}

export interface GameSaveCodec {
  /** 玩法 id：换了玩法，旧玩法的存档块直接作废、不会被误读 */
  id: string;
  version: number;
  fresh(): Record<string, unknown>;
  /** 旧版本的数据迁到当前版本；返回 null = 迁不了，开新的 */
  migrate(from: number, data: Record<string, unknown>): Record<string, unknown> | null;
}

/** 取一份规范的玩法存档块：没有、玩法换了、版本迁不了都给新的 */
export function normalizeGameBlock(raw: unknown, codec: GameSaveCodec): GameSaveBlock {
  const fresh = (): GameSaveBlock => ({ id: codec.id, v: codec.version, data: codec.fresh() });
  if (typeof raw !== 'object' || raw === null) return fresh();
  const b = raw as Partial<GameSaveBlock>;
  if (b.id !== codec.id || typeof b.v !== 'number' || typeof b.data !== 'object' || b.data === null) return fresh();
  if (b.v === codec.version) return { id: b.id, v: b.v, data: { ...codec.fresh(), ...b.data } };
  if (b.v > codec.version) return fresh();
  const m = codec.migrate(b.v, b.data);
  return m ? { id: codec.id, v: codec.version, data: m } : fresh();
}

/** 机器人的打法：随手玩（定难度，基准 02 第 4b 节的“会打的玩家”）、高手（看技巧空间）、乱点（防无脑过关） */
export type BotSkill = 'casual' | 'expert' | 'random';

export interface BotRun<M = unknown> {
  won: boolean;
  moves: M[];
  /** 打到第几成（0–1）：输在哪个进度，game-tuner 的“难点放在 30%–80%”检查用 */
  progress: number;
}

/** 导入时的一条问题：error 不让进包，warn 只提示 */
export interface ImportIssue {
  level: 'error' | 'warn';
  where: string;
  msg: string;
}

/** 像素图量化后的格子：-1 = 透明（空洞），其余是调色板下标；palette 是每种颜色的 #RRGGBB 和格子数 */
export interface PixelGrid {
  w: number;
  h: number;
  cells: number[];
  palette: { hex: string; count: number }[];
}

/**
 * 规则层（纯逻辑）：导入工具、关卡校验、挑候选、game-tuner 接入、录屏机器人、局内都调这一份，数字才对得上
 */
export interface GameRules<L extends LevelBase = LevelBase, S = unknown, M = unknown> {
  /** 玩法 id（存档块、缓存都带它） */
  id: string;
  /** 规则/生成器版本：改了出题规则加一，缓存自动作废 */
  version: number;
  /** 玩法数值表一行（CSV 列或 JSON 对象，见 docs/levels-format.md）→ 一关（同一行同一种子每次一样） */
  fromParams(row: Record<string, unknown>, seed: number): { level: L | null; issues: ImportIssue[] };
  /** 关卡 JSON（一关一条）→ 校验后的关卡 */
  parseLevel(raw: unknown): { level: L | null; issues: ImportIssue[] };
  /** 像素图 → 关卡（opts 是导入命令行给的 id、步数等） */
  fromPixels(grid: PixelGrid, opts: Record<string, unknown>): { level: L | null; issues: ImportIssue[] };
  /** 关卡写成 JSON 文件时的样子（字段顺序人看着顺；parseLevel 能原样读回） */
  serialize(level: L): Record<string, unknown>;
  newState(level: L): S;
  status(s: S): RoundStatus;
  legalMoves(s: S): M[];
  /** 走一步（就地修改），返回事件；走不了返回 [] */
  apply(s: S, m: M): GameEvent[];
  /** 机器人打一局（seed 决定机器人自己的随机，不改关卡的种子） */
  bot(level: L, skill: BotSkill, seed: number, maxSteps?: number): BotRun<M>;
  /** 估这一局要多久（秒）：基准 02 的 pace 上限、game-tuner 的 ops.time */
  paceSeconds(level: L, run: BotRun<M>): number;
  /** 复活：给一点余量（加步数/时间），返回事件 */
  revive(s: S): GameEvent[];
  /** 一局的结果（外壳结算用） */
  result(s: S): RoundResult;
  /**
   * 同一关的第 k 种摆法（level-pick 挑候选用）：参数不变、换一种摆法；返回 null = 摆不出来。
   * 不给 = 换 seed（局内随机换一串，摆法写死的玩法要自己实现，比如排序玩法换出题种子）
   */
  reroll?(level: L, k: number): L | null;
}

/** 关卡类型的默认排法：每 hardEvery 关一个难关、每 bossEvery 关一个超难关（0 = 没有） */
export function defaultKind(id: number, hardEvery: number, bossEvery: number): LevelKind {
  if (bossEvery > 0 && id % bossEvery === 0) return 'boss';
  if (hardEvery > 0 && id % hardEvery === 0) return 'hard';
  return 'normal';
}

/** 关卡文件名：config/game/levels/level_0001.json */
export function levelFileName(id: number): string {
  return `level_${String(id).padStart(4, '0')}`;
}
