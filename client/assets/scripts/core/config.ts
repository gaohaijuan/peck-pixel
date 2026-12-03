// 配置表的类型。数值只在 assets/resources/config/*.json 里，代码不写死（CLAUDE.md 硬性约束 5）。

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legend';
/** 技能 id：undo 撤销、hint 提示、rope 加绳（economy.json 的 skills.order，docs/01 1.7） */
export type SkillId = string;

/** 一张收藏卡（config/cards.json）：图在 resources/card/<id>.png，名字文案 CARD_<id> */
export interface CardDef {
  id: string;
  /** 中文备注（界面上的名字走多语言 CARD_<id>） */
  name: string;
  rarity: Rarity;
  [k: string]: unknown;
}

/** 一份奖励：金币、每种技能各几个、随机技能几个、无限生命秒数 */
export interface Reward {
  coins?: number;
  tools?: number;
  skills?: number;
  unlimited?: number;
}

/** 章节（地图上的一大段关卡）：背景图 bg/chapter_<id>，名字文案 CHAPTER_<序号> */
export interface Chapter {
  id: string;
  /** 这一章的第一关 */
  levelFrom: number;
}

export interface Book {
  id: number;
  /** 这一册属于哪一章（Chapter.id），可不填 */
  chapter?: string;
  unlock: number;
  cards: string[];
  reward: Reward;
}

export interface Area {
  id: string;
  unlock: number;
  /** 每步 [星星, 金币] */
  steps: [number, number][];
  reward: Reward;
}

export interface ComboTier {
  at: number;
  coins: number;
  key: string;
}

export interface ComboConfig {
  /** 两次命中相隔不超过这么多秒算连上 */
  windowSeconds: number;
  /**
   * 或者相隔不超过这么多步也算连上（容量 + base + 关卡难度，docs/01 4.10）。
   * 难度按关卡类型取 normal / hard / boss；不给就只看秒数（底座的示例玩法）
   */
  stepWindow?: { base: number; normal: number; hard: number; boss: number };
  /** 连击条和背景特效每次收盆后亮几秒就淡出（连击本身不断）；不给 = windowSeconds */
  showSeconds?: number;
  /** 实验：连上的判法。'either'（默认）= 秒数、步数有一样没超就连上；'steps' = 只看步数（docs/01 4.10） */
  trigger?: 'either' | 'steps';
  startAt: number;
  maxCoinsPerLevel: number;
  tiers: ComboTier[];
  cardChance: Record<string, number>;
  bestBonus: { minCombo: number; coinsPerCombo: number; max: number };
}

export interface WheelPrize {
  id: string;
  kind: 'coins' | 'skill' | 'unlimited' | 'card';
  amount?: number;
  rarity?: Rarity;
  weight: number;
}

export interface SignInDay {
  coins?: number;
  wheel?: number;
  skill?: number;
  chest?: { skill: number; card: number };
  bigChest?: { minRarity: Rarity; coins: number; unlimitedSeconds: number };
}

/** 一项每日任务。mode 为 max 时进度取单次最大值（最高连击），否则累加 */
export interface TaskDef {
  id: string;
  goal: number;
  points: number;
  /** 这项功能开放后才会抽到 */
  feature?: string;
  /** 平台有这项能力才留在池子里（启动时由服务层筛掉） */
  cap?: string;
  mode?: 'max';
}

/** 任务宝箱里的收藏卡：rates 不写就用过关宝箱的概率；minRarity 是最低稀有度 */
export interface TaskCard {
  rates?: Partial<Record<Rarity, number>>;
  minRarity?: Rarity;
  preferUnowned?: boolean;
}

/** 积分进度条上的一档宝箱 */
export interface TaskTier {
  points: number;
  reward?: Reward;
  card?: TaskCard;
}

export interface TasksConfig {
  /** 每天必有的任务 id */
  fixed: string[];
  /** 另外再随机抽几个（没有 count 时用：每天 fixed + random 项） */
  random: number;
  /** 每天几项（偶数，至少 6）：固定的进不了池子（如没有广告时的看广告）就多抽随机的补上 */
  count?: number;
  /** 每日积分封顶 */
  dayMax: number;
  pool: TaskDef[];
  dayTiers: TaskTier[];
  weekTiers: TaskTier[];
}

/** 难关、超难关结算看广告的一项奖励（docs/01 第 6 节）：金币，或者某个技能几个 */
export interface FinishAdEntry {
  kind: 'coins' | 'skill';
  /** kind = skill 时是技能 id；没开放的技能不进奖池 */
  id?: string;
  amount: number;
  weight: number;
}

/** 玩家分档（docs/01 2.4） */
export interface TierConfig {
  /** 过了第几关从 start 档起步（之前都是 1 档） */
  startAfter: number;
  start: number;
  /** 第 n 档（下标 n − 1）干净过关连胜几局升一档 */
  promote: number[];
  /** 在当前进度关连着失败几次降一档 */
  demoteAfterFails: number;
  /** 同一关失败几次，这一关临时低一档 */
  lowerAfterRetries: number;
  /** 实验（docs/01 2.4）：每天前几次开当前进度关低一档；不给 = 0（不开） */
  dailyEasyStarts?: number;
}

/** 计时无尽（docs/01 4.17，core/sort/endless.ts） */
export interface EndlessConfig {
  /** 开局几秒、每收一盆加几秒 */
  seconds: number;
  perPot: number;
  /** 开局几根绳（含 1 根白绳，局内另给一根空白绳）、容量、几种颜色、每批换绳几根 */
  ropes: number;
  cap: number;
  colors: number;
  batch: number;
  /** 难度往上走（docs/01 4.17）：每收 colorEvery 盆多一种颜色，最多 colorsMax 种 */
  colorEvery?: number;
  colorsMax?: number;
  /** 每批换绳的混色程度（0–1）：从 mixFrom 涨到 mixTo（收到 mixAt 盆时到顶）；每 reliefEvery 批乘 relief 松一口气 */
  mixFrom?: number;
  mixTo?: number;
  mixAt?: number;
  reliefEvery?: number;
  relief?: number;
  /** 每批试几种摆法，挑混色程度最接近目标的 */
  candidates?: number;
  /** 每收一盆结算几金币 */
  coinsPerPot: number;
  /** 结算看广告抽奖（finishAd）：这一局至少收了几盆才给、每天最多几次；不给 = 收 1 盆就给、不限次数 */
  adMinPots?: number;
  adDaily?: number;
}

/** 特殊挑战的一个奖包（docs/01 4.16） */
export interface SpecialReward {
  weight: number;
  coins?: number;
  tools?: Record<string, number>;
}

/** 特殊挑战（docs/01 4.16，core/meta/special.ts） */
export interface SpecialConfig {
  /** 过了第 from 关开放，之后每过 every 关多一次机会 */
  from: number;
  every: number;
  /** 题库几题（config/special/sc_XXXX.json） */
  bank: number;
  rewards: SpecialReward[];
}

/** 结算 IQ 分（docs/01 4.15，core/meta/iq.ts） */
export interface IqConfig {
  /** 第几关起有 */
  from: number;
  base: number;
  perCombo: number;
  comboMax: number;
  effPoints: number;
  effCap: number;
  clean: number;
  fast: number;
  min: number;
  max: number;
}

/**
 * 布置小空间（docs/01 4.21，config/decor.json）：几个空间，每个空间几个物件槽，每槽 2–3 种样式；
 * 买下一种样式就填上这个槽，买过的样式之间随时免费换；一个空间的槽全填满 = 完成，发一次完成奖励
 */
export interface DecorStyle {
  id: string;
  price: number;
  /** 物件图（resources/ 下的键，一个物件一张透明 PNG）；不给 = decor/<空间>/<样式 id> */
  img?: string;
}

export interface DecorSlot {
  id: string;
  /** 名字的文案键 */
  name: string;
  /** 在空间画面里的位置和大小（空间画面中心为原点，y 向上；单位同设计分辨率）；z 大的画在上面 */
  x: number;
  y: number;
  w: number;
  h: number;
  z?: number;
  styles: DecorStyle[];
}

export interface DecorSpace {
  id: string;
  /** 名字的文案键 */
  name: string;
  /** 开放条件：主线到第 level 关、前一个空间（after）完成；都不给 = 一开始就开 */
  unlock?: { level?: number; after?: string };
  /** 空间画面的大小（设计分辨率）和背景图键（不给 = decor/<空间>/<空间>_bg） */
  w: number;
  h: number;
  bg?: string;
  /** 完成奖励：金币、道具 */
  reward: { coins?: number; skills?: Record<string, number> };
  slots: DecorSlot[];
}

/** 内购商品的种类：去广告、礼包（新手礼包）、金币包、失败礼包（失败弹窗里卖，买了就地复活） */
export type OfferKind = 'noads' | 'bundle' | 'coins' | 'fail';

/** 一件内购商品（config/offers.json，docs/01 内购一节） */
export interface OfferDef {
  /** 两端商店的商品 ID：上线后永远不改 */
  id: string;
  kind: OfferKind;
  /** 名字的文案键 */
  name: string;
  /** 商店没回价格时显示的参考价（美元） */
  usd: number;
  /** 消耗型（金币包、失败礼包，能反复买）；非消耗型能「恢复购买」 */
  consumable: boolean;
  /** 只能买一次 */
  once?: boolean;
  /** 第几关起出现 */
  from: number;
  /** 正式包卖不卖（开发版全部显示） */
  live: boolean;
  coins?: number;
  skills?: Record<string, number>;
  noAds?: boolean;
  /** 买了就地复活（失败礼包） */
  revive?: boolean;
  badge?: 'best' | 'popular';
}

export interface OffersConfig {
  offers: OfferDef[];
}

export interface DecorConfig {
  spaces: DecorSpace[];
}

export interface EconomyConfig {
  /** 每收一盆给几个金币：过关金币 = 目标盆数 × coinsPerPot（排序玩法；难关同样按盆计算）；不给就按 levelCoins / challengeCoins / bossCoins */
  coinsPerPot?: number;
  /**
   * 过关基础金币的默认值（玩法块没给这一关的发奖时用；玩法数值表里每关的 reward.coins 优先，docs/levels-format.md）
   */
  levelCoins: number;
  challengeCoins: number;
  /** 超难关的过关金币；没配按 challengeCoins */
  bossCoins?: number;
  /** 全部免费的那几关（skills.freeAllUntil 以前）某几个技能单独的每关次数上限 */
  toolMaxFreeById?: Record<string, number>;
  /**
   * 星级和首次三星：twoStarLine 用了几个道具以内两星；first3 第一次拿三星多送的（coins 金币、card 卡的稀有度、skill 几个随机技能），
   * 第 earlyUntil 关以前金币只给 earlyCoins
   */
  stars?: {
    twoStarLine: Record<'normal' | 'hard' | 'boss', number>;
    first3: Record<'normal' | 'hard' | 'boss', { coins: number; card?: string; skill?: number }>;
    earlyUntil: number;
    earlyCoins: number;
  };
  adCoinMultiplier: number;
  /**
   * 结算看广告抽奖励（只在 kinds 这几种关有；endless = 计时无尽结束时，看广告前就抽好写在按钮上，看完发）。给了就不再有每关的「领双倍」
   */
  finishAd?: { kinds: ('normal' | 'hard' | 'boss' | 'endless')[]; entries: FinishAdEntry[] };
  /** 技能没库存时看一次广告给几个（按各道具配置发放）；不给 = 1 个 */
  toolAdGrant?: Record<string, number>;
  toolStart: Record<string, number>;
  toolPrice: Record<string, number>;
  /**
   * 全部免费的那几关（skills.freeAllUntil 以前）每关每种技能最多用几次。别的关不限次数：道具靠库存和金币买（docs/01）
   */
  toolMaxFree: number;
  dupeCoins: Record<Rarity, number>;
  freeCoin: { amount: number; daily: number };
  /** 同一关（当前进度关）连输到这几个次数时各易化一档（玩法块 GameplayModule.ease 解释一档是什么；喷喷小龙 = 开局多一个栖位） */
  easeAfterFails: number[];
  /**
   * 新手保护期（docs/01 4.2b）：第 until 关（含）以前——每局第一次输时复活免费（freeRevive）；
   * 在当前进度关输过再进，送 1 个道具（gift 里第一个已解锁的，同一关只送一次）。不给 = 没有
   */
  protect?: { until: number; freeRevive: boolean; gift: string[] };
  /** 双倍金币：第 from 关起、kinds 里这几种关首次通关，过关金币 ×2，每天最多 daily 次；不给 = 没有 */
  doubleCoins?: { from: number; kinds: string[]; daily: number };
  /** 存钱罐奖励关（docs/01 4.14，排序玩法）：第 from 关起每 every 关，首次打时一种只有一盆的颜色换成金币和存钱罐，收满通关多得 coins；不给 = 没有。底座默认关（from 很大） */
  piggy?: { from: number; every: number; coins: number };
  /** 结算 IQ 分（docs/01 4.15）；不给 = 不显示。底座默认关（from 很大） */
  iq?: IqConfig;
  /** 特殊挑战（docs/01 4.16）；不给 = 没有。底座默认关（features.challenge 很大） */
  special?: SpecialConfig;
  /** 计时无尽（docs/01 4.17）；不给 = 没有。底座默认关（features.endless 很大） */
  endless?: EndlessConfig;
  /** 主题轮换（docs/01 4.18）：第 from 关起每 every 关，元素换成 list 里的主题造型（轮着来）；special = 特殊挑战也换；不给 = 不换。底座默认关（from 很大） */
  themes?: { from: number; every: number; list: string[]; special: boolean };
  /** 玩家分档（docs/01 2.4，core/meta/ladder.ts）；不给 = 不分档，都用默认题 */
  tiers?: TierConfig;
  combo: ComboConfig;
  rarities: Rarity[];
  lives: {
    /**
     * 有没有生命（体力）系统；false = 没有：开局不要命、输了离开不扣、顶栏和商店不显示。
     * 不按体力设计的玩法（比如无尽、纯收集）把它关掉即可，外壳其余部分不受影响（docs/new-game.md「经济接口」）
     */
    enabled?: boolean;
    max: number;
    regenSeconds: number;
    freeUntilLevel: number;
    buyOneCoins: number;
    refillCoins: number;
    firstWinUnlimitedSeconds: number;
    /** 看广告得命，每天几次 */
    adDaily?: number;
  };
  skills: {
    order: SkillId[];
    grantOnUnlock: number;
    freePerDay: number;
    freeDaily?: number;
    /** 第 1 关到第几关（含）：每关第一次用技能免费（没配 = 没有这一条） */
    freeLevelUntil?: number;
    /** 第 1 关到第几关（含）：技能随便用、都免费（每种每关仍按次数上限，docs/01） */
    freeAllUntil?: number;
    /** 第一次过了第 after 关送礼包：已解锁的每种技能各 count 个，告诉玩家「从下一关起要用库存或金币了」 */
    gift?: { after: number; count: number };
  };
  chapters?: Chapter[];
  album: { books: Book[]; final: Reward };
  dailyChallenge: {
    levelStep: number;
    retryCoins: number;
    reward: Reward;
    streakDays: number;
    streakReward: Reward;
  };
  tasks?: TasksConfig;
  features: Record<string, number>;
  chest: {
    normal: { coins: number; skill: number; card: number; coinMin: number; coinMax: number };
    challengeRareBoost: number;
    cardRates: Partial<Record<Rarity, number>>;
    pityAfter: number;
  };
  wheel: {
    freePerDay: number;
    firstWinSpins: number;
    adPerDay: number;
    coinCost: number;
    tenCost: number;
    tenCount: number;
    tenMinRarity: Rarity;
    pityAfter: number;
    pityMinRarity: Rarity;
    unlimitedSeconds: number;
    prizes: WheelPrize[];
  };
  signInDays: SignInDay[];
  replay: { rewardedPerDay: number };
}

export interface AdsConfig {
  placements: Record<string, { type: 'rewarded' | 'interstitial' | 'banner' }>;
  /**
   * 这一关以前不主动出广告：横幅、插屏（interstitial.minLevel 另算）、结算的看广告按钮都不出。
   * 玩家自己点的（道具没库存时看广告、商店领金币）不受它管。不给 = 0
   */
  quietUntilLevel?: number;
  interstitial: {
    /** false = 这一版不出插屏（果园集市 2026-11-29 用户定只留激励视频，工作室基线第 31 条）；不写 = 出 */
    enabled?: boolean;
    minLevel: number;
    minSeconds: number;
    minLevelsBetween: number;
    skipAfterRewardedSeconds: number;
    /**
     * 新玩家保护（docs/01 第 7 节）：装好的第 d 天（当天 = 0）当天打完 protectByDay[d] 局以后才弹插屏，冷却 cdByDay[d] 秒；
     * 超出数组的天数不限局数、冷却用 minSeconds
     */
    protectByDay?: number[];
    cdByDay?: number[];
  };
}

/**
 * 外壳的界面数值（config/shell_ui.json）：动效时长、提示、教学、结算演出、评价、云存档。玩法自己的手感数值在 config/game/ 里（玩法块自己读）
 */
export interface ShellUiConfig {
  /** 难关、超难关的开局横幅：滑进来几秒、停几秒、缩成小牌子飞过去几秒 */
  kindBanner: { slideIn: number; hold: number; fly: number };
  /** 闲着不点几秒后亮提示；前 tutorialLevels 关等 tutorialSeconds 秒；第一关一步没走时等 firstSeconds 秒（开局引导） */
  hint: { tutorialLevels: number; tutorialSeconds: number; firstSeconds: number; seconds: number };
  /**
   * 机器人代打（./run.sh auto、录屏）每步停多久（秒）：平时在 pause 区间里随机，think 的概率停 thinkPause 区间（像真人想一下）；
   * 录屏带 ?fast=1 时每步停 fastPause 区间、不想
   */
  auto?: { pause: [number, number]; think: number; thinkPause: [number, number]; fastPause: [number, number] };
  /** 第几关开局弹哪几条说明（文案键，逗号隔开） */
  tips: Record<string, string>;
  tutorial: { delay: number };
  unlockGuide: { delay: number; lockSeconds: number; sparks: number };
  /**
   * 过关庆祝的时间点（秒，docs/polish.md 第 4 节）：dim 压暗、panel 面板弹出、title 标题落下、starAt 第一颗星、starGap 星间隔、
   * coinsAt 奖励开始滚、coinsRoll 滚多久、flyAt 奖励飞向顶栏、buttonsAt 按钮出现；nextHint 自动提示「下一关」呼吸
   */
  win: Record<string, number>;
  /** 失败页：停顿多久再弹（让玩家看清怎么输的）、震屏多重、复活给几步/几秒（玩法块解释）、每局最多复活几次 */
  lose: { pause: number; trauma: number; reviveMax: number; reviveCoins: number; /** 第 1、2…次金币复活各多少（逐次上涨，用完按最后一个）；不给 = 都是 reviveCoins */ reviveCoinsBy?: number[] };
  /** 应用内评价：主线第 minLevel 关起、没复活的过关请求一次，距上次请求不满 cooldownDays 天不再请求 */
  review: { minLevel: number; cooldownDays: number };
  /** 技能、数量角标最多显示到几 */
  badgeCap: number;
  /** 云存档：启动时最多等云端几秒、存档变了攒几秒再传、切回前台隔多久才再和云端比 */
  cloud: { bootWait: number; uploadDelay: number; resumeGap: number };
}
