// 过关结算。把基础金币、连击金币、首胜、重玩限额、进度推进、技能解锁一次算完。
// 宝箱不在这里开：chest_ok 为 true 时界面层再调 LevelChest.open。
import type { EconomyConfig, FinishAdEntry } from '../config';
import type { Rng } from '../rng/rng';
import { bestBonusFor } from './combo';
import * as Daily from './daily';
import * as Bonus from './bonus';
import * as Features from './features';
import * as Ladder from './ladder';
import * as Lives from './lives';
import * as Skills from './skills';
import * as Tasks from './tasks';
import * as Wheel from './wheel';
import type { SaveData } from './save';

export interface WinArgs {
  level: number;
  /** 没用道具一次过（玩家分档升档用，docs/01 2.4）；不给 = 不算 */
  clean?: boolean;
  /** 收满了存钱罐（存钱罐奖励关，docs/01 4.14） */
  piggy?: boolean;
  challenge: boolean;
  /** 超难关（每 20 关，docs/01） */
  boss?: boolean;
  day: number;
  now: number;
  combo_coins?: number;
  best_combo?: number;
  /** 这一关的目标盆数（economy.json 配了 coinsPerPot 时按盆算过关金币；排序玩法） */
  pots?: number;
  /**
   * 这一关的基础金币（玩法数值表的「发奖」列，LevelBase.reward.coins）：给了就用它，优先于 pots 和关卡类型的默认值。
   * 外壳不懂玩法，别的玩法的钱怎么算由玩法给
   */
  coins?: number;
}

export interface WinResult {
  rewarded: boolean;
  replay: boolean;
  first_win: boolean;
  coins_base: number;
  coins_combo: number;
  coins_best: number;
  /** 存钱罐奖励（docs/01 4.14） */
  coins_piggy: number;
  /** 这次过关金币翻倍了（docs/01 4.14） */
  doubled: boolean;
  coins: number;
  level_up: boolean;
  new_skills: string[];
  new_features: string[];
  wheel_spin: boolean;
  unlimited: number;
  chest_ok: boolean;
  /** 第一次过了礼包关送的技能（docs/01）；没送就没有这一项 */
  gift?: string[];
}

export function win(save: SaveData, eco: EconomyConfig, args: WinArgs): WinResult {
  Daily.roll(save, args.day);
  const levelId = args.level;
  const daily = save.daily;
  const replay = levelId < save.level;
  let rewarded = true;
  if (replay) {
    rewarded = daily.replay < eco.replay.rewardedPerDay;
    daily.replay += 1;
  }
  const res: WinResult = {
    rewarded,
    replay,
    first_win: false,
    coins_base: 0,
    coins_combo: 0,
    coins_best: 0,
    coins_piggy: 0,
    doubled: false,
    coins: 0,
    level_up: false,
    new_skills: [],
    new_features: [],
    wheel_spin: false,
    unlimited: 0,
    chest_ok: rewarded,
  };
  if (rewarded) {
    const kind = args.boss ? 'boss' : args.challenge ? 'hard' : 'normal';
    res.coins_base = baseCoins(eco, kind, args.pots ?? 0, args.coins);
    // 双倍金币、存钱罐：只在首次通过当前进度关时有（docs/01 4.14）
    if (Bonus.canDouble(save, eco, levelId, kind)) {
      res.coins_base *= 2;
      res.doubled = true;
      daily.doubled += 1;
    }
    if (args.piggy && !replay && eco.piggy) res.coins_piggy = eco.piggy.coins;
    res.coins_combo = Math.trunc(args.combo_coins ?? 0);
    res.coins_best = bestBonusFor(Math.trunc(args.best_combo ?? 0), eco.combo);
    res.coins = res.coins_base + res.coins_combo + res.coins_best + res.coins_piggy;
    save.coins += res.coins;
  }
  if (!daily.firstWin) {
    daily.firstWin = true;
    res.first_win = true;
    res.wheel_spin = true;
    Wheel.addSpins(save, eco.wheel.firstWinSpins);
    res.unlimited = eco.lives.firstWinUnlimitedSeconds;
    Lives.grantUnlimited(save, res.unlimited, args.now);
  }
  // 每日任务「过关」：重玩也算（docs/01）
  Tasks.add(save, eco, args.day, 'win');
  if (levelId === save.level) {
    // 干净连胜 = 没用道具、而且一次过：这一关之前失败过（重试过关）不算（docs/01 2.4）
    const firstTry = save.fails.level !== levelId || save.fails.count === 0;
    // 失败记录只属于当前进度关：重玩旧关过了不清它
    save.fails = { level: 0, count: 0 };
    // 本周过关数（好友周榜的分数）只算首次通过，重玩旧关不算
    save.week.cleared += 1;
    // 连胜：失败时（Meta.failLevel）已经清零，这里只加
    save.streak.now += 1;
    save.streak.best = Math.max(save.streak.best, save.streak.now);
    const old = save.level;
    Ladder.win(save, eco, levelId, args.clean === true && firstTry);
    save.level = levelId + 1;
    res.level_up = true;
    res.new_features = Features.newlyUnlocked(eco, old, levelId + 1);
    res.new_skills = Skills.syncUnlocks(save, eco);
    const gift = Skills.grantGift(save, eco, levelId);
    if (gift.length > 0) res.gift = gift;
  }
  return res;
}

/** 过关的基础金币：玩法给了这一关的发奖（coins）就用它；配了 coinsPerPot 按「目标盆数 × 每盆金币」，否则按关卡类型 */
export function baseCoins(eco: EconomyConfig, kind: 'normal' | 'hard' | 'boss', pots: number, coins?: number): number {
  if (coins !== undefined && coins >= 0) return Math.round(coins);
  if (eco.coinsPerPot !== undefined && pots > 0) return pots * eco.coinsPerPot;
  return kind === 'boss' ? (eco.bossCoins ?? eco.challengeCoins) : kind === 'hard' ? eco.challengeCoins : eco.levelCoins;
}

/** 结算看广告的奖励（economy.json 的 finishAd）：这种关没有返回 null；技能只抽已经开放的（unlocked） */
export function drawFinishAd(eco: EconomyConfig, kind: 'normal' | 'hard' | 'boss' | 'endless', unlocked: readonly string[], rng: Rng): FinishAdEntry | null {
  const fa = eco.finishAd;
  if (!fa || !fa.kinds.includes(kind)) return null;
  const pool = fa.entries.filter((e) => e.kind === 'coins' || (e.id !== undefined && unlocked.includes(e.id)));
  const total = pool.reduce((a, e) => a + e.weight, 0);
  if (total <= 0) return null;
  let x = rng.randf() * total;
  for (const e of pool) {
    x -= e.weight;
    if (x < 0) return e;
  }
  return pool[pool.length - 1];
}

/** 看完结算广告发奖 */
export function grantFinishAd(save: SaveData, prize: FinishAdEntry): void {
  if (prize.kind === 'coins') save.coins += prize.amount;
  else if (prize.id) Skills.add(save, prize.id, prize.amount);
}

/** 看完翻倍广告后调用：把本次结算金币再发一份，返回加了多少 */
export function doubleCoins(save: SaveData, eco: EconomyConfig, result: WinResult): number {
  const extra = result.coins * (eco.adCoinMultiplier - 1);
  save.coins += extra;
  return extra;
}
