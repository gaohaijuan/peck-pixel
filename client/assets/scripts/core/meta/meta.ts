// 局外规则里零散的几项：关卡循环、连败降难度、免费金币、广告频控。
// 全部是对存档的纯计算；日期、时间、随机数由调用方传入。
import type { AdsConfig, EconomyConfig, ShellUiConfig } from '../config';
import * as Daily from './daily';
import * as Ladder from './ladder';
import * as Lives from './lives';
import type { SaveData } from './save';

/** 第 id 关用哪个关卡文件：关卡不循环（用户 2026-11-23 定），超过总数按最后一关算（全部通关以后不会再进关，见 allCleared） */
export function levelFile(id: number, count: number): number {
  return Math.max(1, Math.min(id, count));
}

/** 全部通关：进度（下一关）已经超过关卡总数（docs/01 4.12） */
export function allCleared(level: number, count: number): boolean {
  return level > count;
}

/**
 * 失败记一次，返回下次该用的易化档位（0 = 普通）。
 * 只记当前进度关：重玩旧关（或试玩里跳着打的关）不改写当前关的失败记录、不动档位（docs/01 2.4）
 */
export function failLevel(save: SaveData, eco: EconomyConfig, levelId: number): number {
  if (levelId !== save.level) return 0;
  const fails = save.fails;
  if (fails.level !== levelId) {
    fails.level = levelId;
    fails.count = 0;
    fails.gifted = false;
  }
  fails.count += 1;
  save.streak.now = 0;
  Ladder.fail(save, eco);
  return easeFor(save, eco, levelId);
}

/**
 * 启动时：上次走过步后没正常结束（直接关掉 App）就按中途离开算——扣 1 条命（前几关、无限生命期间不扣）、记一次失败（连输降档照算）。
 * 返回扣没扣命（docs/01 4.2）
 */
export function settleAbandoned(save: SaveData, eco: EconomyConfig, now: number): boolean {
  const level = save.playing;
  if (!level) return false;
  save.playing = 0;
  failLevel(save, eco, level);
  return Lives.lose(save, eco, level, true, now);
}

export function easeFor(save: SaveData, eco: EconomyConfig, levelId: number): number {
  if (save.fails.level !== levelId) return 0;
  let ease = 0;
  for (const threshold of eco.easeAfterFails) if (save.fails.count >= threshold) ease++;
  return ease;
}

/** 今天看广告领金币还剩几次 */
export function freeCoinLeft(save: SaveData, eco: EconomyConfig, day: number): number {
  Daily.roll(save, day);
  return Math.max(eco.freeCoin.daily - save.daily.freeCoin, 0);
}

/** 看完广告领金币（rv_free_coin）。次数用完返回 false */
export function takeFreeCoin(save: SaveData, eco: EconomyConfig, day: number): boolean {
  Daily.roll(save, day);
  if (save.daily.freeCoin >= eco.freeCoin.daily) return false;
  save.daily.freeCoin += 1;
  save.coins += eco.freeCoin.amount;
  return true;
}

/** 这一关能不能主动出广告（横幅、结算的看广告按钮）：ads.json 的 quietUntilLevel 以前不出 */
export function adsQuiet(ads: AdsConfig, levelId: number): boolean {
  return levelId <= (ads.quietUntilLevel ?? 0);
}

/**
 * 过关后点「下一关」时该不该弹插屏。now 是单调递增的秒数，day 是今天（新玩家保护按装了第几天、今天打了几局）。
 * replay = 这一关是重玩旧关：不弹（明写的规则；原来靠关号差是负数顺带不弹，复查 issue #1）
 */
export function shouldShowInterstitial(save: SaveData, ads: AdsConfig, levelId: number, now: number, day: number, replay = false): boolean {
  if (replay) return false;
  const rule = ads.interstitial;
  if (rule.enabled === false) return false;
  const st = save.ads;
  const d = save.installDay >= 0 ? Math.max(0, day - save.installDay) : 0;
  const games = save.daily.day >= day ? save.daily.games : 0;
  const needGames = rule.protectByDay?.[d] ?? 0;
  const cd = rule.cdByDay?.[d] ?? rule.minSeconds;
  return (
    levelId >= rule.minLevel &&
    games >= needGames &&
    now - st.interstitialAt >= cd &&
    levelId - st.interstitialLevel >= rule.minLevelsBetween &&
    now - st.rewardedAt >= rule.skipAfterRewardedSeconds
  );
}

/** 打完一局（过关、输了、走过步后离开）：今天的局数 +1（新玩家插屏保护用） */
export function countGame(save: SaveData, day: number): void {
  Daily.roll(save, day);
  save.daily.games += 1;
}

export function markInterstitial(save: SaveData, levelId: number, now: number): void {
  save.ads.interstitialAt = now;
  save.ads.interstitialLevel = levelId;
}

/**
 * 应用内评价（docs/01 4.20）：主线过关后该不该请求一次。now 是 unix 秒；revived = 这一局复活过。
 * 系统时间往回调过（上次请求比现在还晚）时按刚请求过算，不连着请求
 */
export function shouldAskReview(save: SaveData, rule: ShellUiConfig['review'], levelId: number, revived: boolean, now: number): boolean {
  if (revived || levelId < rule.minLevel) return false;
  const last = save.reviewAt ?? 0;
  return last <= 0 || now - last >= rule.cooldownDays * 86400;
}

export function markReview(save: SaveData, now: number): void {
  save.reviewAt = now;
}

export function markRewarded(save: SaveData, now: number): void {
  save.ads.rewardedAt = now;
}
