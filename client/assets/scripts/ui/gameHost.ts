// 局内页（pages/play.ts）和玩法块的界面部分之间的约定（docs/gameplay-block.md）。玩法块实现 GameplayModule，
// 局内页给它一个 GameHost：场地放哪、特效层、飞向目标计数器、每步的事件、连击。HUD、道具栏、暂停、复活、卡住、失败、庆祝全是外壳的。
// 特效统一用 ui/fx.ts（果园的特效主线），往 host.fly / host.under 上放。
import type { Color, Node, Vec3 } from 'cc';
import type { BotSkill, GameEvent, GameRules, GameSaveCodec, LevelBase, RoundResult, RoundStatus } from '../core/gameplay';

/** 顶栏上的一个目标：图标、染色、要多少、拿了多少 */
export interface GoalView {
  icon: string;
  tint?: Color | null;
  need: number;
  got: number;
}

export interface GameHost {
  /** 场地能用的区域（stage 的本地坐标）：中心和宽高 */
  area: { x: number; y: number; w: number; h: number };
  /** 场地的父节点（震屏动它；整页坐标） */
  stage: Node;
  /** 场地下面、背景上面的一层（连击光、放射光垫在这里；整页坐标） */
  under: Node;
  /** 最上面的飞行层（整页坐标，飞向顶栏的东西、特效放这里） */
  fly: Node;
  /** 玩法手感数值（config/game/<玩法 id>/tuning.json，玩法块自己解释） */
  tuning: Record<string, unknown>;
  /** 第 i 个目标图标的世界坐标（东西飞过去） */
  goalAnchor(i: number): Vec3 | null;
  /** 东西飞到第 i 个目标了：计数器加 amount、跳一下（显示值追着逻辑值走，最后一个到时正好对上） */
  goalHit(i: number, amount: number): void;
  /** 每次操作后的事件（外壳据此更新步数、判胜负、存续局现场）；move = 玩家走的一步（第一步才算开局：扣命、记 playing） */
  onEvents(ev: GameEvent[], move: boolean): void;
  /** 一次“命中”（连击用）：位置（世界坐标）、大小 0–1 */
  hit(world: Vec3, size: number): void;
  /** 暂停、弹窗开着：玩法不接受点击 */
  isPaused(): boolean;
  /** 道具要点一个目标时的提示文字（null = 收起） */
  targetHint(key: string | null): void;
  /** 还能走、但已经过不了（死局）：外壳弹「卡住了」（撤销、加位置、重来） */
  deadEnd(): void;
  /** 道具键状态变了（撤销栈空了、加过绳了）：外壳重画道具栏；nudge = 救场道具发光、小手指第一个能用的（null = 收起） */
  skillsChanged(nudge?: string[] | null): void;
  /** 这一关第几关（每日挑战 0）；教学、开局说明用 */
  levelId(): number;
}

export interface GameView {
  readonly node: Node;
  /** 开局（intro = 播入场动画） */
  start(intro: boolean): void;
  status(): RoundStatus;
  /** 剩余步数（或秒数，看 GameplayModule.counter） */
  counter(): number;
  goals(): GoalView[];
  result(): RoundResult;
  /** 复活有没有用（可选，不写 = 有用）：复活了也走不动时返回 false，外壳不弹复活页、直接失败，不让玩家白花金币和广告 */
  canRevive?(): boolean;
  /** 复活（外壳已经扣过广告/金币） */
  revive(): void;
  /**
   * 用道具：null = 用上了或排上了（分帧算好再生效，生效那一刻调 pay 扣次数，pay 返回 false 就不生效）；
   * 'target' = 等玩家点一个目标（点了再生效）；'busy' = 正在算别的、这次不理；其余字符串 = 没效果的提示文案键
   */
  useSkill(id: string, pay: () => boolean): string | null;
  /** 这个道具现在用了没效果吗（道具键变灰）；不给 = 都有效果 */
  skillOff?(id: string): boolean;
  cancelSkill(): void;
  /**
   * 新道具的强制教学现在开始合不合适（可选；不写 = 一开局能用就教）。救场型道具（加栖位）等快卡住的那一刻再教：
   * 玩家在最紧张的时候被救回来，才记得住它什么时候用（docs/01 1.6）
   */
  tutorReady?(id: string): boolean;
  /** 提示一步（闲置提示） */
  hint(): void;
  /** 机器人替玩家走一步（./run.sh auto、录屏）；没步可走返回 false */
  botStep(skill: BotSkill): boolean;
  /** 动画还在播（过关要等落定再庆祝） */
  busy(): boolean;
  /** 续局现场：可直接转 JSON 的快照 / 按快照还原 */
  snapshot(): unknown;
  restore(snap: unknown): void;
  /** 走了几步 */
  steps(): number;
  /** 这一局完成了几个（每日任务「消除 / 收成」用） */
  cleared(): number;
  /** 每帧（暂停、弹窗时不调）：玩法自己的计时、分帧求解、收尾自动走 */
  tick?(dt: number): void;
  /** 连击按步数的窗口（core/meta/combo 的 stepWindow）；不给 = 按 economy.json */
  comboSteps?(): number;
  /** 卡住了（没步可走或死局）能用哪些道具救（外壳的「卡住了」弹窗）；不给 = 没有卡住这回事，输了直接复活 / 失败 */
  rescueSkills?(): string[];
  /** 卡住后接着玩（局面不变，用道具救）：没步可走的输改回进行中；返回 false = 不是卡住 */
  resume?(): boolean;
  /** 改回卡住（弹窗里道具没用成） */
  restuck?(): void;
  destroy(): void;
}

export interface SkillDef {
  id: string;
  /** 图标键（ui/icon/skill_<id>） */
  icon: string;
}

export interface GameplayModule {
  rules: GameRules<LevelBase, unknown, unknown>;
  saveCodec: GameSaveCodec;
  /** 顶栏计数器是步数还是秒数（文案 HUD_MOVES / HUD_TIME）；none = 没有（排序玩法：目标进度画在场地里） */
  counter: 'moves' | 'time' | 'none';
  /** 另外要读的配置（config/game/<玩法 id>/<名字>.json → App.config.game[名字]） */
  configFiles?: string[];
  /** 读完配置后调一次（玩法块把配置交给规则层，比如排序玩法的出题参数） */
  onConfig?(): void;
  /** 道具（顺序 = 道具栏顺序；数量、价格、解锁在 economy.json 的 skills） */
  skills: SkillDef[];
  createView(host: GameHost, level: LevelBase): GameView;
  /**
   * 连输易化（可选，docs/01 2.4）：同一关连输到 economy.easeAfterFails 的次数时，开局前把关卡换成易化 n 档的版本（返回新对象，别改传进来的）。
   * 不写 = 这个玩法不易化。喷喷小龙：每档开局多一个栖位
   */
  ease?(level: LevelBase, n: number): LevelBase;
  /** 这一关开局时的目标（局内页先按它排好目标面板，再建场地）；空数组 = 玩法自己在场地里画目标（不要目标面板） */
  goalsOf(level: LevelBase): GoalView[];
  /** 结算页飞进花环的东西（过关收成的那几样，按局面）：返回图的键（局内页结束时问场地）；不给 = 用金币 */
  resultItems?(view: GameView): string[];
  /** 首页中间的主视觉（代替原来首页画的花）：玩法块用自己的元素拼一小幅会动的画 */
  homeHero(parent: Node, w: number, h: number): Node;
  /** 玩法说明弹窗里的配图（TIP_<键>）；没有返回 null */
  tipArt(parent: Node, key: string): Node | null;
  /**
   * 关卡里的机制（LevelBase.mechanics）第一次出现时弹哪条说明（文案键）；null = 不弹。
   * 不给 = TIP_<机制大写>（玩法块要保证这些键在 strings.csv 里）
   */
  tipKey?(mechanic: string): string | null;
  /** 首页主视觉要用的图（ui/ 下的键）：启动时和首页图一起读好（玩法块的其余图首页出来后在后台读） */
  homeFrames?: string[];
  /** 失败原因的文案键（UI_LOSE_<REASON>）和复活说明（REVIVE_<REASON>） */
  loseKey(reason: string | undefined): string;
  reviveKey(reason: string | undefined): string;
}

let current: GameplayModule | null = null;

/** Boot 启动时登记用哪个玩法块（换玩法 = 换 Boot 里的一行 import，docs/gameplay-block.md） */
export function useGameplay(m: GameplayModule): void {
  current = m;
}

/** 当前的玩法块（外壳各页从这里取，不直接 import game/） */
export function gameplay(): GameplayModule {
  if (!current) throw new Error('玩法块还没登记（Boot 里调 useGameplay）');
  return current;
}

/** 结算数字的文案键 */
export function statKey(k: string): string {
  return `RESULT_${k.toUpperCase()}`;
}

/** 给 import type 用的占位（Cocos 构建时这个文件要有运行时导出） */
export const GAME_HOST_VERSION = 1;
export type { GameEvent };
