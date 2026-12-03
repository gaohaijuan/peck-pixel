// ./run.sh level-pick [起] [止] [--probe] [--dry] [--trials 60] [--candidates 12]：挑候选（基准 02 第 3b 节）。
// 每关换种子生成十几个候选（关卡里写死了 seed 或 layout 全部写死的不换），随手玩机器人各打几十局，
// 离目标最近的 3 个换一组种子复量（不复量会偏向碰巧的那几局），挑最近的写回关卡文件（带新的参考解）。
// --probe 只量现状不改；--dry 算出来不写。
import { pathToFileURL } from 'node:url';
import type { LevelBase } from '../../assets/scripts/core/gameplay';
import { defaultTarget } from '../../assets/scripts/core/levels/table';
import { findSolution, measure, parseArgs, readIndex, readLevel, rules, writeLevel } from './common';

export interface PickResult {
  level: LevelBase;
  rate: number;
  target: number;
  changed: boolean;
}

/** 给一关挑种子；fixed = 种子不能换（摆法全写死了也一样，换种子只影响补块） */
export function pickLevel(lv: LevelBase, opts: { trials?: number; candidates?: number; fixed?: boolean } = {}): PickResult | null {
  const trials = opts.trials ?? 60;
  const target = lv.pass ?? defaultTarget(lv.id, lv.kind);
  const base = measure(lv, 'casual', trials, 50_000);
  if (opts.fixed) return { level: lv, rate: base.rate, target, changed: false };
  const cands: { lv: LevelBase; rate: number }[] = [{ lv, rate: base.rate }];
  const n = opts.candidates ?? 12;
  for (let k = 1; k < n; k++) {
    const seed = (lv.seed * 31 + k * 7_777_777 + 12_345) >>> 0;
    const c = rules.reroll ? rules.reroll(lv, k) : { ...lv, seed };
    if (!c) continue;
    cands.push({ lv: c, rate: measure(c, 'casual', trials, 50_000).rate });
  }
  cands.sort((a, b) => Math.abs(a.rate - target) - Math.abs(b.rate - target));
  // 复量：前 3 个换一组种子（出题和验收用两批不同的种子）
  const top = cands.slice(0, 3).map((c) => ({ lv: c.lv, rate: (measure(c.lv, 'casual', trials * 2, 90_000).rate * 2 + c.rate) / 3 }));
  top.sort((a, b) => Math.abs(a.rate - target) - Math.abs(b.rate - target));
  for (const c of top) {
    const sol = findSolution(c.lv);
    if (!sol) continue;
    return { level: { ...c.lv, solution: sol }, rate: c.rate, target, changed: c.lv.seed !== lv.seed || !lv.solution };
  }
  return null;
}

function main(): void {
  const { pos, opt } = parseArgs(process.argv.slice(2));
  const ix = readIndex();
  const from = Number(pos[0] ?? 1);
  const to = Number(pos[1] ?? ix.total);
  const probe = opt.probe === true;
  const dry = opt.dry === true;
  const trials = Number(opt.trials ?? 60);
  let off = 0;
  for (let id = from; id <= to; id++) {
    const lv = readLevel(id);
    const target = lv.pass ?? defaultTarget(id, lv.kind);
    if (probe) {
      const m = measure(lv, 'casual', trials * 2, 90_000);
      const e = measure(lv, 'expert', Math.max(10, trials / 3), 90_000);
      const flag = Math.abs(m.rate - target) > 0.1 ? '  ←' : '';
      if (flag) off++;
      console.log(`第 ${id} 关 ${lv.kind.padEnd(6)} 随手玩 ${(m.rate * 100).toFixed(0).padStart(3)}%  目标 ${(target * 100).toFixed(0)}%  高手 ${(e.rate * 100).toFixed(0)}%  平均 ${m.moves.toFixed(1)} 步${flag}`);
      continue;
    }
    const r = pickLevel(lv, { trials, fixed: false });
    if (!r) {
      console.log(`第 ${id} 关：候选都找不到参考解（调多步数或少目标）`);
      off++;
      continue;
    }
    if (Math.abs(r.rate - target) > 0.1) off++;
    console.log(`第 ${id} 关：${(r.rate * 100).toFixed(0)}%（目标 ${(target * 100).toFixed(0)}%）${r.changed ? `，种子换成 ${r.level.seed}` : ''}`);
    if (!dry && r.changed) writeLevel(r.level);
  }
  console.log(off ? `${off} 关离目标超过 10 个点：所有候选都太易/太难就调规模（步数、目标、颜色数），别硬挑` : '✓ 全部在目标 ±10 内');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
