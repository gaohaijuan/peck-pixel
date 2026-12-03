// 排序玩法块的接口层（game/sort/rules.ts）：外壳和导入工具认的那一层。规则本身的测试在 sort.test.ts（果园原样）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { PixelGrid } from '../assets/scripts/core/gameplay';
import { PARK } from '../assets/scripts/core/sort/types';
import { fromParams, fromPixels, parseLevel, PIXEL_MAX_COLS, rules, serialize, setGen, type SortGameLevel } from '../assets/scripts/game/sort/rules';
import { selectGame } from '../tools/level/common';
import { levelsFromCsv, levelsFromPng } from '../tools/level/import';
import { CONFIG, ROOT, sortGen } from './helpers';

// 导入工具按环境变量 GAME 选玩法；这个文件测的是排序块，不管 GAME=tapclear 怎么设都用排序
selectGame('sort');

setGen(sortGen());

/** 按列给像素：每列从上往下，-1 = 空格 */
function grid(cols: number[][], colors: number): PixelGrid {
  const h = cols.reduce((a, c) => Math.max(a, c.length), 0);
  const w = cols.length;
  const cells: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells.push(cols[x][y] ?? -1);
  const palette = Array.from({ length: colors }, (_, c) => ({ hex: '#000000', count: cells.filter((v) => v === c).length }));
  return { w, h, cells, palette };
}

describe('排序玩法块：题面读写', () => {
  it('发行关卡读进来再写出去，字段一样（第 1、11、21 关）', () => {
    for (const id of [1, 11, 21]) {
      const raw = JSON.parse(readFileSync(join(CONFIG, `game/sort/levels/level_${String(id).padStart(4, '0')}.json`), 'utf8'));
      const r = parseLevel(raw);
      assert.deepEqual(r.issues.filter((i) => i.level === 'error'), []);
      const back = serialize(r.level as SortGameLevel);
      assert.deepEqual(JSON.parse(JSON.stringify(back)), raw, `第 ${id} 关`);
    }
  });
  it('数值表一行按种子出题，同种子出同一题，参考解能过', () => {
    const row = { id: 41, ropes: 4, cap: 4, colors: 3, target: 3, free: 4, hidden: 0, locks: 0, emptyPark: true };
    const a = fromParams(row, 7);
    const b = fromParams(row, 7);
    assert.ok(a.level, JSON.stringify(a.issues));
    assert.deepEqual(a.level, b.level);
    const s = rules.newState(a.level as SortGameLevel);
    for (const m of (a.level as SortGameLevel).ref) rules.apply(s, m);
    assert.equal(rules.status(s), 'won');
  });
  it('样例数值表 levels/sort/params.csv 全部能导入', () => {
    const r = levelsFromCsv(readFileSync(join(ROOT, 'levels/sort/params.csv'), 'utf8'));
    assert.deepEqual(r.issues.filter((i) => i.level === 'error'), []);
    assert.ok(r.levels.length >= 5);
  });
});

describe('排序玩法块：像素图转关卡', () => {
  it('一列一根绳；凑得满一盆的颜色各配一个盆、不重复；参考解能过', () => {
    // 两根绳都是红多：老写法两根都配红盆、蓝永远收不了；现在一根红一根蓝
    const r = fromPixels(grid([[0, 0, 1], [0, 1, 1], [1, 0, -1]], 2), { id: 50 });
    assert.ok(r.level, JSON.stringify(r.issues));
    const lv = r.level as SortGameLevel;
    const pots = lv.ropes.map((x) => x.pot).filter((p) => p !== PARK);
    assert.deepEqual(pots.slice().sort(), [0, 1]);
    assert.equal(lv.target, 2);
    assert.ok(lv.ref.length > 0, '有参考解');
  });
  it('图太大（列数超过上限）直接报错，不去求解（以前 40×32 的图把内存吃满）', () => {
    const cols = Array.from({ length: PIXEL_MAX_COLS + 1 }, (_, x) => [x % 2, (x + 1) % 2]);
    const r = fromPixels(grid(cols, 2), { id: 51 });
    assert.equal(r.level, null);
    assert.match(r.issues[0].msg, /图太大/);
  });
  it('样例图 levels/sort/pixel/mix5x4.png 能导入', async () => {
    const r = await levelsFromPng(join(ROOT, 'levels/sort/pixel/mix5x4.png'), { id: '41' });
    assert.deepEqual(r.issues.filter((i) => i.level === 'error'), []);
    assert.equal(r.levels.length, 1);
  });
});
