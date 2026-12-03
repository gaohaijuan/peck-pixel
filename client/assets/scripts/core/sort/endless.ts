// 计时无尽（docs/01 4.17）：开局是一盘没有换绳的题（几根彩盆挂满混色的花 + 白绳），局中按种子一批批生成换绳：
// 每批 batch 根新彩盆，花正好是这几盆要的、混在一起挂满（同色、自己盆色都不超过 waveMix 的上限），
// 收一盆走 cap 朵、换上 cap 朵，场上的空格一直不变，能一直玩下去。时间到或走不动了结算。
// 难度往上走：颜色从 colors 种起每收 colorEvery 盆多一种（到 colorsMax）；每批的混色程度按盆数从 mixFrom 涨到 mixTo，每 reliefEvery 批松一口气。
import type { EconomyConfig, EndlessConfig } from '../config';
import { Rng } from '../rng/rng';
import { layout, repairWaves, type WaveMix } from './level';
import { PARK, type SortLevel, type RopeDef } from './types';
import type { SaveData } from '../meta/save';
import * as Daily from '../meta/daily';

/** 永远收不满的目标盆数（无尽没有终点） */
export const ENDLESS_TARGET = 1_000_000;

/** 这一局的颜色顺序（按种子打乱）：开局用前 colors 种，之后按 colorsAt 往后开 */
export function palette(c: EndlessConfig, seed: number): number[] {
  const max = Math.max(c.colors, c.colorsMax ?? c.colors);
  const pal = Array.from({ length: max }, (_, i) => i);
  new Rng((seed ^ 0x5bd1e995) >>> 0).shuffle(pal);
  return pal;
}

/** 收了 done 盆以后换上来的盆能用几种颜色 */
export function colorsAt(c: EndlessConfig, done: number): number {
  const max = Math.max(c.colors, c.colorsMax ?? c.colors);
  if (!c.colorEvery) return c.colors;
  return Math.min(max, c.colors + Math.floor(done / c.colorEvery));
}

/** 收了 done 盆时，新一批换绳的目标混色程度（0 = 每根同色挨在一起，1 = 能隔开就隔开） */
export function mixAt(c: EndlessConfig, done: number): number {
  const from = c.mixFrom ?? 0.5;
  const to = c.mixTo ?? from;
  const at = c.mixAt ?? 0;
  let m = at > 0 ? from + (to - from) * Math.min(1, done / at) : to;
  const batchNo = Math.floor(done / c.batch);
  if (c.reliefEvery && (batchNo + 1) % c.reliefEvery === 0) m *= c.relief ?? 1;
  return m;
}

/** 一批换绳的混色程度：每根相邻两朵不同色的对数 / 最多可能的对数 */
export function mixOf(batch: readonly RopeDef[]): number {
  let n = 0;
  let max = 0;
  for (const w of batch) {
    for (let i = 1; i < w.f.length; i++) if (w.f[i] !== w.f[i - 1]) n++;
    max += Math.max(0, w.f.length - 1);
  }
  return max > 0 ? n / max : 0;
}

/** 开局：没有换绳，彩盆都挂满混色的花，白绳空着（局内另给一根空白绳）；开局就能收盆的摆法重来。颜色按 palette 换 */
export function start(c: EndlessConfig, seed: number, mix: WaveMix): SortLevel {
  const pal = palette(c, seed);
  for (let t = 0; t < 200; t++) {
    const rng = new Rng((seed + t) * 2654435761);
    const P = c.ropes - 1;
    const lv = layout(
      { id: 0, ropes: c.ropes, cap: c.cap, colors: Math.max(c.colors, P), target: P, free: c.cap, hidden: 0, locks: 0, emptyPark: true, breaks: Math.floor(P * (c.cap - 1) * 0.8) },
      rng,
      1,
      mix,
    );
    if (!lv) continue;
    if (lv.ropes.some((r) => r.pot !== PARK && r.f.length === r.cap && r.f.every((x) => x === r.pot))) continue;
    const ropes = lv.ropes.map((r) => ({ ...r, pot: r.pot === PARK ? PARK : (pal[r.pot] ?? r.pot), f: r.f.map((x) => pal[x] ?? x) }));
    return { ...lv, ropes, colors: pal.length, id: 0, kind: 'normal', target: ENDLESS_TARGET, waves: [], ref: [] };
  }
  throw new Error('无尽开局摆不出来');
}

/** 一根绳的花按颜色挨在一起排（颜色块的先后随机） */
function grouped(f: number[], rng: Rng): number[] {
  const order = Array.from(new Set(f));
  rng.shuffle(order);
  return order.flatMap((c) => f.filter((x) => x === c));
}

/**
 * 往换绳表后面接一批（batch 根新彩盆）；花正好是这几盆要的，混着挂满。
 * 颜色从 pal 的前 colorsAt(收了几盆) 种里挑；试 candidates 种摆法（每根有的按色挨着、有的打乱），挑混色程度最接近 mixAt 的
 */
export function more(waves: (RopeDef | null)[], c: EndlessConfig, rng: Rng, mix: WaveMix, pal: readonly number[]): void {
  const done = waves.length;
  const K = colorsAt(c, done);
  const want = mixAt(c, done);
  const tries = Math.max(1, c.candidates ?? 1);
  let best: RopeDef[] | null = null;
  let bestD = Infinity;
  for (let t = 0; t < 50 && (best === null || t < tries); t++) {
    const pots = Array.from({ length: c.batch }, () => pal[rng.rangeI(0, K - 1)] ?? 0);
    const flowers: number[] = [];
    for (const p of pots) for (let k = 0; k < c.cap; k++) flowers.push(p);
    rng.shuffle(flowers);
    const batch: RopeDef[] = pots.map((pot, i) => ({ cap: c.cap, pot, f: flowers.slice(i * c.cap, (i + 1) * c.cap) }));
    if (!repairWaves(batch, mix)) continue;
    if (batch.some((w) => w.f.every((x) => x === w.pot))) continue;
    // 第 t 种摆法：大约 q 的绳打乱、其余按色挨着（q 从 0 到 1 铺开，候选的混色程度才拉得开）
    const q = tries > 1 ? (t % tries) / (tries - 1) : 1;
    for (const w of batch) w.f = rng.randf() < q ? (rng.shuffle(w.f), w.f) : grouped(w.f, rng);
    const d = Math.abs(mixOf(batch) - want);
    if (d < bestD) {
      best = batch;
      bestD = d;
    }
  }
  if (best) {
    waves.push(...best);
    return;
  }
  // 实在调不开：按颜色轮着挂（一根里各色最多 1–2 朵），一定合规
  const pots = Array.from({ length: c.batch }, (_, i) => pal[i % K] ?? i);
  const flowers: number[] = [];
  for (let k = 0; k < c.cap; k++) for (const p of pots) flowers.push(p);
  waves.push(...pots.map((pot, i) => ({ cap: c.cap, pot, f: flowers.slice(i * c.cap, (i + 1) * c.cap) })));
}

/** 一局结束：按收了几盆发金币、记最好成绩 */
/**
 * 这一局结算能不能看广告抽奖（docs/01 4.17）：至少收了 adMinPots 盆、今天看过的次数没到 adDaily。
 * 原来收 1 盆就能中途离开、看广告拿 400–600 金币，不限次数（复查 issue #1），比正常闯关挣得还快
 */
export function adOk(save: SaveData, eco: EconomyConfig, pots: number, day: number): boolean {
  const c = eco.endless;
  if (!c || pots < Math.max(1, c.adMinPots ?? 1)) return false;
  Daily.roll(save, day);
  return c.adDaily === undefined || (save.daily.endlessAd ?? 0) < c.adDaily;
}

/** 看完了无尽结算广告：今天的次数 +1 */
export function noteAd(save: SaveData, day: number): void {
  Daily.roll(save, day);
  save.daily.endlessAd = (save.daily.endlessAd ?? 0) + 1;
}

export function settle(save: SaveData, eco: EconomyConfig, pots: number): { coins: number; best: number; newBest: boolean } {
  const c = eco.endless;
  const coins = c ? pots * c.coinsPerPot : 0;
  save.coins += coins;
  const newBest = pots > save.endlessBest;
  save.endlessBest = Math.max(save.endlessBest, pots);
  return { coins, best: save.endlessBest, newBest };
}
