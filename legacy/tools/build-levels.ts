// npm run levels
// 读 levels/src/*.json → 套公式(难度值、档位、机关)→ 生成托盘 → 验证能通关 → 机器人测难度 → 写 src/levels/levels.json
// 任何一关验证失败或不符合关卡标准,进程以非 0 退出。
// 源文件和出题版本都没变的关直接用 levels/cache.json 里上次的结果;加 --force 全部重算。
// 要重算的关分给几个子进程同时算(每个子进程:node tools/build-levels.ts --one <文件名>)。

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism, setPriority } from 'node:os';
import { join } from 'node:path';
import { roteWins, solve, winRate, winStats } from '../src/core/bots.ts';
import { Game } from '../src/core/game.ts';
import { compileLevel, validateLevel } from '../src/core/level.ts';
import type { LevelDef, LevelStats } from '../src/core/types.ts';
import { F, levelDifficulty, measuredDifficulty, mechanicsOf, tierOf } from '../src/gen/formula.ts';
import { generateTray } from '../src/gen/generator.ts';
import { checkDifficulty, checkStandard, GEN_VERSION, MEASURE_RUNS, pct, SEED_VERIFY } from '../src/gen/standard.ts';

const root = join(import.meta.dirname, '..');
const srcDir = join(root, 'levels/src');
const cachePath = join(root, 'levels/cache.json');
/** 一关排出来的托盘验收不过时,最多换几次种子重排 */
const MAX_ATTEMPTS = 6;

type Built = { def?: LevelDef; error?: string; ms: number };

/** 套公式:源文件没写的难度值、机关、教学关标记,按关卡号补上 */
function applyFormula(def: LevelDef): void {
  const plan = mechanicsOf(def.id);
  def.difficulty ??= levelDifficulty(def.id);
  def.tier = tierOf(def.difficulty);
  def.mechanics ??= plan.mechanics;
  if (!def.intro && plan.intro && def.mechanics.includes(plan.intro)) def.intro = plan.intro;
}

/** 验证这个托盘能通关,量难度。lookahead 最费时间,前几项不过就不量了(返回 null) */
function verify(def: LevelDef, last: boolean): { solution: number[]; stats: LevelStats } | null {
  const errs = validateLevel(def);
  if (errs.length) throw new Error(errs.join(';'));
  const lv = compileLevel(def);
  const make = () => new Game(lv);
  const solution = solve(make(), 20000);
  if (!solution) throw new Error('找不到不用道具的通关顺序');
  // 把解照着真打一遍,顺便量一下最多同时占几个槽位
  const g = make();
  g.emit = false;
  let peakSlots = 0;
  for (const col of solution) {
    g.runUntilQuiet();
    if (!g.pick(col)) throw new Error('通关顺序回放失败');
    peakSlots = Math.max(peakSlots, g.slots.length);
  }
  g.runUntilQuiet();
  if (g.status !== 'won') throw new Error('通关顺序回放后没有通关');

  // 验收用和出题不同的一批种子,见 standard.ts 的 SEED_VERIFY
  const cs = winStats(make, 'cautious', MEASURE_RUNS.cautious, SEED_VERIFY, F.earlyAt);
  const quick = {
    cautious: cs.rate,
    early: cs.early,
    random: winRate(make, 'random', MEASURE_RUNS.random, SEED_VERIFY),
    rote: roteWins(make),
  };
  if (!last && checkDifficulty(def.difficulty!, { ...quick, lookahead: 1 }, def.id).length) return null;
  const stats: LevelStats = {
    crates: def.tray!.reduce((s, c) => s + c.length, 0),
    bites: lv.bites.reduce((s, n) => s + n, 0),
    layers: Math.max(...make().board.layers()),
    ...quick,
    lookahead: winRate(make, 'lookahead', MEASURE_RUNS.lookahead, SEED_VERIFY),
    peakSlots,
  };
  return !last && checkDifficulty(def.difficulty!, stats, def.id).length ? null : { solution, stats };
}

/** 一关从头做到尾:套公式 → 排托盘(验收不过就换种子重排)→ 结果写回 def */
function build(def: LevelDef): void {
  applyFormula(def);
  if (def.tray) {
    Object.assign(def, verify(def, true));
    return;
  }
  let lastError: unknown;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      const gen = generateTray(def, attempt);
      def.tray = gen.tray;
      const ok = verify(def, attempt === MAX_ATTEMPTS - 1);
      if (ok) {
        // 记下实际用的种子:同一份源文件 + 这个种子,永远排出这个托盘
        def.gen = { ...def.gen, seed: gen.seed };
        Object.assign(def, ok);
        return;
      }
    } catch (e) {
      lastError = e;
    }
    delete def.tray;
  }
  throw lastError ?? new Error('排不出合格的托盘');
}

function buildFile(file: string): Built {
  const t0 = Date.now();
  try {
    const def = JSON.parse(readFileSync(join(srcDir, file), 'utf8')) as LevelDef;
    build(def);
    return { def, ms: Date.now() - t0 };
  } catch (e) {
    return { error: (e as Error).message, ms: Date.now() - t0 };
  }
}

// ───────── 子进程:只算一关,结果用一行 JSON 打到标准输出 ─────────
const one = process.argv.indexOf('--one');
if (one >= 0) {
  process.stdout.write(JSON.stringify(buildFile(process.argv[one + 1])) + '\n');
  process.exit(0);
}

// ───────── 主进程 ─────────
const force = process.argv.includes('--force');
const cache: Record<string, LevelDef> = !force && existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
const nextCache: Record<string, LevelDef> = {};
const files = readdirSync(srcDir)
  .filter((f) => f.endsWith('.json'))
  .sort();
const hashOf = (file: string): string => createHash('sha1').update(`${GEN_VERSION}\n${readFileSync(join(srcDir, file), 'utf8')}`).digest('hex');

const results = new Map<string, Built & { cached?: boolean }>();
const todo: string[] = [];
for (const file of files) {
  const def = cache[hashOf(file)];
  if (def) results.set(file, { def, ms: 0, cached: true });
  else todo.push(file);
}

function report(file: string): void {
  const r = results.get(file)!;
  if (!r.def) {
    console.log(`✗ ${file}: ${r.error}  (${r.ms}ms)`);
    return;
  }
  const def = r.def;
  const stats = def.stats!;
  const lv = compileLevel(def);
  const issues = checkStandard(def, stats);
  console.log(
    `${issues.length ? '✗' : '✓'} 第 ${String(def.id).padStart(3)} 关 ${def.name.padEnd(5, '　')} ${def.tier}  难度 ${String(def.difficulty).padStart(2)}→实测 ${String(Math.round(measuredDifficulty(stats.cautious))).padStart(2)}  ` +
      `${lv.w}×${lv.h}  ${lv.colors.length - 1} 色  ${stats.layers} 层  ${stats.bites} 块  ${stats.crates} 盒  ` +
      `谨慎 ${pct(stats.cautious)}  推演 ${pct(stats.lookahead)}  乱点 ${pct(stats.random)}  呆板 ${stats.rote}/6  最多占 ${stats.peakSlots} 窝  (${r.cached ? '缓存' : `${r.ms}ms`})`,
  );
  for (const s of issues) console.log(`    · ${s}`);
}

// 没缓存的关分给子进程算,算完一关报一关
// 252 跑在主人电脑的 Docker 里,和别的会话共用 CPU:最多 4 个子进程,优先级调到最低(子进程继承)
const jobs = Math.max(1, Math.min(todo.length, availableParallelism() - 1, 4));
try {
  setPriority(19);
} catch {
  // 没权限调优先级就算了
}
if (todo.length) console.log(`要重排 ${todo.length} 关,${jobs} 个进程同时算……`);
let next = 0;
await Promise.all(
  Array.from({ length: jobs }, async () => {
    while (next < todo.length) {
      const file = todo[next++];
      const r = await new Promise<Built>((resolve) => {
        execFile(process.execPath, [import.meta.filename, '--one', file], { maxBuffer: 1 << 26 }, (err, stdout) => {
          try {
            resolve(JSON.parse(stdout) as Built);
          } catch {
            resolve({ error: `子进程出错:${err?.message ?? stdout.slice(0, 200)}`, ms: 0 });
          }
        });
      });
      results.set(file, r);
      report(file);
    }
  }),
);

console.log(todo.length ? '\n全部关卡:' : '');
const out: LevelDef[] = [];
let failed = 0;
for (const file of files) {
  const r = results.get(file)!;
  if (todo.length === 0 || r.cached) report(file);
  if (!r.def) {
    failed++;
    continue;
  }
  nextCache[hashOf(file)] = r.def;
  if (checkStandard(r.def, r.def.stats!).length) failed++;
  out.push(r.def);
}

out.sort((a, b) => a.id - b.id);
out.forEach((def, i) => {
  if (def.id !== i + 1) {
    failed++;
    console.log(`✗ 关卡编号不连续:第 ${i + 1} 个文件的 id 是 ${def.id}`);
  }
});
writeFileSync(join(root, 'src/levels/levels.json'), JSON.stringify(out) + '\n');
writeFileSync(cachePath, JSON.stringify(nextCache) + '\n');
console.log(`\n写入 src/levels/levels.json:${out.length} 关${failed ? `,${failed} 处有问题` : ',全部通过'}`);
process.exit(failed ? 1 : 0);
