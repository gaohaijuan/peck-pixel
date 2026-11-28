// 关卡公式:第 n 关该多难、画多大、几种颜色、盒子多大、有哪些机关,全部由关卡号算出来。
// 新关卡只要给出画和顿悟点,其余套这里的公式。文字版和数值表在 docs/DIFFICULTY.md,两边保持一致。
// 改了这里的任何常数,把 standard.ts 的 GEN_VERSION 加一,然后 npm run levels 全部重排。

import type { Tier } from '../core/config.ts';

export type Mechanic = 'mystery' | 'chain' | 'ice';

/** 公式里的全部常数。上线后拿真人数据回来校准的就是这一张表。 */
export const F = {
  /** 基线:第 2 关的难度值、最多再涨多少、涨得多快(每过 tau 关,剩下的涨幅吃掉 63%) */
  base0: 25,
  baseGain: 58,
  tau: 15,
  /** 波浪:按 关卡号 % 5 取。逢 5、10、15…是难关(+20),难关后面一关放松(−10),然后一关一关往上爬 */
  wave: [20, -10, -3, 3, 9],
  /** 难度值上限 */
  dMax: 95,
  /** 机关教学关(第一次出现某个机关)的难度值上限:人人能过,心思放在看懂机关上 */
  introCap: 35,
  /** 难度值 → 谨慎型机器人通关率:(1 − d/100) ^ gamma */
  gamma: 1.5,
  /** 实测难度值和目标差多少以内算合格 */
  tol: 8,
  /** 乱点的通关率不能超过目标通关率的这个比例 */
  randomRatio: 0.4,
  /** 乱点上限最低不低于这个数:只打 200 局,1% 以下量不准 */
  randomFloor: 0.02,
  /** 画的边长:sideMin + sideGain × (d/100) ^ sidePow */
  sideMin: 18,
  sideGain: 10,
  sidePow: 0.6,
  /** 画的格子数允许偏离 边长² 的比例 */
  cellsTol: 0.2,
} as const;

/** 每 5 关一段。段内用哪些机关:单个机关先练 5 关,再出下一个,然后两两融合(用户定的编排节奏) */
export const MECHANIC_PLAN: Mechanic[][] = [
  [], // 1–5
  ['mystery'], // 6–10
  ['chain'], // 11–15
  ['mystery', 'chain'], // 16–20
  ['ice'], // 21–25
  ['ice', 'mystery'], // 26–30
  ['ice', 'chain'], // 31–35
  ['ice', 'mystery', 'chain'], // 36–40;再往后在加了新机关之前都按这一段
];

const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

/** 第 n 关按编排该有哪些机关;其中第一次出现的那个是 intro(这一关就是它的教学关) */
export function mechanicsOf(n: number): { mechanics: Mechanic[]; intro?: Mechanic } {
  const seg = Math.min(Math.floor((n - 1) / 5), MECHANIC_PLAN.length - 1);
  const mechanics = MECHANIC_PLAN[seg];
  if ((n - 1) % 5 !== 0) return { mechanics };
  const before = new Set(MECHANIC_PLAN.slice(0, seg).flat());
  return { mechanics, intro: mechanics.find((m) => !before.has(m)) };
}

/**
 * 第 n 关的难度值 d(0–95,整数)。
 *   d(1) = 0
 *   d(n) = base0 + baseGain × (1 − e^(−(n−2)/tau)) + wave[n % 5]      (n ≥ 2)
 *   机关教学关不超过 introCap
 */
export function levelDifficulty(n: number): number {
  if (n <= 1) return 0;
  let d = F.base0 + F.baseGain * (1 - Math.exp(-(n - 2) / F.tau)) + F.wave[n % 5];
  if (mechanicsOf(n).intro) d = Math.min(d, F.introCap);
  return Math.round(clamp(d, 0, F.dMax));
}

/** 难度值 d 对应的目标:谨慎型机器人(只放马上能搬的颜色)的通关率 */
export function targetWinRate(d: number): number {
  return (1 - d / 100) ** F.gamma;
}

/** 反过来:由实测的谨慎型通关率算出“实测难度值” */
export function measuredDifficulty(cautious: number): number {
  return 100 * (1 - clamp(cautious, 0, 1) ** (1 / F.gamma));
}

/** 显示给玩家的档位 */
export function tierOf(d: number): Tier {
  return d < 10 ? '入门' : d < 40 ? '普通' : d < 60 ? '进阶' : d < 80 ? '困难' : '超难';
}

/** 不动脑子的点法的上限:乱点的通关率;呆板点法(死盯一列 ×4、一排一排扫 ×2)最多能过几种 */
export function mindlessCaps(d: number): { random: number; rote: number } {
  if (d < 10) return { random: 1, rote: 6 };
  return { random: Math.max(F.randomFloor, targetWinRate(d) * F.randomRatio), rote: 0 };
}

/** 这个难度的画该多大、至少几种颜色 */
export function artSpec(d: number): { side: number; cellsMin: number; cellsMax: number; colorsMin: number } {
  const side = Math.round(F.sideMin + F.sideGain * (d / 100) ** F.sidePow);
  return {
    side,
    cellsMin: Math.round(side * side * (1 - F.cellsTol)),
    cellsMax: Math.round(side * side * (1 + F.cellsTol)),
    // 颜色不够多的画怎么排都难不起来(5 个窝正好一种颜色放一个)
    colorsMin: Math.min(10, 4 + Math.floor(d / 15)),
  };
}

/** 每盒装几只蚂蚁 [最少, 最多]:越难盒子越碎。第 1 关是大盒子,几下就搬完 */
export function crateRange(d: number): [number, number] {
  if (d < 10) return [40, 120];
  return [Math.round(10 - d / 20), Math.round(44 - d / 10)];
}

/** 一共 crates 个盒子时,放几个问号盒、几对连体盒 */
export function mechanicCounts(d: number, crates: number, mechanics: Mechanic[]): { mystery: number; chains: number } {
  return {
    mystery: mechanics.includes('mystery') ? Math.max(2, Math.round(crates * (0.06 + 0.0006 * d))) : 0,
    chains: mechanics.includes('chain') ? Math.max(1, Math.round(crates * (0.03 + 0.0004 * d))) : 0,
  };
}
