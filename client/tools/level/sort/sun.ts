// 主线阳光盆改编题（docs/01 2.5）：./run.sh level-gen sun 按 gen.json 的 sunAdapt，把关位上的默认题改编成阳光盆版，
// 写 config/game/sort/levels/level_XXXX_sun.json；./run.sh level-verify 最后也跑这里的 verify（关位上都有改编题、参考解能过）。
// 开关 sunAdapt.enabled 关着时游戏不读这些文件，但照样生成、校验：打开开关就能用
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { LevelsConfig } from '../../../assets/scripts/core/sort/config';
import { adaptSun, levelFileName, sunLevels, SUN_VARIANT } from '../../../assets/scripts/core/sort/level';
import * as Rules from '../../../assets/scripts/core/sort/rules';
import { GameState, Status } from '../../../assets/scripts/core/sort/rules';
import type { SortLevel } from '../../../assets/scripts/core/sort/types';

// 排序玩法的配置都在 config/game/sort/（出题参数 gen.json、题面 levels/、特殊挑战 special/）；经济表还是外壳那份
const SHELL = join(dirname(fileURLToPath(import.meta.url)), '../../../assets/resources/config');
const CONFIG = join(SHELL, 'game/sort');
const cfg = JSON.parse(readFileSync(join(CONFIG, 'gen.json'), 'utf8')) as LevelsConfig;
const file = (id: number, variant = 1) => join(CONFIG, 'levels', `${levelFileName(id, variant)}.json`);

/** 按参考解走一遍，过了返回 ''（同 verify.ts；那边一 import 就整套校验，所以这里另写） */
function replay(lv: SortLevel, extra: number): string {
  const s = GameState.fromLevel(lv, extra);
  for (let i = 0; i < lv.ref.length; i++) {
    const [a, b, c] = lv.ref[i];
    if (Rules.move(s, a, b, c).length === 0) return `第 ${i + 1} 步走不了`;
  }
  return s.status === Status.WON ? '' : `走完参考解还差 ${s.target - s.done} 盆`;
}

function gen(): void {
  const c = cfg.sunAdapt;
  if (!c) throw new Error('levels.json 没有 sunAdapt');
  const t0 = Date.now();
  for (const id of sunLevels(cfg)) {
    const base = JSON.parse(readFileSync(file(id), 'utf8')) as SortLevel;
    const t1 = Date.now();
    const r = adaptSun(cfg, base, c.ice, c.frozenPots);
    if (!r) throw new Error(`第 ${id} 关改编不出有解的阳光盆版（ice ${c.ice}、冰冻盆 ${c.frozenPots} 太多？）`);
    writeFileSync(file(id, SUN_VARIANT), JSON.stringify(r.level) + '\n');
    console.log(`阳光盆改编 第 ${String(id).padStart(3)} 关 | 参考解 ${r.level.ref.length} 步（原题 ${base.ref.length}），试 ${r.tries} 次，${Date.now() - t1} 毫秒`);
  }
  console.log(`✓ 阳光盆改编 ${sunLevels(cfg).length} 关（${Date.now() - t0} 毫秒）`);
}

function verify(): void {
  let bad = 0;
  const ids = sunLevels(cfg);
  for (const id of ids) {
    const f = file(id, SUN_VARIANT);
    if (!existsSync(f)) {
      bad++;
      console.log(`✗ 第 ${id} 关没有阳光盆改编题（./run.sh level-gen sun）`);
      continue;
    }
    const lv = JSON.parse(readFileSync(f, 'utf8')) as SortLevel;
    const base = JSON.parse(readFileSync(file(id), 'utf8')) as SortLevel;
    // 改编只加阳光、冰冻：开局花序、换绳表和默认题一样（默认题重新生成过，改编题也要重出）
    if (lv.sun === undefined || JSON.stringify(lv.waves) !== JSON.stringify(base.waves) || JSON.stringify(lv.ropes.map((r) => r.f)) !== JSON.stringify(base.ropes.map((r) => r.f))) {
      bad++;
      console.log(`✗ 第 ${id} 关的阳光盆改编题和默认题对不上（./run.sh level-gen sun 重出）`);
    }
    for (let extra = 0; extra <= cfg.easeRopesMax; extra++) {
      const why = replay(lv, extra);
      if (why) {
        bad++;
        console.log(`✗ 第 ${id} 关阳光盆改编（多 ${extra} 根白绳）参考解没过：${why}`);
      }
    }
  }
  if (bad > 0) {
    console.error(`✗ 阳光盆改编 ${bad} 处有问题`);
    process.exit(1);
  }
  console.log(`✓ 阳光盆改编 ${ids.length} 关都能过（开关${cfg.sunAdapt?.enabled ? '开着' : '关着，主线不用'}）`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv[2] === 'gen') gen();
  else verify();
}
