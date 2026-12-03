// 结算 IQ 分（docs/01 4.15）：按连击、走得省不省、用没用道具、快不快算一个当局表现分。只用来展示和记最好成绩，不发奖。
import type { IqConfig } from '../config';
import { clampi } from '../util';

export interface IqArgs {
  /** 这一局最高连击 */
  bestCombo: number;
  /** 走了几步 */
  steps: number;
  /** 参考解几步 */
  refSteps: number;
  /** 用了几样道具 */
  items: number;
  /** 用了几秒 */
  seconds: number;
  /** 预估几秒（estimateSeconds） */
  estSeconds: number;
}

/** 基础分 + 连击（每击 perCombo，最多 comboMax）+ 省步（参考解步数 ÷ 实际步数 × effPoints，比值最多 effCap）+ 没用道具 clean + 比预估快（最多 fast），夹在 [min, max] */
export function score(cfg: IqConfig, a: IqArgs): number {
  let s = cfg.base;
  s += Math.min(cfg.comboMax, Math.max(0, a.bestCombo) * cfg.perCombo);
  if (a.steps > 0) s += cfg.effPoints * Math.min(cfg.effCap, a.refSteps / a.steps);
  if (a.items === 0) s += cfg.clean;
  if (a.estSeconds > 0 && a.seconds < a.estSeconds) s += cfg.fast * (1 - a.seconds / a.estSeconds);
  return clampi(Math.round(s), cfg.min, cfg.max);
}
