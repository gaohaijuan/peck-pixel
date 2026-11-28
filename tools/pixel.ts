// 画像素画用的画笔。tools/draw-levels.ts 用它把每一关的画拼出来。
// 坐标:x 向右、y 向下,从 0 开始,整数坐标就是那一格的正中间。圆心、顶点可以写小数(比如偶数宽的画,正中间是 x.5)。
// 每个画图方法最后一个参数 over 可以不写;写了就只改“现在是这些颜色”的格子(比如只在红色上点籽)。

export class Pix {
  readonly w: number;
  readonly h: number;
  private g: string[][];
  private box: [number, number, number, number];

  constructor(w: number, h: number, bg: string) {
    this.w = w;
    this.h = h;
    this.g = Array.from({ length: h }, () => new Array<string>(w).fill(bg));
    this.box = [0, 0, w - 1, h - 1];
  }

  /** 直接用现成的行(每行一个字符串)建一幅画 */
  static from(rows: string[]): Pix {
    const p = new Pix(rows[0].length, rows.length, '.');
    rows.forEach((row, y) => [...row].forEach((ch, x) => (p.g[y][x] = ch)));
    return p;
  }

  /** 只允许画在这个矩形里(含边);不带参数 = 取消限制 */
  clip(x0 = 0, y0 = 0, x1 = this.w - 1, y1 = this.h - 1): this {
    this.box = [x0, y0, x1, y1];
    return this;
  }

  get(x: number, y: number): string {
    return this.g[y]?.[x] ?? '';
  }

  px(x: number, y: number, ch: string, over?: string): this {
    const [x0, y0, x1, y1] = this.box;
    if (x < x0 || y < y0 || x > x1 || y > y1 || x < 0 || y < 0 || x >= this.w || y >= this.h) return this;
    if (over && !over.includes(this.g[y][x])) return this;
    this.g[y][x] = ch;
    return this;
  }

  /** 按条件涂:test(x, y) 为真的格子涂成 ch */
  fill(test: (x: number, y: number) => boolean, ch: string, over?: string): this {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (test(x, y)) this.px(x, y, ch, over);
    return this;
  }

  /** 矩形,含两个角 */
  rect(x0: number, y0: number, x1: number, y1: number, ch: string, over?: string): this {
    return this.fill((x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1, ch, over);
  }

  /** 椭圆:圆心 (cx, cy),横竖半径 rx、ry */
  ell(cx: number, cy: number, rx: number, ry: number, ch: string, over?: string): this {
    return this.fill((x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1, ch, over);
  }

  /** 凸多边形(三角形、梯形……),顶点按顺序给 */
  poly(pts: [number, number][], ch: string, over?: string): this {
    return this.fill((x, y) => {
      let pos = false;
      let neg = false;
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[(i + 1) % pts.length];
        const s = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
        if (s > 1e-9) pos = true;
        if (s < -1e-9) neg = true;
      }
      return !(pos && neg);
    }, ch, over);
  }

  /** 粗线:到线段 (x0,y0)–(x1,y1) 的距离不超过 r 的格子 */
  bar(x0: number, y0: number, x1: number, y1: number, r: number, ch: string, over?: string): this {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len2 = dx * dx + dy * dy || 1;
    return this.fill((x, y) => {
      const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / len2));
      return Math.hypot(x - x0 - t * dx, y - y0 - t * dy) <= r;
    }, ch, over);
  }

  /** 爱心:中心 (cx, cy),s 是半宽 */
  heart(cx: number, cy: number, s: number, ch: string, over?: string): this {
    return this.fill((x, y) => {
      const u = (x - cx) / s;
      const v = -(y - cy) / s + 0.15;
      return (u * u + v * v - 1) ** 3 - u * u * v ** 3 <= 0;
    }, ch, over);
  }

  /** 一格宽的线 */
  line(x0: number, y0: number, x1: number, y1: number, ch: string, over?: string): this {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.px(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), ch, over);
    return this;
  }

  /** 描边:颜色属于 bgs 的格子,只要上下左右挨着一个不属于 bgs 的格子,就涂成 ch */
  outline(ch: string, bgs: string): this {
    const hit: [number, number][] = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (!bgs.includes(this.g[y][x])) continue;
        const near = [this.get(x - 1, y), this.get(x + 1, y), this.get(x, y - 1), this.get(x, y + 1)];
        if (near.some((c) => c && c !== ch && !bgs.includes(c))) hit.push([x, y]);
      }
    }
    for (const [x, y] of hit) this.px(x, y, ch);
    return this;
  }

  /** 把一小块字符画贴上去,左上角在 (x, y);空格不贴 */
  stamp(x: number, y: number, rows: string[], over?: string): this {
    rows.forEach((row, j) => [...row].forEach((ch, i) => ch !== ' ' && this.px(x + i, y + j, ch, over)));
    return this;
  }

  /** 每种颜色有几格 */
  count(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const row of this.g) for (const ch of row) out[ch] = (out[ch] ?? 0) + 1;
    return out;
  }

  /** 冰块遮罩:test 为真的格子结冰 */
  mask(test: (x: number, y: number, ch: string) => boolean): string[] {
    return this.g.map((row, y) => row.map((ch, x) => (test(x, y, ch) ? '#' : '.')).join(''));
  }

  rows(): string[] {
    return this.g.map((row) => row.join(''));
  }
}
