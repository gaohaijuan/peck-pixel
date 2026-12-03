// 玩家分档（docs/01 2.4）：1–5 档，档位越高同一关的题越难（config/levels.json 的 tiers）。
// 只看当前进度关：首次过关、在当前关失败才动档位，重玩旧关不算。存档字段 save.tier = { lv, streak, misses }。
import type { EconomyConfig } from '../config';
import * as Daily from './daily';
import type { SaveData, TierSave } from './save';

export function fresh(): TierSave {
  return { lv: 1, streak: 0, misses: 0 };
}

/**
 * 过了当前进度关（Settle.win 在推进进度前调）。clean = 没用道具、这一关之前没失败过（一次过）：
 * 过了第 startAfter 关还在 1 档就升到 start 档；干净过关连胜够 promote[档位 − 1] 局升一档（不超过 5 档）
 */
export function win(save: SaveData, eco: EconomyConfig, levelId: number, clean: boolean): void {
  const c = eco.tiers;
  if (!c) return;
  const t = save.tier;
  t.misses = 0;
  if (levelId >= c.startAfter && t.lv < c.start) {
    t.lv = c.start;
    t.streak = 0;
    return;
  }
  if (t.lv < c.start) return;
  t.streak = clean ? t.streak + 1 : 0;
  const need = c.promote[t.lv - 1] ?? 0;
  if (t.lv < 5 && need > 0 && t.streak >= need) {
    t.lv += 1;
    t.streak = 0;
  }
}

/** 在当前进度关失败了一次（中途离开、卡住放弃、启动时补扣，都走 Meta.failLevel）：连胜清零，连着失败 demoteAfterFails 次降一档（不低于 1 档） */
export function fail(save: SaveData, eco: EconomyConfig): void {
  const c = eco.tiers;
  if (!c) return;
  const t = save.tier;
  t.streak = 0;
  t.misses += 1;
  if (t.misses >= c.demoteAfterFails) {
    t.lv = Math.max(1, t.lv - 1);
    t.misses = 0;
  }
}

/**
 * 打第 levelId 关用第几档的题（1–5）：前 startAfter 关、重玩旧关（不是当前进度关）都是 1 档（默认题）；同一关失败 lowerAfterRetries 次，这一关临时低一档。
 * 实验 dailyEasyStarts（给了 day 才看）：每天前几次开当前进度关也低一档（和上面那条不叠加）
 */
export function tierFor(save: SaveData, eco: EconomyConfig, levelId: number, day?: number): number {
  const c = eco.tiers;
  if (!c || levelId <= c.startAfter || levelId !== save.level) return 1;
  const lv = Math.max(1, Math.min(5, save.tier.lv));
  const retry = save.fails.level === levelId && save.fails.count >= c.lowerAfterRetries;
  const starts = day !== undefined && save.daily.day >= day ? save.daily.starts : 0;
  const easy = day !== undefined && starts < (c.dailyEasyStarts ?? 0);
  return retry || easy ? Math.max(1, lv - 1) : lv;
}

/** 开了一局当前进度关（不是续局）：今天的开局数 +1（dailyEasyStarts 用），先调 tierFor 再调它 */
export function noteStart(save: SaveData, day: number): void {
  Daily.roll(save, day);
  save.daily.starts += 1;
}
