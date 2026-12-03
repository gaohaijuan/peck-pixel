// 出题器的纯逻辑部分：给一幅像素画，按目标过关率（随手玩机器人）排出托盘。从 0.2.x 的 src/gen/generator.ts 搬来（legacy/），
// 难度目标从“难度值公式”改成底座的目标过关率 pass（docs/level-art.md 第 3 节），挑法照旧：
//   1. 造一套必胜顺序：每次挑一种露在外面的颜色，数它单靠自己能连着搬多少块，切一个不超过这个数的盒子跑完。
//      照这个顺序一个个放就能过，而且全程只占一个窝；盒子在顺序里排第几 = 它“什么时候用得上”。
//   2. 发牌：按“用得上的先后”一排一排发到各列；埋深 bury（0–1）把顺序往反方向拧（0 = 顺着拿就过，1 = 最晚用得上的堆在前排）。
//   3. 加问号盒、连体盒（每加一对连体盒都验证还能过）。
//   4. 埋深从 0 到 1 各发几副，量随手玩过关率，留最接近目标的；再随机微调（挪一个盒子 / 同列换位置 / 并两个同色盒子），
//      更近就留下。每一步都必须仍然能过。乱点、呆板点法（死盯一列、一排一排扫）也要压在上限以下。
// 命令行在 client/tools/level/antsort/gen.ts（写题面、索引、实测表）。同一幅画 + 同一组参数 + 同一个种子 = 同一副托盘。
import type { Board } from './board';
import { roteWins, solve, winRate, winStats } from './bots';
import { rc } from './config';
import { Game } from './game';
import { compileLevel } from './level';
import { Rng } from './rng';
import type { AntLevel, CrateDef } from './types';

/** 出题参数（config/game/antsort/gen.json 的 defaults + 每关覆盖） */
export interface GenParams {
  /** 目标过关率（随手玩） */
  pass: number;
  /** 每盒几只 [最少, 最多]：越小盒子越碎、越难 */
  crate: [number, number];
  /** 问号盒几个、连体盒几对 */
  mystery: number;
  chains: number;
  /** 出题时随手玩、乱点各打几局 */
  runs: { casual: number; random: number };
  /** 乱点过关率的上限 = max(randomFloor, pass × randomRatio)（教学关 pass ≥ tutorialPass 不管） */
  randomRatio: number;
  randomFloor: number;
  tutorialPass: number;
  /** 难关的输法：输掉的局里，搬完 earlyAt 之前就堵死的不超过 earlyMax（kind 不是 normal 才管） */
  earlyAt: number;
  earlyMax: number;
  /** 出题时离目标多近就停（比验收的 ±8 个点严） */
  close: number;
  /** 这一关的种子（换种子 = 换一副托盘） */
  seed: number;
}

export interface Measured {
  casual: number;
  early: number;
  random: number;
  rote: number;
}

export interface GenResult {
  tray: CrateDef[][];
  measured: Measured;
}

/** 颜色 c 现在单靠自己能连着搬多少块（最多数到 cap） */
function reach(board: Board, c: number, cap: number): number {
  const b = board.clone();
  let n = 0;
  while (n < cap) {
    const t = b.pickTarget(c);
    if (t < 0) break;
    b.claim(t);
    b.bite(t);
    n++;
  }
  return n;
}

function winningOrder(def: AntLevel, crate: [number, number], rng: Rng): CrateDef[] {
  const g = new Game(compileLevel({ ...def, tray: [] }));
  g.emit = false;
  const [lo, hi] = crate;
  const order: CrateDef[] = [];
  let id = 1e6;
  while (g.board.remaining > 0) {
    const cands: { c: number; r: number }[] = [];
    for (let c = 1; c < g.level.colors.length; c++) if (g.board.avail[c] > 0) cands.push({ c, r: reach(g.board, c, hi) });
    if (!cands.length) throw new Error(`第 ${def.id} 关：画上还有 ${g.board.remaining} 格，但哪种颜色都够不着（画里有封死的洞？）`);
    // 能搬得多的颜色更容易被选中，但不是必然：同一幅画换种子能出不同的托盘
    const total = cands.reduce((s, x) => s + x.r, 0);
    let roll = rng.next() * total;
    let pick = cands[0];
    for (const x of cands) {
      roll -= x.r;
      if (roll <= 0) {
        pick = x;
        break;
      }
    }
    let n = Math.min(pick.r, rng.range(lo, hi));
    if (pick.r < hi && pick.r - n < lo) n = pick.r; // 别留比最小值还小的零头
    g.status = 'playing'; // 没有托盘，每个盒子派完都会被判堵住，手动拨回
    g.slots.push({ id: id++, c: pick.c, n, total: n, hidden: false, chain: 0, cd: 0 });
    g.runUntilQuiet();
    if (g.slots.length) throw new Error(`出题内部错误：颜色 ${g.level.keys[pick.c]} 的盒子没派完`);
    order.push({ c: g.level.keys[pick.c], n });
  }
  return order;
}

function measure(def: AntLevel, tray: CrateDef[][], p: GenParams): Measured | null {
  const lv = compileLevel({ ...def, tray });
  const make = (): Game => new Game(lv);
  const { rate: casual, early } = winStats(make, 'cautious', p.runs.casual, 1000, p.earlyAt);
  if (casual === 0 && !solve(make(), 1500)) return null;
  return { casual, early, random: winRate(make, 'random', p.runs.random, 1000), rote: roteWins(make) };
}

function solvable(def: AntLevel, tray: CrateDef[][]): boolean {
  const lv = compileLevel({ ...def, tray });
  return winRate(() => new Game(lv), 'cautious', 6, 1000) > 0 || !!solve(new Game(lv), 1500);
}

/** 托盘还整齐吗：各列长度差不超过 2，连体盒在相邻两列同一排，问号盒不在开局最前排 */
function tidy(tray: CrateDef[][]): boolean {
  const lens = tray.map((c) => c.length);
  if (Math.max(...lens) - Math.min(...lens) > 2) return false;
  const seen = new Map<number, [number, number]>();
  for (let ci = 0; ci < tray.length; ci++) {
    for (let r = 0; r < tray[ci].length; r++) {
      const cr = tray[ci][r];
      if (cr.hidden && r === 0) return false;
      if (!cr.chain) continue;
      const other = seen.get(cr.chain);
      if (!other) seen.set(cr.chain, [ci, r]);
      else if (ci - other[0] !== 1 || r !== other[1]) return false;
    }
  }
  return true;
}

const copyTray = (tray: CrateDef[][]): CrateDef[][] => tray.map((col) => col.map((cr) => ({ ...cr })));

function deal(order: CrateDef[], bury: number, rng: Rng): CrateDef[][] {
  const n = order.length;
  const cols = rc().trayCols;
  const keyed = order.map((cr, k) => ({ cr: { ...cr }, key: k * (1 - bury) + (n - 1 - k) * bury + (bury === 0 ? 0 : (rng.next() - 0.5) * n * 0.2) }));
  keyed.sort((a, b) => a.key - b.key);
  const tray: CrateDef[][] = Array.from({ length: cols }, () => []);
  for (let i = 0; i < n; i += cols) {
    const idx = Array.from({ length: cols }, (_, j) => j);
    rng.shuffle(idx);
    keyed.slice(i, i + cols).forEach((x, j) => tray[idx[j]].push(x.cr));
  }
  return tray;
}

function decorate(def: AntLevel, tray: CrateDef[][], p: { mystery: number; chains: number }, rng: Rng): void {
  const cols = tray.length;
  for (let done = 0, tries = 0; done < p.mystery && tries < 60; tries++) {
    const col = tray[rng.int(cols)];
    if (col.length < 2) continue;
    const cr = col[rng.range(1, col.length - 1)];
    if (cr.hidden) continue;
    cr.hidden = true;
    done++;
  }
  for (let done = 0, tries = 0; done < p.chains && tries < 80; tries++) {
    const ci = rng.int(cols - 1);
    const depth = Math.min(tray[ci].length, tray[ci + 1].length);
    if (depth < 2) continue;
    const r = rng.range(1, depth - 1);
    const a = tray[ci][r];
    const b = tray[ci + 1][r];
    if (a.chain || b.chain || a.hidden || b.hidden || a.c === b.c) continue;
    a.chain = b.chain = done + 1;
    if (!solvable(def, tray)) {
      delete a.chain;
      delete b.chain;
    } else done++;
  }
}

function mutate(tray: CrateDef[][], maxCrate: number, rng: Rng): { tray: CrateDef[][]; merged: boolean } | null {
  const t = copyTray(tray);
  const cols = t.length;
  const a = rng.int(cols);
  if (!t[a].length) return null;
  const r = rng.int(t[a].length);
  const roll = rng.next();
  const merged = roll < 0.15;
  if (!merged && roll < 0.55) {
    const r2 = rng.int(t[a].length);
    if (r2 === r) return null;
    const tmp = t[a][r];
    t[a][r] = t[a][r2];
    t[a][r2] = tmp;
    return tidy(t) ? { tray: t, merged } : null;
  }
  if (merged) {
    const cr = t[a][r];
    const b = rng.int(cols);
    const r2 = t[b].findIndex((o) => o !== cr && o.c === cr.c && !o.chain && !o.hidden);
    if (r2 < 0 || cr.chain || cr.hidden || cr.n + t[b][r2].n > maxCrate * 1.5) return null;
    cr.n += t[b][r2].n;
    t[b].splice(r2, 1);
  } else {
    const [cr] = t[a].splice(r, 1);
    const b = rng.int(cols);
    t[b].splice(rng.int(t[b].length + 1), 0, cr);
  }
  return tidy(t) ? { tray: t, merged } : null;
}

/** 乱点过关率的上限 */
export function randomCap(p: GenParams): number {
  return p.pass >= p.tutorialPass ? 1 : Math.max(p.randomFloor, p.pass * p.randomRatio);
}

/** 呆板点法最多能过几种（教学关不管） */
export function roteCap(p: GenParams): number {
  return p.pass >= p.tutorialPass ? 99 : 0;
}

/** 给一关排托盘。hard = 难关（管输法）。同样的画 + 参数 = 同一副托盘 */
export function generateTray(def: AntLevel, p: GenParams, hard: boolean): GenResult {
  const rng = new Rng(p.seed);
  const order = winningOrder(def, p.crate, rng);
  const rCap = randomCap(p);
  const oCap = roteCap(p);
  const earlyCap = hard ? p.earlyMax - 0.1 : 1;
  const tutorial = p.pass >= p.tutorialPass;
  const off = (m: Measured): number =>
    (tutorial ? Math.max(0, p.pass - m.casual) : Math.abs(m.casual - p.pass)) + Math.max(0, m.random - rCap) + Math.max(0, m.rote - oCap) * 0.2 + Math.max(0, m.early - earlyCap) * 0.5;
  const closeEnough = (m: Measured): boolean =>
    (tutorial ? m.casual >= p.pass : Math.abs(m.casual - p.pass) <= p.close) && m.random <= rCap * 0.8 + (tutorial ? 1 : 0) && m.rote <= oCap && m.early <= earlyCap;

  let tray: CrateDef[][] | null = null;
  let rate: Measured | null = null;
  scan: for (let step = 0; step <= 10; step++) {
    for (let rep = 0; rep < (step === 0 ? 1 : 2); rep++) {
      const t = deal(order, step / 10, rng);
      decorate(def, t, p, rng);
      const r = measure(def, t, p);
      if (!r) continue;
      if (!tray || !rate || off(r) < off(rate)) {
        tray = t;
        rate = r;
      }
      if (closeEnough(rate)) break scan;
    }
  }
  if (!tray || !rate) throw new Error(`第 ${def.id} 关：排不出能过的托盘`);
  for (let i = 0, idle = 0; i < 1200 && idle < 250 && !closeEnough(rate); i++, idle++) {
    const next = mutate(tray, p.crate[1], rng);
    if (!next) continue;
    const r2 = measure(def, next.tray, p);
    if (!r2) continue;
    const gain = off(rate) - off(r2);
    if (gain > 0 || (gain === 0 && !next.merged)) {
      tray = next.tray;
      rate = r2;
      if (gain > 0) idle = 0;
    }
  }
  return { tray, measured: rate };
}
