// ./run.sh level-verify [起] [止]：每关的文件都在、能读、参考解重放能过、单局时长不超上限；索引和文件对得上。CI 也跑。
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { validateIndex } from '../../assets/scripts/core/levels/table';
import { levelPath, parseArgs, readIndex, readLevel, rules } from './common';

export function verify(from?: number, to?: number): string[] {
  const ix = readIndex();
  const bad: string[] = validateIndex(ix);
  if (ix.game !== rules.id) bad.push(`索引是玩法「${ix.game}」的，玩法块是「${rules.id}」：换了玩法要重新导入关卡`);
  const a = from ?? 1;
  const b = to ?? ix.total;
  for (let id = a; id <= b; id++) {
    if (!existsSync(levelPath(id))) {
      bad.push(`第 ${id} 关没有文件`);
      continue;
    }
    let lv;
    try {
      lv = readLevel(id);
    } catch (e) {
      bad.push(e instanceof Error ? e.message : String(e));
      continue;
    }
    const entry = ix.levels[id - 1];
    if (entry && entry.kind !== lv.kind) bad.push(`第 ${id} 关：索引说是 ${entry.kind}，文件里是 ${lv.kind}`);
    if (!Array.isArray(lv.solution) || lv.solution.length === 0) {
      bad.push(`第 ${id} 关没有参考解（重新 level-import 或 level-pick）`);
      continue;
    }
    // 重放
    const s = rules.newState(lv);
    let ok = true;
    for (let i = 0; i < lv.solution.length; i++) {
      if (rules.status(s) !== 'playing' || rules.apply(s, lv.solution[i]).length === 0) {
        bad.push(`第 ${id} 关：参考解第 ${i + 1} 步走不通`);
        ok = false;
        break;
      }
    }
    if (ok && rules.status(s) !== 'won') bad.push(`第 ${id} 关：参考解走完没过关`);
    const cap = ix.pace[lv.kind];
    const sec = rules.paceSeconds(lv, { won: true, moves: lv.solution, progress: 1 });
    if (cap && sec > cap) bad.push(`第 ${id} 关：估计 ${Math.round(sec)} 秒，超过 ${lv.kind} 关上限 ${cap} 秒`);
  }
  return bad;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { pos } = parseArgs(process.argv.slice(2));
  const bad = verify(pos[0] ? Number(pos[0]) : undefined, pos[1] ? Number(pos[1]) : undefined);
  if (bad.length) {
    for (const b of bad) console.error(`✗ ${b}`);
    process.exit(1);
  }
  console.log(`✓ ${readIndex().total} 关全部可解（按参考解重放）`);
}
