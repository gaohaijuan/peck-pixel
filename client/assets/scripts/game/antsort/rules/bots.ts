// 机器人玩家（从 0.2.x 的 src/core/bots.ts 搬来）。它们玩的是真实的 Game(同样的时序),用来:
//   1. 出题时验证“这关不用道具能过”;
//   2. 估每关的难度(两种机器人的通关率);
//   3. 游戏里的“提示”按钮。
// 机器人都是“放一个盒子 → 等蚂蚁忙完 → 再决定”,不抢时间。

import type { Game } from './game';
import { rc } from './config';
import { Rng } from './rng';

/** 第 col 列最前排的盒子(含连体的另一半)是不是放进去马上就能搬 */
function bitesNow(g: Game, col: number): boolean {
  const cr = g.tray[col][0];
  if (!g.canBite(cr.c)) return false;
  if (cr.chain) {
    for (const other of g.tray) {
      const o = other[0];
      if (o && o !== cr && o.chain === cr.chain && !g.canBite(o.c)) return false;
    }
  }
  return true;
}

/** 谨慎型:只放马上能搬的颜色;一个都没有时才随便拿一个往下挖 */
export function cautiousPick(g: Game, rng: Rng): number {
  const legal = g.legalPicks();
  if (!legal.length) return -1;
  const good = legal.filter((col) => bitesNow(g, col));
  return rng.pick(good.length ? good : legal);
}

/** 局面打分:越大越好。堵住了是负无穷。 */
function evaluate(g: Game): number {
  if (g.status === 'won') return 1e9;
  if (g.status === 'stuck') return -1e9;
  let waiting = 0;
  for (const cr of g.slots) if (cr.n > 0) waiting++;
  return -g.board.remaining - waiting * 6;
}

function lookaheadScore(g: Game, depth: number): number {
  if (depth === 0 || g.status !== 'playing') return evaluate(g);
  const legal = g.legalPicks();
  if (!legal.length) return evaluate(g);
  let best = -Infinity;
  for (const col of legal) {
    const g2 = g.clone();
    g2.pick(col);
    g2.runUntilQuiet();
    const s = lookaheadScore(g2, depth - 1);
    if (s > best) best = s;
  }
  return best;
}

/** 推演型:把每个能拿的盒子都往后试 depth 手,挑结果最好的 */
export function lookaheadPick(g: Game, rng: Rng, depth = 2): number {
  const legal = g.legalPicks();
  if (!legal.length) return -1;
  let best = -Infinity;
  let bestCols: number[] = [];
  for (const col of legal) {
    const g2 = g.clone();
    g2.pick(col);
    g2.runUntilQuiet();
    const s = lookaheadScore(g2, depth - 1);
    if (s > best) {
      best = s;
      bestCols = [col];
    } else if (s === best) bestCols.push(col);
  }
  return rng.pick(bestCols);
}

/** 乱点:能拿哪个随便拿一个,完全不看颜色 */
export function randomPick(g: Game, rng: Rng): number {
  const legal = g.legalPicks();
  return legal.length ? rng.pick(legal) : -1;
}

/** 死盯一列:一直拿第 col 列;这一列拿不了才往右换一列。玩家“无脑一直点同一列”就是这样 */
export function stubbornPick(g: Game, col: number): number {
  const legal = g.legalPicks();
  const cols = rc().trayCols;
  for (let d = 0; d < cols; d++) {
    const c = (col + d) % cols;
    if (legal.includes(c)) return c;
  }
  return -1;
}

/** 一排一排扫:从左到右(dir = 1)或从右到左(dir = -1)轮着拿,拿不了的列跳过 */
function sweepPicker(dir: 1 | -1): (g: Game) => number {
  const cols = rc().trayCols;
  let k = dir === 1 ? 0 : cols - 1;
  return (g) => {
    const legal = g.legalPicks();
    for (let i = 0; i < cols; i++) {
      const c = (((k + dir * i) % cols) + cols) % cols;
      if (legal.includes(c)) {
        k = c + dir;
        return c;
      }
    }
    return -1;
  };
}

/** 呆板点法一共几种:死盯一列 ×列数 + 一排一排扫 ×2 */
export function rotePatterns(): number {
  return rc().trayCols + 2;
}

/** 呆板点法能过几种(0–6)。这些点法完全不看画,一种都不该过 */
export function roteWins(make: () => Game): number {
  let wins = 0;
  for (let col = 0; col < rc().trayCols; col++) if (playWith(make(), (g) => stubbornPick(g, col)).won) wins++;
  for (const dir of [1, -1] as const) if (playWith(make(), sweepPicker(dir)).won) wins++;
  return wins;
}

export type BotKind = 'cautious' | 'lookahead' | 'random';

/** 让机器人把一局打完。g 会被直接修改。 */
export function playOut(g: Game, kind: BotKind, seed: number): { won: boolean; picks: number[]; peakSlots: number } {
  const rng = new Rng(seed);
  const choose = { cautious: cautiousPick, lookahead: lookaheadPick, random: randomPick }[kind];
  return playWith(g, (g2) => choose(g2, rng));
}

/** 按 choose 给的列一手一手打完一局(每手之后等蚂蚁忙完) */
export function playWith(g: Game, choose: (g: Game) => number): { won: boolean; picks: number[]; peakSlots: number } {
  const picks: number[] = [];
  let peakSlots = 0;
  g.emit = false;
  g.runUntilQuiet();
  while (g.status === 'playing') {
    const col = choose(g);
    if (col < 0) break;
    g.pick(col);
    picks.push(col);
    peakSlots = Math.max(peakSlots, g.slots.length);
    g.runUntilQuiet();
  }
  return { won: g.status === 'won', picks, peakSlots };
}

/**
 * 通关率 + 输法:打 runs 局,rate = 赢的比例,early = 搬完不到 earlyAt(按块数)就输掉的局占全部局的比例。
 * early 高说明“一开局就堵死”,玩家还没进入状态就输了;难关要尽量让玩家输在后半程。
 */
export function winStats(make: () => Game, kind: BotKind, runs: number, seedBase: number, earlyAt: number): { rate: number; early: number } {
  let wins = 0;
  let early = 0;
  for (let i = 0; i < runs; i++) {
    const g = make();
    const total = Math.max(1, g.board.remaining);
    if (playOut(g, kind, seedBase + i).won) wins++;
    else if (1 - g.board.remaining / total < earlyAt) early++;
  }
  return { rate: wins / runs, early: early / runs };
}

/** 通关率:同一关用不同的随机种子打 runs 局(种子从 seedBase 起) */
export function winRate(make: () => Game, kind: BotKind, runs: number, seedBase = 1000): number {
  let wins = 0;
  for (let i = 0; i < runs; i++) if (playOut(make(), kind, seedBase + i).won) wins++;
  return wins / runs;
}

/**
 * 求一套不用道具的通关顺序(深度优先 + 记忆化)。找不到返回 null。
 * 记忆化用“每列还剩几个 + 槽位里是谁”当局面的指纹;画板的细节差别忽略不计,
 * 所以它偶尔会漏掉解,但给出的解一定是真实打通过的。
 */
export function solve(start: Game, maxNodes = 4000): number[] | null {
  const seen = new Set<string>();
  let nodes = 0;
  const path: number[] = [];

  const dfs = (g: Game): boolean => {
    if (g.status === 'won') return true;
    if (g.status !== 'playing' || nodes >= maxNodes) return false;
    const key = g.tray.map((c) => c.length).join(',') + '|' + g.slots.map((c) => `${c.id}:${c.n}`).join(',');
    if (seen.has(key)) return false;
    seen.add(key);
    const legal = g.legalPicks();
    // 先试马上能搬的,解通常就在这条路上
    legal.sort((a, b) => Number(bitesNow(g, b)) - Number(bitesNow(g, a)));
    for (const col of legal) {
      nodes++;
      const g2 = g.clone();
      g2.pick(col);
      g2.runUntilQuiet();
      path.push(col);
      if (dfs(g2)) return true;
      path.pop();
    }
    return false;
  };

  const g0 = start.clone();
  g0.runUntilQuiet();
  return dfs(g0) ? path : null;
}
