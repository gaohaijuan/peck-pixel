// 错峰、波浪、掉落时长：纯函数（docs/polish.md 第 2、3 节）。弧线飞、数字滚动用果园的 ui/fx.ts（flyArc、countUp）。

export interface Pt {
  x: number;
  y: number;
}

/** 错峰：第 i 个的延迟（秒）。一组东西每个 30–80 毫秒；“一个一个数”的 150–200 毫秒 */
export function staggerDelay(i: number, step = 0.05, base = 0): number {
  return base + i * step;
}

/** 波浪：按离触发点的距离算延迟（每单位距离 perUnit 秒），比如消除从点的那格往外一圈圈走 */
export function waveDelay(p: Pt, origin: Pt, perUnit: number, cell = 1): number {
  return (Math.hypot(p.x - origin.x, p.y - origin.y) / cell) * perUnit;
}

/** 掉落时长按距离算：每掉一格约 0.1 秒，至少 minSec */
export function fallDuration(cells: number, perCell = 0.07, minSec = 0.16): number {
  return Math.max(minSec, Math.sqrt(Math.max(0, cells)) * perCell * 1.6);
}
