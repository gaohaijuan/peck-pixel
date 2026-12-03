// 示例玩法「点消方块」的规则（game/rules，玩法块；换玩法时这份测试跟着整块换掉）和导入工具（tools/level/import.ts）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { levelFileName } from '../assets/scripts/core/gameplay';
import { play, replay } from '../assets/scripts/game/tapclear/rules/bot';
import { rules } from '../assets/scripts/game/tapclear/rules/index';
import { fromParams, levelToJson, parseGoals, parseLevel } from '../assets/scripts/game/tapclear/rules/level';
import { clone, groupAt, legalMoves, newState, revive, tap, useHammer, useMoves, useShuffle } from '../assets/scripts/game/tapclear/rules/rules';
import { BOMB, CRATE, EMPTY, VOID, type DemoLevel } from '../assets/scripts/game/tapclear/rules/types';
import { CONFIG, levels as loadIndex, ROOT } from './helpers';
import { selectGame } from '../tools/level/common';
import { levelsFromCsv, levelsFromJson, levelsFromPng } from '../tools/level/import';

// 导入工具默认量排序玩法：这份测试量点消示例
selectGame('tapclear');

/** 手摆一关：layout 从上到下，0–5 颜色、# 木箱、. 空洞 */
function make(layout: string[], extra: Record<string, unknown> = {}): DemoLevel {
  const r = parseLevel({ id: 1, w: layout[0].length, h: layout.length, colors: 3, moves: 10, goals: [{ color: 0, count: 3 }], layout, special: 0, ...extra });
  assert.ok(r.level, JSON.stringify(r.issues));
  return r.level;
}

describe('示例玩法：点消', () => {
  it('点两块以上相连的同色就消掉、扣一步；单块点不动、不扣步', () => {
    const lv = make(['1212', '1212', '0012', '0122']);
    const s = newState(lv);
    assert.equal(groupAt(s, 12).length, 3);
    assert.deepEqual(tap(s, 15).length > 0, true);
    const t = newState(lv);
    const before = t.movesLeft;
    assert.deepEqual(tap(t, 13), [], '单块');
    assert.equal(t.movesLeft, before);
  });
  it('消掉以后上面的落下、顶上补新块，格子不留空；同一个种子补出来的一样', () => {
    const lv = make(['1212', '1212', '0012', '0122']);
    const a = newState(lv);
    const b = newState(lv);
    tap(a, 12);
    tap(b, 12);
    assert.ok(!a.cells.includes(EMPTY));
    assert.deepEqual(a.cells, b.cells, '补块随机数存在局面里');
  });
  it('收够目标过关；步数用完没收够就输，复活加 revive 步接着打', () => {
    const lv = make(['1212', '1212', '0012', '0122'], { moves: 1, goals: [{ color: 0, count: 3 }] });
    const s = newState(lv);
    const ev = tap(s, 12);
    assert.equal(s.status, 'won');
    assert.ok(ev.some((e) => e.type === 'win'));
    const lose = newState(make(['1212', '1212', '0012', '0122'], { moves: 1, goals: [{ color: 0, count: 30 }] }));
    tap(lose, 12);
    assert.equal(lose.status, 'lost');
    assert.ok(revive(lose).length > 0);
    assert.equal(lose.status, 'playing');
    assert.equal(lose.movesLeft, lose.level.revive);
  });
  it('木箱：旁边消除时砸开，算进木箱目标；空洞永远空着', () => {
    const lv = make(['1#12', '1.12', '0012', '0122'], { goals: [{ crate: 1 } as never] });
    const s = newState(lv);
    assert.equal(s.cells[5], VOID);
    tap(s, 0);
    assert.equal(s.goals[0].got, 1);
    assert.equal(s.cells[5], VOID);
  });
  it('一次消够 special 块在点的位置生出炸弹；点炸弹炸 3×3、不用凑对', () => {
    const lv = make(['0000', '0000', '1212', '2121'], { special: 6, goals: [{ color: 1, count: 50 }] });
    const s = newState(lv);
    const ev = tap(s, 0);
    assert.ok(ev.some((e) => e.type === 'special'));
    const bomb = s.cells.indexOf(BOMB);
    assert.ok(bomb >= 0);
    const ev2 = tap(s, bomb);
    assert.ok(ev2.some((e) => e.type === 'blast'));
  });
  it('道具：锤子砸任意一格不扣步；加步数；洗牌后一定有路可走', () => {
    const lv = make(['0120', '1201', '2012', '0120'], { goals: [{ color: 0, count: 50 }] });
    const s = newState(lv);
    const m = s.movesLeft;
    assert.ok(useHammer(s, 5).length > 0);
    assert.equal(s.movesLeft, m);
    useMoves(s, 5);
    assert.equal(s.movesLeft, m + 5);
    useShuffle(s);
    assert.ok(legalMoves(s).length > 0);
    assert.deepEqual(useHammer(newState(make(['1.12', '1212', '0012', '0122'])), 1), [], '空洞砸不了');
  });
  it('机器人：同一个种子同样的打法；参考解能复现过关', () => {
    const lv = make(['1212', '1212', '0012', '0122'], { moves: 20, goals: [{ color: 0, count: 8 }] });
    const a = play(lv, 'expert', 5);
    const b = play(lv, 'expert', 5);
    assert.deepEqual(a.moves, b.moves);
    if (a.won) assert.ok(replay(lv, a.moves).ok);
  });
  it('局面克隆后各走各的', () => {
    const s = newState(make(['1212', '1212', '0012', '0122']));
    const c = clone(s);
    tap(c, 12);
    assert.notDeepEqual(c.cells, s.cells);
  });
});

describe('示例玩法：关卡格式', () => {
  it('目标简写：0:20 b:5 crate:3；写错的挑出来', () => {
    const r = parseGoals('0:20 b:5 crate:3 zz');
    assert.deepEqual(r.goals, [{ color: 0, count: 20 }, { color: 1, count: 5 }, { crate: 3 }]);
    assert.deepEqual(r.bad, ['zz']);
  });
  it('关卡 JSON 来回转一遍不变', () => {
    const lv = make(['1212', '1#12', '0012', '0122'], { goals: [{ color: 0, count: 3 }, { crate: 1 } as never] });
    const back = parseLevel(JSON.parse(JSON.stringify(levelToJson(lv))));
    assert.ok(back.level);
    assert.deepEqual(levelToJson(back.level), levelToJson(lv));
  });
  it('错的关卡逐条报出来（不是第一个错就停）', () => {
    const r = parseLevel({ id: 0, w: 30, colors: 9, goals: [] });
    assert.equal(r.level, null);
    assert.ok(r.issues.filter((i) => i.level === 'error').length >= 3);
  });
  it('数值表一行：crates 列按种子撒木箱、自动加木箱目标；同一个种子结果一样', () => {
    const a = fromParams({ id: 3, moves: 20, goals: '0:10', crates: 4 }, 99);
    const b = fromParams({ id: 3, moves: 20, goals: '0:10', crates: 4 }, 99);
    assert.ok(a.level && b.level);
    assert.deepEqual(a.level.layout, b.level.layout);
    assert.equal(a.level.layout?.join('').split('#').length, 5);
    assert.ok(a.level.goals.some((g) => g.kind === 'crate'));
    const s = newState(a.level);
    assert.equal(s.cells.filter((c) => c === CRATE).length, 4);
  });
});

describe('仓库里的关卡', () => {
  it('每关都过校验，参考解能复现过关（同 ./run.sh level-verify）', () => {
    const ix = loadIndex('tapclear');
    for (const e of ix.levels) {
      const raw = JSON.parse(readFileSync(join(CONFIG, 'game/tapclear/levels', `${levelFileName(e.id)}.json`), 'utf8'));
      const r = rules.parseLevel(raw);
      assert.ok(r.level, `第 ${e.id} 关：${r.issues.map((i) => i.msg).join('；')}`);
      assert.equal(r.level.kind, e.kind, `第 ${e.id} 关的类型和索引一致`);
      const sol = r.level.solution as number[] | undefined;
      assert.ok(sol && sol.length > 0, `第 ${e.id} 关有参考解`);
      assert.ok(replay(r.level as DemoLevel, sol).ok, `第 ${e.id} 关参考解复现`);
    }
  });
});

describe('导入工具', () => {
  it('样例数值表 levels/tapclear/params.csv 全部能转成关卡、没有错误', () => {
    const r = levelsFromCsv(readFileSync(join(ROOT, 'levels/tapclear/params.csv'), 'utf8'));
    assert.deepEqual(r.issues.filter((i) => i.level === 'error'), []);
    assert.equal(r.levels.length, 30);
  });
  it('数值表有错：缺 id、目标写错、颜色超范围都报，带行号 / 关号', () => {
    const r = levelsFromCsv('id,moves,colors,goals\n,20,4,0:10\n2,20,4,0:10 x:1\n3,20,3,5:10\n');
    const errs = r.issues.filter((i) => i.level === 'error');
    assert.ok(errs.some((e) => e.where.includes('行')));
    assert.ok(errs.some((e) => e.msg.includes('goals')));
    assert.ok(errs.some((e) => e.where.includes('3')));
  });
  it('关卡 JSON：数组、{levels}、{params} 三种写法都认；--from 整体挪关号', () => {
    const sample = JSON.parse(readFileSync(join(ROOT, 'levels/tapclear/sample-levels.json'), 'utf8'));
    const r = levelsFromJson(sample);
    assert.deepEqual(r.issues.filter((i) => i.level === 'error'), []);
    assert.ok(r.levels.length >= 1);
    const p = levelsFromJson({ params: [{ id: 1, moves: 20, goals: '0:10' }] }, 40);
    assert.equal(p.levels[0].id, 41);
    const arr = levelsFromJson([{ id: 2, moves: 20, goals: [{ color: 0, count: 5 }] }]);
    assert.equal(arr.levels.length, 1);
  });
  it('像素图：样例心形转成关卡（透明 = 空洞，按颜色归类），--cols/--rows 缩放', async () => {
    const r = await levelsFromPng(join(ROOT, 'levels/tapclear/pixel/heart.png'), { id: '31', moves: '25' });
    assert.deepEqual(r.issues.filter((i) => i.level === 'error'), []);
    const lv = r.levels[0] as DemoLevel;
    assert.equal(lv.id, 31);
    assert.ok(lv.layout && lv.layout.join('').includes('.'), '有空洞');
    const big = await levelsFromPng(join(ROOT, 'levels/tapclear/pixel/heart_x24.png'), { id: '32', cols: '9', rows: '9' });
    assert.deepEqual(big.issues.filter((i) => i.level === 'error'), []);
    assert.equal((big.levels[0] as DemoLevel).w, 9);
  });
});
