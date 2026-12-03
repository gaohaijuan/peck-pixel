// 出题（docs/01 第 2 节）：按 config/levels.json 的参数离线生成题面，求解器找到参考解才收下。
// 工具 tools/level/gen.ts 调它写出 config/levels/level_XXXX.json，游戏只读文件，不在玩家手机上出题。
// 做法（主线排布见 layout）：定好每一盆的颜色 → 花按盆的先后分到开局的绳和各次换绳 → 加问号花、藤蔓锁 → 求解。
import type { LevelsConfig, LevelParams } from './config';
import { Rng } from '../rng/rng';
import { clampi, lerpf, roundi } from '../util';
import { GameState, hasMove, legalMoves } from './rules';
import { beamSolve, solve } from './solver';
import { ANY_LOCK, SortLevel, LevelKind, Move, PARK, RopeDef } from './types';

/** 第 id 关是哪一种 */
export function kindOf(cfg: LevelsConfig, id: number): LevelKind {
  if (cfg.bossEvery > 0 && id % cfg.bossEvery === 0) return 'boss';
  if (cfg.hardEvery > 0 && id % cfg.hardEvery === 0) return 'hard';
  return 'normal';
}

/** 玩家在第 tier 档打第 id 关时用哪一档的题：1 = 默认题（docs/01 2.4） */
export function variantFor(cfg: LevelsConfig, id: number, tier: number): number {
  const t = cfg.tiers?.[String(id)];
  if (!t) return 1;
  for (let k = tier; k >= 2; k--) {
    const v = t[String(k)];
    if (v === undefined) continue;
    return v === 1 ? 1 : k;
  }
  return 1;
}

/** 阳光盆改编题（docs/01 2.5）在 levelFileName 里的「档」：level_0020_sun */
export const SUN_VARIANT = 0;

/** 题面文件名（config/levels/ 下，不带扩展名）：默认题 level_0012，第 3 档 level_0012_t3，阳光盆改编 level_0012_sun */
export function levelFileName(id: number, variant = 1): string {
  return `level_${String(id).padStart(4, '0')}${variant === SUN_VARIANT ? '_sun' : variant > 1 ? `_t${variant}` : ''}`;
}

/** 有阳光盆改编题的关位（levels.json 的 sunAdapt：from 起每 every 关，到 to（不给就到 total）） */
export function sunLevels(cfg: LevelsConfig): number[] {
  const c = cfg.sunAdapt;
  if (!c || c.every <= 0) return [];
  const out: number[] = [];
  for (let id = c.from; id <= Math.min(cfg.total, c.to ?? cfg.total); id += c.every) out.push(id);
  return out;
}

/** 这一关打不打阳光盆改编题：开关开着、在关位上（进包的改编题都校验过，开关关着时主线照旧） */
export function useSun(cfg: LevelsConfig, id: number): boolean {
  return cfg.sunAdapt?.enabled === true && sunLevels(cfg).includes(id);
}

/**
 * 阳光盆改编（docs/01 2.5）：拿默认题（同一副开局、同一张换绳表），挑一个没锁的开局彩盆当阳光盆，
 * 冻住 frozenPots 个别的开局彩盆、ice 朵别的绳上的花（阳光盆那种颜色、问号花不冻），求解器解得开才收下。
 * 试 tries 次都不行返回 null
 */
export function adaptSun(cfg: LevelsConfig, base: SortLevel, ice: number, frozenPots: number, tries = 60): GenResult | null {
  for (let t = 0; t < tries; t++) {
    const rng = new Rng((base.id * 7919 + t + 13) * 2654435761);
    const ropes: RopeDef[] = base.ropes.map((r) => ({ ...r, f: r.f.slice(), ...(r.hid ? { hid: r.hid.slice() } : {}), ...(r.ice ? { ice: r.ice.slice() } : {}) }));
    const potIdx = ropes.map((_, i) => i).filter((i) => ropes[i].pot !== PARK);
    const free = potIdx.filter((i) => ropes[i].lock === undefined);
    if (free.length === 0) return null;
    const sunRope = rng.pick(free);
    const sun = ropes[sunRope].pot;
    const others = free.filter((i) => i !== sunRope && ropes[i].pot !== sun);
    rng.shuffle(others);
    if (others.length < frozenPots) return null;
    for (const i of others.slice(0, frozenPots)) ropes[i].frozen = true;
    const cells: [number, number][] = [];
    ropes.forEach((r, i) => {
      if (i === sunRope) return;
      r.f.forEach((c, j) => {
        if (!r.hid?.includes(j) && c !== sun) cells.push([i, j]);
      });
    });
    rng.shuffle(cells);
    if (cells.length < ice) return null;
    for (const [i, j] of cells.slice(0, ice)) (ropes[i].ice ??= []).push(j);
    for (const r of ropes) r.ice?.sort((a, b) => a - b);
    const full: SortLevel = { ...base, ropes, sun, ref: [] };
    const s = GameState.fromLevel(full);
    if (s.done > 0 || !hasMove(s)) continue;
    let r = solve(s, cfg.solveBudget);
    if (!r.path) {
      const bm = beamSolve(s, cfg.beam);
      r = { ...bm, nodes: r.nodes + bm.nodes };
    }
    if (!r.path) continue;
    full.ref = r.path.map((m) => [m[0], m[1], m[2]] as Move);
    return { level: full, tries: t + 1, nodes: r.nodes };
  }
  return null;
}

/** 第 id 关的参数：前面的关逐关写死（fixed），后面按段插值，再按关卡类型、难关后放松调整；tier > 1 取那一档的题（tiers） */
export function paramsFor(cfg: LevelsConfig, id: number, tier = 1): LevelParams {
  const v = tier > 1 ? cfg.tiers?.[String(id)]?.[String(tier)] : undefined;
  if (v !== undefined && v !== 1) return { id, ...v };
  const fixed = cfg.fixed.find((p) => p.id === id);
  if (fixed) return { ...fixed };
  const segs = cfg.segments;
  let i = 0;
  while (i + 1 < segs.length && id >= segs[i + 1].from) i++;
  const s = segs[i];
  const to = i + 1 < segs.length ? segs[i + 1].from - 1 : cfg.total;
  const t = to > s.from ? clampi((id - s.from) / (to - s.from), 0, 1) : 0;
  const L = (r: [number, number]): number => roundi(lerpf(r[0], r[1], t));
  const p: LevelParams = {
    id,
    ropes: L(s.ropes),
    cap: L(s.cap),
    colors: L(s.colors),
    target: L(s.target),
    free: L(s.free),
    hidden: L(s.hidden),
    locks: L(s.locks),
    emptyPark: s.emptyPark,
  };
  const kind = kindOf(cfg, id);
  const mod = kind === 'boss' ? cfg.boss : kind === 'hard' ? cfg.hard : null;
  if (mod) {
    p.free += mod.free;
    p.colors += mod.colors;
    p.target += mod.target;
    p.emptyPark = false;
  } else if (id > 1 && kindOf(cfg, id - 1) !== 'normal') {
    p.free += cfg.release.free;
  }
  return p;
}

/**
 * 按参数摆一次题（不保证有解）；摆不出来返回 null。主线题面结构见 docs/01 第 2.1 节：
 * - 开局 1 根白绳 + (ropes − 1) 根彩盆绳，彩盆颜色各不相同；
 * - 换绳依次是 (target − 彩盆数) 个新彩盆，再 1 根白绳，之后全部退场（没有新彩盆的关不换绳，收完就退场）；
 * - 全关正好 target × cap 朵花，每盆 cap 朵同色；开局空 free 格，换绳装不满的格数 = 换绳总容量 − 剩下的花；
 * - 花按盆的先后放：第 i 盆的花排在第 i 次换绳附近，最多错开 spread 盆。开局只挂场上几盆的颜色，后来的颜色跟着换绳进场；
 * - 问号花：开局 hidden 朵、换绳里 waveHidden 朵（每次换绳最多 2 朵），都不在绳尾；藤蔓锁：优先锁花多的绳，收 1 盆开局另一根绳的颜色；
 *   countLocks 是「累计收够 N 盆」的锁
 */
export function layout(p: LevelParams, rng: Rng, spread: number, mix: WaveMix): Omit<SortLevel, 'ref' | 'kind'> | null {
  const cap = p.cap;
  const P = p.ropes - 1;
  const T = Math.max(p.target, P);
  const K = Math.max(p.colors, P, 1);
  // 每一盆的颜色：开局的 P 盆各不相同；全部颜色至少出现一次
  const colors = Array.from({ length: K }, (_, c) => c);
  rng.shuffle(colors);
  const pots: number[] = colors.slice(0, P);
  const rest = colors.slice(P);
  while (pots.length < T) {
    if (rest.length > 0) pots.push(rest.shift() as number);
    else pots.push(rng.rangeI(0, K - 1));
  }
  const tail = pots.slice(P);
  rng.shuffle(tail);
  pots.splice(P, tail.length, ...tail);
  // 换绳：T − P 个新彩盆，再 1 根白绳
  const potWaves = T - P;
  const waveKinds: ('pot' | 'park')[] = Array.from({ length: potWaves }, () => 'pot' as const);
  if (potWaves > 0) for (let k = 0; k < (p.parkWaves ?? 1); k++) waveKinds.push('park');
  // 每盆的容量（同关不同容量，docs/01 1.2）：给了 capVary 每个彩盆在 [cap − capVary, cap] 里挑；白绳都是 cap。
  // 没给 capVary 时不多抽随机数，老参数出的题一字不变
  const potCap = pots.map(() => (p.capVary ? cap - rng.rangeI(0, p.capVary) : cap));
  const ropeCap = (i: number) => (i < P ? potCap[i] : cap);
  let pw = P;
  const waveCap = waveKinds.map((kind) => (kind === 'pot' ? potCap[pw++] : cap));
  // 花：按盆的先后排（同一档里随机）
  const tagged: [number, number][] = [];
  pots.forEach((c, i) => {
    // 开局的几盆同一档（0），第 j 次换绳的盆在第 j + 1 档；spread > 1 时相邻几档的花会混一些
    for (let k = 0; k < potCap[i]; k++) tagged.push([(i < P ? 0 : i - P + 1) + rng.randf() * spread, c]);
  });
  tagged.sort((a, b) => a[0] - b[0]);
  const flowers = tagged.map((t) => t[1]);
  const total = flowers.length;
  const openCap = potCap.slice(0, P).reduce((a, b) => a + b, 0) + cap;
  const open = openCap - p.free;
  const waveFlowers = total - open;
  const waveRoom = waveCap.reduce((a, b) => a + b, 0);
  if (open < 1 || waveFlowers < 0 || waveFlowers > waveRoom) return null;
  // 开局：先挂满，空的彩绳、空白绳整根空，剩下的空位随机挖（非空的绳至少留 1 朵）
  const fill = Array.from({ length: P + 1 }, (_, i) => ropeCap(i));
  let holes = p.free;
  const potIdx = Array.from({ length: P }, (_, i) => i);
  rng.shuffle(potIdx);
  for (const i of potIdx.slice(0, p.emptyPots ?? 0)) {
    fill[i] = 0;
    holes -= ropeCap(i);
  }
  if (p.emptyPark && holes >= cap) {
    fill[P] = 0;
    holes -= cap;
  }
  if (holes < 0) return null;
  // 先定哪几根绳保持挂满（fullRopes），空位只从其余的绳上挖
  const keep = new Set<number>();
  if (p.fullRopes !== undefined) {
    const full = fill.map((_, i) => i).filter((i) => fill[i] === ropeCap(i));
    rng.shuffle(full);
    full.slice(0, p.fullRopes).forEach((i) => keep.add(i));
  }
  let guard = 0;
  while (holes > 0 && guard++ < 10000) {
    const i = rng.rangeI(0, P);
    if (fill[i] <= 1 || keep.has(i)) continue;
    fill[i]--;
    holes--;
  }
  if (holes > 0) return null;
  const openF = flowers.slice(0, open);
  rng.shuffle(openF);
  let k = 0;
  const ropes: RopeDef[] = fill.map((n, i) => {
    const f = openF.slice(k, k + n);
    k += n;
    return { cap: ropeCap(i), pot: i < P ? pots[i] : PARK, f };
  });
  // 换绳带的花：每次先带满，装不下的空格随机摊到各次换绳（每次至少 1 朵）
  const counts = waveCap.slice();
  let short = waveRoom - waveFlowers;
  guard = 0;
  while (short > 0 && guard++ < 10000) {
    const i = rng.rangeI(0, counts.length - 1);
    if (counts[i] <= 1) continue;
    counts[i]--;
    short--;
  }
  if (short > 0) return null;
  // 换绳带的花：在相邻几次换绳之间打散（mix.window），不然一次换绳带的是一整串同色花，
  // 彩盆带满同盆色的花时会立即收走。
  const wf = flowers
    .slice(open)
    .map((c, k) => [k / cap + rng.randf() * mix.window, c] as [number, number])
    .sort((a, b) => a[0] - b[0])
    .map((t) => t[1]);
  let wk = 0;
  let pi = P;
  const waves: RopeDef[] = waveKinds.map((kind, i) => {
    const f = wf.slice(wk, wk + counts[i]);
    wk += counts[i];
    return { cap: waveCap[i], pot: kind === 'pot' ? pots[pi++] : PARK, f };
  });
  if (!repairWaves(waves, mix)) return null;
  for (const w of waves) rng.shuffle(w.f);
  // 问号花：开局任意一根绳上不在绳尾的花
  const spots: [number, number][] = [];
  ropes.forEach((r, i) => {
    for (let j = 0; j < r.f.length - 1; j++) spots.push([i, j]);
  });
  rng.shuffle(spots);
  if (spots.length < p.hidden) return null;
  for (const [i, j] of spots.slice(0, p.hidden)) (ropes[i].hid ??= []).push(j);
  // 换绳里的问号花：不在绳尾，每次最多 2 朵
  const wspots: [number, number][] = [];
  waves.forEach((r, i) => {
    if (r) for (let j = 0; j < r.f.length - 1; j++) wspots.push([i, j]);
  });
  rng.shuffle(wspots);
  const per = waves.map(() => 0);
  let wh = p.waveHidden ?? 0;
  for (const [i, j] of wspots) {
    if (wh <= 0) break;
    if (per[i] >= 2) continue;
    per[i]++;
    wh--;
    ((waves[i] as RopeDef).hid ??= []).push(j);
  }
  if (wh > 0) return null;
  for (const r of [...ropes, ...waves]) r?.hid?.sort((a, b) => a - b);
  // 藤蔓锁：锁在开局的彩色绳上，要收的颜色是开局另一根绳的盆色
  const lockable = potIdx.slice();
  rng.shuffle(lockable);
  const needs = p.countLocks ?? [];
  {
    // 优先锁花少的绳，给需要先收的花留出周转空间：
    // 1. 先定哪几根绳上锁：花少、但不空的绳优先；
    // 2. 指定颜色的锁只锁「没被锁住的绳」的盆色（两把锁不互相卡住）；
    // 3. 被锁的绳里尽量换成它自己盆色的花（解锁前这一盆本来就收不了），把别的颜色换到外面去
    //    给了 lockSizes 时，每根锁挑开局花数最接近的绳（锁空绳、满绳、半满的绳都有）
    const few = (n: number) => (n === 0 ? 99 : n);
    const want = p.locks + needs.length;
    let chosen: number[];
    if (p.lockSizes === undefined) {
      lockable.sort((a, b) => few(ropes[a].f.length) - few(ropes[b].f.length));
      chosen = lockable.slice(0, want);
    } else {
      chosen = [];
      for (let k = 0; k < want; k++) {
        const size = p.lockSizes[k] ?? 0;
        const left = lockable.filter((i) => !chosen.includes(i));
        if (left.length === 0) break;
        left.sort((a, b) => Math.abs(ropes[a].f.length - size) - Math.abs(ropes[b].f.length - size));
        chosen.push(left[0]);
      }
    }
    if (chosen.length < want) return null;
    const open = pots.slice(0, P).filter((_, i) => !chosen.includes(i));
    chosen.slice(0, p.locks).forEach((i) => {
      let others = open.filter((c) => c !== ropes[i].pot && !ropes.some((r) => r.lock === c));
      // 锁多、没上锁的盆色不够分时，两把锁可以要同一种颜色（仍然只要没上锁的绳的盆色，一定解得开）
      if (others.length === 0) others = open.filter((c) => c !== ropes[i].pot);
      if (others.length === 0) return;
      ropes[i].lock = rng.pick(others);
    });
    if (chosen.slice(0, p.locks).some((i) => ropes[i].lock === undefined)) return null;
    needs.forEach((need, k) => {
      const i = chosen[p.locks + k];
      ropes[i].lock = ANY_LOCK;
      ropes[i].need = need;
    });
    for (const i of chosen) {
      const r = ropes[i];
      for (let j = 0; j < r.f.length; j++) {
        if (r.f[j] === r.pot) continue;
        // 从没上锁的开局绳里找一朵这根绳盆色的花，两朵对调（问号花的位置不变，只换颜色）
        let done = false;
        for (let o = 0; o <= P && !done; o++) {
          if (chosen.includes(o)) continue;
          const f = ropes[o].f;
          const k = f.indexOf(r.pot);
          if (k >= 0) {
            f[k] = r.f[j];
            r.f[j] = r.pot;
            done = true;
          }
        }
      }
    }
  }
  if (p.breaks !== undefined && !mixOpening(ropes, p.breaks, rng, (i) => ropes[i].lock !== undefined)) return null;
  // 冰冻与阳光盆（docs/01 1.6）：先挑阳光盆（没锁的开局彩盆，它那根绳不放冰），再冻几个别的盆、几朵别的绳上的花
  let sun: number | undefined;
  if ((p.ice ?? 0) > 0 || (p.frozenPots ?? 0) > 0) {
    const free = potIdx.filter((i) => ropes[i].lock === undefined);
    if (free.length === 0) return null;
    const sunRope = rng.pick(free);
    sun = ropes[sunRope].pot;
    const others = potIdx.filter((i) => i !== sunRope && ropes[i].lock === undefined && ropes[i].pot !== sun);
    rng.shuffle(others);
    if (others.length < (p.frozenPots ?? 0)) return null;
    for (const i of others.slice(0, p.frozenPots ?? 0)) ropes[i].frozen = true;
    const cells: [number, number][] = [];
    ropes.forEach((r, i) => {
      if (i === sunRope) return;
      // 阳光盆那种颜色的花不冻：阳光盆要先收满才能解冻，它的花冻住就成了死结
      r.f.forEach((c, j) => {
        if (!r.hid?.includes(j) && c !== sun) cells.push([i, j]);
      });
    });
    rng.shuffle(cells);
    if (cells.length < (p.ice ?? 0)) return null;
    for (const [i, j] of cells.slice(0, p.ice ?? 0)) (ropes[i].ice ??= []).push(j);
    for (const r of ropes) r.ice?.sort((a, b) => a - b);
  }
  // 绑在一起的果子（docs/01 1.10）：开局绑 ties 对（其中 tieMixed 对混色），换绳里一共绑 waveTies 对。
  // 不给就不多抽随机数，老参数出的题一字不变
  if ((p.ties ?? 0) > 0 && !addTies(ropes, p.ties ?? 0, p.tieMixed ?? 0, rng)) return null;
  if ((p.waveTies ?? 0) > 0 && !addTies(waves.filter((w): w is RopeDef => !!w), p.waveTies ?? 0, 0, rng, true)) return null;
  return { id: p.id, colors: K, target: T, ropes, waves, ...(sun !== undefined ? { sun } : {}) };
}

/**
 * 在 ropes 里挑相邻两格绑上（docs/01 1.10）：mixed 对从混色的相邻两格里挑，其余从同色的里挑（不够就用混色的补）；
 * 一颗果子最多和下面那颗绑一次，不连成三颗一串。anyMix = 不分同色混色随便挑（换绳用）。挑不够返回 false
 */
function addTies(ropes: RopeDef[], n: number, mixed: number, rng: Rng, anyMix = false): boolean {
  const mix: [number, number][] = [];
  const same: [number, number][] = [];
  ropes.forEach((r, i) => {
    for (let j = 0; j + 1 < r.f.length; j++) (anyMix || r.f[j] !== r.f[j + 1] ? mix : same).push([i, j]);
  });
  rng.shuffle(mix);
  rng.shuffle(same);
  const order = anyMix ? mix : mix.slice(0, mixed).concat(same, mix.slice(mixed));
  const taken = new Set<string>();
  let got = 0;
  for (const [i, j] of order) {
    if (got >= n) break;
    if (taken.has(`${i}:${j - 1}`) || taken.has(`${i}:${j}`) || taken.has(`${i}:${j + 1}`)) continue;
    taken.add(`${i}:${j}`);
    (ropes[i].tie ??= []).push(j);
    got++;
  }
  for (const r of ropes) r.tie?.sort((a, b) => a - b);
  return got >= n;
}

/** 开局各绳相邻两朵不同色的次数 */
export function colorBreaks(ropes: RopeDef[]): number {
  return ropes.reduce((n, r) => n + r.f.reduce((m, c, j) => m + (j > 0 && c !== r.f[j - 1] ? 1 : 0), 0), 0);
}

/**
 * 把开局的花混碎到至少 want 处相邻异色：找一对相邻同色花，拿其中一朵和别的没上锁的绳上一朵不同色的花对调，
 * 总数变多才留下（只换颜色，问号花的位置不变，每种颜色的朵数不变）。凑不够返回 false（换种子重摆）
 */
export function mixOpening(ropes: RopeDef[], want: number, rng: Rng, locked: (i: number) => boolean): boolean {
  const free = ropes.map((_, i) => i).filter((i) => !locked(i) && ropes[i].f.length > 0);
  // 能混到的最多处数：锁住的绳不动，其余每根绳最多「花数 − 1」处
  const most = colorBreaks(ropes.filter((_, i) => locked(i))) + free.reduce((n, i) => n + ropes[i].f.length - 1, 0);
  want = Math.min(want, most);
  let have = colorBreaks(ropes);
  for (let guard = 0; have < want && guard < 2000; guard++) {
    const pairs: [number, number][] = [];
    for (const i of free) for (let j = 1; j < ropes[i].f.length; j++) if (ropes[i].f[j] === ropes[i].f[j - 1]) pairs.push([i, j - rng.rangeI(0, 1)]);
    if (pairs.length === 0) return false;
    const [a, j] = rng.pick(pairs);
    const b = rng.pick(free);
    const k = rng.rangeI(0, ropes[b].f.length - 1);
    const fa = ropes[a].f;
    const fb = ropes[b].f;
    if (fa[j] === fb[k]) continue;
    [fa[j], fb[k]] = [fb[k], fa[j]];
    const now = colorBreaks(ropes);
    if (now > have) have = now;
    else [fa[j], fb[k]] = [fb[k], fa[j]];
  }
  return have >= want;
}

/** 换绳的花怎么混（config/levels.json 的 waveMix） */
export interface WaveMix {
  /** 相邻几次换绳之间打散 */
  window: number;
  /** 每次换绳同一种颜色最多几朵 */
  maxSame: number;
  /** 彩盆的换绳带自己盆色最多几朵 */
  maxOwn: number;
}

/** 这次换绳里 c 色最多能有几朵 */
function limitFor(w: RopeDef, c: number, mix: WaveMix): number {
  return w.pot !== PARK && c === w.pot ? Math.min(mix.maxSame, mix.maxOwn) : mix.maxSame;
}

/** 超了限的换绳（同色太多、自己盆色太多）和别的换绳对调花，近的先调；调不好返回 false（换种子重摆） */
export function repairWaves(waves: RopeDef[], mix: WaveMix): boolean {
  const count = (w: RopeDef, c: number) => w.f.reduce((n, x) => n + (x === c ? 1 : 0), 0);
  for (let guard = 0; guard < 400; guard++) {
    let bad: [number, number] | null = null;
    for (let i = 0; i < waves.length && !bad; i++) {
      for (const c of new Set(waves[i].f)) if (count(waves[i], c) > limitFor(waves[i], c, mix)) bad = [i, c];
    }
    if (!bad) return true;
    const [i, c] = bad;
    const a = waves[i].f.indexOf(c);
    const order = waves.map((_, j) => j).filter((j) => j !== i).sort((x, y) => Math.abs(x - i) - Math.abs(y - i));
    let done = false;
    for (const j of order) {
      const w = waves[j];
      if (count(w, c) + 1 > limitFor(w, c, mix)) continue;
      const b = w.f.findIndex((d) => d !== c && count(waves[i], d) + 1 <= limitFor(waves[i], d, mix));
      if (b < 0) continue;
      waves[i].f[a] = w.f[b];
      w.f[b] = c;
      done = true;
      break;
    }
    if (!done) return false;
  }
  return false;
}

export interface GenResult {
  level: SortLevel;
  /** 试了几次才摆出有解的题 */
  tries: number;
  /** 找参考解展开了几个局面（难度的粗略参考） */
  nodes: number;
}

/**
 * 生成第 id 关（第 tier 档）：同一关号每次一样（种子 = 关卡号 × 1000 + 第几次尝试，分档另加档位）。
 * 给了 legal 时每批摆 cfg.pick 个候选，开局走法数离 legal 近的先求解；没给就一个一个试
 */
export function generate(cfg: LevelsConfig, id: number, tier = 1): GenResult {
  const p = paramsFor(cfg, id, tier);
  const batch = p.legal === undefined ? 1 : Math.max(1, cfg.pick ?? 1);
  let t = 0;
  while (t < cfg.maxTries) {
    const cands: { full: SortLevel; s: GameState; t: number; score: number }[] = [];
    for (let b = 0; b < batch && t < cfg.maxTries; b++, t++) {
      // 分档的题换一串种子，参数相近时也摆得不一样；reroll 再换一串（同参数换摆法）
      const rng = new Rng((id * 1000 + t + (tier > 1 ? tier * 1_000_000 : 0) + (p.reroll ?? 0) * 10_000_000) * 2654435761);
      const lv = layout(p, rng, cfg.spread, cfg.waveMix);
      if (!lv) continue;
      const full: SortLevel = { ...lv, kind: kindOf(cfg, id), ref: [], ...(p.swap ? { swap: true } : {}), ...(p.rows === 2 ? { rows: 2 } : {}) };
      const s = GameState.fromLevel(full);
      // 开局就能收盆、开局就卡住的不要
      if (s.done > 0 || !hasMove(s)) continue;
      cands.push({ full, s, t, score: p.legal === undefined ? 0 : Math.abs(legalMoves(s).length - p.legal) });
    }
    cands.sort((x, y) => x.score - y.score || x.t - y.t);
    for (const c of cands) {
      // 先用 A*（路短），找不到再用分段集束（docs/01 2.1）
      let r = solve(c.s, cfg.solveBudget);
      if (!r.path) {
        const bm = beamSolve(c.s, cfg.beam);
        r = { ...bm, nodes: r.nodes + bm.nodes };
      }
      if (!r.path) continue;
      c.full.ref = r.path.map((m) => [m[0], m[1], m[2]] as Move);
      return { level: c.full, tries: c.t + 1, nodes: r.nodes };
    }
  }
  throw new Error(`第 ${id} 关试了 ${cfg.maxTries} 次都没摆出有解的题，参数太紧：${JSON.stringify(p)}`);
}

/** 估算这一关打完要几秒（拖动次数 × tapSec + 收盆次数 × doneSec） */
export function estimateSeconds(cfg: LevelsConfig, lv: SortLevel): number {
  return lv.ref.length * cfg.pace.tapSec + lv.target * cfg.pace.doneSec;
}

export function paceLimit(cfg: LevelsConfig, kind: LevelKind): number {
  return cfg.pace[kind];
}
