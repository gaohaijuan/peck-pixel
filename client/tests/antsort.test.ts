// 蚂蚁搬糖玩法块（game/antsort）的规则层测试：从 0.2.x 的 tests/core.test.ts 搬来（legacy/），外加 GameRules 接口。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Board } from '../assets/scripts/game/antsort/rules/board';
import { setRuleConfig, rc, type RuleConfig } from '../assets/scripts/game/antsort/rules/config';
import { Game } from '../assets/scripts/game/antsort/rules/game';
import { compileLevel, validateLevel } from '../assets/scripts/game/antsort/rules/level';
import { generateTray, type GenParams } from '../assets/scripts/game/antsort/rules/gen';
import { play, replay, rules } from '../assets/scripts/game/antsort/rules/index';
import type { AntLevel, CrateDef } from '../assets/scripts/game/antsort/rules/types';

setRuleConfig(JSON.parse(readFileSync(new URL('../assets/resources/config/game/antsort/rules.json', import.meta.url), 'utf8')) as RuleConfig);
const SLOTS = rc().slots;
const AD = rc().adSlots;

/** 3×3：外圈颜色 0，中心颜色 1（运行时编号 1、2） */
function ring(tray: CrateDef[][], extra: Partial<AntLevel> = {}): AntLevel {
  return { id: 900, kind: 'normal', seed: 900, name: 'test', art: ['000', '010', '000'], tray, ...extra };
}
const game = (def: AntLevel): Game => new Game(compileLevel(def));

/** 每个 tick 都查“蚂蚁数 = 剩余口数”，一直跑到安静 */
function runChecked(g: Game): void {
  for (let i = 0; i < 100000 && !g.isQuiet(); i++) {
    g.step();
    assert.equal(g.checkInvariant(), null);
  }
}

test('画板：只有露在外面的格子能搬，搬走外圈里面才露出来', () => {
  const b = Board.build(3, 3, 2, [1, 1, 1, 1, 2, 1, 1, 1, 1]);
  assert.equal(b.avail[1], 8);
  assert.equal(b.avail[2], 0);
  const t = b.pickTarget(1);
  assert.equal(b.y(t), 2, '先搬离门口最近的（最下面一排）');
  b.claim(t);
  assert.equal(b.bite(t), true);
  assert.equal(b.avail[2], b.x(t) === 1 ? 1 : 0);
});

test('画板：道具在中间打的洞是封闭的，外面搬通了才算数', () => {
  const cells = new Array(25).fill(1);
  cells[12] = 2;
  const b = Board.build(5, 5, 2, cells);
  b.zap(b.index(2, 1));
  assert.equal(b.avail[2], 0, '洞没连到外面，中心还不算露出来');
  const outer = b.index(2, 0);
  b.claim(outer);
  b.bite(outer);
  assert.equal(b.avail[2], 1, '外面搬通以后，洞旁边的中心露出来了');
});

test('冰块：要搬两口，盒子上的数字把这一口算进去了', () => {
  const def = ring([[{ c: '0', n: 9 }], [{ c: '1', n: 1 }], [], []], { ice: ['#..', '...', '...'] });
  assert.deepEqual(validateLevel(def), []);
  const g = game(def);
  g.pick(0);
  runChecked(g);
  g.pick(1);
  runChecked(g);
  assert.equal(g.status, 'won');
});

test('校验：托盘数字和画对不上、颜色字符不认识都会报错', () => {
  const errs = validateLevel(ring([[{ c: '0', n: 7 }], [{ c: '1', n: 1 }], [], []]));
  assert.equal(errs.length, 1);
  assert.match(errs[0], /颜色 "0"/);
  assert.ok(validateLevel(ring([[{ c: '0', n: 8 }], [{ c: '1', n: 1 }], [], []], { art: ['000', '0z0', '000'] })).length > 0);
});

test('一局：暂时搬不到的颜色会占着窝，露出来以后自己开工', () => {
  const g = game(ring([[{ c: '1', n: 1 }], [{ c: '0', n: 8 }], [], []]));
  g.pick(0);
  runChecked(g);
  assert.equal(g.slots.length, 1, '中心还埋在里面，盒子停在窝里');
  assert.equal(g.status, 'playing');
  g.pick(1);
  runChecked(g);
  assert.equal(g.status, 'won');
  assert.equal(g.slots.length, 0);
});

function deadLevel(): AntLevel {
  const dead: CrateDef[] = Array.from({ length: SLOTS + 1 }, () => ({ c: '1', n: 1 }));
  return ring([dead, [{ c: '0', n: 14 }], [], []], { art: ['00000', '01110', '01110', '00000'] });
}

test('一局：窝塞满了暂时搬不到的颜色就是堵住；时光倒流能退回去', () => {
  const def = deadLevel();
  assert.deepEqual(validateLevel(def), []);
  const g = game(def);
  for (let i = 0; i < SLOTS; i++) {
    assert.equal(g.pick(0), true);
    g.runUntilQuiet();
    g.step();
  }
  assert.equal(g.status, 'stuck');
  assert.equal(rules.status(g), 'lost');
  assert.equal(g.undo(1), true);
  assert.equal(g.status, 'playing');
  assert.equal(g.slots.length, SLOTS - 1);
  g.pick(1);
  runChecked(g);
  assert.equal(g.slots.length, 0, '外圈搬走后，里面的盒子全派完走了');
});

test('广告窝 / 复活：堵住时多一个窝就能接着拿；广告窝一关最多两个，不算道具，和“加个窝”分开算', () => {
  const def = deadLevel();
  const g = game(def);
  for (let i = 0; i < SLOTS; i++) {
    g.pick(0);
    g.runUntilQuiet();
    g.step();
  }
  assert.equal(g.status, 'stuck');
  const ev = rules.revive(g);
  assert.ok(ev.some((e) => e.type === 'slotAdded'));
  assert.equal(g.status, 'playing', '多了一个窝，就有盒子能拿了');
  assert.equal(g.slotCap, SLOTS + 1);
  assert.ok(rules.apply(g, 1).length > 0);
  assert.equal(g.pick(0), true);
  runChecked(g);
  assert.equal(g.status, 'won');
  const h = game(def);
  for (let i = 0; i < AD; i++) assert.equal(h.unlockAdSlot(), true);
  assert.equal(h.unlockAdSlot(), false, `一关最多 ${AD} 个`);
  assert.equal(h.addSlot(), true, '“加个窝”道具另外算');
  assert.equal(h.slotCap, SLOTS + AD + 1);
  assert.equal(h.boostersUsed, 1, '广告窝不算道具');
  assert.equal(h.clone().adSlots, AD, '克隆（机器人推演）要带上解锁的窝');
});

test('连体盒：两半都在最前排、有两个空窝才能拿，一起进一起走', () => {
  const g = game(ring([[{ c: '0', n: 4 }, { c: '0', n: 4, chain: 1 }], [{ c: '1', n: 1, chain: 1 }], [], []]));
  assert.equal(g.canPick(1), 'chain', '另一半还在第二排');
  g.pick(0);
  runChecked(g);
  assert.deepEqual(g.legalPicks(), [0], '连体盒只报左边那一列');
  g.pick(1);
  assert.equal(g.slots.length, 2);
  runChecked(g);
  assert.equal(g.status, 'won');
});

test('提前出发：前面那格有蚂蚁去搬了，后面的蚂蚁马上跟上排队，不用等它搬完', () => {
  const def: AntLevel = { id: 901, kind: 'normal', seed: 901, name: 'test', art: ['00000', '11110', '00000'], tray: [[{ c: '1', n: 4 }], [{ c: '0', n: 11 }], [], []] };
  const g = game(def);
  g.pick(0);
  let allOutAt = -1;
  let firstBiteAt = -1;
  for (let i = 0; i < 5000 && !g.isQuiet(); i++) {
    g.step();
    assert.equal(g.checkInvariant(), null);
    for (const k of g.critters) if (k.phase === 'bite') assert.equal(g.board.open[k.path[k.path.length - 2]], 1, '蚂蚁不能隔着还没搬走的格子下嘴');
    if (allOutAt < 0 && g.slots.length === 0) allOutAt = g.tick;
    if (firstBiteAt < 0 && g.board.remaining < 15) firstBiteAt = g.tick;
  }
  assert.ok(allOutAt > 0 && firstBiteAt > 0);
  assert.ok(allOutAt < firstBiteAt + 40, `4 只蚂蚁应该接连出发（全部出发第 ${allOutAt} 拍，第一口第 ${firstBiteAt} 拍）`);
  assert.equal(g.board.bites[2], 0);
});

test('提前出发：结冰的格子一口搬不走，它后面的不提前派', () => {
  const b = Board.build(3, 3, 2, [1, 1, 1, 1, 2, 1, 1, 1, 1], [0, 0, 0, 0, 0, 0, 0, 1, 0]);
  const icy = b.index(1, 2);
  b.claim(icy);
  assert.equal(b.avail[2], 0);
  assert.equal(b.bite(icy), false);
  b.claim(icy);
  assert.equal(b.avail[2], 1);
});

/** 一幅 10×10 的小画：外框颜色 b（黑）、身子 0、中间 2、眼睛 6（像个糖） */
const ART = ['..bbbbbb..', '.b000000b.', 'b00000000b', 'b00222200b', 'b02266220b', 'b02266220b', 'b00222200b', 'b00000000b', '.b000000b.', '..bbbbbb..'];
const PARAMS: GenParams = { pass: 0.7, crate: [6, 16], mystery: 0, chains: 0, runs: { casual: 40, random: 30 }, randomRatio: 0.4, randomFloor: 0.02, tutorialPass: 0.95, earlyAt: 0.35, earlyMax: 0.7, close: 0.06, seed: 7 };

test('出题：同一幅画同一组参数每次排出同一副托盘，数字对得上，机器人能过', () => {
  const base: AntLevel = { id: 902, kind: 'normal', seed: 902, name: 'test', art: ART, tray: [] };
  const a = generateTray(base, PARAMS, false);
  const b = generateTray(base, PARAMS, false);
  assert.deepEqual(a.tray, b.tray);
  const lv = { ...base, tray: a.tray };
  assert.deepEqual(validateLevel(lv), []);
  assert.ok(a.measured.casual > 0);
});

test('规则层接口：读写原样、机器人可复现、参考解能重放、一局打完数量始终对得上', () => {
  const base: AntLevel = { id: 903, kind: 'normal', seed: 903, name: 'test', art: ART, tray: [] };
  const lv: AntLevel = { ...base, tray: generateTray(base, { ...PARAMS, pass: 0.99, seed: 3 }, false).tray, pass: 0.99 };
  const back = rules.parseLevel(JSON.parse(JSON.stringify(rules.serialize(lv))));
  assert.deepEqual(back.issues, []);
  assert.deepEqual(back.level, lv);
  const r1 = play(lv, 'casual', 5);
  const r2 = play(lv, 'casual', 5);
  assert.deepEqual(r1, r2, '同一种子每次一样');
  const win = [0, 1, 2, 3, 4, 5].map((s) => play(lv, 'expert', s)).find((r) => r.won);
  assert.ok(win, '推演机器人能过');
  assert.equal(replay(lv, win.moves).ok, true);
  assert.ok(rules.paceSeconds(lv, win) > 0);
  const g = rules.newState(lv);
  for (const m of win.moves) {
    assert.ok(rules.legalMoves(g).includes(m));
    rules.apply(g, m);
    assert.equal(g.checkInvariant(), null);
  }
  assert.equal(rules.status(g), 'won');
  assert.equal(rules.result(g).won, true);
  for (const s of [1, 2, 3]) {
    const r = play(lv, 'random', s);
    assert.ok(r.progress >= 0 && r.progress <= 1);
  }
});

test('画面：画框底色和每种方糖色都分得清（RGB 距离 ≥ 60，搬空以后奶白、黄的糖不会糊进底色）', async () => {
  const { BED } = await import('../tools/art/svg/antsort');
  const theme = JSON.parse(readFileSync(new URL('../assets/resources/config/theme.json', import.meta.url), 'utf8')) as { pieces: string[] };
  const rgb = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  for (const p of theme.pieces) {
    const d = Math.hypot(...rgb(p).map((v, i) => v - rgb(BED)[i]));
    assert.ok(d >= 60, `方糖色 ${p} 和画框底色 ${BED} 只差 ${Math.round(d)}`);
  }
});
