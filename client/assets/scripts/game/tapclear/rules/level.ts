// 示例玩法的关卡：校验关卡 JSON、把玩法数值表的一行展开成一关、把像素图转成一关（格式见 docs/levels-format.md）。纯逻辑。
import type { ImportIssue, LevelKind, PixelGrid } from '../../../core/gameplay';
import { distance } from '../../../core/theme';
import { rngStep } from './rules';
import { CHAR_CELL, DEMO_COLORS, MAX_COLORS, MAX_H, MAX_W, MIN_SIDE, type DemoLevel, type Goal } from './types';

/** 没写时的默认值（玩法数值表可以只写关心的列） */
export const DEFAULTS = { w: 7, h: 8, colors: 4, moves: 20, special: 6, revive: 5, star3: 0.3, star2: 0.15 };

const KINDS: LevelKind[] = ['normal', 'hard', 'boss'];

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}

/** 把一关的字段收齐、查一遍（parseLevel 和 fromParams 共用） */
function finish(raw: Record<string, unknown>, issues: ImportIssue[], where: string): DemoLevel | null {
  const err = (msg: string): void => void issues.push({ level: 'error', where, msg });
  const warn = (msg: string): void => void issues.push({ level: 'warn', where, msg });
  const int = (k: string, lo: number, hi: number, def?: number): number => {
    const v = raw[k] === undefined || raw[k] === '' ? def : num(raw[k]);
    if (v === null || v === undefined) {
      err(`${k} 必须是数字`);
      return lo;
    }
    if (!Number.isInteger(v) || v < lo || v > hi) err(`${k} 要是 ${lo}–${hi} 的整数：${v}`);
    return v;
  };
  const id = int('id', 1, 99999);
  const kind = (raw.kind ?? 'normal') as LevelKind;
  if (!KINDS.includes(kind)) err(`kind 只能是 normal / hard / boss：${String(raw.kind)}`);
  const w = int('w', MIN_SIDE, MAX_W, DEFAULTS.w);
  const h = int('h', MIN_SIDE, MAX_H, DEFAULTS.h);
  const colors = int('colors', 2, MAX_COLORS, DEFAULTS.colors);
  const moves = int('moves', 1, 200, DEFAULTS.moves);
  const special = int('special', 0, 30, DEFAULTS.special);
  const revive = int('revive', 1, 50, DEFAULTS.revive);
  const seed = int('seed', 0, 0xffffffff, (id * 7919 + 13) >>> 0);
  const star3 = num(raw.star3) ?? DEFAULTS.star3;
  const star2 = num(raw.star2) ?? DEFAULTS.star2;
  if (!(star3 >= star2 && star2 >= 0 && star3 <= 1)) err(`星级线要 1 ≥ star3 ≥ star2 ≥ 0：${star3} / ${star2}`);
  // 目标
  const goals: Goal[] = [];
  const g = raw.goals;
  if (!Array.isArray(g) || g.length === 0) err('goals 至少一个目标');
  else
    g.forEach((x, i) => {
      const o = (x ?? {}) as Record<string, unknown>;
      const count = num(o.count ?? o.crate);
      if (o.crate !== undefined || o.kind === 'crate') {
        if (count === null || count < 1) err(`goals[${i}] 木箱数要 ≥ 1`);
        else goals.push({ kind: 'crate', count });
      } else {
        const color = num(o.color);
        if (color === null || color < 0 || color >= colors) err(`goals[${i}].color 要在 0–${colors - 1} 之间（这关 ${colors} 种颜色）`);
        else if (count === null || count < 1) err(`goals[${i}].count 要 ≥ 1`);
        else goals.push({ kind: 'color', color, count });
      }
    });
  // 摆法
  let layout: string[] | undefined;
  if (raw.layout !== undefined) {
    if (!Array.isArray(raw.layout) || raw.layout.some((r) => typeof r !== 'string')) err('layout 要是字符串数组（从上到下一行一个）');
    else {
      layout = (raw.layout as string[]).map((r) => r.replace(/\s+/g, ''));
      if (layout.length !== h) err(`layout 有 ${layout.length} 行，h 是 ${h}`);
      layout.forEach((r, y) => {
        if (r.length !== w) err(`layout 第 ${y + 1} 行有 ${r.length} 格，w 是 ${w}`);
        for (const ch of r) {
          if (ch === '?') continue;
          if (!(ch in CHAR_CELL)) err(`layout 第 ${y + 1} 行有不认识的字符「${ch}」（0–5 / rbygpo 颜色，# 木箱，* 炸弹，. 空洞，? 随机）`);
          else if (CHAR_CELL[ch] >= colors && CHAR_CELL[ch] < 100) err(`layout 第 ${y + 1} 行的颜色「${ch}」超出这关的 ${colors} 种颜色`);
        }
      });
      const cells = layout.join('').replace(/\./g, '').length;
      if (cells < 12) err(`棋盘只有 ${cells} 格，太小`);
    }
  }
  const crateGoal = goals.filter((x) => x.kind === 'crate').reduce((a, x) => a + x.count, 0);
  const crates = layout ? layout.join('').split('#').length - 1 : 0;
  if (crateGoal > crates) err(`目标要砸 ${crateGoal} 个木箱，摆法里只有 ${crates} 个`);
  const colorNeed = goals.filter((x) => x.kind === 'color').reduce((a, x) => a + x.count, 0);
  if (colorNeed > moves * 9) warn(`目标 ${colorNeed} 块、${moves} 步：平均每步要消 ${(colorNeed / moves).toFixed(1)} 块，多半过不了`);
  const reward = raw.reward ?? (num(raw.coins) !== null ? { coins: num(raw.coins) } : undefined);
  const pass = num(raw.pass);
  if (pass !== null && !(pass > 0 && pass <= 1)) err(`pass（目标过关率）要在 0–1 之间：${pass}`);
  if (issues.some((x) => x.level === 'error')) return null;
  const lv: DemoLevel = { id, kind, seed, w, h, colors, moves, goals, special, revive, star3, star2 };
  if (layout) lv.layout = layout;
  if (reward && typeof reward === 'object') lv.reward = reward as { coins?: number };
  if (pass !== null) lv.pass = pass;
  if (Array.isArray(raw.solution)) lv.solution = raw.solution as number[];
  const mech: string[] = [];
  if (crates > 0) mech.push('crate');
  if (special > 0) mech.push('bomb');
  if (layout?.some((r) => r.includes('.'))) mech.push('shape');
  lv.mechanics = mech;
  return lv;
}

/** 关卡 JSON → 关卡 */
export function parseLevel(raw: unknown): { level: DemoLevel | null; issues: ImportIssue[] } {
  const issues: ImportIssue[] = [];
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { level: null, issues: [{ level: 'error', where: '?', msg: '一关要是一个 JSON 对象' }] };
  const o = raw as Record<string, unknown>;
  const where = `第 ${String(o.id ?? '?')} 关`;
  return { level: finish(o, issues, where), issues };
}

/**
 * 解析目标的简写：「0:20 1:15 crate:6」= 颜色 0 收 20 块、颜色 1 收 15 块、砸 6 个木箱（数值表 CSV 里用，docs/levels-format.md）
 */
export function parseGoals(s: string): { goals: Record<string, number>[]; bad: string[] } {
  const goals: Record<string, number>[] = [];
  const bad: string[] = [];
  for (const part of s.split(/[\s;|]+/).filter(Boolean)) {
    const m = /^(crate|[0-5rbygpo]):(\d+)$/i.exec(part);
    if (!m) {
      bad.push(part);
      continue;
    }
    const k = m[1].toLowerCase();
    const n = Number(m[2]);
    if (k === 'crate') goals.push({ crate: n });
    else goals.push({ color: k in CHAR_CELL ? CHAR_CELL[k] : Number(k), count: n });
  }
  return { goals, bad };
}

/**
 * 玩法数值表的一行 → 一关：没给 layout 时，crates 列给几个木箱就按种子撒在下半部分；goals 可以是简写字符串或数组
 */
export function fromParams(row: Record<string, unknown>, seed: number): { level: DemoLevel | null; issues: ImportIssue[] } {
  const issues: ImportIssue[] = [];
  const where = `第 ${String(row.id ?? '?')} 关`;
  const o: Record<string, unknown> = { ...row, seed: row.seed !== undefined && row.seed !== '' ? row.seed : seed };
  if (typeof o.goals === 'string') {
    const { goals, bad } = parseGoals(o.goals);
    if (bad.length) issues.push({ level: 'error', where, msg: `goals 写法不对：${bad.join(' ')}（例：0:20 1:15 crate:6）` });
    o.goals = goals;
  }
  if (typeof o.layout === 'string') o.layout = o.layout.split(/[/\n]/).filter((r) => r.trim() !== '');
  const crates = num(o.crates) ?? 0;
  if (crates > 0 && o.layout === undefined) {
    const w = num(o.w) ?? DEFAULTS.w;
    const h = num(o.h) ?? DEFAULTS.h;
    const grid = Array.from({ length: h }, () => Array.from({ length: w }, () => '?'));
    let a = (Number(o.seed) >>> 0) ^ 0x5bd1e995;
    const spots: [number, number][] = [];
    for (let y = Math.floor(h / 2); y < h; y++) for (let x = 0; x < w; x++) spots.push([x, y]);
    for (let j = spots.length - 1; j > 0; j--) {
      const [na, r] = rngStep(a);
      a = na;
      const k = Math.floor(r * (j + 1));
      const t = spots[j];
      spots[j] = spots[k];
      spots[k] = t;
    }
    for (const [x, y] of spots.slice(0, Math.min(crates, spots.length))) grid[y][x] = '#';
    o.layout = grid.map((r) => r.join(''));
    const goals = (o.goals as Record<string, number>[] | undefined) ?? [];
    if (!goals.some((x) => x.crate !== undefined)) goals.push({ crate: Math.min(crates, spots.length) });
    o.goals = goals;
  }
  if (issues.length) return { level: null, issues };
  return { level: finish(o, issues, where), issues };
}

/**
 * 像素图 → 关卡（docs/levels-format.md 第 3 节）：一个像素一格（图大了先由导入工具按格子数缩小、取每格的众数颜色）；
 * 透明 = 空洞，很暗的颜色（亮度 < 40）= 木箱，其余按最近的示例玩法颜色归类。
 * 目标没给就自动定：出现最多的两种颜色各收「开局块数」那么多，有木箱就全砸；步数没给按格子数 / 3
 */
export function fromPixels(grid: PixelGrid, opts: Record<string, unknown>): { level: DemoLevel | null; issues: ImportIssue[] } {
  const issues: ImportIssue[] = [];
  const where = `像素图（第 ${String(opts.id ?? '?')} 关）`;
  if (grid.w < MIN_SIDE || grid.h < MIN_SIDE || grid.w > MAX_W || grid.h > MAX_H) {
    issues.push({ level: 'error', where, msg: `格子 ${grid.w}×${grid.h} 超出范围（${MIN_SIDE}–${MAX_W} 宽、${MIN_SIDE}–${MAX_H} 高）；导入时用 --cols/--rows 缩到合适大小` });
    return { level: null, issues };
  }
  // 调色板 → 格子字符
  const map: string[] = grid.palette.map((p) => {
    const [r, g, b] = [parseInt(p.hex.slice(1, 3), 16), parseInt(p.hex.slice(3, 5), 16), parseInt(p.hex.slice(5, 7), 16)];
    if (r * 0.299 + g * 0.587 + b * 0.114 < 40) return '#';
    let best = 0;
    let bd = Infinity;
    DEMO_COLORS.forEach((c, i) => {
      const d = distance(p.hex, c);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return String(best);
  });
  const used = new Map<number, number>();
  for (const c of grid.cells) if (c >= 0 && map[c] !== '#') used.set(Number(map[c]), (used.get(Number(map[c])) ?? 0) + 1);
  // 用到的颜色按出现次数重新编号 0..k-1（关卡颜色要从 0 连续）
  const order = Array.from(used.entries()).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const maxColors = num(opts.colors) ?? Math.max(3, Math.min(MAX_COLORS, order.length));
  const renum = new Map<number, number>();
  order.forEach(([c], i) => renum.set(c, Math.min(i, maxColors - 1)));
  if (order.length > maxColors) issues.push({ level: 'warn', where, msg: `图里有 ${order.length} 种颜色，超出的并进第 ${maxColors} 种` });
  const rows: string[] = [];
  const counts = new Array<number>(MAX_COLORS).fill(0);
  let crates = 0;
  for (let y = 0; y < grid.h; y++) {
    let r = '';
    for (let x = 0; x < grid.w; x++) {
      const c = grid.cells[y * grid.w + x];
      if (c < 0) r += '.';
      else if (map[c] === '#') {
        r += '#';
        crates++;
      } else {
        const k = renum.get(Number(map[c])) ?? 0;
        counts[k]++;
        r += String(k);
      }
    }
    rows.push(r);
  }
  const cells = rows.join('').replace(/\./g, '').length;
  let goals: unknown = opts.goals;
  if (typeof goals === 'string') {
    const p = parseGoals(goals);
    if (p.bad.length) issues.push({ level: 'error', where, msg: `goals 写法不对：${p.bad.join(' ')}` });
    goals = p.goals;
  }
  if (!goals) {
    const top = counts
      .map((n, c) => [c, n] as [number, number])
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2);
    goals = top.map(([c, n]) => ({ color: c, count: n }));
    if (crates > 0) (goals as Record<string, number>[]).push({ crate: crates });
  }
  const raw: Record<string, unknown> = {
    id: opts.id ?? 1,
    kind: opts.kind ?? 'normal',
    w: grid.w,
    h: grid.h,
    colors: Math.max(2, Math.min(maxColors, order.length || 2)),
    moves: opts.moves ?? Math.max(10, Math.round(cells / 3)),
    goals,
    layout: rows,
    special: opts.special ?? DEFAULTS.special,
    seed: opts.seed ?? undefined,
  };
  if (opts.pass !== undefined) raw.pass = opts.pass;
  if (opts.coins !== undefined) raw.coins = opts.coins;
  if (issues.some((x) => x.level === 'error')) return { level: null, issues };
  return { level: finish(raw, issues, where), issues };
}

/** 关卡写成 JSON 时的字段顺序（人看着顺） */
export function levelToJson(lv: DemoLevel): Record<string, unknown> {
  const o: Record<string, unknown> = { id: lv.id, kind: lv.kind, seed: lv.seed, w: lv.w, h: lv.h, colors: lv.colors, moves: lv.moves, goals: lv.goals.map((g) => (g.kind === 'crate' ? { crate: g.count } : { color: g.color, count: g.count })) };
  if (lv.layout) o.layout = lv.layout;
  o.special = lv.special;
  o.revive = lv.revive;
  o.star3 = lv.star3;
  o.star2 = lv.star2;
  if (lv.reward) o.reward = lv.reward;
  if (lv.pass !== undefined) o.pass = lv.pass;
  if (lv.mechanics?.length) o.mechanics = lv.mechanics;
  if (lv.solution) o.solution = lv.solution;
  return o;
}
