// 关卡标准里能用程序检查的部分。文字版在 docs/LEVEL_STANDARD.md,难度公式在 formula.ts / docs/DIFFICULTY.md。

import { BED_COLOR } from '../core/config.ts';
import type { LevelDef, LevelStats } from '../core/types.ts';
import { artSpec, F, isHardLevel, measuredDifficulty, mindlessCaps, targetWinRate } from './formula.ts';

/** 测难度时每种机器人打几局(tune = 出题调难度时用,省一点) */
export const MEASURE_RUNS = { cautious: 200, lookahead: 30, random: 200, cautiousTune: 100, randomTune: 50 };

/**
 * 出题时调难度用一批随机种子,验收时换另一批。
 * 如果用同一批,托盘会被调成“刚好对这批种子合适”,换一批就回落(赢家诅咒),量出来的难度是假的。
 */
export const SEED_TUNE = 1000;
export const SEED_VERIFY = 500000;

/** 出题算法、机器人或公式改了、会让同一份关卡源文件排出不同托盘时,把这个数加一(build-levels 的缓存靠它失效) */
export const GEN_VERSION = 10;

/** 两种颜色至少要差这么多(RGB 距离),玩家才能一眼分清 */
export const MIN_COLOR_GAP = 60;

/** 推演型机器人(多想两步)至少要有这么高的通关率:难关也得是“想清楚了能过” */
export const MIN_LOOKAHEAD = 0.1;

export function colorGap(a: string, b: string): number {
  const x = parseInt(a.slice(1), 16);
  const y = parseInt(b.slice(1), 16);
  return Math.hypot((x >> 16) - (y >> 16), ((x >> 8) & 255) - ((y >> 8) & 255), (x & 255) - (y & 255));
}

/** 只看难度那几条(出题工具换种子重排时用):返回不达标的条目 */
export function checkDifficulty(d: number, stats: Pick<LevelStats, 'cautious' | 'lookahead' | 'random' | 'rote' | 'early'>, id = 0): string[] {
  const out: string[] = [];
  if (isHardLevel(id) && stats.early > F.earlyMax) {
    out.push(`难关输得太早:谨慎型有 ${pct(stats.early)} 的局在搬完 ${pct(F.earlyAt)} 之前就堵死,应不超过 ${pct(F.earlyMax)}(要让玩家输在后半程)`);
  }
  const got = measuredDifficulty(stats.cautious);
  if (d < 10) {
    if (stats.cautious < 0.9) out.push(`入门关要人人能过:谨慎型通关率 ${pct(stats.cautious)},应不低于 90%`);
  } else if (Math.abs(got - d) > F.tol) {
    out.push(`难度不符:目标难度值 ${d}(谨慎型通关率 ${pct(targetWinRate(d))}),实测 ${Math.round(got)}(${pct(stats.cautious)}),${got < d ? '太容易' : '太难'}`);
  }
  const cap = mindlessCaps(d);
  if (stats.random > cap.random) out.push(`乱点也能过:乱点通关率 ${pct(stats.random)},这个难度要不超过 ${pct(cap.random)}`);
  if (stats.rote > cap.rote) out.push(`呆板点法也能过:死盯一列、一排一排扫这 6 种点法里有 ${stats.rote} 种能过,应该一种都不能过`);
  if (stats.lookahead + 0.05 < stats.cautious) out.push('多想几步反而更容易输:这关靠的是运气,不是规划');
  if (stats.lookahead < MIN_LOOKAHEAD) out.push(`想清楚了也过不去:推演型通关率 ${pct(stats.lookahead)},应不低于 ${pct(MIN_LOOKAHEAD)}`);
  return out;
}

/** 返回不达标的条目;空数组表示通过 */
export function checkStandard(def: LevelDef, stats: LevelStats): string[] {
  const d = def.difficulty ?? 0;
  const out = checkDifficulty(d, stats, def.id);
  if (!def.aha || def.aha.trim().length < 6) out.push('顿悟点没写,或者太短');
  const spec = artSpec(d);
  const cells = def.art.reduce((s, row) => s + [...row].filter((ch) => ch !== '.').length, 0);
  const side = Math.max(def.art.length, def.art[0]?.length ?? 0);
  if (Math.abs(side - spec.side) > F.sideTol) out.push(`画的边长不合公式:这个难度较长的一边该是 ${spec.side} 格左右,现在 ${side} 格`);
  if (cells < spec.cellsMin || cells > spec.cellsMax) {
    out.push(`画的格子数不合公式:这个难度该在 ${spec.cellsMin}–${spec.cellsMax} 格,现在 ${cells} 格`);
  }
  const keys = Object.keys(def.palette);
  if (keys.length < spec.colorsMin) out.push(`颜色太少:这个难度至少要 ${spec.colorsMin} 种颜色,现在 ${keys.length} 种`);
  const hasIce = !!def.ice?.some((row) => row.includes('#'));
  if (hasIce !== !!def.mechanics?.includes('ice')) out.push(hasIce ? '画上有冰块,但这一关的机关里没有冰块' : '这一关该有冰块,源文件里没有 ice');
  for (let i = 0; i < keys.length; i++) {
    const a = def.palette[keys[i]];
    if (colorGap(a, BED_COLOR) < MIN_COLOR_GAP) out.push(`颜色 "${keys[i]}"(${a})和画板底色太接近,搬没搬走看不出来`);
    for (let j = i + 1; j < keys.length; j++) {
      const b = def.palette[keys[j]];
      if (colorGap(a, b) < MIN_COLOR_GAP) out.push(`颜色 "${keys[i]}"(${a})和 "${keys[j]}"(${b})太接近,玩家分不清`);
    }
  }
  // 原来是 8 个;12-01 用户定第 1 关加天蓝底 + 木框(颜色更丰富),8 种颜色按层拆完是 11 盒,放宽到 12
  if (def.id === 1 && stats.crates > 12) out.push('第一关太长:盒子不要超过 12 个');
  return out;
}

export const pct = (x: number): string => `${Math.round(x * 100)}%`;
