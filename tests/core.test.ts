import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Board } from '../src/core/board.ts';
import { playOut } from '../src/core/bots.ts';
import { AD_SLOTS, SLOT_COUNT } from '../src/core/config.ts';
import { Game } from '../src/core/game.ts';
import { compileLevel, validateLevel } from '../src/core/level.ts';
import type { CrateDef, LevelDef } from '../src/core/types.ts';
import { artSpec, isHardLevel, levelDifficulty, mechanicsOf, mindlessCaps, tierOf } from '../src/gen/formula.ts';
import { generateTray } from '../src/gen/generator.ts';

const levels = JSON.parse(readFileSync(new URL('../src/levels/levels.json', import.meta.url), 'utf8')) as LevelDef[];

/** 3×3:外圈 a,中心 b */
function ringLevel(tray: CrateDef[][], extra: Partial<LevelDef> = {}): LevelDef {
  return { id: 900, name: '测试', tier: '入门', aha: '测试用的关卡', palette: { a: '#111111', b: '#222222' }, art: ['aaa', 'aba', 'aaa'], tray, ...extra };
}
const game = (def: LevelDef): Game => new Game(compileLevel(def));

/** 每个 tick 都检查“蚂蚁数 = 剩余块数”,一直跑到安静 */
function runChecked(g: Game): void {
  for (let i = 0; i < 100000 && !g.isQuiet(); i++) {
    g.step();
    assert.equal(g.checkInvariant(), null);
  }
}

test('画板:只有露在外面的格子能搬,搬走外圈里面才露出来', () => {
  const b = Board.build(3, 3, 2, [1, 1, 1, 1, 2, 1, 1, 1, 1]);
  assert.equal(b.avail[1], 8);
  assert.equal(b.avail[2], 0);
  const t = b.pickTarget(1);
  assert.equal(b.y(t), 2, '先搬离门口最近的(最下面一排)');
  b.claim(t);
  assert.equal(b.bite(t), true);
  assert.equal(b.avail[2], b.x(t) === 1 ? 1 : 0);
});

test('画板:道具在中间打的洞是封闭的,外面搬通了才算数', () => {
  // 5×5:外两圈 a,中心 b
  const cells = new Array(25).fill(1);
  cells[12] = 2;
  const b = Board.build(5, 5, 2, cells);
  b.zap(b.index(2, 1)); // 第二圈上打一个洞,挨着中心
  assert.equal(b.avail[2], 0, '洞没连到外面,中心还不算露出来');
  const outer = b.index(2, 0);
  b.claim(outer);
  b.bite(outer);
  assert.equal(b.avail[2], 1, '外面搬通以后,洞旁边的中心露出来了');
});

test('冰块:要搬两次,盒子上的数字把这一口算进去了', () => {
  const def = ringLevel([[{ c: 'a', n: 9 }], [{ c: 'b', n: 1 }], [], []], { ice: ['#..', '...', '...'] });
  assert.deepEqual(validateLevel(def), []);
  const g = game(def);
  g.pick(0);
  runChecked(g);
  g.pick(1);
  runChecked(g);
  assert.equal(g.status, 'won');
});

test('校验:托盘数字和画对不上会报错', () => {
  const errs = validateLevel(ringLevel([[{ c: 'a', n: 7 }], [{ c: 'b', n: 1 }], [], []]));
  assert.equal(errs.length, 1);
  assert.match(errs[0], /颜色 "a"/);
});

test('一局:暂时搬不到的颜色会占着槽位,露出来以后自己开工', () => {
  const g = game(ringLevel([[{ c: 'b', n: 1 }], [{ c: 'a', n: 8 }], [], []]));
  g.pick(0);
  runChecked(g);
  assert.equal(g.slots.length, 1, 'b 还埋在里面,盒子停在槽位里');
  assert.equal(g.status, 'playing');
  g.pick(1);
  runChecked(g);
  assert.equal(g.status, 'won');
  assert.equal(g.slots.length, 0);
});

test('一局:槽位塞满了暂时搬不到的颜色就是堵住;时光倒流能退回去', () => {
  const dead: CrateDef[] = Array.from({ length: SLOT_COUNT }, () => ({ c: 'b', n: 1 }));
  const def = ringLevel([dead, [{ c: 'a', n: 8 }], [], []], { palette: { a: '#111111', b: '#222222' }, art: ['aaaaa', 'abbba', 'abbba', 'aaaaa'] });
  def.tray![0] = dead.concat([{ c: 'b', n: 1 }]);
  def.tray![1] = [{ c: 'a', n: 14 }];
  assert.deepEqual(validateLevel(def), []);
  const g = game(def);
  for (let i = 0; i < SLOT_COUNT; i++) {
    assert.equal(g.pick(0), true);
    g.runUntilQuiet();
    g.step();
  }
  assert.equal(g.status, 'stuck');
  assert.equal(g.undo(1), true);
  assert.equal(g.status, 'playing');
  assert.equal(g.slots.length, SLOT_COUNT - 1);
  g.pick(1);
  runChecked(g);
  assert.equal(g.slots.length, 0, '外圈搬走后,里面的盒子全都派完走了');
});

test('广告窝:堵住时看广告解锁一个窝就能接着拿;一关最多两个,不算道具,和“加个窝”分开算', () => {
  const dead: CrateDef[] = Array.from({ length: SLOT_COUNT }, () => ({ c: 'b', n: 1 }));
  const def = ringLevel([dead.concat([{ c: 'b', n: 1 }]), [{ c: 'a', n: 14 }], [], []], { art: ['aaaaa', 'abbba', 'abbba', 'aaaaa'] });
  assert.deepEqual(validateLevel(def), []);
  const g = game(def);
  for (let i = 0; i < SLOT_COUNT; i++) {
    g.pick(0);
    g.runUntilQuiet();
    g.step();
  }
  assert.equal(g.status, 'stuck');
  assert.equal(g.unlockAdSlot(), true);
  assert.equal(g.status, 'playing', '多了一个窝,就有盒子能拿了');
  assert.equal(g.slotCap, SLOT_COUNT + 1);
  assert.equal(g.pick(1), true);
  runChecked(g);
  assert.equal(g.pick(0), true, '外圈搬走后,托盘里剩下的盒子也能拿了');
  runChecked(g);
  assert.equal(g.status, 'won');
  const h = game(def);
  for (let i = 0; i < AD_SLOTS; i++) assert.equal(h.unlockAdSlot(), true);
  assert.equal(h.unlockAdSlot(), false, `一关最多 ${AD_SLOTS} 个`);
  assert.equal(h.addSlot(), true, '“加个窝”道具另外算');
  assert.equal(h.slotCap, SLOT_COUNT + AD_SLOTS + 1);
  assert.equal(h.boostersUsed, 1, '广告窝不算道具');
  assert.equal(h.clone().slotCap, h.slotCap);
  assert.equal(h.clone().adSlots, AD_SLOTS, '克隆(机器人推演)要带上解锁的窝');
});

test('连体盒:两半都在最前排、有两个空槽位才能拿,一起进一起走', () => {
  const g = game(
    ringLevel([
      [{ c: 'a', n: 4 }, { c: 'a', n: 4, chain: 1 }],
      [{ c: 'b', n: 1, chain: 1 }],
      [],
      [],
    ]),
  );
  assert.equal(g.canPick(1), 'chain', '另一半还在第二排');
  g.pick(0);
  runChecked(g);
  assert.deepEqual(g.legalPicks(), [0], '连体盒只报左边那一列');
  g.pick(1);
  assert.equal(g.slots.length, 2);
  runChecked(g);
  assert.equal(g.status, 'won');
});

test('道具:加槽位、随手拿、弹弓、飞碟之后数字仍然对得上', () => {
  const def = levels[4];
  const g = game(def);
  g.pick(g.legalPicks()[0]);
  runChecked(g);
  assert.equal(g.barrage(), true);
  assert.equal(g.checkInvariant(), null);
  runChecked(g);
  assert.equal(g.addSlot(), true);
  assert.equal(g.addSlot(), false, '一关只能加一次');
  assert.equal(g.slotCap, SLOT_COUNT + 1);
  assert.equal(g.grab(0, 1), true);
  runChecked(g);
  const before = g.board.remaining;
  const waiting = g.slots.findIndex((cr) => cr.n > 0);
  if (waiting >= 0) {
    assert.equal(g.vacuum(waiting), true);
    assert.ok(g.board.remaining < before);
    assert.equal(g.checkInvariant(), null);
  }
  assert.equal(g.boostersUsed, waiting >= 0 ? 4 : 3);
});

test('关卡:每一关都合法,附带的通关顺序照着打能通关,而且每次打都一模一样', () => {
  assert.ok(levels.length >= 8);
  for (const def of levels) {
    assert.deepEqual(validateLevel(def), [], `第 ${def.id} 关`);
    const ticks: number[] = [];
    for (let round = 0; round < 2; round++) {
      const g = game(def);
      g.emit = false;
      for (const col of def.solution!) {
        g.runUntilQuiet();
        assert.equal(g.pick(col), true, `第 ${def.id} 关第 ${col + 1} 列拿不了`);
      }
      g.runUntilQuiet();
      assert.equal(g.status, 'won', `第 ${def.id} 关`);
      assert.equal(g.boostersUsed, 0);
      ticks.push(g.tick);
    }
    assert.equal(ticks[0], ticks[1], '同样的操作必须得到同样的结果');
  }
});

test('机器人:第一关谨慎型一定能过', () => {
  for (let seed = 0; seed < 10; seed++) assert.equal(playOut(game(levels[0]), 'cautious', seed).won, true);
});

test('出题:同一份源文件每次排出同一个托盘,而且数字对得上', () => {
  const src = JSON.parse(readFileSync(new URL('../levels/src/001-strawberry.json', import.meta.url), 'utf8')) as LevelDef;
  // 出题工具会把最后用上的种子记进 gen.seed;拿这个种子重排,应该得到同一个托盘
  src.gen = { ...src.gen, seed: levels[0].gen!.seed }; // 源文件里的其他出题参数(如第 1 关的 crate)要保留
  const a = generateTray(src).tray;
  const b = generateTray(src).tray;
  assert.deepEqual(a, b);
  assert.deepEqual(validateLevel({ ...src, tray: a }), []);
  assert.deepEqual(a, levels[0].tray, 'levels.json 里的第一关应该就是这份源文件排出来的(改了源文件要重跑 npm run levels)');
});

test('公式:难度是波浪,第 15 关起逢 5 是难关,教学关不超过 35', () => {
  assert.equal(levelDifficulty(1), 0);
  // 2026-12-01 放缓:前 14 关没有难关(第 5、10 关不再是尖峰)
  for (let n = 5; n < 15; n += 5) assert.ok(!isHardLevel(n), `第 ${n} 关不该是难关`);
  for (let n = 15; n <= 40; n += 5) {
    assert.ok(isHardLevel(n), `第 ${n} 关是难关`);
    assert.ok(levelDifficulty(n) > levelDifficulty(n - 1), `第 ${n} 关应该比前一关难`);
    assert.ok(levelDifficulty(n + 1) < levelDifficulty(n), `第 ${n + 1} 关应该比第 ${n} 关轻松`);
  }
  for (const n of [6, 11, 21]) {
    assert.ok(mechanicsOf(n).intro, `第 ${n} 关是教学关`);
    assert.ok(levelDifficulty(n) <= 35);
  }
  assert.equal(mechanicsOf(16).intro, undefined, '问号盒 + 连体盒都学过了,第 16 关不是教学关');
  assert.deepEqual(mechanicsOf(100).mechanics, ['ice', 'mystery', 'chain']);
});

test('公式:越难画越大、颜色越多、无脑点法上限越低', () => {
  let last = artSpec(0);
  for (let d = 10; d <= 95; d += 5) {
    const a = artSpec(d);
    assert.ok(a.side >= last.side && a.colorsMin >= last.colorsMin);
    assert.ok(mindlessCaps(d).random <= mindlessCaps(d - 5).random);
    assert.ok(mindlessCaps(d).random >= 0.02);
    last = a;
  }
  assert.equal(tierOf(0), '入门');
  assert.equal(tierOf(95), '超难');
});

test('提前出发:前面那格有蚂蚁去搬了,后面的蚂蚁马上跟上排队,不用等它搬完', () => {
  // 一条 b 只有左头露在外面,其余夹在两排 a 中间
  const def: LevelDef = { id: 901, name: '测试', tier: '入门', aha: '测试用的关卡', palette: { a: '#111111', b: '#22aa22' }, art: ['aaaaa', 'bbbba', 'aaaaa'], tray: [[{ c: 'b', n: 4 }], [{ c: 'a', n: 11 }], [], []] };
  const g = game(def);
  g.pick(0);
  let allOutAt = -1;
  let firstBiteAt = -1;
  for (let i = 0; i < 5000 && !g.isQuiet(); i++) {
    g.step();
    assert.equal(g.checkInvariant(), null);
    for (const k of g.critters) {
      // 下嘴的时候,脚下站的那一格必须已经真的通了
      if (k.phase === 'bite') assert.equal(g.board.open[k.path[k.path.length - 2]], 1, '蚂蚁不能隔着还没搬走的格子下嘴');
    }
    if (allOutAt < 0 && g.slots.length === 0) allOutAt = g.tick;
    if (firstBiteAt < 0 && g.board.remaining < 15) firstBiteAt = g.tick;
  }
  assert.ok(allOutAt > 0 && firstBiteAt > 0);
  assert.ok(allOutAt < firstBiteAt + 40, `4 只蚂蚁应该接连出发(全部出发在第 ${allOutAt} 拍,第一口在第 ${firstBiteAt} 拍)`);
  assert.equal(g.board.bites[2], 0, '整条 b 搬完');
  assert.equal(g.status, 'playing');
});

test('提前出发:结冰的格子一口搬不走,它后面的不提前派', () => {
  // 3×3 外圈 a、中心 b;最下面中间那格结冰
  const b = Board.build(3, 3, 2, [1, 1, 1, 1, 2, 1, 1, 1, 1], [0, 0, 0, 0, 0, 0, 0, 1, 0]);
  const icy = b.index(1, 2);
  b.claim(icy);
  assert.equal(b.avail[2], 0, '冰还没敲碎,中心不算够得着');
  assert.equal(b.bite(icy), false);
  b.claim(icy);
  assert.equal(b.avail[2], 1, '冰敲碎了、又有蚂蚁去搬:中心可以提前派');
});
