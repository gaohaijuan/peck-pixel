// 出题（./run.sh level-gen [起] [止]）：按 config/game/sort/gen.json 的参数生成题面，写成 config/game/sort/levels/level_XXXX.json，并重写关卡索引 config/game/sort/levels.json（外壳读）。
// 每关的种子是关卡号，同一份参数每次生成一样；改了参数只重新生成受影响的那一段（docs/02 5.7），结果要提交。
import { fileURLToPath } from 'node:url';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { LevelsConfig } from '../../../assets/scripts/core/sort/config';
import { estimateSeconds, generate, kindOf, levelFileName, paramsFor } from '../../../assets/scripts/core/sort/level';
import type { SortLevel } from '../../../assets/scripts/core/sort/types';
import type { LevelIndex } from '../../../assets/scripts/core/levels/table';
import { mechanicsOf } from '../../../assets/scripts/game/sort/rules';
import { writeOrderDoc } from './orders';

// 排序玩法的配置都在 config/game/sort/（出题参数 gen.json、题面 levels/、特殊挑战 special/）；经济表还是外壳那份
const SHELL = join(dirname(fileURLToPath(import.meta.url)), '../../../assets/resources/config');
const CONFIG = join(SHELL, 'game/sort');
const OUT = join(CONFIG, 'levels');
const cfg = JSON.parse(readFileSync(join(CONFIG, 'gen.json'), 'utf8')) as LevelsConfig;
const [from = 1, to = cfg.total] = process.argv.slice(2).map(Number);
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
let variants = 0;
for (let id = from; id <= to; id++) {
  // 这一关旧的分档题先删掉（档位表改了以后不留残的）
  const stem = levelFileName(id);
  for (const f of readdirSync(OUT)) if (f.startsWith(`${stem}_t`) && f.endsWith('.json')) rmSync(join(OUT, f));
  // 默认题，再出 levels.json 的 tiers 里单独有参数的那几档（docs/01 2.4）
  const tiers = Object.entries(cfg.tiers?.[String(id)] ?? {})
    .filter(([, v]) => v !== 1)
    .map(([k]) => Number(k));
  for (const tier of [1, ...tiers]) {
    const t1 = Date.now();
    const p = paramsFor(cfg, id, tier);
    const r = generate(cfg, id, tier);
    const lv = r.level;
    writeFileSync(join(OUT, `${levelFileName(id, tier)}.json`), JSON.stringify(lv) + '\n');
    if (tier > 1) variants++;
    const hid = lv.ropes.reduce((a, x) => a + (x.hid?.length ?? 0), 0);
    const locks = lv.ropes.filter((x) => x.lock !== undefined).length;
    console.log(
      `第 ${String(id).padStart(2)} 关${tier > 1 ? ` 第 ${tier} 档` : ''} ${lv.kind.padEnd(6)} 绳 ${p.ropes} 容量 ${p.cap} 色 ${lv.colors} 盆 ${lv.target} 空 ${p.free} 问号 ${hid} 锁 ${locks}` +
        ` | 参考解 ${lv.ref.length} 步 ≈${Math.round(estimateSeconds(cfg, lv))} 秒，试 ${r.tries} 次，搜 ${r.nodes} 局面，${Date.now() - t1} 毫秒`,
    );
  }
}
console.log(`✓ 第 ${from}–${to} 关（另有分档题 ${variants} 套）写到 ${OUT}（${Date.now() - t0} 毫秒）`);
writeIndex();
console.log(`✓ docs/campaign-sort-order.md 重写了 ${writeOrderDoc()} 关`);

/**
 * 外壳读的关卡索引（config/game/sort/levels.json）：关卡总数、每关类型、目标过关率（gen.json 的 pass：教学关 = 前 5 关和新机制首发）、机制。
 * 按题面文件重写（每次出题后都对得上）
 */
function writeIndex(): void {
  const pass = (cfg as LevelsConfig & { pass?: Record<string, number> }).pass ?? { learn: 0.9, normal: 0.85, hard: 0.67, boss: 0.5 };
  const seen = new Set<string>();
  const levels: LevelIndex['levels'] = [];
  for (let id = 1; id <= cfg.total; id++) {
    const f = join(OUT, `${levelFileName(id)}.json`);
    if (!existsSync(f)) break;
    const lv = JSON.parse(readFileSync(f, 'utf8')) as SortLevel;
    const mech = mechanicsOf(lv);
    const fresh = mech.some((m) => !seen.has(m));
    for (const m of mech) seen.add(m);
    const kind = kindOf(cfg, id);
    const role = id <= 5 || fresh ? 'learn' : kind;
    levels.push({ id, kind, pass: pass[role] ?? pass[kind], ...(mech.length ? { mechanics: mech } : {}) });
  }
  const ix: LevelIndex = { game: 'sort', total: levels.length, hardEvery: cfg.hardEvery, bossEvery: cfg.bossEvery, pace: { normal: cfg.pace.normal, hard: cfg.pace.hard, boss: cfg.pace.boss }, levels };
  const head = { _comment: '由 ./run.sh level-gen 按题面重写，不要手改：外壳的选关页、地图、结算、level-verify、game-tuner 按它', game: ix.game, total: ix.total, hardEvery: ix.hardEvery, bossEvery: ix.bossEvery, pace: ix.pace };
  const lines = ix.levels.map((l) => '    ' + JSON.stringify(l));
  writeFileSync(join(CONFIG, 'levels.json'), JSON.stringify(head, null, 2).replace(/\n}$/, `,\n  "levels": [\n${lines.join(',\n')}\n  ]\n}\n`));
  console.log(`✓ 关卡索引 config/game/sort/levels.json：${ix.total} 关`);
}
