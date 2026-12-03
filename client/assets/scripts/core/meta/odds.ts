// 随机奖励的概率公示（工作室基线第 30 条：转盘、开卡、宝箱的概率在界面公示；docs/01 第 4 节）。
// 只从配置算百分比，和真正抽奖用的是同一份数据（wheel.ts、levelChest.ts、cards.ts、special.ts 的抽法）；界面在 ui/popups.ts 的 oddsPopup。
import type { EconomyConfig, Rarity } from '../config';
import * as Wheel from './wheel';

export interface RarityOdds {
  rarity: Rarity;
  percent: number;
}

/** 宝箱抽奖（主页「抽奖」）一次的各奖品概率：和 Wheel.spin 的抽法一致（按 weight 占比） */
export function wheel(eco: EconomyConfig): ReturnType<typeof Wheel.odds> {
  return Wheel.odds(eco);
}

/**
 * 过关宝箱：普通关先按 normal 的 coins / skill / card（1–100 掷一次）定开出金币、道具还是收藏卡；难关、超难关（challenge）必出卡，
 * 而且稀有及以上的权重乘 challengeRareBoost。出卡时的稀有度按 cardRates（签到、每日挑战、连击送卡等也用这张表）
 */
export function levelChest(eco: EconomyConfig, challenge: boolean): { coins: number; skill: number; card: number; rarities: RarityOdds[] } {
  const n = eco.chest.normal;
  const coins = challenge ? 0 : n.coins;
  const skill = challenge ? 0 : n.skill;
  return { coins, skill, card: 100 - coins - skill, rarities: cardRarities(eco, challenge ? eco.chest.challengeRareBoost : 1) };
}

/** 收藏卡稀有度（cardRates 归一化）；boost：稀有及以上的权重乘几（和 Cards.rollRarity 的 boostRank = rare 一致） */
export function cardRarities(eco: EconomyConfig, boost = 1): RarityOdds[] {
  const order = eco.rarities;
  const rareRank = order.indexOf('rare' as Rarity);
  const w = order.map((r, i) => Number(eco.chest.cardRates[r] ?? 0) * (rareRank >= 0 && i >= rareRank ? boost : 1));
  const total = w.reduce((a, b) => a + b, 0);
  return order.map((rarity, i) => ({ rarity, percent: total > 0 ? (w[i] / total) * 100 : 0 }));
}

/** 连击送卡：一局连击到第几下有多大机会送一张收藏卡（combo.cardChance，键是连击数） */
export function comboCard(eco: EconomyConfig): { at: number; percent: number }[] {
  return Object.entries(eco.combo.cardChance)
    .map(([k, v]) => ({ at: Number(k), percent: Number(v) }))
    .sort((a, b) => a.at - b.at);
}

/** 特殊挑战赢了抽的奖包（按 weight 占比） */
export function special(eco: EconomyConfig): { coins: number; tools: Record<string, number>; percent: number }[] {
  const list = eco.special?.rewards ?? [];
  const total = list.reduce((a, r) => a + r.weight, 0);
  return list.map((r) => ({ coins: r.coins ?? 0, tools: r.tools ?? {}, percent: total > 0 ? (r.weight / total) * 100 : 0 }));
}

/** 显示用：保留到小数点后最多 2 位，去掉多余的 0（26.95 → 26.95，53 → 53，0.3093 → 0.31） */
export function pct(v: number): string {
  return `${Number(v.toFixed(2))}%`;
}
