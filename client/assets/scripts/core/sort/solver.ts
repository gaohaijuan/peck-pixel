// 求解器：出题时找参考解、提示技能、死局提醒、机器人代打共用（docs/01 第 1.5、1.7、2.1、2.3 节）。
// 两种搜索：带权 A*（找整关的路、搜完能判死局）和文件后半的分段集束（只找下一盆，大题更快找到路）。
// 带权 A*（按「没归位的花」估距离）+ 局面去重；候选步按启发分数排：先走能收盆的，再接同色、送回自己的盆，少拆同色的串。
// 它知道问号花的真颜色（提示是付费道具，可以「偷看」）；只看屏幕的机器人在 bot.ts。
import { GameState, fillPot, fillTargets, hasMove, legalMoves, moveRaw, key, Status } from './rules';
import type { BeamConfig } from './config';
import { Move, PARK, Rope } from './types';

export interface SolveResult {
  /** 从当前局面到过关的步；没找到是 null */
  path: Move[] | null;
  /** 搜完了全部局面（path 为 null 且 exhausted = 确定过不了） */
  exhausted: boolean;
  /** 展开了几个局面 */
  nodes: number;
}

/** 一步的启发分数（越高越先试）。after 是走完这步的局面 */
export function score(s: GameState, m: Move, after: GameState, knowHidden = true): number {
  const [from, first, to] = m;
  const src = s.ropes[from] as Rope;
  const dst = s.ropes[to] as Rope;
  const lead = src.f[first];
  const count = src.f.length - first;
  let v = (after.done - s.done) * 1000;
  // 整段是不是同色
  let breaks = 0;
  for (let i = first + 1; i < src.f.length; i++) if (src.f[i] !== src.f[i - 1]) breaks++;
  v -= breaks * 12;
  if (dst.f.length > 0) v += 60;
  if (dst.pot === lead) v += 40 + (breaks === 0 ? 20 : 0);
  if (dst.f.length === 0 && dst.pot !== lead) v -= dst.pot === PARK ? 15 : 35;
  // 拆开同色的串：上面那朵和被拿的一样
  if (first > 0 && src.f[first - 1] === lead && !src.hid[first - 1]) v -= 45;
  // 从自己颜色的盆上拿走同色的花
  if (src.pot === lead) v -= 30;
  // 拿完露出问号花
  if (first > 0 && src.hid[first - 1]) v += knowHidden ? 25 : 15;
  // 源绳拿空了
  if (first === 0) v += 10;
  v -= count;
  return v;
}

/**
 * 明显白走的步：把一整根同色的花从自己的盆上挪走；空白绳之间整根挪。
 * 这一根带绑结时不算（挪一下绑结就断了）。只在两根绳容量一样时算白走：同关不同容量（capVary）时，整根挪到容量更小的同色盆上可能正好收满，
 * 剪掉它会把能过的局面判成死局（测试反馈 2026-11-23）
 */
function pointless(s: GameState, m: Move): boolean {
  const [from, first, to] = m;
  const src = s.ropes[from] as Rope;
  const dst = s.ropes[to] as Rope;
  if (first !== 0 || src.cap !== dst.cap) return false;
  // 带着绑结整根挪一下能把绑结解开（docs/01 1.10），不是白走
  if (src.tie?.some((x) => x)) return false;
  const lead = src.f[0];
  const same = src.f.every((c) => c === lead);
  if (!same) return false;
  if (src.pot === lead) return true;
  if (dst.f.length === 0 && src.pot === PARK && dst.pot === PARK) return true;
  if (dst.f.length === 0 && dst.pot !== lead && src.pot === PARK) return true;
  return false;
}

/** 排好序的候选步（带走完后的局面）。prune = 去掉明显白走的步（找路时用；判死局不用，见 deadEndSteps） */
export function ordered(s: GameState, knowHidden = true, prune = true): { m: Move; after: GameState; v: number }[] {
  const out: { m: Move; after: GameState; v: number }[] = [];
  for (const m of legalMoves(s)) {
    if (prune && pointless(s, m)) continue;
    const after = s.clone();
    moveRaw(after, m[0], m[1], m[2]);
    out.push({ m, after, v: score(s, m, after, knowHidden) });
  }
  out.sort((a, b) => b.v - a.v);
  return out;
}

/**
 * 离过关还有多远的估计：场上没归位的花（归位 = 挂在自己颜色的盆下、而且上面的花都归位了）+ 还没收的盆。
 * 带权 A* 用它排队：估得不精确没关系，只影响找得快不快、路短不短
 */
export function distance(s: GameState): number {
  let h = (s.target - s.done) * 2;
  for (const r of s.ropes) {
    if (!r) continue;
    let ok = r.pot !== PARK && r.lock === -1;
    for (let i = 0; i < r.f.length; i++) {
      if (ok && (r.f[i] !== r.pot || r.hid[i] || r.ice[i])) ok = false;
      if (!ok) h += 1;
    }
  }
  return h;
}

interface SearchNode {
  s: GameState;
  g: number;
  f: number;
  parent: SearchNode | null;
  m: Move | null;
}

/** 小根堆（按 f，f 一样先出 g 大的：更深的先展开） */
class Heap {
  private a: SearchNode[] = [];
  get size(): number {
    return this.a.length;
  }
  private less(x: SearchNode, y: SearchNode): boolean {
    return x.f < y.f || (x.f === y.f && x.g > y.g);
  }
  push(n: SearchNode): void {
    const a = this.a;
    a.push(n);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(a[i], a[p])) break;
      [a[i], a[p]] = [a[p], a[i]];
      i = p;
    }
  }
  pop(): SearchNode {
    const a = this.a;
    const top = a[0];
    const last = a.pop() as SearchNode;
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && this.less(a[l], a[m])) m = l;
        if (r < a.length && this.less(a[r], a[m])) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top;
  }
}

/** 带权 A* 的权重：越大越贪心（找得快、路长一点） */
const GREED = 2.5;

/**
 * 分步跑的搜索：每展开一个局面 yield 一次，跑完 return 结果。局内用它分帧跑（每帧跑几毫秒、局面变了就丢掉），
 * 不在一帧里把几千个局面全展开、卡住主线程；出题工具、测试用下面的同步版（run 一口气跑完）
 */
export type Steps<T> = Generator<void, T, void>;

/** 一口气跑完分步搜索 */
export function run<T>(g: Steps<T>): T {
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

/** 找一条过关的路。budget：最多展开几个局面 */
export function solve(start: GameState, budget: number): SolveResult {
  return run(solveSteps(start, budget));
}

/** solve 的分步版。prune = false 时一步都不剪（判死局用：剪过枝的搜完不能当「确定过不了」） */
export function* solveSteps(start: GameState, budget: number, prune = true): Steps<SolveResult> {
  const s0 = start.clone();
  s0.status = Status.PLAYING;
  if (s0.done >= s0.target) return { path: [], exhausted: false, nodes: 0 };
  const best = new Map<string, number>();
  const open = new Heap();
  open.push({ s: s0, g: 0, f: GREED * distance(s0), parent: null, m: null });
  best.set(key(s0), 0);
  let nodes = 0;
  while (open.size > 0) {
    if (nodes >= budget) return { path: null, exhausted: false, nodes };
    const n = open.pop();
    if ((best.get(key(n.s)) ?? Infinity) < n.g) continue;
    nodes++;
    yield;
    for (const c of ordered(n.s, true, prune)) {
      const g = n.g + 1;
      const child: SearchNode = { s: c.after, g, f: g + GREED * distance(c.after), parent: n, m: c.m };
      if (c.after.done >= c.after.target) {
        const path: Move[] = [];
        for (let x: SearchNode | null = child; x && x.m; x = x.parent) path.push(x.m);
        return { path: path.reverse(), exhausted: false, nodes };
      }
      const k = key(c.after);
      if ((best.get(k) ?? Infinity) <= g) continue;
      best.set(k, g);
      open.push(child);
    }
  }
  return { path: null, exhausted: true, nodes };
}

/**
 * 提示：先在预算内找过关的路，给第一步；找不到再用小一号的集束找「收下一盆」的路（beam 不给就跳过）；
 * 都没有就给启发分最高的一步。没有合法的步返回 null
 */
export function hint(s: GameState, budget: number, beam?: { width: number; depth: number; budget: number }): Move | null {
  return run(hintSteps(s, budget, beam));
}

/** hint 的分步版（s 要传一份不会再变的局面） */
export function* hintSteps(s: GameState, budget: number, beam?: { width: number; depth: number; budget: number }): Steps<Move | null> {
  if (s.status !== Status.PLAYING) return null;
  const r = yield* solveSteps(s, budget);
  if (r.path && r.path.length > 0) return r.path[0];
  if (beam) {
    const seg = yield* nextPotSteps(s, beam.width, beam.depth, 0, { n: 0, max: beam.budget });
    if (seg && seg.length > 0) return seg[0];
  }
  const c = ordered(s);
  if (c.length > 0) return c[0].m;
  const all = legalMoves(s);
  return all.length > 0 ? all[0] : null;
}

/** 死局：还有步可走，但在预算内搜完了全部局面也过不了（docs/01 1.5：不判输，只提醒） */
export function deadEnd(s: GameState, budget: number): boolean {
  return run(deadEndSteps(s, budget));
}

/** deadEnd 的分步版（s 要传一份不会再变的局面） */
export function* deadEndSteps(s: GameState, budget: number): Steps<boolean> {
  if (s.status !== Status.PLAYING) return false;
  // 不剪枝：「明显白走」的规则是启发式的，剪过枝的搜完了也不能证明过不了（测试反馈 2026-11-23）
  const r = yield* solveSteps(s, budget, false);
  return r.path === null && r.exhausted;
}

/**
 * 卡住或死局时撤销退几步（docs/01 1.7）：history 是每步之前的快照（末尾是最近一步），从最近往回找，
 * 第一个没被证明是死局的局面就停在那；最多找 maxSteps 步，都被证明是死局就退到找过的最远那一步。没有快照返回 0
 */
export function safeReturn(history: readonly GameState[], budget: number, maxSteps: number, isDead: (s: GameState) => boolean = (s) => deadEnd(s, budget)): number {
  const n = Math.min(maxSteps, history.length);
  for (let k = 1; k <= n; k++) {
    const s = history[history.length - k];
    if (hasMove(s) && !isDead(s)) return k;
  }
  return n;
}

/** 判死局，先查缓存（键 = Rules.key），没算过就分步算并记进缓存 */
function* deadCached(s: GameState, budget: number, cache: Map<string, boolean>): Steps<boolean> {
  const k = key(s);
  const hit = cache.get(k);
  if (hit !== undefined) return hit;
  const v = yield* deadEndSteps(s, budget);
  cache.set(k, v);
  return v;
}

/** safeReturn 的分步版（局内分帧算，不卡帧）：history 传一份不会再变的快照列表 */
export function* safeReturnSteps(history: readonly GameState[], budget: number, maxSteps: number, cache: Map<string, boolean>): Steps<number> {
  const n = Math.min(maxSteps, history.length);
  for (let k = 1; k <= n; k++) {
    const s = history[history.length - k];
    if (hasMove(s) && !(yield* deadCached(s, budget, cache))) return k;
  }
  return n;
}

/**
 * 补完这一盆安不安全：过关，或者还在打、没被证明是死局。补完当场没步可走（LOST）也不安全：
 * deadEnd 对不在进行中的局面返回 false，原来把它当成「不是死局」用了（复查 issue #1：红、蓝各缺一朵，先补红就卡死）
 */
function fillSafe(t: GameState, dead: boolean): boolean {
  return t.status === Status.WON || (t.status === Status.PLAYING && !dead);
}

/**
 * 直接收盆挑哪一盆（docs/01 1.7）：能补的盆里缺得最少的先试，补完安全（过关或不是死局）的就用。
 * 都不安全、或者没有能补的返回 -1：道具不能撤销、用了还清撤销历史，不能收了钱把玩家送进死局
 */
export function bestFill(s: GameState, budget: number, isDead: (s: GameState) => boolean = (t) => deadEnd(t, budget)): number {
  for (const [i] of fillTargets(s)) {
    const t = s.clone();
    fillPot(t, i);
    if (fillSafe(t, t.status === Status.PLAYING && isDead(t))) return i;
  }
  return -1;
}

/** bestFill 的分步版（局内分帧算，不卡帧）：s 传一份不会再变的局面 */
export function* bestFillSteps(s: GameState, budget: number, cache: Map<string, boolean>): Steps<number> {
  for (const [i] of fillTargets(s)) {
    const t = s.clone();
    fillPot(t, i);
    if (fillSafe(t, t.status === Status.PLAYING && (yield* deadCached(t, budget, cache)))) return i;
  }
  return -1;
}

// ── 分段集束搜索（玩法规格第 2.1 节） ──
// 带权 A* 在 7 根绳、10 盆以上的题里常常展开到预算也找不到路。集束搜索只盯「下一盆」：
// 每层只留评分最高的 width 个局面，找到能多收一盆的步就定下来，从新局面再找下一盆，直到过关。
// 不保证最短、也不能证明无解（判死局仍用 A* 搜完）；用在出题找参考解、提示找下一盆。

interface BeamNode {
  s: GameState;
  parent: BeamNode | null;
  m: Move | null;
  v: number;
}

/**
 * 局面评分（越高越接近收下一盆）：挑最有希望的一个盆——绳顶已归位的花多、别的绳尾有同色花可接、绳上挡路的花少；
 * 再加全场同色相邻的花对数。tie 打乱几个盆的先后（同一个 tie 每次一样）
 */
export function beamRank(s: GameState, tie = 0): number {
  const count = new Map<number, number>();
  let cohesion = 0;
  let empties = 0;
  for (const r of s.ropes) {
    if (!r || r.lock !== -1) continue;
    if (r.f.length === 0) empties++;
    for (let i = 0; i < r.f.length; i++) {
      count.set(r.f[i], (count.get(r.f[i]) ?? 0) + 1);
      if (i > 0 && r.f[i] === r.f[i - 1]) cohesion++;
    }
  }
  let best = -1e6;
  s.ropes.forEach((r, i) => {
    if (!r || r.pot === PARK || r.lock !== -1 || (count.get(r.pot) ?? 0) < r.cap) return;
    let prefix = 0;
    while (prefix < r.f.length && r.f[prefix] === r.pot && !r.hid[prefix]) prefix++;
    let available = 0;
    let buried = 0;
    s.ropes.forEach((o, j) => {
      if (!o || j === i || o.lock !== -1) return;
      let t = o.f.length;
      while (t > 0 && o.f[t - 1] === r.pot && !o.hid[t - 1]) t--;
      available += o.f.length - t;
      const last = o.f.lastIndexOf(r.pot);
      if (last >= 0) buried += Math.min(3, o.f.length - 1 - last);
    });
    const jitter = tie ? 8 * Math.sin((i + 1) * (tie + 1) * 1.713) : 0;
    const v =
      jitter +
      (11 * prefix) / r.cap +
      2 * Math.min(r.cap - prefix, available) -
      0.7 * (r.f.length - prefix) -
      0.2 * buried;
    if (v > best) best = v;
  });
  return best + 0.38 * cohesion + 0.5 * empties;
}

/** 从 s 出发找一条能多收（至少）一盆的路；找不到返回 null。nodes 记展开了几个局面 */
export function nextPot(s: GameState, width: number, depth: number, tie = 0, nodes = { n: 0, max: Infinity }): Move[] | null {
  return run(nextPotSteps(s, width, depth, tie, nodes));
}

/** nextPot 的分步版 */
export function* nextPotSteps(s: GameState, width: number, depth: number, tie = 0, nodes = { n: 0, max: Infinity }): Steps<Move[] | null> {
  const done0 = s.done;
  const seen = new Set<string>([key(s)]);
  let layer: BeamNode[] = [{ s, parent: null, m: null, v: 0 }];
  for (let d = 1; d <= depth && layer.length > 0; d++) {
    const next: BeamNode[] = [];
    let hit: BeamNode | null = null;
    for (const item of layer) {
      if (nodes.n >= nodes.max) return null;
      nodes.n++;
      yield;
      for (const m of legalMoves(item.s)) {
        if (pointless(item.s, m)) continue;
        const after = item.s.clone();
        moveRaw(after, m[0], m[1], m[2]);
        if (after.done > done0) {
          // 收到了：过关，或者收完还有步可走（收完就卡死的不要）
          if (after.done < after.target && !hasMove(after)) continue;
          const v = (after.done - done0) * 100 + beamRank(after, tie);
          if (!hit || v > hit.v) hit = { s: after, parent: item, m, v };
          continue;
        }
        if (d === depth) continue;
        const k = key(after);
        if (seen.has(k)) continue;
        seen.add(k);
        next.push({ s: after, parent: item, m, v: beamRank(after, tie) });
      }
    }
    if (hit) {
      const path: Move[] = [];
      for (let x: BeamNode | null = hit; x && x.m; x = x.parent) path.push(x.m);
      return path.reverse();
    }
    next.sort((a, b) => b.v - a.v);
    layer = next.slice(0, width);
  }
  return null;
}

/** 一轮：一盆一盆往下推，推不动返回 null */
function beamRound(start: GameState, cfg: BeamConfig, width: number, tie: number, nodes: { n: number; max: number }): Move[] | null {
  const s = start.clone();
  const path: Move[] = [];
  while (s.done < s.target) {
    const seg =
      nextPot(s, width, cfg.depth, tie ? tie * 31 + s.done : 0, nodes) ??
      nextPot(s, cfg.wideWidth, cfg.wideDepth, tie ? tie * 31 + s.done : 0, nodes);
    if (!seg) return null;
    for (const m of seg) moveRaw(s, m[0], m[1], m[2]);
    path.push(...seg);
  }
  return path;
}

/** 分段集束求整关：先按 cfg.width 推，不行换几种宽度、打乱目标盆先后再推。找到返回路，exhausted 恒为 false */
export function beamSolve(start: GameState, cfg: BeamConfig): SolveResult {
  const s0 = start.clone();
  s0.status = Status.PLAYING;
  if (s0.done >= s0.target) return { path: [], exhausted: false, nodes: 0 };
  const nodes = { n: 0, max: cfg.budget };
  const widths = [cfg.width, Math.round(cfg.width / 2), Math.round(cfg.width * 1.7), Math.round(cfg.width * 2.8)];
  for (let t = 0; t <= cfg.retries && nodes.n < nodes.max; t++) {
    const path = beamRound(s0, cfg, widths[t % widths.length], t, nodes);
    if (path) return { path, exhausted: false, nodes: nodes.n };
  }
  return { path: null, exhausted: false, nodes: nodes.n };
}
