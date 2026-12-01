// 画板:哪些格子还在、哪些露在外面、蚂蚁怎么走过去。
//
// 坐标:在 w×h 的画外面套两圈,变成 W×H(W = w+4)。
//   最外圈 = 墙(永远不可走,只为了让邻居下标不越界)
//   第二圈 = 画框跑道(永远可走,蚂蚁绕着画走的地方)
//   里面   = 画。画里的格子 (x, y) 对应下标 (y+2)*W + (x+2)。
//
// “露在外面”= 这一格还在,并且上下左右至少有一格是“通的”(open)。
// “通的”= 跑道,或者被搬空、且能一路连到跑道的格子。
// 所以道具在画中间打出来的洞是封闭的,要等外面搬到那里才算通。
//
// 提前出发:一格已经有蚂蚁去搬、并且搬一次就没了(“马上就通”),它后面的格子也算够得着——
// 后面的蚂蚁不用等前一只搬完再出发,而是马上跟上去,走到跟前排队,等前面那格真的搬走了再下嘴。
// 所以 exposed 的意思是“露在外面,或者挡着它的那一格马上就通”。

const INF = 0xffff;

export class Board {
  readonly w: number;
  readonly h: number;
  readonly W: number;
  readonly H: number;
  readonly gate: number;
  readonly nColors: number;

  color: Uint8Array; // 0 = 空
  hp: Uint8Array; // 还要搬几次(普通 1,结冰 2)
  open: Uint8Array;
  exposed: Uint8Array;
  claimed: Uint8Array; // 已经有蚂蚁在路上
  /** 被认领的格子搬空以后,离门口最多几步(认领时算好;给后面排队的蚂蚁算路用) */
  soonDist: Uint16Array;
  dist: Uint16Array; // 从门口沿“通的”格子走过来要几步
  wall: Uint8Array;

  /** 每种颜色:露在外面、还没被认领的格子数(= 现在能派出几只蚂蚁) */
  avail: Int32Array;
  /** 每种颜色:还要搬的总块数 */
  bites: Int32Array;
  /** 还剩多少格 */
  remaining = 0;

  private nb: Int32Array;

  constructor(w: number, h: number, nColors: number) {
    this.w = w;
    this.h = h;
    this.W = w + 4;
    this.H = h + 4;
    this.nColors = nColors;
    const n = this.W * this.H;
    this.color = new Uint8Array(n);
    this.hp = new Uint8Array(n);
    this.open = new Uint8Array(n);
    this.exposed = new Uint8Array(n);
    this.claimed = new Uint8Array(n);
    this.soonDist = new Uint16Array(n).fill(INF);
    this.dist = new Uint16Array(n).fill(INF);
    this.wall = new Uint8Array(n);
    this.avail = new Int32Array(nColors + 1);
    this.bites = new Int32Array(nColors + 1);
    this.nb = Int32Array.of(-1, 1, -this.W, this.W);
    this.gate = (this.H - 2) * this.W + (this.W >> 1);
    for (let y = 0; y < this.H; y++) {
      for (let x = 0; x < this.W; x++) {
        if (x === 0 || y === 0 || x === this.W - 1 || y === this.H - 1) this.wall[y * this.W + x] = 1;
      }
    }
  }

  /** cells[y*w+x] = 颜色编号(0 空);ice 里为 1 的格子要搬两次 */
  static build(w: number, h: number, nColors: number, cells: ArrayLike<number>, ice?: ArrayLike<number>): Board {
    const b = new Board(w, h, nColors);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const c = cells[y * w + x];
        if (!c) continue;
        const i = b.index(x, y);
        b.color[i] = c;
        b.hp[i] = ice && ice[y * w + x] ? 2 : 1;
        b.bites[c] += b.hp[i];
        b.remaining++;
      }
    }
    // 跑道是通的;画里一开始就空着、且连着跑道的格子也是通的
    const stack: number[] = [];
    for (let i = 0; i < b.color.length; i++) {
      if (!b.wall[i] && !b.inPicture(i)) {
        b.open[i] = 1;
        stack.push(i);
      }
    }
    while (stack.length) {
      const j = stack.pop()!;
      for (let k = 0; k < 4; k++) {
        const n = j + b.nb[k];
        if (b.wall[n] || b.open[n] || b.color[n]) continue;
        b.open[n] = 1;
        stack.push(n);
      }
    }
    b.recomputeDist();
    for (let i = 0; i < b.color.length; i++) {
      if (b.color[i] && b.hasOpenNeighbor(i)) {
        b.exposed[i] = 1;
        b.avail[b.color[i]]++;
      }
    }
    return b;
  }

  clone(): Board {
    const b = new Board(this.w, this.h, this.nColors);
    b.color.set(this.color);
    b.hp.set(this.hp);
    b.open.set(this.open);
    b.exposed.set(this.exposed);
    b.claimed.set(this.claimed);
    b.soonDist.set(this.soonDist);
    b.dist.set(this.dist);
    b.avail.set(this.avail);
    b.bites.set(this.bites);
    b.remaining = this.remaining;
    return b;
  }

  index(x: number, y: number): number {
    return (y + 2) * this.W + (x + 2);
  }
  /** 下标 → 画里的坐标(跑道上的格子会得到 -1 或 w/h) */
  x(i: number): number {
    return (i % this.W) - 2;
  }
  y(i: number): number {
    return Math.floor(i / this.W) - 2;
  }
  inPicture(i: number): boolean {
    const x = this.x(i);
    const y = this.y(i);
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  private hasOpenNeighbor(i: number): boolean {
    const nb = this.nb;
    return !!(this.open[i + nb[0]] || this.open[i + nb[1]] || this.open[i + nb[2]] || this.open[i + nb[3]]);
  }

  private recomputeDist(): void {
    this.dist.fill(INF);
    const q = [this.gate];
    this.dist[this.gate] = 0;
    for (let h = 0; h < q.length; h++) this.relaxFrom(q[h], q);
  }

  private relaxFrom(j: number, q: number[]): void {
    const d = this.dist[j] + 1;
    for (let k = 0; k < 4; k++) {
      const n = j + this.nb[k];
      if (this.open[n] && this.dist[n] > d) {
        this.dist[n] = d;
        q.push(n);
      }
    }
  }

  /** 一格被搬空并且连到了外面:标成通的,更新距离,把它周围的格子标成露出来 */
  private openCell(i: number): void {
    const stack = [i];
    const q: number[] = [];
    while (stack.length) {
      const j = stack.pop()!;
      if (this.open[j]) continue;
      this.open[j] = 1;
      let d = INF;
      for (let k = 0; k < 4; k++) {
        const n = j + this.nb[k];
        if (this.open[n] && this.dist[n] < d) d = this.dist[n];
      }
      this.dist[j] = d + 1;
      q.push(j);
      for (let k = 0; k < 4; k++) {
        const n = j + this.nb[k];
        if (this.color[n]) {
          if (!this.exposed[n]) {
            this.exposed[n] = 1;
            if (!this.claimed[n]) this.avail[this.color[n]]++;
          }
        } else if (!this.open[n] && !this.wall[n]) {
          stack.push(n); // 之前被道具打空的封闭洞,现在连通了
        }
      }
    }
    for (let h = 0; h < q.length; h++) this.relaxFrom(q[h], q);
  }

  /** 从这一格走过去要几步:通的格子用实际距离;马上就通的(有蚂蚁去搬、搬一次就没)用认领时算好的距离;其它走不了 */
  private via(n: number): number {
    if (this.open[n]) return this.dist[n];
    return this.claimed[n] && this.hp[n] === 1 ? this.soonDist[n] : INF;
  }

  /** 这一格旁边、离门口最近的那个能站的格子有多远(蚂蚁站在那儿搬) */
  private approachDist(i: number): number {
    let d = INF;
    for (let k = 0; k < 4; k++) {
      const v = this.via(i + this.nb[k]);
      if (v < d) d = v;
    }
    return d;
  }

  /** 给颜色 c 的下一只蚂蚁挑目标:够得着(露在外面,或者挡着它的那格马上就通)、没人认领、离门口最近。没有就返回 -1。 */
  pickTarget(c: number): number {
    if (this.avail[c] <= 0) return -1;
    let best = -1;
    let bestD = INF + 1;
    const { W, h, w, color, exposed, claimed } = this;
    for (let y = 0; y < h; y++) {
      let i = (y + 2) * W + 2;
      for (let x = 0; x < w; x++, i++) {
        if (color[i] !== c || !exposed[i] || claimed[i]) continue;
        const d = this.approachDist(i);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    }
    return best;
  }

  claim(i: number): void {
    this.soonDist[i] = Math.min(INF, this.approachDist(i) + 1);
    this.claimed[i] = 1;
    this.avail[this.color[i]]--;
    if (this.hp[i] !== 1) return; // 结冰的格子这一口搬不走,后面的还得等
    // 这一格马上就通:它后面的格子现在就可以派蚂蚁过去排队
    for (let k = 0; k < 4; k++) {
      const n = i + this.nb[k];
      if (!this.color[n] || this.exposed[n]) continue;
      this.exposed[n] = 1;
      if (!this.claimed[n]) this.avail[this.color[n]]++;
    }
  }

  /** 认领了这一格的蚂蚁搬下一口。返回这一格是否被搬走。 */
  bite(i: number): boolean {
    const c = this.color[i];
    this.hp[i]--;
    this.bites[c]--;
    this.claimed[i] = 0;
    if (this.hp[i] > 0) {
      this.avail[c]++; // 冰壳碎了,方块还在,又可以被认领
      return false;
    }
    this.color[i] = 0;
    this.exposed[i] = 0;
    this.remaining--;
    this.openCell(i);
    return true;
  }

  /** 道具直接打掉一格(只能打没被认领的格子)。返回省掉了几口。 */
  zap(i: number): number {
    const c = this.color[i];
    const saved = this.hp[i];
    this.bites[c] -= saved;
    if (this.exposed[i]) this.avail[c]--;
    this.color[i] = 0;
    this.hp[i] = 0;
    this.exposed[i] = 0;
    this.remaining--;
    if (this.hasOpenNeighbor(i)) this.openCell(i);
    return saved;
  }

  /**
   * 从门口走到目标格的路径:[门口, …, 搬的时候站的格子, 目标格]。
   * 路上可能有“马上就通”的格子(前面的蚂蚁正要搬走),走到那儿没通就停下排队(Game.step 管)。
   */
  pathTo(target: number): number[] {
    const path = [target];
    let a = target;
    let d = INF;
    for (;;) {
      let next = -1;
      for (let k = 0; k < 4; k++) {
        const n = a + this.nb[k];
        const v = this.via(n);
        if (v < d) {
          d = v;
          next = n;
        }
      }
      if (next === -1) break;
      path.push(next);
      if (next === this.gate) break;
      a = next;
    }
    return path.reverse();
  }

  /** 每一格在第几层(最外面露着的是第 1 层)。给出题工具和道具用,不影响玩法。 */
  layers(): Uint16Array {
    const depth = new Uint16Array(this.color.length);
    let frontier: number[] = [];
    for (let i = 0; i < this.color.length; i++) {
      if (this.color[i] && this.exposed[i]) {
        depth[i] = 1;
        frontier.push(i);
      }
    }
    while (frontier.length) {
      const next: number[] = [];
      for (const j of frontier) {
        for (let k = 0; k < 4; k++) {
          const n = j + this.nb[k];
          if (this.color[n] && !depth[n]) {
            depth[n] = depth[j] + 1;
            next.push(n);
          }
        }
      }
      frontier = next;
    }
    return depth;
  }
}
