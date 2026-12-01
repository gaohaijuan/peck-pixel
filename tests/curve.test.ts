// 难度曲线(src/gen/formula.ts 的 targetRateOf):大总管 2026-12-01 定的放缓目标写成检查,改公式常数时不能悄悄越界。
// 这里查的是“目标”;实测是否达标由 npm run levels(逐关验收)和 game-tuner(漏斗、尖峰)查。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isHardLevel, mechanicsOf, targetRateOf } from '../src/gen/formula.ts';

const N = 30;
const rate = (n: number): number => targetRateOf(n);
/** 每关最多试 8 次,能过的比例 */
const passWithin8 = (p: number): number => 1 - (1 - p) ** 8;

test('难度曲线:各段目标通关率在大总管定的范围里', () => {
  for (let n = 1; n <= 5; n++) assert.ok(rate(n) >= 0.7, `第 ${n} 关目标 ${rate(n)} < 70%`);
  for (let n = 6; n <= 11; n++) assert.ok(rate(n) >= 0.5 && rate(n) <= 0.65, `第 ${n} 关目标 ${rate(n)} 不在 50–65%`);
  let superHard = 0;
  for (let n = 12; n <= N; n++) {
    const p = rate(n);
    if (isHardLevel(n)) {
      if (p < 0.15) superHard++;
      assert.ok(p >= 0.1 && p <= 0.25, `第 ${n} 关(难关)目标 ${p} 不在 10–25%`);
      assert.ok(!isHardLevel(n + 1), `第 ${n}、${n + 1} 关连着两个难关`);
      assert.ok(rate(n + 1) >= 0.5, `难关第 ${n} 关后面一关目标 ${rate(n + 1)} < 50%`);
    } else if (rate(n) < 0.5) {
      assert.ok(p >= 0.35, `第 ${n} 关(常规关)目标 ${p} 不在 35–50%`);
    }
  }
  assert.ok(superHard <= 2, `超难关 ${superHard} 个,最多 2 个`);
  for (let n = 2; n <= N; n++) if (mechanicsOf(n).intro) assert.ok(rate(n) >= 0.5, `机关教学关第 ${n} 关目标 ${rate(n)} < 50%`);
});

test('难度曲线:按目标算的漏斗,第 16 关 ≥60 人,第 30 关 ≥25 人', () => {
  let alive = 100;
  for (let n = 1; n <= N; n++) {
    alive *= passWithin8(rate(n));
    if (n === 16) assert.ok(alive >= 60, `第 16 关只剩 ${alive.toFixed(1)} 人`);
  }
  // 实测在目标 ±8 个难度值里波动,留 3 人余量
  assert.ok(alive >= 28, `第 30 关只剩 ${alive.toFixed(1)} 人`);
});
