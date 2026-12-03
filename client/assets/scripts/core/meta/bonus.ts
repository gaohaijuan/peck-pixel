// 主线的两种额外金币（docs/01 4.14）：难关双倍金币、存钱罐奖励关。只在首次打当前进度关时有，重玩、每日挑战没有。
import type { EconomyConfig } from '../config';
import { PARK, type SortLevel } from '../sort/types';
import type { SaveData } from './save';

/** 第 level 关是不是存钱罐奖励关的关位（from 起每 every 关） */
export function isPiggyLevel(eco: EconomyConfig, level: number): boolean {
  const p = eco.piggy;
  return !!p && level >= p.from && (level - p.from) % p.every === 0;
}

/**
 * 存钱罐换哪种颜色：整关（开局 + 换绳）只有一盆的颜色，换绳里最晚出来的那种优先（玩家快打完时才收到，攒着更有盼头）；
 * 没有只有一盆的颜色返回 -1（这一关不出存钱罐）
 */
export function piggyColor(lv: SortLevel): number {
  const pots = [...lv.ropes, ...lv.waves].filter((r) => r && r.pot !== PARK).map((r) => (r as { pot: number }).pot);
  const count = new Map<number, number>();
  for (const c of pots) count.set(c, (count.get(c) ?? 0) + 1);
  for (let i = pots.length - 1; i >= 0; i--) if (count.get(pots[i]) === 1) return pots[i];
  return -1;
}

/** 这一关首次通关能不能拿双倍金币：第 from 关起、kinds 里的关、今天还没拿满 daily 次 */
export function canDouble(save: SaveData, eco: EconomyConfig, level: number, kind: string): boolean {
  const d = eco.doubleCoins;
  return !!d && level >= d.from && d.kinds.includes(kind) && level === save.level && save.daily.doubled < d.daily;
}
