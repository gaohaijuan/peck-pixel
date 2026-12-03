// 花串串的题面和局面的数据结构（docs/01 第 1–2 节）。纯数据，规则在 rules.ts，求解在 solver.ts，出题在 level.ts。

export type LevelKind = 'normal' | 'hard' | 'boss';

/** 白盆（暂存绳）的盆色 */
export const PARK = -1;
/** 没有藤蔓锁 */
export const NO_LOCK = -1;
/** 藤蔓锁不限颜色：累计收够 need 盆就开 */
export const ANY_LOCK = -2;

/** 题面里的一根绳（开局的绳、换绳时换上的绳） */
export interface RopeDef {
  /** 容量：最多挂几朵 */
  cap: number;
  /** 盆色（颜色号）；PARK = 白色暂存绳 */
  pot: number;
  /** 从上到下的花（颜色号），最后一朵是绳尾 */
  f: number[];
  /** 哪几朵是问号花（f 的下标） */
  hid?: number[];
  /** 藤蔓锁：收够 need 盆这种颜色才解开；ANY_LOCK = 不限颜色、累计收够 need 盆；不给 = 没锁 */
  lock?: number;
  /** 藤蔓锁要收几盆；不给 = 1 */
  need?: number;
  /** 哪几朵是冰冻花（f 的下标，docs/01 1.6）：能随整段搬，不能当接口，绳上有就不能收盆；收到阳光盆时解冻 */
  ice?: number[];
  /** 冰冻盆：能挂花、拿花，不能收盆；收到阳光盆时解冻 */
  frozen?: boolean;
  /** 绑在一起的果子（docs/01 1.10）：哪几朵和下面那一朵绑着（写上面那朵的下标） */
  tie?: number[];
}

/** 一步：从 from 绳第 first 朵（从上往下数，0 起）拿到绳尾，放到 to 绳 */
export type Move = [from: number, first: number, to: number];

/** 一关的题面（config/levels/level_XXXX.json） */
export interface SortLevel {
  id: number;
  kind: LevelKind;
  /** 这一关一共用到几种颜色（界面取前几种花形） */
  colors: number;
  /** 过关要收几盆 */
  target: number;
  ropes: RopeDef[];
  /** 第 n 次收盆后，收走的那个绳位换成什么；null = 退场；超出长度也是退场 */
  waves: (RopeDef | null)[];
  /** 参考解：照这个顺序走一定能过（校验、演示、代打用） */
  ref: Move[];
  /** 整串互换（docs/01 1.3）：从最上面抓起整根绳、放到接不上的非空绳上，两串都放得下就对调。不给 = 不开 */
  swap?: boolean;
  /** 阳光盆的颜色（docs/01 1.6）：收到这种颜色的盆，场上冰冻花、冰冻盆全部解冻。不给 = 这一关没有冰冻 */
  sun?: number;
  /** 冰冻花也不能当接口（被拿的那一朵、目标绳尾）；不给 = 冰冻花只是不能收盆，照常拿放 */
  iceJoin?: boolean;
  /** 双排绳（docs/01 1.2）：2 = 开局的绳前一半挂上排、后一半挂下排（中途加的绳在下排）；不给 = 单排 */
  rows?: number;
}

/** 局面里的一根绳 */
export interface Rope {
  cap: number;
  pot: number;
  f: number[];
  /** 和 f 一一对应：这一朵还盖着吗 */
  hid: boolean[];
  /** 藤蔓锁的颜色；NO_LOCK = 没锁；ANY_LOCK = 不限颜色 */
  lock: number;
  /** 藤蔓锁要收几盆（从开局累计） */
  need: number;
  /** 和 f 一一对应：这一朵冻住了吗 */
  ice: boolean[];
  /** 盆冻住了 */
  frozen: boolean;
  /** 和 f 一一对应：这一朵和下面那一朵绑着吗（docs/01 1.10）；没有绑结的绳不带这个字段 */
  tie?: boolean[];
  /** 和 f 一一对应：每朵花的编号（只在开了「撤销不盖回问号花」时有，Rules.trackIds；规则、求解都不看它） */
  id?: number[];
}

export function ropeFromDef(d: RopeDef): Rope {
  const hid = d.f.map(() => false);
  for (const i of d.hid ?? []) if (i >= 0 && i < hid.length) hid[i] = true;
  const ice = d.f.map(() => false);
  for (const i of d.ice ?? []) if (i >= 0 && i < ice.length) ice[i] = true;
  const r: Rope = { cap: d.cap, pot: d.pot, f: d.f.slice(), hid, lock: d.lock ?? NO_LOCK, need: d.need ?? 1, ice, frozen: d.frozen === true };
  if (d.tie?.length) {
    const tie = d.f.map(() => false);
    // 最后一朵下面没有果子，绑不了
    for (const i of d.tie) if (i >= 0 && i < tie.length - 1) tie[i] = true;
    r.tie = tie;
  }
  return r;
}

/** 第 k 朵和下面那一朵绑着吗 */
export function tied(r: Rope, k: number): boolean {
  return r.tie !== undefined && k >= 0 && r.tie[k] === true;
}

export function cloneRope(r: Rope): Rope {
  const c: Rope = { cap: r.cap, pot: r.pot, f: r.f.slice(), hid: r.hid.slice(), lock: r.lock, need: r.need, ice: r.ice.slice(), frozen: r.frozen };
  if (r.id) c.id = r.id.slice();
  if (r.tie) c.tie = r.tie.slice();
  return c;
}

export function emptyPark(cap: number): Rope {
  return { cap, pot: PARK, f: [], hid: [], lock: NO_LOCK, need: 1, ice: [], frozen: false };
}
