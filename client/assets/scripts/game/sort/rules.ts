// 排序玩法（果园 Flower Sort 的规则，core/sort 原样搬来）接到外壳的 GameRules 上（docs/gameplay-block.md）。
// 这里只做「翻译」：题面文件 ↔ 外壳的 LevelBase（ref 就是参考解 solution），机器人、时长、复活、结果都调 core/sort 原来的函数，
// 不改规则、不改出题器、不改机器人参数。工具（level-verify / level-pick / game-tuner / 录屏）和局内都用这一份。
import type { BotRun, BotSkill, GameEvent, GameRules, GameSaveCodec, ImportIssue, LevelBase, LevelKind, PixelGrid, RoundResult, RoundStatus } from '../../core/gameplay';
import type { LevelParams, LevelsConfig } from '../../core/sort/config';
import { CASUAL, playCasual } from '../../core/sort/bot';
import { estimateSeconds, generate, kindOf, paramsFor } from '../../core/sort/level';
import * as R from '../../core/sort/rules';
import { GameState, LoseReason, Status } from '../../core/sort/rules';
import { beamSolve, solve } from '../../core/sort/solver';
import { ANY_LOCK, PARK, type Move, type RopeDef, type SortLevel } from '../../core/sort/types';
import { Rng } from '../../core/rng/rng';

export const RULES_ID = 'sort';

/** 外壳眼里的一关：果园的题面 + 外壳要的几个字段（seed 没用、恒 0；solution 就是 ref） */
export type SortGameLevel = SortLevel & {
  seed: number;
  solution?: Move[];
  pass?: number;
  mechanics?: string[];
  reward?: { coins?: number };
};

/** 出题参数（config/game/sort/gen.json）：工具开跑前、局内读完配置后 setGen；只有 fromParams、paceSeconds、expert 机器人要它 */
let gen: LevelsConfig | null = null;
export function setGen(cfg: LevelsConfig): void {
  gen = cfg;
}
export function genConfig(): LevelsConfig {
  if (!gen) throw new Error('排序玩法的出题参数（config/game/sort/gen.json）还没读：先调 setGen');
  return gen;
}

const KINDS: LevelKind[] = ['normal', 'hard', 'boss'];

function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v);
}

/** 这一关用到的机制（开局 + 换绳；game-tuner 的重复度检查、首发说明用；和果园 tools/tuner/audit.ts 的 mechanicsOf 同一口径） */
export function mechanicsOf(lv: SortLevel): string[] {
  const all = lv.ropes.concat(lv.waves.filter((w): w is RopeDef => !!w));
  const m = new Set<string>();
  if (lv.waves.some((w) => w)) m.add('waves');
  if (all.some((r) => (r.hid?.length ?? 0) > 0)) m.add('bag');
  if (all.some((r) => r.lock !== undefined && r.lock !== ANY_LOCK)) m.add('vine');
  if (all.some((r) => r.lock === ANY_LOCK)) m.add('countLock');
  if (all.some((r) => (r.ice?.length ?? 0) > 0)) m.add('ice');
  if (all.some((r) => r.frozen)) m.add('frozenPot');
  if (all.some((r) => (r.tie?.length ?? 0) > 0)) m.add('tie');
  if (new Set(all.map((r) => r.cap)).size > 1) m.add('capVary');
  if (lv.rows === 2) m.add('rows');
  if (lv.swap) m.add('swap');
  return Array.from(m).sort();
}

function checkRope(r: unknown, where: string, colors: number, err: (w: string, m: string) => void): r is RopeDef {
  if (typeof r !== 'object' || r === null) {
    err(where, '不是对象');
    return false;
  }
  const d = r as Partial<RopeDef>;
  if (!isInt(d.cap) || d.cap < 1) err(where, `cap（容量）要是正整数：${String(d.cap)}`);
  if (!isInt(d.pot) || d.pot < PARK || d.pot >= colors) err(where, `pot（盆色）要在 -1（白盆）到 ${colors - 1} 之间：${String(d.pot)}`);
  if (!Array.isArray(d.f)) err(where, 'f（从上到下的元素）要是数组');
  else {
    if (isInt(d.cap) && d.f.length > d.cap) err(where, `挂了 ${d.f.length} 个，超过容量 ${d.cap}`);
    d.f.forEach((c, i) => {
      if (!isInt(c) || c < 0 || c >= colors) err(where, `第 ${i + 1} 个的颜色号不对：${String(c)}（这一关 colors = ${colors}）`);
    });
  }
  return true;
}

export function parseLevel(raw: unknown): { level: SortGameLevel | null; issues: ImportIssue[] } {
  const issues: ImportIssue[] = [];
  const err = (where: string, msg: string): void => {
    issues.push({ level: 'error', where, msg });
  };
  if (typeof raw !== 'object' || raw === null) return { level: null, issues: [{ level: 'error', where: '关卡', msg: '不是 JSON 对象' }] };
  const o = raw as Record<string, unknown>;
  const id = o.id;
  const at = `第 ${String(id)} 关`;
  if (!isInt(id) || id < 1) err(at, `id 要是正整数：${String(id)}`);
  const kind = (o.kind ?? 'normal') as LevelKind;
  if (!KINDS.includes(kind)) err(at, `kind 只能是 normal / hard / boss：${String(o.kind)}`);
  const colors = o.colors;
  if (!isInt(colors) || colors < 1 || colors > 10) err(at, `colors 要在 1–10 之间：${String(colors)}`);
  if (!isInt(o.target) || o.target < 1) err(at, `target（过关要收几盆）要是正整数：${String(o.target)}`);
  const nc = isInt(colors) ? colors : 10;
  if (!Array.isArray(o.ropes) || o.ropes.length < 2) err(at, 'ropes 至少两根');
  else o.ropes.forEach((r, i) => checkRope(r, `${at} 第 ${i + 1} 根`, nc, err));
  if (!Array.isArray(o.waves)) err(at, 'waves（换绳表）要是数组（没有换绳写 []）');
  else o.waves.forEach((w, i) => w !== null && checkRope(w, `${at} 换绳第 ${i + 1} 次`, nc, err));
  const ref = o.ref ?? o.solution;
  if (ref !== undefined && (!Array.isArray(ref) || ref.some((m) => !Array.isArray(m) || m.length !== 3 || !m.every(isInt)))) err(at, 'ref（参考解）每一步要是 [从哪根, 第几个起, 到哪根]');
  if (o.pass !== undefined && !(typeof o.pass === 'number' && o.pass > 0 && o.pass <= 1)) err(at, `pass（目标过关率）要在 0–1 之间：${String(o.pass)}`);
  if (issues.some((i) => i.level === 'error')) return { level: null, issues };
  const refMoves: Move[] = Array.isArray(ref) ? (ref as Move[]) : [];
  const lv = { ...o, kind, ref: refMoves } as unknown as SortGameLevel;
  delete (lv as { solution?: unknown }).solution;
  lv.seed = isInt(o.seed) ? o.seed : 0;
  if (lv.ref.length) lv.solution = lv.ref;
  if (!lv.mechanics) {
    const m = mechanicsOf(lv);
    if (m.length) lv.mechanics = m;
  }
  if (!lv.ref.length) issues.push({ level: 'warn', where: at, msg: '没有参考解（ref）：level-verify 过不了，先跑 level-pick 或 level-gen' });
  return { level: lv, issues };
}

/** 写回题面文件的样子：果园的字段顺序 + 外壳的几个可选字段；solution 不另写（就是 ref） */
export function serialize(lv: SortGameLevel): Record<string, unknown> {
  const o: Record<string, unknown> = { id: lv.id, colors: lv.colors, target: lv.target, ropes: lv.ropes, waves: lv.waves, kind: lv.kind, ref: lv.solution ?? lv.ref };
  if (lv.swap) o.swap = true;
  if (lv.sun !== undefined) o.sun = lv.sun;
  if (lv.iceJoin) o.iceJoin = true;
  if (lv.rows === 2) o.rows = 2;
  if (lv.pass !== undefined) o.pass = lv.pass;
  if (lv.reward) o.reward = lv.reward;
  return o;
}

const PARAM_KEYS: (keyof LevelParams)[] = ['ropes', 'cap', 'colors', 'target', 'free', 'hidden', 'locks'];

/**
 * 数值表一行 → 一关：列名就是出题参数（LevelParams，docs/levels-format.md），交给果园的出题器 generate 摆题、找参考解。
 * seed 换一种摆法（= 出题参数的 reroll）
 */
export function fromParams(row: Record<string, unknown>, seed: number): { level: SortGameLevel | null; issues: ImportIssue[] } {
  const issues: ImportIssue[] = [];
  const id = Number(row.id);
  const at = `第 ${String(row.id)} 关`;
  if (!Number.isInteger(id) || id < 1) return { level: null, issues: [{ level: 'error', where: at, msg: 'id 要是正整数' }] };
  for (const k of PARAM_KEYS) if (typeof row[k] !== 'number') issues.push({ level: 'error', where: at, msg: `缺 ${k}（数字）` });
  if (issues.length) return { level: null, issues };
  const cfg = genConfig();
  const p: LevelParams = { id, emptyPark: row.emptyPark === true } as LevelParams;
  for (const [k, v] of Object.entries(row)) if (!['id', 'kind', 'pass', 'coins', 'note', 'seed', 'mechanics'].includes(k) && v !== undefined && v !== '') (p as unknown as Record<string, unknown>)[k] = v;
  // 种子只用来换摆法（出题器的 reroll），压到三位数：出题器的种子公式里它要乘一千万
  p.reroll = seed % 997;
  const kind: LevelKind = KINDS.includes(row.kind as LevelKind) ? (row.kind as LevelKind) : kindOf(cfg, id);
  try {
    const r = generate({ ...cfg, fixed: [p], tiers: undefined }, id);
    const lv: SortGameLevel = { ...r.level, kind, seed, solution: r.level.ref };
    if (typeof row.pass === 'number') lv.pass = row.pass;
    if (typeof row.coins === 'number') lv.reward = { coins: row.coins };
    const m = mechanicsOf(lv);
    if (m.length) lv.mechanics = m;
    return { level: lv, issues };
  } catch (e) {
    return { level: null, issues: [{ level: 'error', where: at, msg: e instanceof Error ? e.message : String(e) }] };
  }
}

/**
 * 像素图 → 一关：每一列像素是一根绳（从上到下），每种颜色是一种元素；最多 PIXEL_MAX_COLS 列 × PIXEL_MAX_ROWS 行。
 * 透明格不挂；容量 = 最高那一列；能凑满一盆的颜色各配一个盆（不重复，配给这种颜色最多的绳；绳不够就加空绳），
 * 其余绳是白绳，另加一根空白绳；过关盆数 = 能凑满一盆的颜色数。参考解交给求解器找（同出题器：A* 再集束）
 */
/** 像素图转排序关卡的上限：最多几根绳（列）、绳上最多几格（行） */
export const PIXEL_MAX_COLS = 12;
export const PIXEL_MAX_ROWS = 8;

export function fromPixels(grid: PixelGrid, opts: Record<string, unknown>): { level: SortGameLevel | null; issues: ImportIssue[] } {
  const issues: ImportIssue[] = [];
  const id = Number(opts.id ?? 1);
  const at = `像素图（第 ${id} 关）`;
  // 一列 = 一根绳、一行 = 绳上一格：绳和格子多了求解器跑不动（也没法玩），先让主人用 --cols / --rows 缩小
  if (grid.w > PIXEL_MAX_COLS || grid.h > PIXEL_MAX_ROWS)
    return { level: null, issues: [{ level: 'error', where: at, msg: `图太大：${grid.w}×${grid.h} 格（排序玩法一列 = 一根绳、一行 = 绳上一格，最多 ${PIXEL_MAX_COLS} 列 × ${PIXEL_MAX_ROWS} 行），用 --cols / --rows 缩小` }] };
  if (grid.palette.length > 10) return { level: null, issues: [{ level: 'error', where: at, msg: `颜色太多：${grid.palette.length} 种（最多 10 种），用 --colors 量化少一点` }] };
  const cols: number[][] = [];
  for (let x = 0; x < grid.w; x++) {
    const f: number[] = [];
    for (let y = 0; y < grid.h; y++) {
      const c = grid.cells[y * grid.w + x];
      if (c >= 0) f.push(c);
    }
    cols.push(f);
  }
  const cap = cols.reduce((a, c) => Math.max(a, c.length), 1);
  const counts = grid.palette.map((p) => p.count);
  // 盆：凑得满一盆的颜色各配一个盆，不重复。每次挑「这根绳上这种颜色最多」的一对配上；配不上的绳当停放绳（PARK），
  // 绳不够的颜色另加一根带它的盆的空绳；最后再加一根空的停放绳
  const pots = cols.map(() => PARK);
  const want = counts.map((k, c) => (k >= cap ? c : -1)).filter((c) => c >= 0);
  const left = want.slice();
  for (;;) {
    let bx = -1;
    let bc = -1;
    let bn = 0;
    cols.forEach((f, x) => {
      if (pots[x] !== PARK) return;
      for (const c of left) {
        const n = f.filter((v) => v === c).length;
        if (n > bn) {
          bx = x;
          bc = c;
          bn = n;
        }
      }
    });
    if (bx < 0) break;
    pots[bx] = bc;
    left.splice(left.indexOf(bc), 1);
  }
  const ropes: RopeDef[] = cols.map((f, x) => ({ cap, pot: pots[x], f }));
  for (const c of left) ropes.push({ cap, pot: c, f: [] });
  ropes.push({ cap, pot: PARK, f: [] });
  const target = want.length;
  if (target === 0) issues.push({ level: 'error', where: at, msg: `没有一种颜色凑得满一盆（容量 ${cap}）` });
  const lv: SortGameLevel = { id, kind: (opts.kind as LevelKind) ?? 'normal', colors: grid.palette.length, target: Math.max(1, target), ropes, waves: [], ref: [], seed: 0 };
  const s = GameState.fromLevel(lv);
  // 和出题器一样：先 A*（预算 gen.json 的 solveBudget，路短），找不到再分段集束；A* 预算给大了会把内存吃满
  const cfg = genConfig();
  let r = solve(s, cfg.solveBudget);
  if (!r.path) r = beamSolve(s, cfg.beam);
  if (r.path) lv.ref = lv.solution = r.path.map((m) => [m[0], m[1], m[2]] as Move);
  else issues.push({ level: 'warn', where: at, msg: '求解器没找到参考解：这张图摆出来可能过不了' });
  if (typeof opts.pass === 'number') lv.pass = opts.pass;
  return { level: issues.some((i) => i.level === 'error') ? null : lv, issues };
}

function statusOf(s: GameState): RoundStatus {
  return s.status === Status.WON ? 'won' : s.status === Status.LOST ? 'lost' : 'playing';
}

/** 机器人：随手玩 = 果园的 playCasual（参数 CASUAL 不动）；高手 = 出题同口径的求解器（A*，找不到再分段集束）；乱点 = 随机合法步 */
export function bot(lv: SortGameLevel, skill: BotSkill, seed: number, maxSteps = 400): BotRun<Move> {
  if (skill === 'casual') {
    const r = playCasual(lv, seed, CASUAL);
    return { won: r.won, moves: new Array<Move>(r.moves).fill([0, 0, 0]), progress: r.progress };
  }
  if (skill === 'expert') {
    const s = GameState.fromLevel(lv);
    const budget = gen ? gen.solveBudget : 200_000;
    let r = solve(s, budget);
    if (!r.path && gen) r = beamSolve(s, gen.beam);
    if (r.path) return { won: true, moves: r.path.map((m) => [m[0], m[1], m[2]] as Move), progress: 1 };
    return { won: false, moves: [], progress: 0 };
  }
  const s = GameState.fromLevel(lv);
  const rng = new Rng(seed);
  const moves: Move[] = [];
  while (s.status === Status.PLAYING && moves.length < maxSteps) {
    const ms = R.legalMoves(s);
    if (!ms.length) break;
    const m = ms[Math.floor(rng.randf() * ms.length)];
    R.move(s, m[0], m[1], m[2]);
    moves.push(m);
  }
  return { won: s.status === Status.WON, moves, progress: lv.target ? s.done / lv.target : 0 };
}

/** 同一关换一种摆法（level-pick 的候选）：参数照 gen.json 算，出题种子的 reroll 加 k，交给果园的出题器 */
export function reroll(lv: SortGameLevel, k: number): SortGameLevel | null {
  const cfg = genConfig();
  const p = paramsFor(cfg, lv.id);
  try {
    const r = generate({ ...cfg, fixed: [{ ...p, id: lv.id, reroll: (p.reroll ?? 0) + k }], tiers: undefined }, lv.id);
    const out: SortGameLevel = { ...r.level, kind: lv.kind, seed: k, solution: r.level.ref };
    if (lv.pass !== undefined) out.pass = lv.pass;
    if (lv.reward) out.reward = lv.reward;
    const m = mechanicsOf(out);
    if (m.length) out.mechanics = m;
    return out;
  } catch {
    return null;
  }
}

export const rules: GameRules<SortGameLevel, GameState, Move> = {
  id: RULES_ID,
  version: 1,
  fromParams,
  parseLevel,
  fromPixels,
  serialize,
  newState: (lv) => GameState.fromLevel(lv),
  status: statusOf,
  legalMoves: (s) => R.legalMoves(s),
  apply: (s, m) => R.move(s, m[0], m[1], m[2]) as unknown as GameEvent[],
  bot,
  // 时长照果园的估法（拖动次数 × tapSec + 收盆次数 × doneSec）；没读出题参数时按 2.2 秒一步、1 秒一盆
  paceSeconds: (lv, run) => (gen ? estimateSeconds(gen, { ...lv, ref: run.moves }) : run.moves.length * 2.2 + lv.target),
  revive: (s) => R.revive(s) as unknown as GameEvent[],
  reroll,
  result: (s): RoundResult => {
    const reason = s.loseReason === LoseReason.STUCK ? 'stuck' : s.loseReason === LoseReason.CLOCK ? 'clock' : undefined;
    return { won: s.status === Status.WON, reason, stats: { pots: s.done } };
  },
};

/** 玩法自己的存档块：果园的进度都在外壳存档里（关卡、星级、续局），这里先空着，新字段按版本迁移 */
export const saveCodec: GameSaveCodec = {
  id: RULES_ID,
  version: 1,
  fresh: () => ({}),
  migrate: () => null,
};

/** LevelBase 的类型检查（SortGameLevel 必须能当 LevelBase 用） */
export const _levelBaseCheck: (l: SortGameLevel) => LevelBase = (l) => l;
