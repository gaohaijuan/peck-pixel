// 特殊挑战（docs/01 4.16）：过了第 from 关开放，之后每过 every 关多一次机会，机会攒着、打完一次少一次。
// 题库在 config/special/（tools/level/gen.ts 按 config/special.json 出题），按打完的次数轮着用。
// 不扣命、不动档位，没有星级、IQ、宝箱；赢了按权重抽一个奖包，看广告再发一份（翻倍）。存档 save.special = { done }。
import type { EconomyConfig, SpecialReward } from '../config';
import type { Rng } from '../rng/rng';
import { idiv } from '../util';
import type { Prize, SaveData } from './save';
import * as Skills from './skills';

/** 一共攒了几次机会（已经过了几个关口：from、from + every……，「过了」= 进度已经在它后面） */
export function earned(save: SaveData, eco: EconomyConfig): number {
  const c = eco.special;
  if (!c || save.level <= c.from) return 0;
  return idiv(save.level - 1 - c.from, c.every) + 1;
}

/** 现在还有几次没打 */
export function available(save: SaveData, eco: EconomyConfig): number {
  return Math.max(0, earned(save, eco) - save.special.done);
}

/** 下一次机会在过了第几关以后 */
export function nextAt(save: SaveData, eco: EconomyConfig): number {
  const c = eco.special;
  if (!c) return 0;
  return c.from + earned(save, eco) * c.every;
}

/** 这一次打题库里的第几题（1 起） */
export function nextIndex(save: SaveData, eco: EconomyConfig): number {
  const c = eco.special;
  return c ? (save.special.done % c.bank) + 1 : 1;
}

/** 打赢了：机会用掉一次，按权重抽一个奖包并发下去（返回发了什么，界面照着展示；看广告翻倍时再 grant 一遍） */
export function win(save: SaveData, eco: EconomyConfig, rng: Rng): SpecialReward | null {
  const c = eco.special;
  if (!c) return null;
  save.special.done += 1;
  const total = c.rewards.reduce((a, r) => a + r.weight, 0);
  let roll = rng.randf() * total;
  let pick = c.rewards[c.rewards.length - 1];
  for (const r of c.rewards) {
    roll -= r.weight;
    if (roll < 0) {
      pick = r;
      break;
    }
  }
  grant(save, pick);
  return pick;
}

/** 发一个奖包（翻倍时再调一次） */
export function grant(save: SaveData, r: SpecialReward): void {
  save.coins += r.coins ?? 0;
  for (const [id, n] of Object.entries(r.tools ?? {})) Skills.add(save, id, n);
}

/** 奖包里有什么（界面用） */
export function prizes(r: SpecialReward): Prize[] {
  const out: Prize[] = [];
  if (r.coins) out.push({ kind: 'coin', amount: r.coins });
  for (const [id, n] of Object.entries(r.tools ?? {})) out.push({ kind: 'skill', skill: id, amount: n });
  return out;
}
