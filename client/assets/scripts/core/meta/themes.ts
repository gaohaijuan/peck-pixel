// 主题轮换（docs/01 4.18）：从第 from 关起每 every 关（12、22……），以及特殊挑战，花换成主题造型（猫、小鸟……轮着来）。
// 只换画面，规则、题面不变。返回主题 id（ui/theme/<id>_<颜色号>），'' = 不换。
import type { EconomyConfig } from '../config';

export function forLevel(eco: EconomyConfig, level: number): string {
  const c = eco.themes;
  if (!c || c.list.length === 0 || level < c.from || (level - c.from) % c.every !== 0) return '';
  return c.list[((level - c.from) / c.every) % c.list.length];
}

/** 特殊挑战第 n 题（1 起）用哪个主题 */
export function forSpecial(eco: EconomyConfig, n: number): string {
  const c = eco.themes;
  if (!c || !c.special || c.list.length === 0) return '';
  return c.list[(n - 1) % c.list.length];
}
