// 存档结构（docs/04 第 6 节）：外壳块（这里的字段）+ 玩法块（game，玩法自己定、自己带版本号，core/gameplay.ts 的 GameSaveBlock）。
// 两块存在同一个键里一起写（原子写、云存档照旧），读的时候各自校验版本：换了玩法，玩法块作废、外壳进度保留。
import type { GameSaveBlock } from '../gameplay';

/** 玩家分档（core/meta/ladder.ts） */
export interface TierSave {
  /** 现在第几档（1–5） */
  lv: number;
  /** 干净过关连胜几局 */
  streak: number;
  /** 在当前关连着失败几次 */
  misses: number;
}

export interface LivesSave {
  count: number;
  stamp: number;
  lastNow: number;
  unlimitedUntil: number;
}

export interface DailySave {
  day: number;
  firstWin: boolean;
  freeCoin: number;
  wheelFree: number;
  wheelAd: number;
  /** 看广告得命的次数 */
  lifeAd: number;
  replay: number;
  toolFree: Record<string, boolean>;
  /** 今天拿了几次双倍金币（docs/01 4.14） */
  doubled: number;
  /** 今天打完了几局（过关、输了、走过步后离开；新玩家插屏保护按它，docs/01 第 7 节） */
  games: number;
  /** 今天开了几次当前进度关（不算续局；实验 dailyEasyStarts 用，docs/01 2.4） */
  starts: number;
  /** 今天看了几次无尽结算广告（docs/01 4.17）；旧存档没有 = 0 */
  endlessAd?: number;
}

export interface WeekSave {
  id: number;
  /** 本周首次通过的关卡数（好友周榜的分数） */
  cleared: number;
  /** 本周任务积分 */
  points: number;
  /** 本周已领的任务宝箱档（下标） */
  taskClaimed: number[];
}

/** 每日任务，见 docs/01 */
export interface TasksSave {
  day: number;
  /** 今天的任务 id */
  ids: string[];
  /** 每项的进度 */
  prog: Record<string, number>;
  /** 今天已领的每日宝箱档（下标） */
  claimed: number[];
}

export interface DecorSave {
  owned: Record<string, string[]>;
  chosen: Record<string, string>;
  done: string[];
}

export interface SaveData {
  version: number;
  level: number;
  coins: number;
  bestCombo: number;
  lives: LivesSave;
  chest: { dry: number; lastLevel: number; adTaken: boolean };
  wheel: { extra: number; dry: number; total: number };
  skillsGranted: Record<string, boolean>;
  tools: Record<string, number>;
  cards: Record<string, number>;
  album: { claimed: number[]; final: boolean; frame: boolean };
  /** adDay：哪天看完了重试广告、还没进成关（读关卡失败、弱网），那天再点重试不用重看；进关时用掉，过了那天作废 */
  challenge: { wonDay: number; streak: number; tryDay: number; tries: number; adDay?: number };
  signin: { count: number; lastDay: number; doubledDay: number };
  week: WeekSave;
  tasks: TasksSave;
  daily: DailySave;
  ads: { interstitialAt: number; interstitialLevel: number; rewardedAt: number };
  seenTips: Record<string, boolean>;
  /** 当前进度关连输几次；gifted = 新手保护期这一关的「输了再进送道具」送过了（docs/01 4.2b） */
  fails: { level: number; count: number; gifted?: boolean };
  /** 正在打、已经走过步的关（0 = 没有）。正常结束（过关、退出、失败）时清掉；启动时还在 = 上次走过步后直接关了 App，补扣 1 条命（docs/01 4.2） */
  playing: number;
  /** 玩家分档（docs/01 2.4） */
  tier: TierSave;
  /** 第一次打开游戏是哪一天（today() 的天数；-1 = 还没记，启动时补）：新玩家插屏保护按装了第几天算 */
  installDay: number;
  /** 结算 IQ 分的最好成绩（docs/01 4.15） */
  bestIq: number;
  /** 主线连胜（docs/01 4.19）：当前进度关接连过关几关、最高几关；在当前进度关失败（含中途离开）清零 */
  streak: { now: number; best: number };
  /** 特殊挑战打赢了几次（docs/01 4.16） */
  special: { done: number };
  /** 计时无尽最好收过几盆（docs/01 4.17） */
  endlessBest: number;
  /** 上次请求应用内评价的 unix 秒（docs/01 4.20）；0 = 没请求过 */
  reviewAt: number;
  settings: { sound: boolean; music: boolean; vibrate: boolean; lang?: string };
  /** 头像换成的收藏生物 id；没有 = 用平台头像（docs/01） */
  avatar?: string;
  /** 每关拿过最好几颗星（docs/01），键是关卡号 */
  stars: Record<string, number>;
  /** 最后一次存档内容变了是什么时候（unix 秒，services/save.ts 写档时记）：云存档两份关数一样时比它（docs/01 4.13）；0 = 还没写过 */
  savedAt: number;
  /** 布置小空间（docs/01 4.21）：每个槽买过哪些样式、现在摆的哪一种（键 = 空间.槽），完成并领过奖的空间 */
  decor: DecorSave;
  /**
   * 内购（docs/01 内购一节）：owned = 买过的非消耗型商品（去广告、新手礼包，恢复购买会补回来）；noAds = 去广告生效；
   * orders = 发过货的订单号（最近 50 个，同一单不发两次）；count = 一共买过几次（统计、礼包频控用）
   */
  iap: { owned: string[]; noAds: boolean; orders: string[]; count: number };
  /** 玩法块：玩法自己的进度（GameSaveCodec 管版本和迁移） */
  game: GameSaveBlock;
}

/** 一件奖品（开奖弹窗用） */
export interface Prize {
  kind: 'coin' | 'skill' | 'inf_life' | 'frame' | 'card';
  amount?: number;
  skill?: string;
  combo?: boolean;
  card_id?: string;
  rarity?: string;
  is_new?: boolean;
  dupe_coins?: number;
}

/** 入账一张卡的结果 */
export interface CardResult {
  id: string;
  rarity: string;
  is_new: boolean;
  coins: number;
}
