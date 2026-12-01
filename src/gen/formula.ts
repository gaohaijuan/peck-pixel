// 关卡公式:第 n 关该多难、画多大、几种颜色、盒子多大、有哪些机关,全部由关卡号算出来。
// 新关卡只要给出画和顿悟点,其余套这里的公式。文字版和数值表在 docs/DIFFICULTY.md,两边保持一致。
// 改了这里的任何常数,把 standard.ts 的 GEN_VERSION 加一,然后 npm run levels 全部重排。

import type { Tier } from '../core/config.ts';

export type Mechanic = 'mystery' | 'chain' | 'ice';

/** 公式里的全部常数。上线后拿真人数据回来校准的就是这一张表。 */
export const F = {
  /**
   * 通关率曲线(2026-12-01 按 game-tuner 体检放缓,大总管定的目标;以谨慎型 = 随手玩、每关最多试 8 次为准):
   *   第 1 关人人能过;第 2–5 关从 open0 每关降 openStep(≥70%);
   *   第 6–11 关按 early 表(50–65%,机关教学关 6、11 ≥ 50%);
   *   第 12 关起每 5 关一轮:逢 5 的倍数是难关(hard,15–25%;第 25、30 关是超难 superHard,≥10%),
   *   难关后一关喘口气(relief ≥ 50%,第 21 关冰块教学关也在这个位置),其余三关是常规关(35–50%),
   *   常规关的基准从 normal0 慢慢降到 normal0 − normalDrop(第 30 关),一轮里依次 +2、0、−3 个点。
   */
  open0: 0.85,
  openStep: 0.05,
  early: { 6: 0.62, 7: 0.6, 8: 0.56, 9: 0.53, 10: 0.5, 11: 0.56 } as Record<number, number>,
  normal0: 0.47,
  normalDrop: 0.08,
  normalWave: { 2: 0.02, 3: 0, 4: -0.03 } as Record<number, number>,
  relief: 0.55,
  hard: { 15: 0.22, 20: 0.21, 25: 0.14, 30: 0.13 } as Record<number, number>,
  /**
   * 按 game-tuner 复测逐关微调的目标(覆盖上面的曲线)。验收允许 ±8 个难度值,比大总管定的区间宽,
   * 体检落在区间外的关把目标往区间中间挪,只重排这几关。2026-12-01:9、10 偏难(调了两轮),15 偏易,21 差一点到 50%,29 偏难。
   */
  tuned: { 9: 0.6, 10: 0.62, 15: 0.2, 21: 0.58, 29: 0.42 } as Record<number, number>,
  /** 第 30 关以后的难关(还没有这些关;以后加关时再按体检定) */
  hardLater: 0.2,
  /** 难关的输法:谨慎型输掉的局里,在搬完 earlyAt 之前就堵死的不能超过 earlyMax(要让玩家输在后半程,差一点就过) */
  earlyAt: 0.35,
  earlyMax: 0.7,
  /** 难度值上限 */
  dMax: 95,
  /** 难度值 → 谨慎型机器人通关率:(1 − d/100) ^ gamma */
  gamma: 1.5,
  /** 实测难度值和目标差多少以内算合格 */
  tol: 8,
  /** 乱点的通关率不能超过目标通关率的这个比例 */
  randomRatio: 0.4,
  /** 乱点上限最低不低于这个数:只打 200 局,1% 以下量不准 */
  randomFloor: 0.02,
  /** 画的边长(宽、高里较大的那个):sideMin + sideGain × (d/100) ^ sidePow。2026-11-29 参考竞品放大到 26–34 */
  sideMin: 26,
  /** 教学关(d < 10,现在只有第 1 关)的边长:画小、块少，几盒就搬完(12-01 用户:第一关只为教学，不能 118 只一盒排半天) */
  tutorialSide: 16,
  sideGain: 8,
  sidePow: 0.6,
  /** 实际边长允许和公式差几格(2026-12-01 曲线放缓后 2 → 3,原有的画不用改尺寸) */
  sideTol: 3,
  /** 格子数占 边长² 的比例要在这个范围里。上限 1.1:手画的关卡可以铺满整块底色(docs/art/level-art-standard.md 第 5 条);
   *  加了天蓝底 + 木框的关(12-01 用户定)比画大一圈，边长在容差内时格数会略超 边长² */
  cellsMinRatio: 0.4,
  cellsMaxRatio: 1.1,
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

/** 第 n 关的目标通关率(谨慎型机器人),见 F 里的曲线说明 */
export function targetRateOf(n: number): number {
  if (n <= 1) return 1;
  if (F.tuned[n] !== undefined) return F.tuned[n];
  if (n <= 5) return F.open0 - F.openStep * (n - 2);
  if (n <= 11) return F.early[n];
  const p = n % 5;
  if (p === 0) return F.hard[n] ?? F.hardLater;
  if (p === 1) return F.relief;
  return F.normal0 - F.normalDrop * Math.min(1, (n - 12) / 18) + F.normalWave[p];
}

/** 第 n 关是不是难关(逢 5 的倍数,从第 15 关起) */
export const isHardLevel = (n: number): boolean => n >= 15 && n % 5 === 0;

/**
 * 第 n 关的难度值 d(0–95,整数):由目标通关率反推,d = 100 × (1 − 通关率^(1/gamma))。
 * 难度值决定画多大、几种颜色、盒子多碎、机关几个(下面几个函数),和档位。
 */
export function levelDifficulty(n: number): number {
  return Math.round(clamp(measuredDifficulty(targetRateOf(n)), 0, F.dMax));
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
  const side = d < 10 ? F.tutorialSide : Math.round(F.sideMin + F.sideGain * (d / 100) ** F.sidePow);
  return {
    side,
    cellsMin: Math.round(side * side * F.cellsMinRatio),
    cellsMax: Math.round(side * side * F.cellsMaxRatio),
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
