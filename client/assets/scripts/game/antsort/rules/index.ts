// 蚂蚁搬糖的规则层入口：实现 core/gameplay.ts 的 GameRules（docs/gameplay-block.md 2.1）。
// 局内、导入、校验、挑候选、体检、录屏、提示都调这一份。纯逻辑（不 import cc、不碰时间和 Math.random）。
//
// 规则层的“一步” = 拿第几列最前排的盒子，然后等蚂蚁忙完（runUntilQuiet）：机器人和出题器都这么打，
// 玩家在局内可以不等蚂蚁忙完就接着点（场地按帧推进同一个 Game），结果只会比等着更灵活，不会更糟。
import type { BotRun, BotSkill, GameEvent, GameRules, GameSaveCodec, ImportIssue, PixelGrid, RoundResult } from '../../../core/gameplay';
import { cautiousPick, lookaheadPick, randomPick } from './bots';
import { rc } from './config';
import { Game } from './game';
import { compileLevel, validateLevel } from './level';
import { Rng } from './rng';
import { CHARS, type AntLevel, type CrateDef, type CoreEvent } from './types';

export const RULES_ID = 'antsort';
/** 规则或出题改了（会让同一幅画出不同的托盘、同一份参考解打出不同结果）加一 */
export const RULES_VERSION = 1;

/** 核心事件 → 外壳认的事件（只给外壳要的几种：走了一步、过关、堵住、撤销、加窝） */
export function toShellEvents(ev: CoreEvent[]): GameEvent[] {
  const out: GameEvent[] = [];
  for (const e of ev) {
    if (e.t === 'pick') out.push({ type: 'pick', col: e.col, color: e.crate.c });
    else if (e.t === 'won' || e.t === 'stuck' || e.t === 'undo' || e.t === 'slotAdded') out.push({ type: e.t });
  }
  return out;
}

export function newState(level: AntLevel): Game {
  const g = new Game(compileLevel(level));
  g.runUntilQuiet();
  return g;
}

/** 拿一列并等蚂蚁忙完；拿不了返回 [] */
export function applyPick(g: Game, col: number): GameEvent[] {
  const emit = g.emit;
  g.emit = true;
  g.events.length = 0;
  if (!g.pick(col)) {
    g.emit = emit;
    return [];
  }
  g.runUntilQuiet();
  const ev = toShellEvents(g.events);
  g.events.length = 0;
  g.emit = emit;
  return ev.length ? ev : [{ type: 'pick', col }];
}

/** 进度：搬走了几成 */
export function progressOf(g: Game, total: number): number {
  return total > 0 ? 1 - g.board.remaining / total : 1;
}

const PICKERS: Record<BotSkill, (g: Game, rng: Rng) => number> = {
  casual: cautiousPick,
  expert: (g, rng) => lookaheadPick(g, rng, 2),
  random: randomPick,
};

/** 机器人打一局：casual 随手玩（只放马上能搬的颜色）、expert 推演（往后试两手）、random 乱点 */
export function play(level: AntLevel, skill: BotSkill, seed: number, maxSteps = 600): BotRun<number> {
  const g = newState(level);
  g.emit = false;
  const total = Math.max(1, g.board.remaining);
  const rng = new Rng((seed >>> 0) ^ 0x51ed27);
  const moves: number[] = [];
  while (g.status === 'playing' && moves.length < maxSteps) {
    const col = PICKERS[skill](g, rng);
    if (col < 0 || !g.pick(col)) break;
    moves.push(col);
    g.runUntilQuiet();
  }
  return { won: g.status === 'won', moves, progress: g.status === 'won' ? 1 : progressOf(g, total) };
}

/** 按参考解重放：每步都合法、最后过关；返回用了多少 tick（估时长用） */
export function replay(level: AntLevel, solution: readonly number[]): { ok: boolean; why: string; ticks: number } {
  const g = newState(level);
  g.emit = false;
  for (let i = 0; i < solution.length; i++) {
    if (g.status !== 'playing') return { ok: false, why: `第 ${i + 1} 步之前局已结束（${g.status}）`, ticks: g.tick };
    if (!g.pick(solution[i])) return { ok: false, why: `第 ${i + 1} 步拿第 ${solution[i] + 1} 列不合法`, ticks: g.tick };
    g.runUntilQuiet();
  }
  return g.status === 'won' ? { ok: true, why: '', ticks: g.tick } : { ok: false, why: `走完 ${solution.length} 步没过关（还剩 ${g.board.remaining} 格）`, ticks: g.tick };
}

// ---------------------------------------------------------------- 读写题面

const err = (where: string, msg: string): ImportIssue => ({ level: 'error', where, msg });

function isStrArr(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}

export function parseLevel(raw: unknown): { level: AntLevel | null; issues: ImportIssue[] } {
  const issues: ImportIssue[] = [];
  if (typeof raw !== 'object' || raw === null) return { level: null, issues: [err('关卡', '不是对象')] };
  const o = raw as Record<string, unknown>;
  const id = Number(o.id);
  const where = `第 ${o.id} 关`;
  if (!Number.isInteger(id) || id < 0) issues.push(err(where, 'id 要是非负整数'));
  if (!isStrArr(o.art) || !o.art.length) issues.push(err(where, 'art 要是字符串数组'));
  if (o.ice !== undefined && !isStrArr(o.ice)) issues.push(err(where, 'ice 要是字符串数组'));
  if (!Array.isArray(o.tray)) issues.push(err(where, '缺托盘 tray'));
  if (issues.length) return { level: null, issues };
  const kind = o.kind === 'hard' || o.kind === 'boss' ? o.kind : 'normal';
  const tray = (o.tray as unknown[]).map((col) =>
    (Array.isArray(col) ? col : []).map((x): CrateDef => {
      const c = x as Record<string, unknown>;
      const d: CrateDef = { c: String(c.c), n: Number(c.n) };
      if (c.hidden) d.hidden = true;
      if (c.chain) d.chain = Number(c.chain);
      return d;
    }),
  );
  const level: AntLevel = {
    id,
    kind,
    seed: Number.isFinite(Number(o.seed)) ? Number(o.seed) : id,
    name: typeof o.name === 'string' ? o.name : '',
    art: o.art as string[],
    tray,
  };
  if (o.ice) level.ice = o.ice as string[];
  if (typeof o.pass === 'number') level.pass = o.pass;
  if (Array.isArray(o.mechanics)) level.mechanics = (o.mechanics as unknown[]).map(String);
  if (Array.isArray(o.solution)) level.solution = (o.solution as unknown[]).map(Number);
  const rw: unknown = o.reward;
  if (typeof rw === 'object' && rw !== null && typeof (rw as { coins?: unknown }).coins === 'number') level.reward = { coins: (rw as { coins: number }).coins };
  for (const m of validateLevel(level)) issues.push(err(where, m));
  return { level: issues.length ? null : level, issues };
}

export function serialize(lv: AntLevel): Record<string, unknown> {
  const o: Record<string, unknown> = { id: lv.id, kind: lv.kind, seed: lv.seed, name: lv.name };
  if (lv.pass !== undefined) o.pass = lv.pass;
  if (lv.mechanics?.length) o.mechanics = lv.mechanics;
  if (lv.reward) o.reward = lv.reward;
  o.art = lv.art;
  if (lv.ice) o.ice = lv.ice;
  o.tray = lv.tray;
  if (lv.solution) o.solution = lv.solution;
  return o;
}

/** 像素图 → 关卡：颜色按主题表 pieces 归类（导入工具已量化成调色板下标），托盘留空、交给出题器排 */
function fromPixels(grid: PixelGrid, opts: Record<string, unknown>): { level: AntLevel | null; issues: ImportIssue[] } {
  if (grid.w > 40 || grid.h > 40) return { level: null, issues: [err('像素图', `${grid.w}×${grid.h} 太大（最多 40×40）`)] };
  if (grid.palette.length > CHARS.length) return { level: null, issues: [err('像素图', `颜色 ${grid.palette.length} 种，最多 ${CHARS.length} 种`)] };
  const art: string[] = [];
  for (let y = 0; y < grid.h; y++) {
    let row = '';
    for (let x = 0; x < grid.w; x++) {
      const c = grid.cells[y * grid.w + x];
      row += c < 0 ? '.' : CHARS[c];
    }
    art.push(row);
  }
  const id = Number(opts.id ?? 1);
  return { level: null, issues: [err(`第 ${id} 关`, `像素图要走出题器排托盘：把画存成 levels/pixel/ 下的 .txt，写进 config/game/antsort/gen.json，再 ./run.sh level-gen（${art.length} 行）`)] };
}

function fromParams(_row: Record<string, unknown>, _seed: number): { level: AntLevel | null; issues: ImportIssue[] } {
  return { level: null, issues: [err('数值表', '蚂蚁搬糖的关卡从像素画出：config/game/antsort/gen.json + ./run.sh level-gen')] };
}

export function result(g: Game): RoundResult {
  const won = g.status === 'won';
  return won ? { won, stats: {} } : { won, reason: 'stuck', stats: {} };
}

/** 复活：多一个窝（先解锁门洞边的广告窝，都解锁过了就再加一个），接着玩 */
export function revive(g: Game): GameEvent[] {
  g.events.length = 0;
  const emit = g.emit;
  g.emit = true;
  if (!g.unlockAdSlot()) {
    g.slotCap++;
    if (g.status === 'stuck') g.status = 'playing';
    g.events.push({ t: 'slotAdded' });
  }
  const ev = toShellEvents(g.events);
  g.events.length = 0;
  g.emit = emit;
  return ev;
}

export const rules: GameRules<AntLevel, Game, number> = {
  id: RULES_ID,
  version: RULES_VERSION,
  fromParams,
  parseLevel,
  fromPixels,
  serialize,
  newState,
  status: (g) => (g.status === 'stuck' ? 'lost' : g.status),
  legalMoves: (g) => (g.status === 'playing' ? g.legalPicks() : []),
  apply: applyPick,
  bot: play,
  // 一局多长：蚂蚁实际搬的时间（参考解按机器人那样每手等忙完）+ 每手想 1.5 秒
  paceSeconds: (lv, run) => replay(lv, run.moves).ticks / rc().tickHz + run.moves.length * 1.5,
  revive,
  result,
};

/** 玩法自己的存档块：0.3.0 先什么都不记（以后放收藏册里搬完的画） */
export const saveCodec: GameSaveCodec = {
  id: RULES_ID,
  version: 1,
  fresh: () => ({}),
  migrate: () => null,
};
