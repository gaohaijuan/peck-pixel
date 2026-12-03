// ./run.sh level-import <文件> [选项]：把主人填的玩法数值表 / 关卡数据 / 像素图校验后生成关卡（docs/levels-format.md）。
//   .csv            玩法数值表：一行一关（列名见文档），按种子展开
//   .json           关卡数据：一关一个对象（数组，或 {"levels": [...]}，或 {"params": [...]} = 数值表的 JSON 写法）
//   .png            像素图转关卡：按颜色量化成格子（--cols/--rows 缩放，--id 关号，--moves、--goals、--pass 可选）
// 选项：--pick 导入后按目标过关率挑种子（同 level-pick）；--dry 只校验不写；--from N 把表里的关号整体挪到从 N 开始。
// 每关都要找到参考解（高手机器人打得过）才写；有一处错误就整批不写，打印全部问题。
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import type { ImportIssue, LevelBase } from '../../assets/scripts/core/gameplay';
import { mergeIndex, parseCsv, quantizePixels, typedRow } from '../../assets/scripts/core/levels/table';
import { findSolution, parseArgs, readIndex, REPO, rules, writeIndex, writeLevel } from './common';
import { pickLevel } from './pick';

export interface ImportReport {
  levels: LevelBase[];
  issues: ImportIssue[];
}

/** 读一个文件，转成关卡（不写盘）。纯函数式：给文本/像素进来，出关卡和问题 */
export function levelsFromCsv(text: string, shift = 0): ImportReport {
  const { rows, errors } = parseCsv(text);
  const issues: ImportIssue[] = errors.map((msg) => ({ level: 'error', where: 'CSV', msg }));
  const levels: LevelBase[] = [];
  rows.forEach((row, i) => {
    const o = typedRow(row);
    if (o.id === undefined) {
      issues.push({ level: 'error', where: `CSV 第 ${i + 2} 行`, msg: '缺 id 列' });
      return;
    }
    o.id = Number(o.id) + shift;
    const seed = ((Number(o.id) * 7919 + 13) >>> 0) as number;
    const r = rules.fromParams(o, seed);
    issues.push(...r.issues);
    if (r.level) levels.push(r.level);
  });
  return { levels, issues };
}

export function levelsFromJson(raw: unknown, shift = 0): ImportReport {
  const issues: ImportIssue[] = [];
  const levels: LevelBase[] = [];
  const obj = raw as Record<string, unknown>;
  const params = obj && !Array.isArray(obj) && Array.isArray(obj.params) ? (obj.params as Record<string, unknown>[]) : null;
  const list: unknown[] = Array.isArray(raw) ? raw : obj && Array.isArray(obj.levels) ? (obj.levels as unknown[]) : params ? [] : [raw];
  for (const p of params ?? []) {
    const o = { ...p, id: Number(p.id) + shift };
    const r = rules.fromParams(o, ((Number(o.id) * 7919 + 13) >>> 0) as number);
    issues.push(...r.issues);
    if (r.level) levels.push(r.level);
  }
  for (const item of list) {
    const o = { ...(item as Record<string, unknown>) };
    if (typeof o.id === 'number') o.id += shift;
    const r = rules.parseLevel(o);
    issues.push(...r.issues);
    if (r.level) levels.push(r.level);
  }
  return { levels, issues };
}

export async function levelsFromPng(file: string, opt: Record<string, string | true>): Promise<ImportReport> {
  const img = sharp(readFileSync(file)).ensureAlpha();
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  const cols = Number(opt.cols ?? info.width);
  const rows = Number(opt.rows ?? info.height);
  const grid = quantizePixels(data, info.width, info.height, cols, rows, Number(opt.merge ?? 48));
  const o: Record<string, unknown> = {};
  for (const k of ['id', 'moves', 'colors', 'special', 'pass', 'coins', 'seed']) if (typeof opt[k] === 'string') o[k] = Number(opt[k]);
  if (typeof opt.goals === 'string') o.goals = opt.goals;
  if (typeof opt.kind === 'string') o.kind = opt.kind;
  if (o.id === undefined) o.id = readIndex().total + 1;
  const r = rules.fromPixels(grid, o);
  return { levels: r.level ? [r.level] : [], issues: r.issues };
}

export async function readAny(file: string, opt: Record<string, string | true>): Promise<ImportReport> {
  const shift = typeof opt.from === 'string' ? Number(opt.from) - 1 : 0;
  const ext = extname(file).toLowerCase();
  if (ext === '.csv' || ext === '.tsv' || ext === '.txt') return levelsFromCsv(readFileSync(file, 'utf8'), shift);
  if (ext === '.json') return levelsFromJson(JSON.parse(readFileSync(file, 'utf8')), shift);
  if (ext === '.png') return levelsFromPng(file, opt);
  return { levels: [], issues: [{ level: 'error', where: file, msg: `不认识的文件类型 ${ext}（要 .csv / .json / .png）` }] };
}

async function main(): Promise<void> {
  const { pos, opt } = parseArgs(process.argv.slice(2));
  const file = pos[0];
  if (!file) {
    console.error('用法: ./run.sh level-import <数值表.csv | 关卡.json | 像素图.png> [--pick] [--dry] [--from N] [--id N --cols C --rows R --moves M --goals "0:20 1:15"]');
    process.exit(2);
  }
  const rep = await readAny(file, opt);
  const ids = new Set<number>();
  for (const lv of rep.levels) {
    if (ids.has(lv.id)) rep.issues.push({ level: 'error', where: `第 ${lv.id} 关`, msg: '关号重复' });
    ids.add(lv.id);
  }
  // 可解：每关找参考解（关卡自带的先重放，过不了再找）
  const out: LevelBase[] = [];
  for (const lv of rep.levels) {
    let level = lv;
    if (opt.pick === true) {
      const r = pickLevel(lv);
      if (!r) {
        rep.issues.push({ level: 'error', where: `第 ${lv.id} 关`, msg: '挑候选时全都找不到参考解：多给步数或少一点目标' });
        continue;
      }
      level = r.level;
      console.log(`  第 ${lv.id} 关挑候选：随手玩 ${(r.rate * 100).toFixed(0)}%（目标 ${(r.target * 100).toFixed(0)}%）`);
    } else {
      const sol = findSolution(lv);
      if (!sol) {
        rep.issues.push({ level: 'error', where: `第 ${lv.id} 关`, msg: '高手机器人 96 局都没打过：多给步数、少一点目标或少一种颜色' });
        continue;
      }
      level = { ...lv, solution: sol };
    }
    out.push(level);
  }
  const errs = rep.issues.filter((i) => i.level === 'error');
  for (const i of rep.issues) console.log(`${i.level === 'error' ? '✗' : '!'} ${i.where}：${i.msg}`);
  if (errs.length) {
    console.error(`✗ ${errs.length} 处错误，什么都没写（改好再导一次）`);
    process.exit(1);
  }
  if (opt.dry === true) {
    console.log(`✓ 校验通过 ${out.length} 关（--dry，没写文件）`);
    return;
  }
  const ix = readIndex();
  // 关号要接得上：新关不能跳号
  const merged = mergeIndex(ix, out.map((l) => ({ id: l.id, kind: l.kind, pass: l.pass, mechanics: l.mechanics })));
  const gap = merged.levels.findIndex((l, i) => l.id !== i + 1);
  if (gap >= 0) {
    console.error(`✗ 导入后第 ${gap + 1} 关缺了（关号要从 1 起连续）：用 --from 指定起始关号`);
    process.exit(1);
  }
  for (const lv of out) writeLevel(lv);
  writeIndex(merged);
  execFileSync('node', [join(REPO, 'tools/cocos/meta.mjs')], { stdio: 'ignore' });
  console.log(`✓ 导入 ${out.length} 关（共 ${merged.total} 关）→ client/assets/resources/config/game/levels/；接着可以 ./run.sh level-verify、./run.sh level-pick --probe、./run.sh tuner`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
