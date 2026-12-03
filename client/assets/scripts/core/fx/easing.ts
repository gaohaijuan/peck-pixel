// 缓动函数（来自 game-visual-polish 技能的 fxkit，Robert Penner 公式）：输入 t ∈ [0,1]，输出进度（可超出 0..1 表示过冲）。
// 怎么选见 docs/polish.md 第 2 节：位移 outCubic，出现 outBack，消失 inBack/outQuad，两头慢 inOutCubic，不用 linear/elastic 做位移。
// 纯函数，不依赖引擎；ui/motion.ts 把它们接到 Cocos 的 tween 上（easing 参数直接传函数）。

export type Ease = (t: number) => number;

export const linear: Ease = (t) => t;

export const inQuad: Ease = (t) => t * t;
export const outQuad: Ease = (t) => 1 - (1 - t) * (1 - t);
export const inOutQuad: Ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export const inCubic: Ease = (t) => t * t * t;
export const outCubic: Ease = (t) => 1 - (1 - t) ** 3;
export const inOutCubic: Ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export const outQuart: Ease = (t) => 1 - (1 - t) ** 4;
export const outQuint: Ease = (t) => 1 - (1 - t) ** 5;
export const outExpo: Ease = (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
export const inOutSine: Ease = (t) => -(Math.cos(Math.PI * t) - 1) / 2;

/** 回弹:先冲过头再回来。s 越大冲得越多;1.70158 ≈ 冲过 10% */
export const outBack =
  (s = 1.70158): Ease =>
  (t) =>
    1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;
/** 起步先往反方向缩一下(蓄力),再出发 */
export const inBack =
  (s = 1.70158): Ease =>
  (t) =>
    (s + 1) * t * t * t - s * t * t;

/** 弹簧般来回晃几下再停;用在“冒出来”的东西上,别用在位移上(会显得飘) */
export const outElastic: Ease = (t) => {
  if (t <= 0 || t >= 1) return t <= 0 ? 0 : 1;
  const c4 = (2 * Math.PI) / 3;
  return 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
};

/** 落地弹几下 */
export const outBounce: Ease = (t) => {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
  if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
  return n1 * (t -= 2.625 / d1) * t + 0.984375;
};

export const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 一段时间窗里的进度:time 在 [start, start+dur] 之间映射到 0..1(之外夹住) */
export const window01 = (time: number, start: number, dur: number): number => clamp01((time - start) / dur);

/** 和帧率无关的指数逼近:每秒逼近 rate(rate=10 约 0.3 秒走完 95%)。适合“跟着目标走”的东西 */
export const approach = (cur: number, target: number, rate: number, dt: number): number => target + (cur - target) * Math.exp(-rate * dt);
