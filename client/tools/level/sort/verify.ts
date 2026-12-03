// 关卡校验（./run.sh level-verify [起] [止]）：每一关的题面文件都在、按参考解走一定能过（含降档变体）。CI 也跑。
// 题面由 ./run.sh level-gen 按 config/game/sort/gen.json 生成（CLAUDE.md：进包的关卡必须可解）。
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { LevelsConfig } from '../../../assets/scripts/core/sort/config';
import { estimateSeconds, kindOf, levelFileName, paceLimit } from '../../../assets/scripts/core/sort/level';
import * as Rules from '../../../assets/scripts/core/sort/rules';
import { GameState, Status } from '../../../assets/scripts/core/sort/rules';
import type { SortLevel } from '../../../assets/scripts/core/sort/types';

// 排序玩法的配置都在 config/game/sort/（出题参数 gen.json、题面 levels/、特殊挑战 special/）；经济表还是外壳那份
const SHELL = join(dirname(fileURLToPath(import.meta.url)), '../../../assets/resources/config');
const CONFIG = join(SHELL, 'game/sort');
const cfg = JSON.parse(readFileSync(join(CONFIG, 'gen.json'), 'utf8')) as LevelsConfig;
const [from = 1, to = cfg.total] = process.argv.slice(2).map(Number);

/** 按参考解走一遍，过了返回 ''，没过返回原因 */
export function replay(lv: SortLevel, extra: number): string {
  const s = GameState.fromLevel(lv, extra);
  for (let i = 0; i < lv.ref.length; i++) {
    const [a, b, c] = lv.ref[i];
    if (Rules.move(s, a, b, c).length === 0) return `第 ${i + 1} 步走不了`;
  }
  return s.status === Status.WON ? '' : `走完参考解还差 ${s.target - s.done} 盆`;
}

let bad = 0;
const slow: string[] = [];
const t0 = Date.now();
let files = 0;
for (let id = from; id <= to; id++) {
  // 默认题 + levels.json 的 tiers 里单独有参数的那几档（docs/01 2.4）
  const tiers = Object.entries(cfg.tiers?.[String(id)] ?? {})
    .filter(([, v]) => v !== 1)
    .map(([k]) => Number(k));
  for (const tier of [1, ...tiers]) check(id, tier);
}

/** 校验第 id 关第 tier 档的题面文件 */
function check(id: number, tier: number): void {
  const name = tier > 1 ? `第 ${id} 关第 ${tier} 档` : `第 ${id} 关`;
  const file = join(CONFIG, 'levels', `${levelFileName(id, tier)}.json`);
  if (!existsSync(file)) {
    bad++;
    console.log(`✗ ${name}没有题面文件（./run.sh level-gen ${id} ${id}）`);
    return;
  }
  files++;
  const lv = JSON.parse(readFileSync(file, 'utf8')) as SortLevel;
  if (lv.id !== id || lv.kind !== kindOf(cfg, id)) {
    bad++;
    console.log(`✗ ${name}题面的关号或类型和 levels.json 对不上（重新生成）`);
  }
  // 每根绳（开局、换绳）挂的花不超过容量（docs/01 1.4：换绳最多带满一整根）
  for (const r of [...lv.ropes, ...lv.waves]) {
    if (r && r.f.length > r.cap) {
      bad++;
      console.log(`✗ ${name}有一根绳挂了 ${r.f.length} 朵，超过容量 ${r.cap}`);
    }
  }
  // 换上来的彩盆不能一落下就是满的、整根自己的颜色（会被立刻收走，画面上像一闪而过的 bug）
  lv.waves.forEach((w, i) => {
    if (w && w.pot >= 0 && w.f.length === w.cap && w.f.every((c) => c === w.pot)) {
      bad++;
      console.log(`✗ ${name}第 ${i + 1} 次换绳整根是自己盆色的花，一落下就会被收走`);
    }
  });
  for (let extra = 0; extra <= cfg.easeRopesMax; extra++) {
    const why = replay(lv, extra);
    if (why) {
      bad++;
      console.log(`✗ ${name}（多 ${extra} 根白绳）参考解没过：${why}`);
    }
  }
  const sec = estimateSeconds(cfg, lv);
  if (sec > paceLimit(cfg, lv.kind)) slow.push(`${name}（${lv.kind}）约 ${Math.round(sec)} 秒，上限 ${paceLimit(cfg, lv.kind)}`);
}
// 单局太长不拦 CI，只提示（docs/02 第 5 节）
if (slow.length > 0) console.log(`! ${slow.length} 关超过时长上限：\n  ${slow.join('\n  ')}`);
if (bad > 0) {
  console.error(`✗ ${bad} 处有问题`);
  process.exit(1);
}
console.log(`✓ 第 ${from}–${to} 关 ${files} 个题面文件（含分档题、降档变体）都能过（${Date.now() - t0} 毫秒）`);
