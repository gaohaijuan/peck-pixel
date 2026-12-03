// 按关卡文件重写 docs/campaign-sort-order.md（逐关开局花序与补给）。./run.sh level-gen 跑完自动调用，也可以单独跑：npx tsx tools/level/orders.ts
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { LevelsConfig } from '../../../assets/scripts/core/sort/config';
import { ANY_LOCK, PARK, type SortLevel, type RopeDef } from '../../../assets/scripts/core/sort/types';

const HERE = dirname(fileURLToPath(import.meta.url));
const CONFIG = join(HERE, '../../../assets/resources/config/game/sort');
const DOC = join(HERE, '../../../../docs/campaign-sort-order.md');

function seq(r: RopeDef): string {
  if (r.f.length === 0) return '空';
  return r.f.map((c, i) => (r.hid?.includes(i) ? `?${c}` : `${c}`)).join(' → ');
}

function lockText(r: RopeDef): string {
  if (r.lock === undefined) return '—';
  const need = r.need ?? 1;
  return r.lock === ANY_LOCK ? `累计 ${need} 盆` : `收色号 ${r.lock} 共 ${need} 盆`;
}

function pot(r: RopeDef): string {
  return r.pot === PARK ? '暂存绳' : `色号 ${r.pot}`;
}

function levelDoc(lv: SortLevel): string {
  const out = [`## 第 ${lv.id} 关`, '', `收集目标为 ${lv.target} 盆，开局有 ${lv.ropes.length} 根绳。`, ''];
  out.push('| 起始绳位 | 盆 | 容量 | 花序（上 → 下） | 解锁条件 |', '| ---: | --- | ---: | --- | --- |');
  lv.ropes.forEach((r, i) => out.push(`| ${i + 1} | ${pot(r)} | ${r.cap} | ${seq(r)} | ${lockText(r)} |`));
  out.push('', '| 第几次收盆后 | 新盆 | 容量 | 补入花序（上 → 下） | 解锁条件 |', '| ---: | --- | ---: | --- | --- |');
  for (let n = 0; n < lv.target; n++) {
    const w = lv.waves[n] ?? null;
    out.push(w ? `| ${n + 1} | ${pot(w)} | ${w.cap} | ${seq(w)} | ${lockText(w)} |` : `| ${n + 1} | 退场 | — | — | — |`);
  }
  return out.join('\n');
}

export function writeOrderDoc(): number {
  const cfg = JSON.parse(readFileSync(join(CONFIG, 'gen.json'), 'utf8')) as LevelsConfig;
  const parts: string[] = [];
  for (let id = 1; id <= cfg.total; id++) {
    const file = join(CONFIG, 'levels', `level_${String(id).padStart(4, '0')}.json`);
    if (!existsSync(file)) break;
    parts.push(levelDoc(JSON.parse(readFileSync(file, 'utf8')) as SortLevel));
  }
  const head = [
    '# 排序玩法逐关元素顺序与补给（./run.sh level-gen 生成）',
    '',
    `本表由 \`./run.sh level-gen\` 按客户端实际加载的 ${parts.length} 个关卡文件生成（\`client/tools/level/orders.ts\`），不要手改。每关记录两种顺序：开局时各绳上的花序，以及每次收盆后补入的花序。初始绳按题面的列序编号，每串花从上往下读，箭头末端是绳尾。数字是花色号，问号后的数字是揭开后的花色。第几次收盆，就在刚收走的绳位使用对应补给。玩家先收哪根绳，会改变补给出现的位置。`,
    '',
    '[关卡文件](../client/assets/resources/config/levels/) · [玩法规则](01-玩法与外围系统.md)',
  ].join('\n');
  writeFileSync(DOC, `${head}\n\n${parts.join('\n\n')}\n`);
  return parts.length;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  console.log(`✓ 写了 ${writeOrderDoc()} 关到 ${DOC}`);
}
