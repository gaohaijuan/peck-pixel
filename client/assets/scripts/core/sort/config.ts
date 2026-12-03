// 排序玩法（core/sort，来自果园 Flower Sort 的关卡底层，原样搬来）的出题和局内参数类型：从 core/config.ts 拆出来（外壳不认这些）。
// 出题参数表在 config/game/sort/gen.json（tools/level/gen.ts 用），局内手感在 config/game/sort/tuning.json（game/sort 用）。

/**
 * 关卡参数表（config/game/sort/gen.json，docs/01 第 2 节）。tools/level/gen.ts 按它离线出题，
 * 写成 config/game/sort/levels/level_XXXX.json；游戏只读题面文件
 */
export interface LevelParams {
  id: number;
  /** 换一串种子重新摆（参数不变，换一种摆法；调难度用，docs/02 第 6 节）；不给 = 0 */
  reroll?: number;
  /** 开局几根绳（含 1 根白绳） */
  ropes: number;
  /** 换绳里新彩盆之后接几根白绳；不给 = 1 */
  parkWaves?: number;
  /** 每根绳的容量 */
  cap: number;
  /** 一共几种颜色 */
  colors: number;
  /** 过关要收几盆 */
  target: number;
  /** 开局一共空几格（有换绳的关才起作用：没有换绳时花数 = 盆数 × 容量，空位是定的） */
  free: number;
  /** 开局几朵问号花 */
  hidden: number;
  /** 换绳里一共几朵问号花（每次换绳最多 2 朵）；不给 = 0 */
  waveHidden?: number;
  /** 开局几根藤蔓锁（收 1 盆指定颜色） */
  locks: number;
  /** 开局另有几根「累计收够 N 盆」的锁，每根的 N；不给 = 没有 */
  countLocks?: number[];
  /** 开局几根彩绳是空的；不给 = 0 */
  emptyPots?: number;
  /** 开局的白绳是空的 */
  emptyPark: boolean;
  /** 有锁的关：每根锁绳开局挂几朵花（先 locks 根指定颜色的锁，再 countLocks 的锁，同序）。给了就挑花数最接近的绳上锁；不给 = 优先锁花少的绳 */
  lockSizes?: number[];
  /** 开局几根绳（含白绳）是挂满的：空位只从别的绳上挖，空位集中在少数几根绳上。不给 = 空位随机摊开 */
  fullRopes?: number;
  /** 这一关开整串互换（docs/01 1.3；主线不开，特殊挑战用）；不给 = 不开 */
  swap?: boolean;
  /** 双排绳（docs/01 1.2）：2 = 开局的绳分上下两排挂；不给 = 单排 */
  rows?: number;
  /** 同关不同容量（docs/01 1.2）：每个彩盆的容量在 [cap − capVary, cap] 里挑，白绳都是 cap；不给 = 都是 cap */
  capVary?: number;
  /** 开局几朵冰冻花、几个冰冻盆（docs/01 1.6；阳光盆的颜色由出题器从没锁的开局彩盆里挑）；不给 = 0 */
  ice?: number;
  frozenPots?: number;
  /** 绑在一起的果子（docs/01 1.10）：开局绑几对、其中几对混色、换绳里一共绑几对 */
  ties?: number;
  tieMixed?: number;
  waveTies?: number;
  /** 开局一共有几种合法的走法（同一批候选里挑最接近的，见 LevelsConfig.pick）。不给 = 不挑，第一个有解的就用 */
  legal?: number;
  /** 开局各绳相邻两朵不同色的次数（混得多碎），至少这么多；摆完后在没上锁的开局绳之间换花来凑。不给 = 不调 */
  breaks?: number;
}

/** 第 from 关起的一段：[起, 止] 在段内线性变化 */
export interface LevelSegment {
  from: number;
  ropes: [number, number];
  cap: [number, number];
  colors: [number, number];
  target: [number, number];
  free: [number, number];
  hidden: [number, number];
  locks: [number, number];
  emptyPark: boolean;
}

/** 难关、超难关在同段参数上加减多少 */
export interface KindMod {
  free: number;
  colors: number;
  target: number;
}

/** 分段集束搜索的参数（core/flower/solver.ts 的 beamSolve，docs/01 2.1） */
export interface BeamConfig {
  /** 每层留几个局面、最多几步收到下一盆 */
  width: number;
  depth: number;
  /** 收不到时放宽再找一次 */
  wideWidth: number;
  wideDepth: number;
  /** 整关失败后换宽度、换目标盆的先后再试几轮 */
  retries: number;
  /** 一次整关求解最多展开几个局面 */
  budget: number;
}

export interface LevelsConfig {
  /** 关卡总数（有题面文件的关）。关卡不循环，超过就是全部通关（Meta.allCleared） */
  total: number;
  /** 每几关一个难关、每几关一个超难关（0 = 没有） */
  hardEvery: number;
  bossEvery: number;
  /** 逐关写死的参数（教学和出新东西的关） */
  fixed: LevelParams[];
  /**
   * 玩家分档的题（docs/01 2.4）：tiers[关号][档位 2–5] = 这一档的出题参数（同 fixed，不含 id），
   * 写 1 = 这一档用默认题；没写的档往下找最近的一档。没有这一关 = 各档都用默认题
   */
  tiers?: Record<string, Record<string, Omit<LevelParams, 'id'> | 1>>;
  /**
   * 主线阳光盆改编（docs/01 2.5）：from 起每 every 关有一份改编题（默认题上加阳光盆、ice 朵冰冻花、frozenPots 个冰冻盆，level_XXXX_sun）。
   * enabled 打开后这些关位改打改编题（不分档）；关着主线照旧。改编题不管开没开都要生成、校验
   */
  sunAdapt?: { enabled: boolean; from: number; every: number; to?: number; ice: number; frozenPots: number };
  /** fixed 以外的关按段插值 */
  segments: LevelSegment[];
  hard: KindMod;
  boss: KindMod;
  /** 难关、超难关之后的那一关放松：多空几格 */
  release: { free: number };
  /** 连输降一档 = 开局多给几根空白绳（每档 1 根，最多这么多） */
  easeRopesMax: number;
  /** 出题：每关最多试几次、求解器（A*）最多展开几个局面 */
  maxTries: number;
  /** 给了 legal 的关：每批摆几个候选，按开局走法数和 legal 的差排好再求解，第一个有解的就用；不给 = 1 */
  pick?: number;
  solveBudget: number;
  /** 出题：A* 找不到时改用分段集束搜索（BeamConfig） */
  beam: BeamConfig;
  /** 出题：花按盆的先后放，第 i 盆的花最多错开 spread 盆（core/flower/level.ts 的 layout） */
  spread: number;
  /** 出题：换绳的花在相邻 window 次换绳之间打散；每次换绳同色最多 maxSame 朵、带自己盆色最多 maxOwn 朵 */
  waveMix: { window: number; maxSame: number; maxOwn: number };
  /** 局内提示：A*（hintBudget）找不到过关的路时，用小一号的集束找「下一盆」的路，给第一步 */
  hintBeam: { width: number; depth: number; budget: number };
  /** 局内：提示、死局提醒最多展开几个局面（在玩家手机上同步算，不能太大） */
  hintBudget: number;
  deadBudget: number;
  /** 卡住或死局时撤销一次最多往回找几步，退到最近一个还能过的局面（docs/01 1.7） */
  deadUndoMax: number;
  /** 实验（docs/01 1.7）：撤销时翻开过的问号花不再盖回去（按花的编号认）。不给 = false（撤销整个局面退回，问号照样盖着） */
  undoKeepsReveal?: boolean;
  /**
   * 单局时长（docs/02 第 5 节）：估算秒数 = 拖动次数 × tapSec + 收盆次数 × doneSec；
   * normal / hard / boss 是三种关的上限（秒），level-verify 报超标的关、测试会拦
   */
  pace: { tapSec: number; doneSec: number; normal: number; hard: number; boss: number };
}

/**
 * 一种花：颜色（绳子、粒子、按花盆图取的色）和是哪种花（只作说明；图在 ui/flower/f_<颜色号>，docs/ux/game.md）
 */
export interface FlowerKind {
  petal: string;
  name: string;
}


/**
 * 局内手感（config/game/sort/tuning.json，game/sort 用）：果园 game_ui.json 里排序玩法自己的那几段，原样搬来
 * （结算时间点、开局横幅、提示等外壳的在 shell_ui.json）
 */
export interface SortUiConfig {
  /** 场地布局和手感（game/board.ts） */
  board: {
    maxColW: number;
    maxFlower: number;
    flowerOfCol: number;
    cellOfFlower: number;
    beamH: number;
    /** 阳光盆后面那圈光的直径 / 盆宽 */
    sunGlow: number;
    lineW: number;
    ropeTop: number;
    liftScale: number;
    dragLift: number;
    pickLift: number;
    flySec: number;
    collectStep: number;
    introStagger: number;
    /** 绳尾比最后一格再长出几格；场地和收成花廊之间最多留多少 */
    tailOfCell: number;
    topGap: number;
  };
  /** 花和场地的样子（出图前的程序画，game/draw.ts）：kinds[颜色号] 是这种颜色的花形，其余是各处的颜色 */
  flowers: {
    kinds: FlowerKind[];
    park: string;
    parkLine: string;
    beam: string;
    basket: string;
    vine: string;
    glowOk: string;
    glowFrom: string;
    hint: string;
  };
  /** 限时关：剩几秒以内变色、跳动 */
  clock: { warn: number };
  /** 暂存槽：剩几格时变红闪；剩几格时提醒用道具（rescueSkills 里的发光，nudgeHand 第一个能用的放小手） */
  tray: { warnFree: number; skillNudgeFree: number; rescueSkills: string[]; nudgeHand: string[] };
  /** 收尾自动走（docs/01 1.9） */
  finish: { maxLeft: number; after: number; lift: number };
  /** 第几关开局在场地下面写一行说明（文案键）：不弹窗，收了第一盆就收掉（docs/ux/game.md） */
  captions: Record<string, string>;
}
