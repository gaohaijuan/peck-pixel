// 离屏小图缓存(糖块、蚂蚁、面板、染色部件共用)。
// 按总像素封顶，满了先删最久没用的；删掉的画布把尺寸设成 0,立刻把显存还给系统。
// 以前是“存满 600 张就全清”:红米上图形内存涨到约 400MB,清空那一下又要全部重画，会顿一下(12-01 真机验收发现)。

export type Canvasish = { width: number; height: number; getContext(type: '2d'): CanvasRenderingContext2D | null };

/** 立刻释放一张离屏画布的像素(之后别再画它) */
export function releaseCanvas(c: Canvasish): void {
  c.width = 0;
  c.height = 0;
}

export class SpriteCache {
  private readonly map = new Map<string, Canvasish>();
  private px = 0;
  private readonly budget: number;

  /** budget:最多存多少像素(每像素 4 字节;12_000_000 约等于 48MB) */
  constructor(budget: number) {
    this.budget = budget;
  }

  get size(): number {
    return this.map.size;
  }

  get pixels(): number {
    return this.px;
  }

  /** 取到就挪到“最近用过”那头 */
  get(key: string): Canvasish | undefined {
    const s = this.map.get(key);
    if (s) {
      this.map.delete(key);
      this.map.set(key, s);
    }
    return s;
  }

  set(key: string, s: Canvasish): void {
    const old = this.map.get(key);
    if (old && old !== s) this.drop(key, old);
    this.map.set(key, s);
    this.px += s.width * s.height;
    // 至少留下刚放进来的这张，哪怕它自己就超了预算
    while (this.px > this.budget && this.map.size > 1) {
      const first = this.map.entries().next().value as [string, Canvasish];
      this.drop(first[0], first[1]);
    }
  }

  clear(): void {
    for (const [k, s] of [...this.map]) this.drop(k, s);
  }

  private drop(key: string, s: Canvasish): void {
    this.map.delete(key);
    this.px -= s.width * s.height;
    releaseCanvas(s);
  }
}
