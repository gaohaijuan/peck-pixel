// 出题:给一幅像素画,排出托盘。
//
// 做法(和 docs/LEVEL_FORMAT.md 的“托盘是怎么生成的”一节对应):
//   1. 先造一套必胜顺序:在真实的 Game 里,每次挑一种现在露在外面的颜色,
//      数一数它单靠自己能连着搬多少块,切一个不超过这个数的盒子放进去跑完。
//      这样得到的顺序,照着一个一个放就能通关,而且全程只占一个槽位。
//      盒子在这套顺序里排第几,就是它“什么时候用得上”。
//   2. 排托盘:把盒子按“用得上的先后”排序后一排一排发到 4 列里。
//      用一个 0–1 的“埋深”参数把顺序往反方向拧:0 = 用得上的都在前排(顺着拿就过),
//      1 = 最晚才用得上的全堆在前排(基本无解)。
//   3. 加问号盒、连体盒(每加一对连体盒都验证还能通关)。
//   4. 从埋深 0 到 1 各排几个托盘,量一量离这一关的目标难度有多远,留下最近的那个;
//      再随机微调(挪一个盒子 / 同列换位置 / 合并两个同色盒子),更近就保留。每一步都必须仍然有解。
//
// 目标难度、盒子大小、机关数量都来自公式(formula.ts),由关卡号决定,不用手调。
// “离目标多远”不只看谨慎型机器人:乱点、呆板点法(死盯一列、一排一排扫)也要压在上限以下。
// 第 2 步按先后一排一排发牌,每一列从前往后、每一排从左到右天然就是通关顺序,
// 呆板点法很容易过(0.1.1 的教训),这一条主要靠微调里的“同列换位置”去打乱。

import type { Board } from '../core/board.ts';
import { roteWins, solve, winRate, winStats } from '../core/bots.ts';
import { TRAY_COLS } from '../core/config.ts';
import { Game } from '../core/game.ts';
import { compileLevel } from '../core/level.ts';
import { Rng } from '../core/rng.ts';
import type { CrateDef, LevelDef } from '../core/types.ts';
import { crateRange, F, isHardLevel, levelDifficulty, measuredDifficulty, mechanicCounts, mechanicsOf, mindlessCaps } from './formula.ts';
import { MEASURE_RUNS, SEED_TUNE } from './standard.ts';

/** 颜色 c 现在单靠自己能连着搬多少块(最多数到 cap) */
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

function winningOrder(def: LevelDef, crate: [number, number], rng: Rng): CrateDef[] {
  const lv = compileLevel(def);
  const g = new Game(compileLevel({ ...def, tray: [] }));
  g.emit = false;
  const [lo, hi] = crate;
  const order: CrateDef[] = [];
  let id = 1e6;
  while (g.board.remaining > 0) {
    const cands: { c: number; r: number }[] = [];
    for (let c = 1; c < lv.colors.length; c++) {
      if (g.board.avail[c] > 0) cands.push({ c, r: reach(g.board, c, hi) });
    }
    // 能搬得多的颜色更容易被选中,但不是必然:留一点随机,同一幅画换种子能出不同的托盘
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
    // 别留下一个比最小值还小的零头
    if (pick.r < hi && pick.r - n < lo) n = pick.r;
    // 这局没有托盘,每个盒子派完都会被判成“堵住”,所以每次手动拨回进行中
    g.status = 'playing';
    g.slots.push({ id: id++, c: pick.c, n, total: n, hidden: false, chain: 0, cd: 0 });
    g.runUntilQuiet();
    if (g.slots.length) throw new Error(`出题内部错误:颜色 ${lv.keys[pick.c]} 的盒子没派完`);
    order.push({ c: lv.keys[pick.c], n });
  }
  return order;
}

type Measured = { cautious: number; early: number; random: number; rote: number };

/** 谨慎型的通关率 + 两类无脑点法的成绩;谨慎型一局都没赢时再用 solve() 确认有没有解(没有解返回 null) */
function measure(def: LevelDef, tray: CrateDef[][]): Measured | null {
  const lv = compileLevel({ ...def, tray });
  const make = () => new Game(lv);
  const { rate: cautious, early } = winStats(make, 'cautious', MEASURE_RUNS.cautiousTune, SEED_TUNE, F.earlyAt);
  if (cautious === 0 && !solve(make(), 1500)) return null;
  return { cautious, early, random: winRate(make, 'random', MEASURE_RUNS.randomTune, SEED_TUNE), rote: roteWins(make) };
}

/** 能不能通关(加连体盒时用,不用量难度) */
function solvable(def: LevelDef, tray: CrateDef[][]): boolean {
  const lv = compileLevel({ ...def, tray });
  return winRate(() => new Game(lv), 'cautious', 6, SEED_TUNE) > 0 || !!solve(new Game(lv), 1500);
}

/** 托盘还整齐吗:各列长度相差不超过 2,连体盒在相邻两列的同一排,问号盒不在开局最前排 */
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

/** 第 2 步:按埋深 bury(0–1)把必胜顺序发成托盘 */
function deal(order: CrateDef[], bury: number, rng: Rng): CrateDef[][] {
  const n = order.length;
  const keyed = order.map((cr, k) => ({
    cr: { ...cr },
    key: k * (1 - bury) + (n - 1 - k) * bury + (bury === 0 ? 0 : (rng.next() - 0.5) * n * 0.2),
  }));
  keyed.sort((a, b) => a.key - b.key);
  const tray: CrateDef[][] = Array.from({ length: TRAY_COLS }, () => []);
  for (let i = 0; i < n; i += TRAY_COLS) {
    const cols = rng.shuffle([0, 1, 2, 3]);
    keyed.slice(i, i + TRAY_COLS).forEach((x, j) => tray[cols[j]].push(x.cr));
  }
  return tray;
}

/** 第 3 步:加问号盒和连体盒 */
function decorate(def: LevelDef, tray: CrateDef[][], p: { mystery: number; chains: number }, rng: Rng): void {
  // 问号盒:不放在开局的最前排(放了也会马上翻开,没有意义)
  for (let done = 0, tries = 0; done < p.mystery && tries < 60; tries++) {
    const col = tray[rng.int(TRAY_COLS)];
    if (col.length < 2) continue;
    const cr = col[rng.range(1, col.length - 1)];
    if (cr.hidden) continue;
    cr.hidden = true;
    done++;
  }
  // 连体盒:相邻两列、同一排、不同颜色
  for (let done = 0, tries = 0; done < p.chains && tries < 80; tries++) {
    const ci = rng.int(TRAY_COLS - 1);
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

/** 随机改一下托盘:挪一个盒子、同一列里两个盒子换位置,或者把两个同色的盒子并成一个。改不成返回 null。 */
function mutate(tray: CrateDef[][], maxCrate: number, rng: Rng): { tray: CrateDef[][]; merged: boolean } | null {
  const t = copyTray(tray);
  const a = rng.int(TRAY_COLS);
  if (!t[a].length) return null;
  const r = rng.int(t[a].length);
  const roll = rng.next();
  const merged = roll < 0.15;
  if (!merged && roll < 0.55) {
    // 同一列里换位置:直接打乱“这一列从前往后就是通关顺序”,死盯一列就过不去了
    const r2 = rng.int(t[a].length);
    if (r2 === r) return null;
    [t[a][r], t[a][r2]] = [t[a][r2], t[a][r]];
    return tidy(t) ? { tray: t, merged } : null;
  }
  if (merged) {
    // 合并:大盒子会在窝里待很久,等里面那几层露出来
    const cr = t[a][r];
    const b = rng.int(TRAY_COLS);
    const r2 = t[b].findIndex((o) => o !== cr && o.c === cr.c && !o.chain && !o.hidden);
    if (r2 < 0 || cr.chain || cr.hidden || cr.n + t[b][r2].n > maxCrate * 1.5) return null;
    cr.n += t[b][r2].n;
    t[b].splice(r2, 1);
  } else {
    const [cr] = t[a].splice(r, 1);
    const b = rng.int(TRAY_COLS);
    t[b].splice(rng.int(t[b].length + 1), 0, cr);
  }
  return tidy(t) ? { tray: t, merged } : null;
}

export type GenResult = { tray: CrateDef[][]; cautious: number; seed: number };

/**
 * 给一关排托盘。attempt:第几次尝试(0 起);同一关排出来的托盘验收不过时,出题工具会换下一次再排。
 * 同样的源文件 + 同样的 attempt 永远排出同一个托盘。
 */
export function generateTray(def: LevelDef, attempt = 0): GenResult {
  const d = def.difficulty ?? levelDifficulty(def.id);
  const mechanics = def.mechanics ?? mechanicsOf(def.id).mechanics;
  const seed = (def.gen?.seed ?? def.id) + attempt * 1000;
  const crate = def.gen?.crate ?? crateRange(d);
  const rng = new Rng(seed);
  const order = winningOrder(def, crate, rng);
  const auto = mechanicCounts(d, order.length, mechanics);
  const counts = { mystery: def.gen?.mystery ?? auto.mystery, chains: def.gen?.chains ?? auto.chains };

  const cap = mindlessCaps(d);
  // 难关还要管输法:开局就堵死的局不能太多(出题时按上限少 0.1 留余量)
  const earlyCap = isHardLevel(def.id) ? F.earlyMax - 0.1 : 1;
  // 离目标多远:难度值的差距(每 100 点算 1),加上无脑点法超出上限的部分(呆板点法每多过一种算 0.2),加上开局堵死超出的部分
  const off = (m: Measured): number =>
    (d < 10 ? 1 - m.cautious : Math.abs(measuredDifficulty(m.cautious) - d) / 100) +
    Math.max(0, m.random - cap.random) +
    Math.max(0, m.rote - cap.rote) * 0.2 +
    Math.max(0, m.early - earlyCap) * 0.5;
  // 出题时比验收(F.tol)严一点,给换种子以后的波动留余量
  const closeEnough = (m: Measured): boolean =>
    (d < 10 ? m.cautious >= 0.97 : Math.abs(measuredDifficulty(m.cautious) - d) <= 4) && m.random <= cap.random * 0.8 && m.rote <= cap.rote && m.early <= earlyCap;

  // 第 4 步前半:扫一遍埋深
  let tray: CrateDef[][] | null = null;
  let rate: Measured | null = null;
  scan: for (let step = 0; step <= 10; step++) {
    for (let rep = 0; rep < (step === 0 ? 1 : 2); rep++) {
      const t = deal(order, step / 10, rng);
      decorate(def, t, counts, rng);
      const r = measure(def, t);
      if (!r) continue;
      if (!tray || !rate || off(r) < off(rate)) {
        tray = t;
        rate = r;
      }
      if (closeEnough(rate)) break scan;
    }
  }
  if (!tray || !rate) throw new Error(`第 ${def.id} 关:排不出能通关的托盘`);

  // 第 4 步后半:微调。连着 250 次没有进展就停(留给下一次尝试)
  for (let i = 0, idle = 0; i < 1200 && idle < 250 && !closeEnough(rate); i++, idle++) {
    const next = mutate(tray, crate[1], rng);
    if (!next) continue;
    const r2 = measure(def, next.tray);
    if (!r2) continue;
    // 挪动:一样近也收下(让托盘继续游走);合并:必须更近才收,否则盒子会越并越少
    const gain = off(rate) - off(r2);
    if (gain > 0 || (gain === 0 && !next.merged)) {
      tray = next.tray;
      rate = r2;
      if (gain > 0) idle = 0;
    }
  }
  return { tray, cautious: rate.cautious, seed };
}
