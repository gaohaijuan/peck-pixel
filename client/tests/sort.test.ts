// 花串串的规则（core/flower，docs/01 第 1 节）和题面文件（config/levels，docs/01 第 2 节）。
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { colorBreaks, estimateSeconds, kindOf, levelFileName, mixOpening, paceLimit, paramsFor, variantFor } from '../assets/scripts/core/sort/level';
import { Rng } from '../assets/scripts/core/rng/rng';
import * as Rules from '../assets/scripts/core/sort/rules';
import { GameState, LoseReason, Status } from '../assets/scripts/core/sort/rules';
import * as Solver from '../assets/scripts/core/sort/solver';
import * as Endless from '../assets/scripts/core/sort/endless';
import { ANY_LOCK, SortLevel, NO_LOCK, PARK, RopeDef } from '../assets/scripts/core/sort/types';
import { CONFIG, levels, readJson } from './sortHelpers';

/** 手写一关：颜色 0 红、1 蓝 */
function lv(ropes: RopeDef[], target: number, waves: (RopeDef | null)[] = []): SortLevel {
  return { id: 0, kind: 'normal', colors: 3, target, ropes, waves, ref: [] };
}

describe('拿和放', () => {
  it('拿一朵连同下面的整段；放到空绳或绳尾同色的绳上，放不下整段不行', () => {
    const s = GameState.fromLevel(
      lv(
        [
          { cap: 3, pot: 0, f: [1, 0, 1] },
          { cap: 3, pot: 1, f: [1] },
          { cap: 3, pot: PARK, f: [] },
        ],
        2,
      ),
    );
    assert.ok(Rules.canMove(s, 0, 1, 2), '[0,1] 两朵到空绳');
    assert.ok(!Rules.canMove(s, 0, 1, 1), '被拿的是红，绳尾是蓝');
    assert.ok(Rules.canMove(s, 0, 2, 1), '蓝接蓝');
    assert.ok(!Rules.canMove(s, 0, 0, 1), '三朵放不进只剩两格的绳');
    assert.ok(!Rules.canMove(s, 0, 2, 0), '放回原绳不算');
    const ev = Rules.move(s, 0, 1, 2);
    assert.deepEqual(ev[0], { type: 'move', from: 0, first: 1, to: 2, count: 2 });
    assert.deepEqual(s.ropes[0]?.f, [1]);
    assert.deepEqual(s.ropes[2]?.f, [0, 1]);
  });

  it('彩色绳挂满自己的颜色就收盆、换上新绳；白绳挂满不收', () => {
    const s = GameState.fromLevel(
      lv(
        [
          { cap: 2, pot: 0, f: [0] },
          { cap: 2, pot: PARK, f: [1, 0] },
          { cap: 2, pot: 1, f: [1] },
        ],
        3,
        [{ cap: 2, pot: 2, f: [2] }],
      ),
    );
    const ev = Rules.move(s, 1, 1, 0);
    assert.ok(ev.some((e) => e.type === 'collect' && e.rope === 0 && e.color === 0));
    assert.equal(s.done, 1);
    assert.equal(s.ropes[0]?.pot, 2, '换上第一条换绳：盆色 2');
    assert.deepEqual(s.ropes[0]?.f, [2]);
    // 白绳只剩 [1]；挪到蓝绳收第二盆，蓝绳的位置换绳表没了 → 退场
    Rules.move(s, 1, 0, 2);
    assert.equal(s.done, 2);
    assert.equal(s.ropes[2], null);
    assert.equal(s.status, Status.PLAYING);
  });

  it('收够目标盆数过关', () => {
    const s = GameState.fromLevel(
      lv(
        [
          { cap: 2, pot: 0, f: [0] },
          { cap: 2, pot: PARK, f: [0] },
        ],
        1,
      ),
    );
    const ev = Rules.move(s, 1, 0, 0);
    assert.equal(ev[ev.length - 1].type, 'win');
    assert.equal(s.status, Status.WON);
  });

  it('没有合法的一步就卡住（STUCK）；继续游戏：resume 回到进行中，加绳以后能走', () => {
    const s = GameState.fromLevel(
      lv(
        [
          { cap: 2, pot: 0, f: [2, 1] },
          { cap: 2, pot: 1, f: [2, 0] },
          { cap: 1, pot: PARK, f: [] },
        ],
        2,
      ),
    );
    const ev = Rules.move(s, 0, 1, 2);
    assert.equal(ev[ev.length - 1].type, 'lose');
    assert.equal(s.loseReason, LoseReason.STUCK);
    assert.equal(Rules.move(s, 1, 1, 0).length, 0, '卡住了不能再走');
    assert.ok(Rules.resume(s));
    assert.equal(s.status, Status.PLAYING);
    assert.equal(Rules.addRope(s).length, 1);
    assert.equal(s.ropes.length, 4);
    assert.ok(Rules.hasMove(s));
  });
});

describe('直接收盆', () => {
  it('从别的绳上抽看得见的同色花把一盆补满、收走；先抽绳尾露着的', () => {
    const s = GameState.fromLevel(
      lv(
        [
          { cap: 3, pot: 0, f: [0] },
          { cap: 3, pot: 1, f: [0, 1, 0] },
          { cap: 3, pot: PARK, f: [1, 0] },
        ],
        2,
      ),
    );
    assert.deepEqual(Rules.fillTargets(s), [[0, 2]]);
    const ev = Rules.fillPot(s, 0);
    const fill = ev.find((e) => e.type === 'fill');
    assert.ok(fill && fill.type === 'fill');
    assert.deepEqual(fill.cells, [[1, 2], [2, 1]], '两根绳尾的红花先抽');
    assert.equal(s.done, 1);
    assert.deepEqual(s.ropes[1]?.f, [0, 1]);
  });

  it('绳上有别的颜色、有问号花、同色花不够、被锁住时不能补；bestFill 挑缺得最少的', () => {
    const s = GameState.fromLevel(
      lv(
        [
          { cap: 3, pot: 0, f: [1] },
          { cap: 3, pot: 1, f: [1, 1] },
          { cap: 3, pot: 2, f: [2], hid: [0] },
          { cap: 3, pot: PARK, f: [1, 0, 0] },
        ],
        3,
      ),
    );
    assert.deepEqual(Rules.fillTargets(s), [[1, 1]]);
    // 只有蓝盆能补，补完红盆上挂着蓝花、白绳两朵红花放不下去：当场没步可走，不补（不扣道具）
    assert.equal(Solver.bestFill(s, 1000), -1);
    assert.equal(Solver.run(Solver.bestFillSteps(s, 1000, new Map())), -1, '分帧版和同步版一样');
    assert.deepEqual(Rules.fillPot(s, 0), []);
  });

  it('bestFill 不挑补完就卡死（LOST）的盆：红、蓝各缺一朵，先补红没步可走，补蓝能过', () => {
    // 复查 issue #1 的规则用例：白绳从上到下蓝、黄、红，目标 2 盆
    const s = GameState.fromLevel(
      lv(
        [
          { cap: 2, pot: 0, f: [0] },
          { cap: 2, pot: 1, f: [1] },
          { cap: 3, pot: PARK, f: [1, 2, 0] },
        ],
        2,
      ),
    );
    assert.deepEqual(Rules.fillTargets(s), [[0, 1], [1, 1]]);
    const red = s.clone();
    Rules.fillPot(red, 0);
    assert.equal(red.status, Status.LOST, '先补红：当场卡死');
    assert.equal(Solver.bestFill(s, 1000), 1);
    assert.equal(Solver.run(Solver.bestFillSteps(s, 1000, new Map())), 1);
  });
});

describe('整串互换', () => {
  const crossed = (swap: boolean) =>
    GameState.fromLevel({ ...lv([{ cap: 2, pot: 0, f: [1, 1] }, { cap: 2, pot: 1, f: [0, 0] }], 2), swap });

  it('没开开关时接不上就走不了；开了以后从最上面抓整根、放到接不上的绳上，两串对调', () => {
    assert.equal(Rules.hasMove(crossed(false)), false);
    const s = crossed(true);
    assert.equal(Rules.canDrop(s, 0, 1, 1), false, '只拿下面一段不能互换');
    const ev = Rules.move(s, 0, 0, 1);
    assert.ok(ev.some((e) => e.type === 'swap'));
    assert.equal(s.status, Status.WON);
  });

  it('能按普通规则接上时就接，不互换；求解器也会用互换', () => {
    const s = GameState.fromLevel({ ...lv([{ cap: 3, pot: 0, f: [1, 0] }, { cap: 3, pot: 1, f: [1, 0] }, { cap: 3, pot: PARK, f: [] }], 2), swap: true });
    assert.equal(Rules.canJoin(s, 0, 1, 1), true);
    assert.equal(Rules.canSwap(s, 0, 0, 1), true);
    assert.ok(Solver.solve(crossed(true), 1000).path);
  });
});

describe('绑在一起的果子（docs/01 1.10）', () => {
  const tiedLevel = () =>
    GameState.fromLevel(
      lv(
        [
          { cap: 3, pot: 0, f: [1, 0, 1], tie: [1] },
          { cap: 3, pot: 1, f: [1] },
          { cap: 3, pot: PARK, f: [] },
        ],
        2,
      ),
    );

  it('一对里下面那颗拿不起来（合法步里也没有）；拿上面那颗带走一对，挪成后绑结断开', () => {
    const s = tiedLevel();
    assert.equal(Rules.canGrab(s, 0, 2), false);
    assert.equal(Rules.canMove(s, 0, 2, 1), false, '蓝接蓝本来可以，但它是绑着的下面那颗');
    assert.ok(!Rules.legalMoves(s).some(([f, k]) => f === 0 && k === 2));
    assert.equal(Rules.move(s, 0, 2, 1).length, 0, '走不了，绑结不断');
    assert.deepEqual(s.ropes[0]?.tie, [false, true, false]);
    const ev = Rules.move(s, 0, 1, 2);
    assert.deepEqual(s.ropes[2]?.f, [0, 1]);
    assert.deepEqual(s.ropes[2]?.tie, [false, false]);
    assert.ok(ev.some((e) => e.type === 'untie' && e.rope === 2 && e.cells.join() === '0'));
    assert.equal(Rules.canGrab(s, 2, 1), true, '断开以后下面那颗能单独拿');
  });

  it('局面键分得出绑没绑；存档读档带着绑结，长度不对的存档不认', () => {
    const a = tiedLevel();
    const b = GameState.fromLevel(lv([{ cap: 3, pot: 0, f: [1, 0, 1] }, { cap: 3, pot: 1, f: [1] }, { cap: 3, pot: PARK, f: [] }], 2));
    assert.notEqual(Rules.key(a), Rules.key(b));
    const level = lv([{ cap: 3, pot: 0, f: [1, 0, 1], tie: [1] }], 2);
    const back = Rules.loadState(level, JSON.parse(JSON.stringify(Rules.saveState(a))));
    assert.deepEqual(back?.ropes[0]?.tie, [false, true, false]);
    const bad = JSON.parse(JSON.stringify(Rules.saveState(a)));
    bad.ropes[0].tie = [true];
    assert.equal(Rules.loadState(level, bad), null);
    assert.ok(Rules.mechanics(a).includes('tie'));
    assert.ok(!Rules.mechanics(b).includes('tie'));
  });

  it('整串对调的两串里的绑结都断；同色的一对照常收篮', () => {
    const s = GameState.fromLevel({ ...lv([{ cap: 2, pot: 0, f: [1, 1], tie: [0] }, { cap: 2, pot: 1, f: [0, 0], tie: [0] }, { cap: 2, pot: PARK, f: [] }], 3), swap: true });
    const ev = Rules.move(s, 0, 0, 1);
    assert.equal(ev.filter((e) => e.type === 'untie').length, 2);
    assert.equal(s.done, 2, '对调后两根都挂满同色，照常收');
  });

  it('直接收盆从绑着的果子里抽：它上面的绑结跟着断', () => {
    const s = GameState.fromLevel(lv([{ cap: 2, pot: 0, f: [0] }, { cap: 3, pot: 1, f: [1, 0, 1], tie: [0] }, { cap: 3, pot: PARK, f: [] }], 3));
    const ev = Rules.fillPot(s, 0);
    assert.ok(ev.some((e) => e.type === 'untie' && e.rope === 1 && e.cells.join() === '0'));
    assert.deepEqual(s.ropes[1]?.f, [1, 1]);
    assert.deepEqual(s.ropes[1]?.tie, [false, false]);
  });

  it('求解器能解带绑结的题：整根挪到空白绳解开绑结不当成白走', () => {
    const s = GameState.fromLevel(lv([{ cap: 2, pot: 0, f: [0, 1], tie: [0] }, { cap: 2, pot: 1, f: [1, 0], tie: [0] }, { cap: 2, pot: PARK, f: [] }], 2));
    const r = Solver.solve(s, 20000);
    assert.ok(r.path, '有解');
    const t = s.clone();
    for (const [a, b, c] of r.path ?? []) assert.ok(Rules.move(t, a, b, c).length > 0);
    assert.equal(t.status, Status.WON);
  });
});

describe('局面去重键', () => {
  it('花一样、容量不一样的绳不算同一个局面', () => {
    const a = GameState.fromLevel(lv([{ cap: 3, pot: 0, f: [1] }, { cap: 3, pot: PARK, f: [] }], 1));
    const b = GameState.fromLevel(lv([{ cap: 4, pot: 0, f: [1] }, { cap: 3, pot: PARK, f: [] }], 1));
    assert.notEqual(Rules.key(a), Rules.key(b));
  });
});

describe('冰冻与阳光盆', () => {
  it('冰冻花不能当接口、带冰冻花的绳和冻住的盆不能收；收到阳光盆全部解冻，挂满的接着收走', () => {
    const s = GameState.fromLevel({
      ...lv(
        [
          { cap: 2, pot: 0, f: [0, 0], ice: [1] },
          { cap: 2, pot: 1, f: [1] },
          { cap: 2, pot: 2, f: [2, 2], frozen: true },
          { cap: 3, pot: PARK, f: [1] },
          { cap: 3, pot: PARK, f: [0] },
        ],
        3,
      ),
      sun: 1,
      iceJoin: true,
    });
    assert.equal(s.done, 0, '冻住的都没收');
    assert.equal(Rules.canDrop(s, 4, 0, 0), false, '红绳满了');
    assert.equal(Rules.canDrop(s, 0, 1, 4), false, '冰冻花不能当被拿的那一朵去接');
    assert.equal(Rules.canDrop(s, 0, 0, 3), false, '整段拿起来的头一朵不是冰冻花也接不上蓝花');
    const ev = Rules.move(s, 3, 0, 1);
    assert.ok(ev.some((e) => e.type === 'thaw'));
    assert.equal(s.status, Status.WON, '收了阳光盆，解冻后红盆、绿盆接着收');
  });

  it('不给 iceJoin 时冰冻花照常拿放，只是带冰冻花的绳收不了', () => {
    const s = GameState.fromLevel({ ...lv([{ cap: 2, pot: 0, f: [0], ice: [0] }, { cap: 2, pot: PARK, f: [0] }], 1), sun: 1 });
    assert.equal(Rules.canDrop(s, 1, 0, 0), true);
    Rules.move(s, 1, 0, 0);
    assert.equal(s.done, 0, '挂满了但有冰冻花，收不了');
  });
});

describe('障碍', () => {
  it('只差最后一盆时，场上所有问号花一起翻开（不在绳尾的也翻）', () => {
    const s = GameState.fromLevel(
      lv(
        [
          { cap: 2, pot: 0, f: [0] },
          { cap: 2, pot: 1, f: [1, 1], hid: [0] },
          { cap: 2, pot: PARK, f: [0] },
        ],
        2,
      ),
    );
    assert.equal(s.ropes[1]?.hid[0], true);
    const ev = Rules.move(s, 2, 0, 0);
    assert.ok(ev.some((e) => e.type === 'reveal' && e.rope === 1 && e.cell === 0));
    assert.equal(s.status, Status.WON);
  });

  it('问号花能随整段拿走，打头时只能放到空绳上；露到绳尾就翻开', () => {
    const s = GameState.fromLevel(
      lv(
        [
          { cap: 3, pot: 0, f: [1, 0, 1], hid: [1] },
          { cap: 3, pot: 1, f: [1] },
          { cap: 3, pot: PARK, f: [] },
        ],
        2,
      ),
    );
    assert.ok(Rules.canGrab(s, 0, 1), '问号花本身能拿');
    assert.ok(Rules.canGrab(s, 0, 0), '问号花上面的也能拿');
    assert.ok(!Rules.canMove(s, 0, 1, 1), '问号花打头接不到同色绳尾上');
    assert.ok(Rules.canMove(s, 0, 1, 2), '问号花打头能放到空绳');
    assert.ok(Rules.canGrab(s, 0, 2));
    const ev = Rules.move(s, 0, 2, 1);
    assert.ok(ev.some((e) => e.type === 'reveal' && e.rope === 0 && e.cell === 1 && e.color === 0));
    assert.ok(Rules.canGrab(s, 0, 1));
  });

  it('藤蔓锁：不能拿、不能放、不能收；收一盆牌子上的颜色就解开', () => {
    const s = GameState.fromLevel(
      lv(
        [
          { cap: 2, pot: 0, f: [0], lock: 1 },
          { cap: 2, pot: 1, f: [1] },
          { cap: 2, pot: PARK, f: [1, 0] },
        ],
        2,
      ),
    );
    assert.ok(!Rules.canGrab(s, 0, 0));
    assert.ok(!Rules.canMove(s, 2, 1, 0), '锁住的绳不能放');
    const s2 = GameState.fromLevel(
      lv(
        [
          { cap: 2, pot: 0, f: [0, 0], lock: 1 },
          { cap: 2, pot: 1, f: [1] },
          { cap: 2, pot: PARK, f: [1] },
        ],
        2,
      ),
    );
    assert.equal(s2.done, 0, '锁住的满绳不收');
    const ev = Rules.move(s2, 2, 0, 1);
    assert.ok(ev.some((e) => e.type === 'unlock' && e.rope === 0));
    assert.equal(s2.done, 2, '解锁后红绳满了接着收');
    assert.equal(s2.status, Status.WON);
  });

  it('藤蔓锁的两种开法：收够 N 盆指定颜色；不限颜色累计收够 N 盆（从开局算）', () => {
    // 蓝锁要 2 盆：收第一盆蓝还锁着，第二盆蓝才开
    const s = GameState.fromLevel(
      lv(
        [
          { cap: 2, pot: 0, f: [0, 0], lock: 1, need: 2 },
          { cap: 2, pot: 1, f: [1] },
          { cap: 2, pot: PARK, f: [1, 1] },
        ],
        3,
        [{ cap: 2, pot: 1, f: [1] }],
      ),
    );
    Rules.move(s, 2, 1, 1);
    assert.equal(s.done, 1);
    assert.equal(s.ropes[0]?.lock, 1, '收了 1 盆蓝，还差 1 盆');
    const ev = Rules.move(s, 2, 0, 1);
    assert.ok(ev.some((e) => e.type === 'unlock' && e.rope === 0), '收够 2 盆蓝就开');
    assert.equal(s.done, 3, '开了以后红绳是满的，接着收');
    assert.equal(s.status, Status.WON);
    // 累计锁：不管颜色，一共收够 2 盆就开
    const t = GameState.fromLevel(
      lv(
        [
          { cap: 2, pot: 0, f: [0], lock: ANY_LOCK, need: 2 },
          { cap: 2, pot: 1, f: [1] },
          { cap: 2, pot: 2, f: [2] },
          { cap: 2, pot: PARK, f: [2, 1] },
        ],
        3,
      ),
    );
    Rules.move(t, 3, 1, 1);
    assert.equal(t.ropes[0]?.lock, ANY_LOCK);
    Rules.move(t, 3, 0, 2);
    assert.equal(t.ropes[0]?.lock, NO_LOCK);
  });
});

describe('技能', () => {
  it('加绳：最右边加一根空白绳，每关一次', () => {
    const s = GameState.fromLevel(lv([{ cap: 4, pot: 0, f: [0] }], 1));
    assert.equal(Rules.addRope(s).length, 1);
    assert.equal(s.ropes.length, 2);
    assert.equal(s.ropes[1]?.cap, 4);
    assert.equal(s.ropes[1]?.pot, PARK);
    assert.equal(Rules.addRope(s).length, 0);
  });

  it('提示给的一步能走；求解器能解小题，过不了的题判死局', () => {
    const s = GameState.fromLevel(
      lv(
        [
          { cap: 3, pot: 0, f: [1, 0, 0] },
          { cap: 3, pot: 1, f: [0, 1, 1] },
          { cap: 3, pot: PARK, f: [] },
        ],
        2,
      ),
    );
    const m = Solver.hint(s, 2000);
    assert.ok(m && Rules.canMove(s, m[0], m[1], m[2]));
    const r = Solver.solve(s, 2000);
    assert.ok(r.path);
    for (const [a, b, c] of r.path) Rules.move(s, a, b, c);
    assert.equal(s.status, Status.WON);
    // 红只有一朵，红盆永远收不满
    const dead = GameState.fromLevel(
      lv(
        [
          { cap: 2, pot: 0, f: [0] },
          { cap: 2, pot: PARK, f: [1] },
        ],
        1,
      ),
    );
    assert.ok(Solver.deadEnd(dead, 2000));
  });

  it('封闭循环（用户截图里第 2 关走成的局面）：只能把一朵蓝花来回挪，求解器判死局', () => {
    // 0 红 1 四叶草 2 蓝 3 向日葵 4 紫；容量 4，收 5 盆
    const s = GameState.fromLevel(
      lv(
        [
          { cap: 4, pot: 1, f: [0, 0, 0] },
          { cap: 4, pot: 0, f: [1, 1, 1] },
          { cap: 4, pot: 2, f: [1, 0, 2] },
          { cap: 4, pot: 3, f: [3, 3, 3] },
          { cap: 4, pot: 4, f: [3, 2, 2, 2] },
          { cap: 4, pot: PARK, f: [4, 4, 4, 4] },
        ],
        5,
      ),
    );
    assert.deepEqual(Rules.legalMoves(s), [[4, 3, 2]], '只有一步：紫绳末尾的蓝花挪到蓝绳');
    Rules.move(s, 4, 3, 2);
    assert.deepEqual(Rules.legalMoves(s), [[2, 3, 4]], '挪过去以后只能挪回来');
    assert.ok(Solver.deadEnd(s, 1000));
  });

  it('分段集束：一盆一盆推到过关；nextPot 给的路走完多收一盆；提示在 A* 没预算时用它', () => {
    const level = lv(
      [
        { cap: 3, pot: 0, f: [1, 0, 0] },
        { cap: 3, pot: 1, f: [0, 1, 1] },
        { cap: 3, pot: PARK, f: [] },
      ],
      2,
    );
    const s = GameState.fromLevel(level);
    const seg = Solver.nextPot(s, 8, 10);
    assert.ok(seg && seg.length > 0);
    const t = s.clone();
    for (const [a, b, c] of seg) Rules.move(t, a, b, c);
    assert.ok(t.done > s.done);
    const cfg = { width: 8, depth: 10, wideWidth: 16, wideDepth: 16, retries: 2, budget: 5000 };
    const r = Solver.beamSolve(s, cfg);
    assert.ok(r.path);
    for (const [a, b, c] of r.path) Rules.move(s, a, b, c);
    assert.equal(s.status, Status.WON);
    const u = GameState.fromLevel(level);
    const m = Solver.hint(u, 0, { width: 8, depth: 10, budget: 1000 });
    assert.ok(m && seg && m.join() === seg[0].join());
  });
});

describe('题面文件', () => {
  const cfg = levels();
  const files: SortLevel[] = [];
  for (let id = 1; id <= cfg.total; id++) {
    const f = join(CONFIG, 'levels', `level_${String(id).padStart(4, '0')}.json`);
    if (existsSync(f)) files.push(readJson<SortLevel>(f));
  }

  it('每一关都有题面，关号和类型对得上，参考解按顺序走一定能过（含降档多给白绳）', () => {
    assert.equal(files.length, cfg.total, `levels.json 的 total 是 ${cfg.total}，题面文件只有 ${files.length} 个（./run.sh level-gen）`);
    for (const l of files) {
      assert.equal(l.kind, kindOf(cfg, l.id), `第 ${l.id} 关类型`);
      for (let extra = 0; extra <= cfg.easeRopesMax; extra++) {
        const s = GameState.fromLevel(l, extra);
        for (const [a, b, c] of l.ref) assert.ok(Rules.move(s, a, b, c).length > 0, `第 ${l.id} 关参考解走不了`);
        assert.equal(s.status, Status.WON, `第 ${l.id} 关参考解没过`);
      }
    }
  });

  it('每盆正好「它的容量」朵同色花：花的总数对得上（同关不同容量的关按每盆自己的容量算）', () => {
    for (const l of files) {
      const count = new Map<number, number>();
      for (const r of [...l.ropes, ...l.waves]) if (r) for (const c of r.f) count.set(c, (count.get(c) ?? 0) + 1);
      const need = new Map<number, number>();
      for (const r of [...l.ropes, ...l.waves]) if (r && r.pot !== PARK) need.set(r.pot, (need.get(r.pot) ?? 0) + r.cap);
      for (const [c, n] of count) assert.equal(n, need.get(c) ?? 0, `第 ${l.id} 关颜色 ${c}`);
    }
  });

  it('换绳的花是混的：同色不超过 waveMix.maxSame 朵、自己盆色不超过 maxOwn 朵，不会一落下就整根是自己的颜色', () => {
    for (const l of files) {
      l.waves.forEach((w, i) => {
        if (!w || w.f.length === 0) return;
        const count = new Map<number, number>();
        for (const c of w.f) count.set(c, (count.get(c) ?? 0) + 1);
        for (const [c, n] of count) assert.ok(n <= cfg.waveMix.maxSame, `第 ${l.id} 关第 ${i + 1} 次换绳有 ${n} 朵同色花（颜色 ${c}）`);
        if (w.pot !== PARK) assert.ok((count.get(w.pot) ?? 0) <= cfg.waveMix.maxOwn, `第 ${l.id} 关第 ${i + 1} 次换绳带了太多自己盆色的花`);
      });
    }
  });

  it('开局手感按逐关参数：挂满的绳不少于 fullRopes，相邻异色不少于 breaks（超过能混到的最多处数时按最多算）', () => {
    for (const l of files) {
      const p = paramsFor(cfg, l.id);
      if (p.fullRopes !== undefined) {
        const full = l.ropes.filter((r) => r.f.length === r.cap).length;
        assert.ok(full >= p.fullRopes, `第 ${l.id} 关开局挂满 ${full} 根，要 ${p.fullRopes} 根`);
      }
      if (p.breaks !== undefined) {
        const locked = l.ropes.filter((r) => r.lock !== undefined);
        const most = colorBreaks(locked) + l.ropes.filter((r) => r.lock === undefined && r.f.length > 0).reduce((n, r) => n + r.f.length - 1, 0);
        assert.ok(colorBreaks(l.ropes) >= Math.min(p.breaks, most), `第 ${l.id} 关开局相邻异色 ${colorBreaks(l.ropes)} 处，要 ${p.breaks} 处`);
      }
    }
  });

  it('分档：写 1 的档用默认题，没写的档往下找；每一套分档题都在、参考解能过', () => {
    const tiers = cfg.tiers ?? {};
    for (const [id, t] of Object.entries(tiers)) {
      for (let tier = 2; tier <= 5; tier++) {
        const v = variantFor(cfg, Number(id), tier);
        if (t[String(tier)] === 1) assert.equal(v, 1, `第 ${id} 关第 ${tier} 档`);
        else if (t[String(tier)] !== undefined) assert.equal(v, tier);
        else assert.ok(v < tier);
        if (v === 1) continue;
        const f = join(CONFIG, 'levels', `${levelFileName(Number(id), v)}.json`);
        assert.ok(existsSync(f), `第 ${id} 关第 ${v} 档没有题面（./run.sh level-gen）`);
        const lv = readJson<SortLevel>(f);
        const s = GameState.fromLevel(lv);
        for (const [a, b, c] of lv.ref) assert.ok(Rules.move(s, a, b, c).length > 0, `第 ${id} 关第 ${v} 档参考解走不了`);
        assert.equal(s.status, Status.WON);
        assert.equal(lv.target, paramsFor(cfg, Number(id), v).target);
      }
    }
    assert.equal(variantFor(cfg, 1, 5), 1, '没有分档的关都用默认题');
  });

  it('单局时长不超过这种关的上限（docs/02 第 5 节）', () => {
    for (const l of files) assert.ok(estimateSeconds(cfg, l) <= paceLimit(cfg, l.kind), `第 ${l.id} 关约 ${Math.round(estimateSeconds(cfg, l))} 秒`);
  });
});

describe('出题', () => {
  it('把开局混碎：只在没上锁的绳之间换颜色，每种颜色的朵数、问号位置、锁绳都不变', () => {
    const ropes: RopeDef[] = [
      { cap: 4, pot: 0, f: [0, 0, 1, 1] },
      { cap: 4, pot: 1, f: [2, 2, 2] },
      { cap: 4, pot: 2, f: [0, 0, 0, 0], lock: 1 },
      { cap: 4, pot: PARK, f: [1, 1], hid: [0] },
    ];
    const before = ropes.map((r) => ({ ...r, f: [...r.f] }));
    const tally = (rs: RopeDef[]) => rs.flatMap((r) => r.f).sort().join(',');
    assert.ok(mixOpening(ropes, 6, new Rng(7), (i) => ropes[i].lock !== undefined));
    assert.ok(colorBreaks(ropes) >= 6);
    assert.equal(tally(ropes), tally(before));
    assert.deepEqual(ropes[2].f, before[2].f);
    ropes.forEach((r, i) => {
      assert.equal(r.f.length, before[i].f.length);
      assert.deepEqual(r.hid, before[i].hid);
    });
  });
});

describe('卡住时撤销', () => {
  // 能过：白绳上的红花挪过去就收
  const live = () => GameState.fromLevel(lv([{ cap: 2, pot: 0, f: [0] }, { cap: 2, pot: PARK, f: [0] }], 1));
  // 过不了：两根绳都满了、绳尾颜色接不上，一步都走不了
  const dead = () => GameState.fromLevel(lv([{ cap: 2, pot: 0, f: [1, 0] }, { cap: 2, pot: 1, f: [0, 1] }], 2));

  it('从最近一步往回找，退到第一个还能过的局面；超过上限就退到上限；没有快照退 0 步', () => {
    assert.ok(!Rules.hasMove(dead()));
    assert.equal(Solver.safeReturn([live(), dead(), dead()], 1000, 12), 3);
    assert.equal(Solver.safeReturn([dead(), live()], 1000, 12), 1);
    assert.equal(Solver.safeReturn([live(), dead(), dead()], 1000, 2), 2);
    assert.equal(Solver.safeReturn([], 1000, 12), 0);
    // 分帧版（局内用）和同步版一样
    const cache = new Map<string, boolean>();
    assert.equal(Solver.run(Solver.safeReturnSteps([live(), dead(), dead()], 1000, 12, cache)), 3);
    assert.equal(Solver.run(Solver.safeReturnSteps([live(), dead(), dead()], 1000, 2, cache)), 2);
  });
});

describe('同关不同容量的求解', () => {
  it('整根同色从自己的盆挪到容量更小的同色盆上就能收：不能当白走的步剪掉，也不能判死局', () => {
    // 红盆容量 2 挂着 1 朵红；另一个红盆容量 1 空着。唯一一步：把这朵红挪过去，正好收满（测试反馈 2026-11-23）
    const s = GameState.fromLevel(lv([{ cap: 2, pot: 0, f: [0] }, { cap: 1, pot: 0, f: [] }], 1));
    assert.ok(Rules.canMove(s, 0, 0, 1));
    assert.equal(Solver.deadEnd(s, 1000), false);
    assert.deepEqual(Solver.hint(s, 1000), [0, 0, 1]);
    const r = Solver.solve(s, 1000);
    assert.deepEqual(r.path, [[0, 0, 1]]);
  });
});

describe('计时无尽', () => {
  const cfg = levels();
  const eco = readJson<{ endless: Parameters<typeof Endless.more>[1] }>(join(CONFIG, 'economy.json'));
  const C = eco.endless;

  it('开局没有能直接收的盆、有步可走；每批换绳的花正好是这几盆要的，不会一换上就整根是自己的颜色', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const lv = Endless.start(C, seed, cfg.waveMix);
      const s = GameState.fromLevel(lv, 1);
      assert.equal(s.done, 0);
      assert.ok(Rules.hasMove(s));
      const waves: RopeDef[] = [];
      Endless.more(waves, C, new Rng(seed), cfg.waveMix, Endless.palette(C, seed));
      assert.equal(waves.length, C.batch);
      const need = new Map<number, number>();
      for (const w of waves) {
        need.set(w.pot, (need.get(w.pot) ?? 0) + C.cap);
        for (const c of w.f) need.set(c, (need.get(c) ?? 0) - 1);
        assert.ok(!w.f.every((c) => c === w.pot));
      }
      for (const v of need.values()) assert.equal(v, 0);
    }
  });

  it('按提示一直走，换绳不断接上，能一直收盆', () => {
    const lv = Endless.start(C, 7, cfg.waveMix);
    const waves: (RopeDef | null)[] = [];
    const rng = new Rng(7);
    const s = GameState.fromLevel(lv, 1);
    s.waves = waves;
    for (let i = 0; i < 400 && s.status === Status.PLAYING && s.done < 15; i++) {
      while (waves.length < s.done + C.batch * 2) Endless.more(waves, C, rng, cfg.waveMix, Endless.palette(C, 7));
      const m = Solver.hint(s, 300, cfg.hintBeam);
      if (!m) break;
      Rules.move(s, m[0], m[1], m[2]);
    }
    assert.ok(s.done >= 15, `只收了 ${s.done} 盆`);
  });

  it('难度往上走：开局 colors 种颜色、每 colorEvery 盆多一种到 colorsMax；后面几批比前面几批混得开', () => {
    const max = C.colorsMax ?? C.colors;
    assert.equal(Endless.colorsAt(C, 0), C.colors);
    if (C.colorEvery) {
      assert.equal(Endless.colorsAt(C, C.colorEvery), Math.min(max, C.colors + 1));
      assert.equal(Endless.colorsAt(C, C.colorEvery * 100), max);
    }
    const pal = Endless.palette(C, 3);
    assert.equal(new Set(pal).size, max);
    const lv = Endless.start(C, 3, cfg.waveMix);
    const open = new Set(lv.ropes.flatMap((r) => r.f));
    assert.deepEqual([...open].sort(), pal.slice(0, C.colors).sort());
    const waves: RopeDef[] = [];
    const rng = new Rng(3);
    while (waves.length < 200) Endless.more(waves, C, rng, cfg.waveMix, pal);
    for (let i = 0; i < waves.length; i += C.batch) {
      const allowed = new Set(pal.slice(0, Endless.colorsAt(C, i)));
      for (const w of waves.slice(i, i + C.batch)) assert.ok(allowed.has(w.pot) && w.f.every((c) => allowed.has(c)), `第 ${i} 盆起的一批用了还没开的颜色`);
    }
    const early = Endless.mixOf(waves.slice(0, 24));
    const late = Endless.mixOf(waves.slice(160, 200));
    assert.ok(late > early + 0.2, `前面 ${early.toFixed(2)}，后面 ${late.toFixed(2)}`);
  });
});


describe('特殊玩法清单（特殊挑战开局说明）', () => {
  it('主线关一项都没有；特殊挑战题库四种都出现过', () => {
    const lv1 = readJson<SortLevel>(join(CONFIG, 'levels', `${levelFileName(1)}.json`));
    assert.deepEqual(Rules.mechanics(GameState.fromLevel(lv1)), []);
    const seen = new Set<string>();
    for (let n = 1; n <= 40; n++) {
      const f = join(CONFIG, 'special', `sc_${String(n).padStart(4, '0')}.json`);
      for (const m of Rules.mechanics(GameState.fromLevel(readJson<SortLevel>(f)))) seen.add(m);
    }
    assert.deepEqual([...seen].sort(), ['cap', 'ice', 'rows', 'swap']);
  });
});

describe('续局现场（App 被关掉后接着打）', () => {
  it('局面存成 JSON 再读回来一模一样，接着走的结果也一样', () => {
    const lv = readJson<SortLevel>(join(CONFIG, 'levels', `${levelFileName(30)}.json`));
    const s = GameState.fromLevel(lv, 1);
    for (const [a, b, c] of lv.ref.slice(0, 8)) Rules.move(s, a, b, c);
    const back = Rules.loadState(lv, JSON.parse(JSON.stringify(Rules.saveState(s))));
    assert.ok(back);
    assert.equal(Rules.key(back), Rules.key(s));
    assert.equal(back.done, s.done);
    assert.equal(back.clock, Infinity);
    for (const [a, b, c] of lv.ref.slice(8)) {
      Rules.move(s, a, b, c);
      Rules.move(back, a, b, c);
    }
    assert.equal(back.status, Status.WON);
    assert.equal(s.status, Status.WON);
  });

  it('存坏了读不回来（不当真）', () => {
    const lv = readJson<SortLevel>(join(CONFIG, 'levels', `${levelFileName(1)}.json`));
    assert.equal(Rules.loadState(lv, null), null);
    assert.equal(Rules.loadState(lv, { ropes: [{ f: [1], hid: [] }] } as never), null);
  });
});

describe('主线阳光盆改编（开关）', () => {
  it('关位 36 个；开关关着时一关都不用；改编题有阳光盆、有冰，开局花序和默认题一样', async () => {
    const { sunLevels, useSun, SUN_VARIANT } = await import('../assets/scripts/core/sort/level');
    const cfg = levels();
    const ids = sunLevels(cfg);
    assert.equal(ids.length, 36);
    assert.equal(ids.some((id) => useSun(cfg, id)), cfg.sunAdapt?.enabled === true);
    assert.ok(useSun({ ...cfg, sunAdapt: { ...cfg.sunAdapt!, enabled: true } }, ids[0]));
    assert.equal(levelFileName(20, SUN_VARIANT), 'level_0020_sun');
    const lv = readJson<SortLevel>(join(CONFIG, 'levels', `${levelFileName(ids[0], SUN_VARIANT)}.json`));
    const base = readJson<SortLevel>(join(CONFIG, 'levels', `${levelFileName(ids[0])}.json`));
    assert.notEqual(lv.sun, undefined);
    assert.deepEqual(Rules.mechanics(GameState.fromLevel(lv)), ['ice']);
    assert.deepEqual(lv.ropes.map((r) => r.f), base.ropes.map((r) => r.f));
  });
});

describe('实验：撤销不盖回问号花（按花的编号）', () => {
  const mk = () =>
    GameState.fromLevel(
      lv(
        [
          { cap: 3, pot: 0, f: [1, 0, 1], hid: [1] },
          { cap: 3, pot: 1, f: [1] },
          { cap: 3, pot: PARK, f: [] },
        ],
        2,
      ),
    );

  it('没编号时撤销整个退回（问号照样盖着）；编号了退回去也是翻开的，花挪到别的绳上也认得', () => {
    const plain = mk();
    const snap0 = plain.clone();
    Rules.move(plain, 0, 2, 1);
    Rules.keepRevealed(plain, snap0);
    assert.equal(snap0.ropes[0]?.hid[1], true);

    const s = mk();
    Rules.trackIds(s);
    const before = s.clone();
    Rules.move(s, 0, 2, 1); // 翻开 0 号绳第 2 朵
    const mid = s.clone();
    Rules.move(s, 0, 1, 2); // 翻开的那朵挪到白绳
    Rules.keepRevealed(s, mid);
    Rules.keepRevealed(s, before);
    assert.equal(before.ropes[0]?.hid[1], false);
    assert.equal(mid.ropes[0]?.hid[1], false);
    // 编号跟着花走，存档读回来也在
    const back = Rules.loadState(lv([], 2), JSON.parse(JSON.stringify(Rules.saveState(s))));
    assert.deepEqual(back?.ropes.map((r) => r?.id), s.ropes.map((r) => r?.id));
    assert.equal(back?.nextId, s.nextId);
  });

  it('编号不影响规则和求解（局面键一样）', () => {
    const a = mk();
    const b = mk();
    Rules.trackIds(b);
    assert.equal(Rules.key(a), Rules.key(b));
  });
});

describe('收尾自动走（1.9）', () => {
  it('走一步就能过关时给出那一步；还要两步、差的盆数超了、已经结束都给 null', () => {
    // 蓝盆空着，蓝花在白绳上：挪过去就收满最后一盆
    const one = GameState.fromLevel(
      lv(
        [
          { cap: 2, pot: 1, f: [] },
          { cap: 2, pot: PARK, f: [1, 1] },
        ],
        1,
      ),
    );
    assert.deepEqual(Rules.finishingMove(one, 2), [1, 0, 0]);
    assert.equal(Rules.finishingMove(one, 0), null, '差 1 盆，超过 maxLeft 0');
    // 两朵蓝分在两根白绳上：一步收不满
    const two = GameState.fromLevel(
      lv(
        [
          { cap: 2, pot: 1, f: [] },
          { cap: 2, pot: PARK, f: [1] },
          { cap: 2, pot: PARK, f: [1] },
        ],
        1,
      ),
    );
    assert.equal(Rules.finishingMove(two, 2), null);
    Rules.move(one, 1, 0, 0);
    assert.equal(one.status, Status.WON);
    assert.equal(Rules.finishingMove(one, 2), null, '已经过关');
  });
});

describe('随手玩机器人（core/flower/bot.ts，难度体检用）', () => {
  // 延迟加载，免得这段测试改动影响上面的 import 顺序
  const load = async () => (await import('../assets/scripts/core/sort/bot')) as typeof import('../assets/scripts/core/sort/bot');
  const level = (id: number) => readJson<SortLevel>(join(CONFIG, 'levels', levelFileName(id) + '.json'));

  it('同一关、同一种子，每次结果一样', async () => {
    const { playCasual } = await load();
    const a = playCasual(level(9), 1234);
    const b = playCasual(level(9), 1234);
    assert.deepEqual(a, b);
  });

  it('教学第 1 关几乎都能过；进度在 0..1，步数不超过上限', async () => {
    const { playCasual, CASUAL } = await load();
    const lv1 = level(1);
    let wins = 0;
    for (let g = 0; g < 20; g++) {
      const r = playCasual(lv1, 1_000_000 + g);
      if (r.won) wins++;
      assert.ok(r.progress >= 0 && r.progress <= 1);
      assert.ok(r.moves <= Math.max(CASUAL.minSteps, lv1.ref.length * CASUAL.stepsOfRef));
    }
    assert.ok(wins >= 18, `第 1 关只过了 ${wins}/20`);
  });

  it('看不到纸袋里的颜色：规划时纸袋换成谁都接不上的颜色，不改真实局面', async () => {
    const { playCasual } = await load();
    const lv6 = level(6);
    const before = JSON.stringify(lv6);
    playCasual(lv6, 7);
    assert.equal(JSON.stringify(lv6), before);
  });

  it('关掉「想几步」（planDepth 0）也能打完一局、不死循环', async () => {
    const { playCasual, CASUAL } = await load();
    const r = playCasual(level(12), 42, { ...CASUAL, planDepth: 0 });
    assert.ok(r.moves > 0);
  });
});
