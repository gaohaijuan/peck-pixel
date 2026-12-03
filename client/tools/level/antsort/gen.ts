// ./run.sh level-gen [起] [止]（GAME=antsort）：蚂蚁搬糖出题。
// 每关：读格子画（levels/pixel/<figure>.txt，pixel_sheet.py 转的）→ 外面加一圈纯黑轮廓 → 出题器按目标过关率排托盘
// （game/antsort/rules/gen.ts）→ 换一批种子验收（随手玩在目标 ±tol、乱点和呆板点法压在上限下、推演不比随手玩差）
// → 找参考解 → 写题面 config/game/antsort/levels/level_XXXX.json、索引 levels.json、实测表 levels/antsort/report.md。
// 验收不过换种子重排（最多 attempts 次），都不过就留最接近的一副并在实测表里标出来（docs/level-art.md 第 3 节：画不够难先改画）。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { mergeIndex } from '../../../assets/scripts/core/levels/table';
import type { LevelKind } from '../../../assets/scripts/core/gameplay';
import { roteWins } from '../../../assets/scripts/game/antsort/rules/bots';
import { Game } from '../../../assets/scripts/game/antsort/rules/game';
import { generateTray, randomCap, roteCap, type GenParams } from '../../../assets/scripts/game/antsort/rules/gen';
import { colorsUsed, compileLevel, validateLevel } from '../../../assets/scripts/game/antsort/rules/level';
import { play } from '../../../assets/scripts/game/antsort/rules/index';
import type { AntLevel } from '../../../assets/scripts/game/antsort/rules/types';
import { CLIENT, GAME, REPO, findSolution, parseArgs, readIndex, writeIndex, writeLevel } from '../common';

interface Defaults extends Omit<GenParams, 'pass' | 'seed'> {
  outline: boolean;
  verifyRuns: { casual: number; expert: number; random: number };
  tol: number;
  attempts: number;
}
interface Entry extends Partial<Defaults> {
  id: number;
  figure: string;
  kind?: LevelKind;
  pass: number;
  seed?: number;
  mechanics?: string[];
  /** 换色（加轮廓之前）：{"b": "a"} = 画里的黑换成棕。大部件不能用墨色（黑轮子和黑轮廓连成一片像个洞，docs/level-art.md 第 2 节） */
  recolor?: Record<string, string>;
}
interface GenFile {
  pace?: { normal: number; hard: number; boss: number };
  defaults: Defaults;
  levels: Entry[];
}

/** 外面加一圈纯黑（b）轮廓：画四周各扩一格，挨着造型（八邻）的空格变成黑 */
export function addOutline(art: string[], ink = 'b'): string[] {
  const h = art.length + 2;
  const w = (art[0]?.length ?? 0) + 2;
  const at = (x: number, y: number): string => art[y - 1]?.[x - 1] ?? '.';
  const out: string[] = [];
  for (let y = 0; y < h; y++) {
    let row = '';
    for (let x = 0; x < w; x++) {
      let ch = at(x, y);
      if (ch === '.') {
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && at(x + dx, y + dy) !== '.') near = true;
        if (near) ch = ink;
      }
      row += ch;
    }
    out.push(row);
  }
  return out;
}

function readArt(figure: string): string[] {
  return readFileSync(join(REPO, 'levels/pixel', `${figure}.txt`), 'utf8')
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.length);
}

interface Verified {
  casual: number;
  early: number;
  expert: number;
  random: number;
  rote: number;
}

function verifyRates(lv: AntLevel, d: Defaults): Verified {
  let won = 0;
  let early = 0;
  for (let i = 0; i < d.verifyRuns.casual; i++) {
    const r = play(lv, 'casual', 500000 + i);
    if (r.won) won++;
    else if (r.progress < d.earlyAt) early++;
  }
  let ex = 0;
  for (let i = 0; i < d.verifyRuns.expert; i++) if (play(lv, 'expert', 600000 + i).won) ex++;
  let rnd = 0;
  for (let i = 0; i < d.verifyRuns.random; i++) if (play(lv, 'random', 700000 + i).won) rnd++;
  const lose = d.verifyRuns.casual - won;
  return {
    casual: won / d.verifyRuns.casual,
    early: lose ? early / lose : 0,
    expert: ex / d.verifyRuns.expert,
    random: rnd / d.verifyRuns.random,
    rote: roteWins(() => new Game(compileLevel(lv))),
  };
}

function problems(v: Verified, p: GenParams, d: Defaults, hard: boolean): string[] {
  const out: string[] = [];
  const tutorial = p.pass >= p.tutorialPass;
  if (tutorial ? v.casual < p.pass - 0.02 : Math.abs(v.casual - p.pass) > d.tol) out.push(`随手玩 ${pct(v.casual)}，目标 ${pct(p.pass)}${tutorial ? '' : ` ±${pct(d.tol)}`}`);
  if (v.random > randomCap(p)) out.push(`乱点 ${pct(v.random)}，上限 ${pct(randomCap(p))}`);
  if (v.rote > roteCap(p)) out.push(`呆板点法能过 ${v.rote} 种`);
  if (v.expert + 0.05 < v.casual) out.push(`推演 ${pct(v.expert)} 比随手玩还低（靠运气）`);
  if (hard && v.early > d.earlyMax) out.push(`输得太早：${pct(v.early)} 的输局在搬完 ${pct(d.earlyAt)} 前堵死`);
  return out;
}

const pct = (x: number): string => `${Math.round(x * 100)}%`;

function main(): void {
  if (GAME !== 'antsort') throw new Error('蚂蚁搬糖的出题器：GAME=antsort ./run.sh level-gen');
  const cfg = JSON.parse(readFileSync(join(CLIENT, 'assets/resources/config/game/antsort/gen.json'), 'utf8')) as GenFile;
  const { pos } = parseArgs(process.argv.slice(2));
  const from = pos[0] ? Number(pos[0]) : 1;
  const to = pos[1] ? Number(pos[1]) : pos[0] ? from : Infinity;
  const rows: string[] = [];
  let ix = readIndex();
  ix.game = 'antsort';
  if (cfg.pace) ix.pace = cfg.pace;
  for (const e of cfg.levels) {
    if (e.id < from || e.id > to) continue;
    const d: Defaults = { ...cfg.defaults, ...e } as Defaults;
    const kind: LevelKind = e.kind ?? 'normal';
    const hard = kind !== 'normal';
    let art = readArt(e.figure);
    if (e.recolor) art = art.map((row) => row.replace(/./g, (ch) => e.recolor?.[ch] ?? ch));
    if (d.outline) art = addOutline(art);
    const name = e.figure.split('/').pop()!.replace(/_\d+$/, '');
    const base: AntLevel = { id: e.id, kind, seed: e.seed ?? e.id * 101, name, art, tray: [], pass: e.pass };
    if (e.mechanics?.length) base.mechanics = e.mechanics;
    let best: { lv: AntLevel; v: Verified; bad: string[] } | null = null;
    const t0 = Date.now();
    for (let k = 0; k < d.attempts; k++) {
      const p: GenParams = { ...d, pass: e.pass, seed: base.seed + k * 7919 };
      const { tray } = generateTray(base, p, hard);
      const lv: AntLevel = { ...base, tray };
      const errs = validateLevel(lv);
      if (errs.length) throw new Error(`第 ${e.id} 关排出来的托盘不对：${errs.join('；')}`);
      const v = verifyRates(lv, d);
      const bad = problems(v, p, d, hard);
      const score = (x: Verified): number => Math.abs(x.casual - e.pass);
      if (!best || (bad.length === 0 && best.bad.length > 0) || (bad.length === best.bad.length && score(v) < score(best.v))) best = { lv, v, bad };
      if (bad.length === 0) break;
    }
    const lv = best!.lv;
    const sol = findSolution(lv);
    if (!sol) throw new Error(`第 ${e.id} 关找不到参考解`);
    lv.solution = sol as number[];
    writeLevel(lv);
    ix = mergeIndex(ix, [{ id: lv.id, kind, pass: e.pass, mechanics: lv.mechanics }]);
    const cells = art.reduce((s, r) => s + r.replace(/\./g, '').length, 0);
    const crates = lv.tray.reduce((s, c) => s + c.length, 0);
    const v = best!.v;
    const flag = best!.bad.length ? `✗ ${best!.bad.join('；')}` : '✓';
    console.log(`第 ${lv.id} 关 ${name}：${art[0].length}×${art.length}、${cells} 块、${colorsUsed(lv)} 色、${crates} 盒；随手玩 ${pct(v.casual)}（目标 ${pct(e.pass)}）推演 ${pct(v.expert)} 乱点 ${pct(v.random)} 呆板 ${v.rote}/6 ${flag}（${((Date.now() - t0) / 1000).toFixed(1)} 秒）`);
    rows.push(`| ${lv.id} | ${name} | ${kind} | ${art[0].length}×${art.length} | ${cells} | ${colorsUsed(lv)} | ${crates} | ${pct(e.pass)} | ${pct(v.casual)} | ${pct(v.expert)} | ${pct(v.random)} | ${v.rote}/6 | ${hard ? pct(v.early) : '—'} | ${flag} |`);
  }
  ix.total = ix.levels.length;
  writeIndex(ix);
  const report = join(REPO, 'levels/antsort/report.md');
  mkdirSync(dirname(report), { recursive: true });
  writeFileSync(
    report,
    `# 蚂蚁搬糖 · 关卡实测表\n\n由 \`GAME=antsort ./run.sh level-gen\` 生成（不要手改）。随手玩 ${cfg.defaults.verifyRuns.casual} 局、推演 ${cfg.defaults.verifyRuns.expert} 局、乱点 ${cfg.defaults.verifyRuns.random} 局，种子和出题时不同（防止托盘只对出题那批种子合适）。都不用道具。\n\n| 关 | 造型 | 类型 | 尺寸 | 块数 | 颜色 | 盒子 | 目标 | 随手玩 | 推演 | 乱点 | 呆板点法 | 早输 | 验收 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|\n${rows.join('\n')}\n`,
  );
}

main();
