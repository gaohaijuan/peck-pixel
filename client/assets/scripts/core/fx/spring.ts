// 弹簧与压扁拉长（来自 game-visual-polish 的 fxkit）：目标中途变了也顺着当前速度追过去，不会像固定时长的补间那样“重新开始”。
// 用在：按钮按下/松开、落地果冻回弹、数字跳动、跟手。参数手感见 docs/polish.md 第 2 节（质量 = 1）：
//   按钮 (600, 28) 干脆；果冻落地 (400, 13) 晃两下；界面弹出 (380, 31) 柔和；跟随 (260, 16)。
// 纯逻辑：不依赖引擎，固定小步长积分（1/240 秒），帧率掉了也不会炸。

export interface SpringOpts {
  stiffness?: number;
  damping?: number;
}

export class Spring {
  value: number;
  target: number;
  vel = 0;
  stiffness: number;
  damping: number;

  constructor(value: number, opt: SpringOpts = {}) {
    this.value = value;
    this.target = value;
    this.stiffness = opt.stiffness ?? 380;
    this.damping = opt.damping ?? 14;
  }

  /** 给一个速度冲量（单位：每秒） */
  kick(v: number): void {
    this.vel += v;
  }

  /** 半隐式欧拉，固定小步长；一次最多推进 0.1 秒（切后台回来不会一下子飞走） */
  update(dt: number): void {
    const h = 1 / 240;
    let left = Math.min(Math.max(dt, 0), 0.1);
    while (left > 0) {
      const s = Math.min(h, left);
      const a = -this.stiffness * (this.value - this.target) - this.damping * this.vel;
      this.vel += a * s;
      this.value += this.vel * s;
      left -= s;
    }
  }

  get settled(): boolean {
    return Math.abs(this.value - this.target) < 1e-3 && Math.abs(this.vel) < 1e-2;
  }

  /** 停在某个值上（速度清零） */
  snap(v: number): void {
    this.value = v;
    this.target = v;
    this.vel = 0;
  }
}

/** 阻尼比 ζ = c / (2√k)：1 不过冲，越小晃得越多 */
export function dampingRatio(stiffness: number, damping: number): number {
  return damping / (2 * Math.sqrt(stiffness));
}

/** 按阻尼比反推阻尼（Material 3 的参数是 k + ζ） */
export function dampingFor(stiffness: number, ratio: number): number {
  return 2 * ratio * Math.sqrt(stiffness);
}

/**
 * 保体积的压扁/拉长：形变量 q（0 = 原样，>0 变宽变矮，<0 变瘦变高），面积不变。
 * 小东西（< 20 像素）形变量减半，不然抖得看不清（docs/polish.md 第 2 节）
 */
export function squash(q: number): { sx: number; sy: number } {
  const sx = Math.max(0.2, 1 + q);
  return { sx, sy: 1 / sx };
}

/**
 * 以接触点为轴缩放时的位移补偿：节点锚点在中心、高 h，想让底边不动，y 要往下挪多少（返回加到 y 上的量）。
 * 落地是“坐下去”，不是缩向中心
 */
export function pivotOffset(h: number, sy: number): number {
  return (h * (sy - 1)) / 2;
}

/** 临界阻尼的平滑追随（Daniel Holden 的公式，按半衰期调）：任何 dt 都稳定，不晃 */
export function damp(cur: number, target: number, halfLife: number, dt: number): number {
  if (halfLife <= 0) return target;
  return target + (cur - target) * Math.pow(2, -dt / halfLife);
}
