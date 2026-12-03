// 花串串的规则（docs/01 第 1 节）。纯逻辑：不碰节点、时间、存储、Math.random。
// 界面调 move / addRope / revive / tick，拿回事件列表照着播动画；规则立即结算。
import { ANY_LOCK, cloneRope, emptyPark, SortLevel, Move, NO_LOCK, PARK, Rope, RopeDef, ropeFromDef, tied } from './types';

export enum Status {
  PLAYING,
  WON,
  LOST,
}

export enum LoseReason {
  NONE,
  /** 没有合法的一步 */
  STUCK,
  /** 限时关时间到 */
  CLOCK,
}

export type GameEvent =
  | { type: 'move'; from: number; first: number; to: number; count: number }
  /** 直接收盆（道具，docs/01 1.7）：从 cells（[绳, 第几朵]，按动手前的局面）抽花补满 rope 这一盆 */
  | { type: 'fill'; rope: number; cells: [number, number][] }
  /** 收到阳光盆：场上冰冻花、冰冻盆全部解冻（docs/01 1.6） */
  | { type: 'thaw' }
  /** 整串互换：两根绳的花整串对调（同一步前面还有一个 move，界面按它播源绳那一段） */
  | { type: 'swap'; a: number; b: number }
  | { type: 'reveal'; rope: number; cell: number; color: number }
  | { type: 'collect'; rope: number; color: number; count: number }
  | { type: 'replace'; rope: number; next: Rope | null }
  | { type: 'unlock'; rope: number }
  /** 绑结断开（docs/01 1.10）：rope 绳上 cells 这几朵（上面那朵的下标，按断开后的局面）和下面那朵不再绑着 */
  | { type: 'untie'; rope: number; cells: number[] }
  | { type: 'addRope'; rope: number }
  | { type: 'win' }
  | { type: 'lose'; reason: LoseReason };

export class GameState {
  /** 绳位；退场的是 null（下标不变） */
  ropes: (Rope | null)[] = [];
  /** 题面的换绳表（只读，不随局面复制） */
  waves: readonly (RopeDef | null)[] = [];
  /** 收过的盆（颜色，按先后） */
  collected: number[] = [];
  target = 0;
  status = Status.PLAYING;
  loseReason = LoseReason.NONE;
  /** 复活过了吗（每关一次） */
  revived = false;
  /** 用过加绳技能了吗（每关一次） */
  ropeAdded = false;
  /** 整关倒计时剩几秒；Infinity = 不限时 */
  clock = Infinity;
  /** 收盆一共加过几秒（计时无尽，docs/01 4.17）：撤销时把退掉那几步加的减回去 */
  bonus = 0;
  /** 这一关开了整串互换（题面的 swap） */
  swap = false;
  /** 阳光盆的颜色（题面的 sun）；-1 = 没有 */
  sun = -1;
  /** 冰冻花不能当接口（题面的 iceJoin） */
  iceJoin = false;
  /** 几排（题面的 rows）；双排时前 split 根在上排（只是摆法，规则不管） */
  rows = 1;
  split = 0;
  /** 给花编号的下一个号；-1 = 不编号（Rules.trackIds 打开，撤销不盖回问号花用） */
  nextId = -1;

  /** 按题面开局。extra：开局多给几根空白绳（连输降档、调试页） */
  static fromLevel(lv: SortLevel, extra = 0): GameState {
    const s = new GameState();
    s.ropes = lv.ropes.map(ropeFromDef);
    const cap = maxCap(s);
    for (let i = 0; i < extra; i++) s.ropes.push(emptyPark(cap));
    s.waves = lv.waves;
    s.target = lv.target;
    s.swap = lv.swap === true;
    s.sun = lv.sun ?? -1;
    s.iceJoin = lv.iceJoin === true;
    s.rows = lv.rows === 2 ? 2 : 1;
    s.split = s.rows === 2 ? Math.ceil(lv.ropes.length / 2) : s.ropes.length;
    resolve(s);
    return s;
  }

  clone(): GameState {
    const s = new GameState();
    s.ropes = this.ropes.map((r) => (r ? cloneRope(r) : null));
    s.waves = this.waves;
    s.collected = this.collected.slice();
    s.target = this.target;
    s.status = this.status;
    s.loseReason = this.loseReason;
    s.revived = this.revived;
    s.ropeAdded = this.ropeAdded;
    s.clock = this.clock;
    s.bonus = this.bonus;
    s.swap = this.swap;
    s.sun = this.sun;
    s.iceJoin = this.iceJoin;
    s.rows = this.rows;
    s.split = this.split;
    s.nextId = this.nextId;
    return s;
  }

  /** 已收几盆 */
  get done(): number {
    return this.collected.length;
  }
}

/** 存进本地的局面（App 被杀后续局，docs/01 4.2）：换绳表不存（按同一个题面文件读回来），不限时存成 null */
export interface SavedState {
  ropes: (Rope | null)[];
  collected: number[];
  target: number;
  status: Status;
  loseReason: LoseReason;
  revived: boolean;
  ropeAdded: boolean;
  clock: number | null;
  bonus: number;
  swap: boolean;
  sun: number;
  iceJoin: boolean;
  rows: number;
  split: number;
  nextId?: number;
}

export function saveState(s: GameState): SavedState {
  const c = s.clone();
  return {
    ropes: c.ropes,
    collected: c.collected,
    target: c.target,
    status: c.status,
    loseReason: c.loseReason,
    revived: c.revived,
    ropeAdded: c.ropeAdded,
    clock: Number.isFinite(c.clock) ? c.clock : null,
    bonus: c.bonus,
    swap: c.swap,
    sun: c.sun,
    iceJoin: c.iceJoin,
    rows: c.rows,
    split: c.split,
    nextId: c.nextId,
  };
}

/** 按题面 lv（换绳表）和存下的局面还原；存的东西不对（缺字段、绳不是数组）返回 null */
export function loadState(lv: SortLevel, d: SavedState | null | undefined): GameState | null {
  if (!d || !Array.isArray(d.ropes) || !Array.isArray(d.collected)) return null;
  const s = new GameState();
  for (const r of d.ropes) {
    if (r === null) {
      s.ropes.push(null);
      continue;
    }
    if (!r || !Array.isArray(r.f) || !Array.isArray(r.hid) || !Array.isArray(r.ice) || r.hid.length !== r.f.length || r.ice.length !== r.f.length) return null;
    if (r.id !== undefined && (!Array.isArray(r.id) || r.id.length !== r.f.length)) return null;
    if (r.tie !== undefined && (!Array.isArray(r.tie) || r.tie.length !== r.f.length)) return null;
    s.ropes.push(cloneRope(r));
  }
  s.waves = lv.waves;
  s.collected = d.collected.slice();
  s.target = d.target;
  s.status = d.status;
  s.loseReason = d.loseReason;
  s.revived = d.revived === true;
  s.ropeAdded = d.ropeAdded === true;
  s.clock = typeof d.clock === 'number' ? d.clock : Infinity;
  s.bonus = d.bonus ?? 0;
  s.swap = d.swap === true;
  s.sun = d.sun ?? -1;
  s.iceJoin = d.iceJoin === true;
  s.rows = d.rows === 2 ? 2 : 1;
  s.split = d.split ?? s.ropes.length;
  s.nextId = typeof d.nextId === 'number' ? d.nextId : -1;
  return s;
}

/** 给这一局的花编号（撤销不盖回问号花，docs/01 1.7）：场上每朵花一个号，之后换上来的绳、加的绳接着编 */
export function trackIds(s: GameState): void {
  if (s.nextId >= 0) return;
  s.nextId = 0;
  for (const r of s.ropes) if (r) giveIds(s, r);
}

function giveIds(s: GameState, r: Rope): Rope {
  if (s.nextId >= 0) r.id = r.f.map(() => s.nextId++);
  return r;
}

/**
 * 撤销时不把翻开过的问号花再盖回去（docs/01 1.7，开关 levels.json 的 undoKeepsReveal）：
 * cur 里已经翻开的花（按编号），在退回去的局面 back 里也翻开。没编号的局面不动
 */
export function keepRevealed(cur: GameState, back: GameState): void {
  const open = new Set<number>();
  for (const r of cur.ropes) {
    if (!r?.id) continue;
    r.id.forEach((id, j) => {
      if (!r.hid[j]) open.add(id);
    });
  }
  for (const r of back.ropes) {
    if (!r?.id) continue;
    r.id.forEach((id, j) => {
      if (r.hid[j] && open.has(id)) r.hid[j] = false;
    });
  }
}

export function maxCap(s: GameState): number {
  return s.ropes.reduce((m, r) => (r ? Math.max(m, r.cap) : m), 0);
}

/** 这一朵（及以下的整段）能拿起来吗：绳在、没锁就行（问号花也能随整段拿走，docs/01 1.3）；绑着的一对里下面那朵拿不起来（1.10） */
export function canGrab(s: GameState, rope: number, first: number): boolean {
  const r = s.ropes[rope];
  return !!r && r.lock === NO_LOCK && first >= 0 && first < r.f.length && !tied(r, first - 1);
}

/** 这一局用到的特殊玩法（特殊挑战开局按这个弹说明，docs/01 4.16）：整串互换、冰冻（冰冻花 / 冰冻盆，阳光盆一起讲）、同关不同容量、双排绳 */
export type Mechanic = 'swap' | 'ice' | 'cap' | 'rows' | 'tie';
export function mechanics(s: GameState): Mechanic[] {
  const out: Mechanic[] = [];
  const live = s.ropes.filter((r): r is Rope => !!r);
  if (s.swap) out.push('swap');
  if (live.some((r) => r.frozen || r.ice.some((x) => x))) out.push('ice');
  if (new Set(live.map((r) => r.cap)).size > 1) out.push('cap');
  if (s.rows > 1) out.push('rows');
  if (live.some((r) => r.tie?.some((x) => x)) || s.waves.some((w) => w?.tie?.length)) out.push('tie');
  return out;
}

/** 这一段能放到 to 绳吗：按普通规则接上，或者（开了整串互换时）两串对调 */
export function canDrop(s: GameState, from: number, first: number, to: number): boolean {
  return canJoin(s, from, first, to) || canSwap(s, from, first, to);
}

/** 整串互换（docs/01 1.3）：开了开关、从最上面抓起整根、目标绳没锁也不空、按普通规则接不上、两串对调后都放得下 */
export function canSwap(s: GameState, from: number, first: number, to: number): boolean {
  if (!s.swap || first !== 0 || from === to) return false;
  const src = s.ropes[from];
  const dst = s.ropes[to];
  if (!src || !dst || src.lock !== NO_LOCK || dst.lock !== NO_LOCK || src.f.length === 0 || dst.f.length === 0) return false;
  if (src.f.length > dst.cap || dst.f.length > src.cap) return false;
  return !canJoin(s, from, first, to);
}

/** 普通接绳：放得下整段；非空时绳尾和被拿的那朵同色，两朵都不能是问号花 */
export function canJoin(s: GameState, from: number, first: number, to: number): boolean {
  if (from === to) return false;
  const src = s.ropes[from];
  const dst = s.ropes[to];
  if (!src || !dst || dst.lock !== NO_LOCK) return false;
  const count = src.f.length - first;
  if (dst.f.length + count > dst.cap) return false;
  if (dst.f.length === 0) return true;
  const t = dst.f.length - 1;
  if (s.iceJoin && (src.ice[first] || dst.ice[t])) return false;
  return !src.hid[first] && !dst.hid[t] && dst.f[t] === src.f[first];
}

export function canMove(s: GameState, from: number, first: number, to: number): boolean {
  return s.status === Status.PLAYING && canGrab(s, from, first) && canDrop(s, from, first, to);
}

/** 走一步：挪一段，然后结算翻花、收盆、换绳、解锁，最后判胜负。走不了返回 [] */
export function move(s: GameState, from: number, first: number, to: number): GameEvent[] {
  if (!canMove(s, from, first, to)) return [];
  const ev = moveRaw(s, from, first, to);
  return ev.concat(check(s));
}

/** 只挪、只结算，不判输（求解器用：它自己判） */
export function moveRaw(s: GameState, from: number, first: number, to: number): GameEvent[] {
  const src = s.ropes[from] as Rope;
  const dst = s.ropes[to] as Rope;
  const count = src.f.length - first;
  if (canSwap(s, from, first, to)) {
    // 整串互换：两根绳的花（连同问号）对调
    [src.f, dst.f] = [dst.f, src.f];
    [src.hid, dst.hid] = [dst.hid, src.hid];
    [src.ice, dst.ice] = [dst.ice, src.ice];
    [src.id, dst.id] = [dst.id, src.id];
    [src.tie, dst.tie] = [dst.tie, src.tie];
    const ev: GameEvent[] = [{ type: 'move', from, first, to, count }, { type: 'swap', a: from, b: to }];
    // 对调的两串都动了：两串里的绑结都断（docs/01 1.10）
    untie(dst, to, 0, ev);
    untie(src, from, 0, ev);
    return ev.concat(resolve(s));
  }
  const base = dst.f.length;
  dst.f.push(...src.f.splice(first));
  dst.hid.push(...src.hid.splice(first));
  dst.ice.push(...src.ice.splice(first));
  if (src.id && dst.id) dst.id.push(...src.id.splice(first));
  if (src.tie || dst.tie) {
    const moved = src.tie ? src.tie.splice(first) : [];
    dst.tie = (dst.tie ?? new Array<boolean>(base).fill(false)).concat(moved.length ? moved : new Array<boolean>(count).fill(false));
  }
  const ev: GameEvent[] = [{ type: 'move', from, first, to, count }];
  // 挪成了的这一段里的绑结全断
  untie(dst, to, base, ev);
  return ev.concat(resolve(s));
}

/** r 绳从第 from 朵往下的绑结全部断开，有断的就出一个 untie 事件 */
function untie(r: Rope, rope: number, from: number, ev: GameEvent[]): void {
  if (!r.tie) return;
  const cells: number[] = [];
  for (let k = from; k < r.tie.length; k++) {
    if (r.tie[k]) {
      r.tie[k] = false;
      cells.push(k);
    }
  }
  if (cells.length) ev.push({ type: 'untie', rope, cells });
}

/** 结算：反复「绳尾的问号花翻开 → 收满了的盆 → 换绳 → 解锁（收够要求的盆数）」，直到没有可收的 */
export function resolve(s: GameState): GameEvent[] {
  const ev: GameEvent[] = [];
  for (;;) {
    reveal(s, ev);
    if (s.done >= s.target) break;
    const i = s.ropes.findIndex((r) => r !== null && ready(r));
    if (i < 0) break;
    const r = s.ropes[i] as Rope;
    s.collected.push(r.pot);
    ev.push({ type: 'collect', rope: i, color: r.pot, count: s.done });
    // 收到阳光盆：场上冰冻花、冰冻盆全部解冻（换上来的新绳在后面，照题面）
    if (r.pot === s.sun && s.ropes.some((o) => o && (o.frozen || o.ice.some((x) => x)))) {
      for (const o of s.ropes) {
        if (!o) continue;
        o.frozen = false;
        o.ice = o.ice.map(() => false);
      }
      ev.push({ type: 'thaw' });
    }
    const w = s.waves[s.done - 1];
    const next = w ? ropeFromDef(w) : null;
    if (next) giveIds(s, next);
    s.ropes[i] = next;
    ev.push({ type: 'replace', rope: i, next: next ? cloneRope(next) : null });
    s.ropes.forEach((o, k) => {
      if (o && o.lock !== NO_LOCK && collectedFor(s, o.lock) >= o.need) {
        o.lock = NO_LOCK;
        ev.push({ type: 'unlock', rope: k });
      }
    });
  }
  return ev;
}

/** 藤蔓锁的进度：已收几盆这种颜色（ANY_LOCK = 一共收了几盆） */
export function collectedFor(s: GameState, lock: number): number {
  if (lock === ANY_LOCK) return s.done;
  let n = 0;
  for (const c of s.collected) if (c === lock) n++;
  return n;
}

/** 绳尾的问号花翻开；只差最后一盆时场上所有问号花一起翻开（docs/01 1.6） */
function reveal(s: GameState, ev: GameEvent[]): void {
  const last = s.target - s.done === 1;
  s.ropes.forEach((r, i) => {
    if (!r || r.f.length === 0) return;
    for (let t = last ? 0 : r.f.length - 1; t < r.f.length; t++) {
      if (r.hid[t]) {
        r.hid[t] = false;
        ev.push({ type: 'reveal', rope: i, cell: t, color: r.f[t] });
      }
    }
  });
}

/** 彩色绳挂满、全是盆色、没有问号花和冰冻花、没锁、盆没冻住 → 能收 */
export function ready(r: Rope): boolean {
  if (r.pot === PARK || r.lock !== NO_LOCK || r.frozen || r.f.length !== r.cap) return false;
  for (let i = 0; i < r.f.length; i++) if (r.f[i] !== r.pot || r.hid[i] || r.ice[i]) return false;
  return true;
}

function check(s: GameState): GameEvent[] {
  if (s.status !== Status.PLAYING) return [];
  if (s.done >= s.target) {
    s.status = Status.WON;
    return [{ type: 'win' }];
  }
  if (!hasMove(s)) return lose(s, LoseReason.STUCK);
  return [];
}

function lose(s: GameState, reason: LoseReason): GameEvent[] {
  s.status = Status.LOST;
  s.loseReason = reason;
  return [{ type: 'lose', reason }];
}

/** 全部合法的步（每根空白绳只算第一根：几根空白绳是一样的） */
export function legalMoves(s: GameState): Move[] {
  const out: Move[] = [];
  const n = s.ropes.length;
  for (let from = 0; from < n; from++) {
    const r = s.ropes[from];
    if (!r || r.lock !== NO_LOCK) continue;
    for (let first = r.f.length - 1; first >= 0; first--) {
      if (tied(r, first - 1)) continue;
      let parkSeen = false;
      for (let to = 0; to < n; to++) {
        const d = s.ropes[to];
        if (d && d.pot === PARK && d.f.length === 0 && d.lock === NO_LOCK) {
          if (parkSeen) continue;
          if (canDrop(s, from, first, to)) parkSeen = true;
        }
        if (canDrop(s, from, first, to)) out.push([from, first, to]);
      }
    }
  }
  return out;
}

export function hasMove(s: GameState): boolean {
  const n = s.ropes.length;
  for (let from = 0; from < n; from++) {
    const r = s.ropes[from];
    if (!r || r.lock !== NO_LOCK) continue;
    for (let first = r.f.length - 1; first >= 0; first--) {
      if (tied(r, first - 1)) continue;
      for (let to = 0; to < n; to++) if (canDrop(s, from, first, to)) return true;
    }
  }
  return false;
}

/**
 * 收尾自动走（docs/01 1.9）：还差 maxLeft 盆以内、而且走一步就能过关时，返回那一步（有几步都能过关取第一步）；否则 null。
 * 局内拿它在玩家走完、动画播完后自动替玩家走最后一步，不用再点
 */
export function finishingMove(s: GameState, maxLeft: number): Move | null {
  if (s.status !== Status.PLAYING || s.target <= 0 || s.target - s.done > maxLeft) return null;
  for (const m of legalMoves(s)) {
    const t = s.clone();
    move(t, m[0], m[1], m[2]);
    if (t.status === Status.WON) return m;
  }
  return null;
}

/**
 * 直接收盆能补哪几盆（docs/01 1.7）：彩盆、没锁、没问号、绳上只有盆色的花（空绳也行），
 * 场上别的没锁的绳上看得见的同色花够补满。返回 [绳, 还缺几朵]，缺得少的在前
 */
export function fillTargets(s: GameState): [number, number][] {
  const out: [number, number][] = [];
  s.ropes.forEach((r, i) => {
    if (!r || r.pot === PARK || r.lock !== NO_LOCK || r.frozen || r.hid.some((h) => h) || r.ice.some((x) => x) || r.f.some((c) => c !== r.pot)) return;
    const missing = r.cap - r.f.length;
    if (missing <= 0) return;
    let have = 0;
    s.ropes.forEach((o, k) => {
      if (!o || k === i || o.lock !== NO_LOCK) return;
      o.f.forEach((c, j) => {
        if (c === r.pot && !o.hid[j] && !o.ice[j]) have++;
      });
    });
    if (have >= missing) out.push([i, missing]);
  });
  out.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  return out;
}

/** 直接收盆：从别的绳上抽同色花把 rope 补满（先抽绳尾露着的，再往上），然后照常结算收盆、换绳、翻花 */
export function fillPot(s: GameState, rope: number): GameEvent[] {
  if (s.status !== Status.PLAYING || !fillTargets(s).some(([i]) => i === rope)) return [];
  const r = s.ropes[rope] as Rope;
  let missing = r.cap - r.f.length;
  // 候选的花：越靠绳尾越先抽（离绳尾几朵），同样深的按绳的顺序
  const cand: [number, number, number][] = [];
  s.ropes.forEach((o, k) => {
    if (!o || k === rope || o.lock !== NO_LOCK) return;
    o.f.forEach((c, j) => {
      if (c === r.pot && !o.hid[j] && !o.ice[j]) cand.push([k, j, o.f.length - 1 - j]);
    });
  });
  cand.sort((a, b) => a[2] - b[2] || a[0] - b[0]);
  const cells: [number, number][] = cand.slice(0, missing).map(([k, j]) => [k, j]);
  // 从后往前删，下标不乱
  const moved: number[] = [];
  const broke = new Map<number, Set<number>>();
  for (const [k, j] of cells.slice().sort((a, b) => b[1] - a[1])) {
    const o = s.ropes[k] as Rope;
    o.f.splice(j, 1);
    o.hid.splice(j, 1);
    o.ice.splice(j, 1);
    if (o.id) moved.push(...o.id.splice(j, 1));
    if (o.tie) {
      // 抽走的果子上下的绑结一起断（上面那朵不会和更下面的绑上）
      // 之前记下的（更靠下的）下标跟着往上挪一格
      const b = new Set(Array.from(broke.get(k) ?? []).map((x) => (x >= j ? x - 1 : x)));
      if (o.tie[j - 1]) {
        o.tie[j - 1] = false;
        b.add(j - 1);
      }
      o.tie.splice(j, 1);
      broke.set(k, b);
    }
  }
  while (missing-- > 0) {
    r.f.push(r.pot);
    r.hid.push(false);
    r.ice.push(false);
    if (r.id) r.id.push(moved.pop() ?? s.nextId++);
  }
  const ev: GameEvent[] = [{ type: 'fill', rope, cells }];
  for (const [k, b] of broke) if (b.size) ev.push({ type: 'untie', rope: k, cells: Array.from(b).sort((x, y) => x - y) });
  return ev.concat(resolve(s), check(s));
}

/** 加绳技能：最右边加一根空的白色暂存绳（容量同本关最大的绳），每关一次 */
export function addRope(s: GameState): GameEvent[] {
  if (s.status !== Status.PLAYING || s.ropeAdded) return [];
  s.ropeAdded = true;
  s.ropes.push(giveIds(s, emptyPark(maxCap(s))));
  return [{ type: 'addRope', rope: s.ropes.length - 1 }];
}

/** 复活：卡住了送一根空白绳；时间到加 30 秒 */
export function revive(s: GameState): GameEvent[] {
  if (s.status !== Status.LOST) return [];
  const reason = s.loseReason;
  s.revived = true;
  s.status = Status.PLAYING;
  s.loseReason = LoseReason.NONE;
  if (reason === LoseReason.CLOCK) {
    s.clock = 30;
    return [];
  }
  s.ropes.push(giveIds(s, emptyPark(maxCap(s))));
  return [{ type: 'addRope', rope: s.ropes.length - 1 }];
}

/** 卡住以后接着玩（docs/01 1.5）：回到进行中，局面不变；接着用撤销、加绳。只对 STUCK 有效 */
export function resume(s: GameState): boolean {
  if (s.status !== Status.LOST || s.loseReason !== LoseReason.STUCK) return false;
  s.status = Status.PLAYING;
  s.loseReason = LoseReason.NONE;
  return true;
}

/** 时间走 dt 秒（只有限时关会输） */
export function tick(s: GameState, dt: number): GameEvent[] {
  if (s.status !== Status.PLAYING || s.clock === Infinity) return [];
  s.clock = Math.max(0, s.clock - dt);
  return s.clock <= 0 ? lose(s, LoseReason.CLOCK) : [];
}

/** 局面的指纹（求解器去重用）：已收几盆 + 每根绳的盆、锁（带开锁进度）、花（问号花带 ?） */
export function key(s: GameState): string {
  let k = String(s.done);
  for (const r of s.ropes) {
    if (!r) {
      k += '|x';
      continue;
    }
    // 带上容量：同关不同容量时，同一个绳位先后换上容量不同的绳，花一样也不是同一个局面（复查反馈：去重键原来不含容量）
    k += r.lock === NO_LOCK ? `|${r.pot}${r.frozen ? '*' : ''}~${r.cap}:` : `|${r.pot}${r.frozen ? '*' : ''}~${r.cap},${r.lock}/${collectedFor(s, r.lock)}:`;
    for (let i = 0; i < r.f.length; i++) k += (r.hid[i] ? '?' : '') + (r.ice[i] ? '*' : '') + r.f[i] + (tied(r, i) ? '-' : '.');
  }
  return k;
}
