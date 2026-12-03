// 示例玩法的局面规则：确定性状态机（局面 + 操作 → 事件列表），界面只播事件（基线第 8 条）。纯逻辑。
import type { GameEvent, RoundResult } from '../../../core/gameplay';
import { BOMB, CRATE, EMPTY, VOID, type DemoLevel, type DemoState, type GoalState } from './types';

// ---------------------------------------------------------------- 随机数（状态存在局面里）

/** mulberry32 一步：返回 [新状态, 0..1 的数] */
export function rngStep(a: number): [number, number] {
  a = (a + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
  t = (t ^ ((t + Math.imul(t ^ (t >>> 7), t | 61)) >>> 0)) >>> 0;
  return [a, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}

function rand(s: DemoState): number {
  const [a, r] = rngStep(s.rng);
  s.rng = a;
  return r;
}

function randColor(s: DemoState): number {
  return Math.floor(rand(s) * s.level.colors) % s.level.colors;
}

// ---------------------------------------------------------------- 开局

export function newState(level: DemoLevel): DemoState {
  const s: DemoState = {
    level,
    w: level.w,
    h: level.h,
    cells: new Array<number>(level.w * level.h).fill(EMPTY),
    movesLeft: level.moves,
    goals: level.goals.map((g): GoalState => (g.kind === 'color' ? { kind: 'color', color: g.color, need: g.count, got: 0 } : { kind: 'crate', color: -1, need: g.count, got: 0 })),
    rng: (level.seed >>> 0) ^ 0x9e3779b9,
    steps: 0,
    revived: 0,
    status: 'playing',
  };
  for (let y = 0; y < level.h; y++) {
    const row = level.layout?.[y] ?? '';
    for (let x = 0; x < level.w; x++) {
      const ch = row[x] ?? '?';
      const i = y * level.w + x;
      if (ch === '.') s.cells[i] = VOID;
      else if (ch === '#') s.cells[i] = CRATE;
      else if (ch === '*') s.cells[i] = BOMB;
      else if (/[0-5]/.test(ch)) s.cells[i] = Math.min(Number(ch), level.colors - 1);
      else s.cells[i] = randColor(s);
    }
  }
  // 开局一步都走不了：洗到能走为止（固定种子，结果一样）
  if (legalMoves(s).length === 0) shuffle(s);
  return s;
}

export function clone(s: DemoState): DemoState {
  return { ...s, cells: s.cells.slice(), goals: s.goals.map((g) => ({ ...g })) };
}

// ---------------------------------------------------------------- 查询

export const isColor = (c: number): boolean => c >= 0 && c < 100;

/** 从 i 出发的同色相连组（四邻） */
export function groupAt(s: DemoState, i: number): number[] {
  const c = s.cells[i];
  if (!isColor(c)) return [];
  const seen = new Set<number>([i]);
  const out: number[] = [];
  const stack = [i];
  while (stack.length) {
    const k = stack.pop() as number;
    out.push(k);
    const x = k % s.w;
    const y = (k - x) / s.w;
    const nb = [x > 0 ? k - 1 : -1, x < s.w - 1 ? k + 1 : -1, y > 0 ? k - s.w : -1, y < s.h - 1 ? k + s.w : -1];
    for (const n of nb) if (n >= 0 && !seen.has(n) && s.cells[n] === c) {
      seen.add(n);
      stack.push(n);
    }
  }
  return out.sort((a, b) => a - b);
}

/** 能点的位置：每个两块以上的组取最小的那格做代表，外加每颗炸弹 */
export function legalMoves(s: DemoState): number[] {
  if (s.status !== 'playing') return [];
  const done = new Set<number>();
  const out: number[] = [];
  for (let i = 0; i < s.cells.length; i++) {
    const c = s.cells[i];
    if (c === BOMB) out.push(i);
    else if (isColor(c) && !done.has(i)) {
      const g = groupAt(s, i);
      for (const k of g) done.add(k);
      if (g.length >= 2) out.push(g[0]);
    }
  }
  return out;
}

export function goalsDone(s: DemoState): boolean {
  return s.goals.every((g) => g.got >= g.need);
}

// ---------------------------------------------------------------- 一步

function neighbors(s: DemoState, k: number): number[] {
  const x = k % s.w;
  const y = (k - x) / s.w;
  const out: number[] = [];
  if (x > 0) out.push(k - 1);
  if (x < s.w - 1) out.push(k + 1);
  if (y > 0) out.push(k - s.w);
  if (y < s.h - 1) out.push(k + s.w);
  return out;
}

function collect(s: DemoState, color: number, n: number): void {
  for (const g of s.goals) if (g.kind === 'color' && g.color === color) g.got += n;
}

function breakCrate(s: DemoState, i: number, ev: GameEvent[]): void {
  s.cells[i] = EMPTY;
  for (const g of s.goals) if (g.kind === 'crate') g.got += 1;
  ev.push({ type: 'break', i });
}

/** 点一格。走不了（单块、空格、局已结束）返回 [] */
export function tap(s: DemoState, i: number): GameEvent[] {
  if (s.status !== 'playing' || i < 0 || i >= s.cells.length) return [];
  const c = s.cells[i];
  const ev: GameEvent[] = [];
  if (c === BOMB) {
    blast(s, i, ev);
  } else if (isColor(c)) {
    const g = groupAt(s, i);
    if (g.length < 2) return [];
    const cells = g.map((k) => ({ i: k, c }));
    for (const k of g) s.cells[k] = EMPTY;
    collect(s, c, g.length);
    ev.push({ type: 'clear', origin: i, color: c, cells, size: g.length });
    // 旁边的木箱砸开
    const crates = new Set<number>();
    for (const k of g) for (const n of neighbors(s, k)) if (s.cells[n] === CRATE) crates.add(n);
    for (const n of Array.from(crates).sort((a, b) => a - b)) breakCrate(s, n, ev);
    const sp = s.level.special;
    if (sp > 0 && g.length >= sp) {
      s.cells[i] = BOMB;
      ev.push({ type: 'special', i, from: g });
    }
  } else return [];
  s.movesLeft -= 1;
  s.steps += 1;
  settle(s, ev);
  return ev;
}

/** 炸弹：炸掉 3×3（连着的炸弹一起炸） */
function blast(s: DemoState, i: number, ev: GameEvent[]): void {
  const queue = [i];
  const done = new Set<number>();
  while (queue.length) {
    const b = queue.shift() as number;
    if (done.has(b)) continue;
    done.add(b);
    s.cells[b] = EMPTY;
    const bx = b % s.w;
    const by = (b - bx) / s.w;
    const cells: { i: number; c: number }[] = [];
    for (let y = by - 1; y <= by + 1; y++)
      for (let x = bx - 1; x <= bx + 1; x++) {
        if (x < 0 || y < 0 || x >= s.w || y >= s.h) continue;
        const k = y * s.w + x;
        const c = s.cells[k];
        if (c === BOMB && !done.has(k)) queue.push(k);
        else if (c === CRATE) breakCrate(s, k, ev);
        else if (isColor(c)) {
          cells.push({ i: k, c });
          collect(s, c, 1);
          s.cells[k] = EMPTY;
        }
      }
    ev.push({ type: 'blast', i: b, cells });
  }
}

/** 落下、补块、判胜负、没路可走就洗牌 */
function settle(s: DemoState, ev: GameEvent[]): void {
  const falls: { from: number; to: number; c: number }[] = [];
  const spawns: { i: number; c: number; drop: number }[] = [];
  for (let x = 0; x < s.w; x++) {
    // 从下往上：能动的东西（颜色、炸弹、木箱）往下落，跳过空洞
    const slots: number[] = [];
    for (let y = s.h - 1; y >= 0; y--) {
      const k = y * s.w + x;
      if (s.cells[k] !== VOID) slots.push(k);
    }
    const items: { k: number; c: number }[] = [];
    for (const k of slots) if (s.cells[k] !== EMPTY) items.push({ k, c: s.cells[k] });
    for (let j = 0; j < slots.length; j++) {
      const to = slots[j];
      if (j < items.length) {
        const it = items[j];
        s.cells[to] = it.c;
        if (it.k !== to) falls.push({ from: it.k, to, c: it.c });
      } else s.cells[to] = EMPTY;
    }
    // 顶上补新块：从棋盘外落进来（drop = 从第几行外面落下来，界面按它算起点）
    let n = 0;
    for (let j = items.length; j < slots.length; j++) {
      const k = slots[j];
      const c = randColor(s);
      s.cells[k] = c;
      n += 1;
      spawns.push({ i: k, c, drop: n });
    }
  }
  if (falls.length || spawns.length) ev.push({ type: 'fall', falls, spawns });
  if (goalsDone(s)) {
    s.status = 'won';
    ev.push({ type: 'win' });
    return;
  }
  if (s.movesLeft <= 0) {
    s.status = 'lost';
    ev.push({ type: 'lose', reason: 'moves' });
    return;
  }
  if (legalMoves(s).length === 0) ev.push(shuffle(s));
}

/** 洗牌：颜色块打乱位置（木箱、炸弹、空洞不动），直到有路可走 */
export function shuffle(s: DemoState): GameEvent {
  const idx: number[] = [];
  for (let i = 0; i < s.cells.length; i++) if (isColor(s.cells[i])) idx.push(i);
  const before = s.cells.slice();
  for (let tries = 0; tries < 50; tries++) {
    const vals = idx.map((i) => s.cells[i]);
    for (let j = vals.length - 1; j > 0; j--) {
      const r = Math.floor(rand(s) * (j + 1));
      const t = vals[j];
      vals[j] = vals[r];
      vals[r] = t;
    }
    idx.forEach((i, j) => (s.cells[i] = vals[j]));
    if (legalMoves(s).length > 0) break;
    // 颜色太散洗不出来：把一格改成邻居的颜色，保证能走
    if (tries === 49 && idx.length >= 2) {
      const a = idx[0];
      const n = neighbors(s, a).find((k) => isColor(s.cells[k]));
      if (n !== undefined) s.cells[n] = s.cells[a];
    }
  }
  const moves: { from: number; to: number }[] = [];
  // 界面按颜色把旧位置的块飞到新位置（同色随便配）
  const pool = new Map<number, number[]>();
  for (const i of idx) {
    const c = before[i];
    if (!pool.has(c)) pool.set(c, []);
    (pool.get(c) as number[]).push(i);
  }
  for (const i of idx) {
    const list = pool.get(s.cells[i]);
    const from = list && list.length ? (list.shift() as number) : i;
    moves.push({ from, to: i });
  }
  return { type: 'shuffle', moves };
}

/** 复活：加步数，接着打 */
export function revive(s: DemoState): GameEvent[] {
  if (s.status !== 'lost') return [];
  s.movesLeft += s.level.revive;
  s.revived += 1;
  s.status = 'playing';
  return [{ type: 'revive', moves: s.level.revive }];
}

export function result(s: DemoState): RoundResult {
  const won = s.status === 'won';
  const frac = s.level.moves > 0 ? s.movesLeft / s.level.moves : 0;
  const stars = !won ? 0 : s.revived > 0 ? 1 : frac >= s.level.star3 ? 3 : frac >= s.level.star2 ? 2 : 1;
  return { won, reason: won ? undefined : 'moves', stars, stats: { moves_left: Math.max(0, s.movesLeft), steps: s.steps } };
}

// ---------------------------------------------------------------- 道具（技能）：机器人量难度不用道具（基准第 16 条）

/** 锤子：砸掉任意一格（颜色、木箱、炸弹都行），不扣步数 */
export function useHammer(s: DemoState, i: number): GameEvent[] {
  if (s.status !== 'playing') return [];
  const c = s.cells[i];
  if (c === VOID || c === EMPTY) return [];
  const ev: GameEvent[] = [];
  if (c === CRATE) breakCrate(s, i, ev);
  else if (c === BOMB) blast(s, i, ev);
  else {
    s.cells[i] = EMPTY;
    collect(s, c, 1);
    ev.push({ type: 'clear', origin: i, color: c, cells: [{ i, c }], size: 1, hammer: true });
  }
  const moves = s.movesLeft;
  settle(s, ev);
  s.movesLeft = moves;
  return ev;
}

/** 洗牌道具 */
export function useShuffle(s: DemoState): GameEvent[] {
  if (s.status !== 'playing') return [];
  return [shuffle(s)];
}

/** 加步数道具 */
export function useMoves(s: DemoState, n: number): GameEvent[] {
  if (s.status !== 'playing') return [];
  s.movesLeft += n;
  return [{ type: 'moves', add: n }];
}

/** 提示：机器人觉得最好的一步（闲置提示、提示道具共用） */
export function hintScore(s: DemoState, i: number): number {
  const c = s.cells[i];
  if (c === BOMB) {
    let v = 6;
    const bx = i % s.w;
    const by = (i - bx) / s.w;
    for (let y = by - 1; y <= by + 1; y++)
      for (let x = bx - 1; x <= bx + 1; x++) {
        if (x < 0 || y < 0 || x >= s.w || y >= s.h) continue;
        v += cellValue(s, s.cells[y * s.w + x]);
      }
    return v;
  }
  const g = groupAt(s, i);
  if (g.length < 2) return -1;
  let v = g.length * 0.6;
  const need = remainingFor(s, c);
  v += 3 * Math.min(g.length, need);
  const crateNeed = s.goals.some((q) => q.kind === 'crate' && q.got < q.need);
  if (crateNeed) {
    const seen = new Set<number>();
    for (const k of g) for (const n of neighbors(s, k)) if (s.cells[n] === CRATE && !seen.has(n)) seen.add(n);
    v += 4 * seen.size;
  }
  if (s.level.special > 0 && g.length >= s.level.special) v += 6;
  return v;
}

function remainingFor(s: DemoState, color: number): number {
  let n = 0;
  for (const g of s.goals) if (g.kind === 'color' && g.color === color) n += Math.max(0, g.need - g.got);
  return n;
}

function cellValue(s: DemoState, c: number): number {
  if (c === CRATE) return s.goals.some((q) => q.kind === 'crate' && q.got < q.need) ? 4 : 0.5;
  if (isColor(c)) return remainingFor(s, c) > 0 ? 3 : 0.6;
  return 0;
}
