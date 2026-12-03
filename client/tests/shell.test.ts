// 外壳的纯逻辑：主题表校验和配色计算、存档分块（外壳 / 玩法各带版本）、玩法接口的公共函数、数值表和像素图解析、关卡索引。
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { defaultKind, levelFileName, normalizeGameBlock, type GameSaveCodec } from '../assets/scripts/core/gameplay';
import { defaultTarget, mergeIndex, parseCsv, quantizePixels, typedRow, validateIndex, type LevelIndex } from '../assets/scripts/core/levels/table';
import * as PlayerData from '../assets/scripts/core/meta/playerData';
import { buttonSide, distance, hexToInt, luma, mix, parseHex, shade, toHex, validateTheme, type Theme } from '../assets/scripts/core/theme';
import { CLIENT, CONFIG, eco as loadEco, levels, readJson, theme } from './helpers';

const ECO = loadEco();

describe('主题表', () => {
  it('仓库里的 config/theme.json 过校验', () => {
    assert.deepEqual(validateTheme(theme()), []);
  });
  it('缺字段、颜色写错、主体色太像、影子朝左上都报出来', () => {
    const t = theme();
    assert.ok(validateTheme(null).length > 0);
    assert.ok(validateTheme({ ...t, palette: undefined }).some((e) => e.includes('palette')));
    assert.ok(validateTheme({ ...t, buttons: { ...t.buttons, green: 'green' } }).some((e) => e.includes('buttons.green')));
    assert.ok(validateTheme({ ...t, pieces: ['#FF0000', '#FE0101', '#0000FF'] }).some((e) => e.includes('太像')));
    assert.ok(validateTheme({ ...t, shape: { ...t.shape, shadow: { ...t.shape.shadow, dx: -0.05 } } }).some((e) => e.includes('右下')));
    assert.ok(validateTheme({ ...t, shape: { ...t.shape, radius: 0.9 } }).some((e) => e.includes('radius')));
  });
  it('配色计算：十六进制来回、提亮压暗、混色、亮度、距离', () => {
    assert.deepEqual(parseHex('#FF8000'), [255, 128, 0]);
    assert.equal(toHex(255, 128, 0).toUpperCase(), '#FF8000');
    assert.equal(hexToInt('#123456'), 0x123456);
    assert.ok(luma(shade('#808080', 0.3)) > luma('#808080'));
    assert.ok(luma(shade('#808080', -0.3)) < luma('#808080'));
    assert.equal(mix('#000000', '#FFFFFF', 0.5).toUpperCase(), '#808080');
    assert.equal(distance('#000000', '#000000'), 0);
    assert.ok(luma(buttonSide('#2FCB55')) < luma('#2FCB55'), '按钮侧面比顶面暗');
  });
  it('换主题只换表：图片键都在资源里（首页背景、Logo）', () => {
    const t = theme() as Theme;
    for (const k of [t.images.homeBg, t.images.logo]) {
      if (!k) continue;
      const base = join(CLIENT, 'assets/resources/ui', k);
      assert.ok(existsSync(`${base}.png`) || existsSync(`${base}.jpg`), k);
    }
  });
  it('部件的影子边表（config/skin.json，./run.sh theme 生成）对得上图', () => {
    const skin = readJson<{ pieces: Record<string, { w: number; h: number; m: number[] }> }>(join(CONFIG, 'skin.json'));
    const keys = Object.keys(skin.pieces);
    assert.ok(keys.length > 20);
    for (const k of keys) {
      const p = skin.pieces[k];
      assert.equal(p.m.length, 4, k);
      assert.ok(p.m[0] + p.m[2] < p.w && p.m[1] + p.m[3] < p.h, `${k} 的影子边比图还大`);
    }
  });
});

describe('存档分块：外壳一块、玩法一块，各带版本', () => {
  const codec: GameSaveCodec = {
    id: 'demo',
    version: 2,
    fresh: () => ({ best: {}, coinsSeen: 0 }),
    migrate: (from, data) => (from === 1 ? { best: data.best ?? {}, coinsSeen: 0 } : null),
  };
  it('没有、玩法换了、版本比代码新：给新的玩法块', () => {
    assert.deepEqual(normalizeGameBlock(undefined, codec), { id: 'demo', v: 2, data: { best: {}, coinsSeen: 0 } });
    assert.equal(normalizeGameBlock({ id: 'other', v: 2, data: { x: 1 } }, codec).data.x, undefined);
    assert.deepEqual(normalizeGameBlock({ id: 'demo', v: 9, data: { x: 1 } }, codec).data, codec.fresh());
  });
  it('同版本补缺字段；旧版本走迁移，迁不了开新的', () => {
    assert.deepEqual(normalizeGameBlock({ id: 'demo', v: 2, data: { best: { 1: 5 } } }, codec).data, { best: { 1: 5 }, coinsSeen: 0 });
    assert.deepEqual(normalizeGameBlock({ id: 'demo', v: 1, data: { best: { 2: 3 } } }, codec), { id: 'demo', v: 2, data: { best: { 2: 3 }, coinsSeen: 0 } });
    const none: GameSaveCodec = { ...codec, migrate: () => null };
    assert.deepEqual(normalizeGameBlock({ id: 'demo', v: 1, data: { best: { 2: 3 } } }, none).data, codec.fresh());
  });
  it('换了玩法：外壳的进度、金币、收藏一点不动，只有玩法块重来', () => {
    const s = PlayerData.create(ECO);
    s.level = 42;
    s.coins = 1234;
    s.cards.c01 = 2;
    s.game = { id: 'old_game', v: 3, data: { anything: true } };
    const back = PlayerData.load(JSON.parse(JSON.stringify(s)), ECO, codec);
    assert.equal(back.level, 42);
    assert.equal(back.coins, 1234);
    assert.equal(back.cards.c01, 2);
    assert.deepEqual(back.game, { id: 'demo', v: 2, data: codec.fresh() });
  });
  it('外壳版本不对开新档时玩法块也是新的', () => {
    const d = PlayerData.load({ version: -1, level: 9 }, ECO, codec);
    assert.equal(d.level, 1);
    assert.equal(d.game.id, 'demo');
  });
});

describe('玩法接口的公共函数', () => {
  it('关卡文件名四位补零', () => {
    assert.equal(levelFileName(7), 'level_0007');
    assert.equal(levelFileName(1234), 'level_1234');
  });
  it('难关、超难关按间隔排，超难优先', () => {
    assert.equal(defaultKind(5, 5, 10), 'hard');
    assert.equal(defaultKind(10, 5, 10), 'boss');
    assert.equal(defaultKind(7, 5, 10), 'normal');
    assert.equal(defaultKind(3, 0, 0), 'normal', '间隔 0 = 不排');
  });
  it('默认目标过关率：教学关高、超难关最低', () => {
    assert.ok(defaultTarget(1, 'normal') > defaultTarget(20, 'normal'));
    assert.ok(defaultTarget(20, 'boss') < defaultTarget(20, 'hard'));
  });
});

describe('数值表、像素图', () => {
  it('CSV：# 开头的注释行、空行跳过；引号里能有逗号和换行；Excel 存的制表符分隔也认', () => {
    const { rows, errors } = parseCsv('# 注释\nid,name,goals\n1,"a, b","r:10 b:5"\n\n2,c,"x\ny"\n');
    assert.deepEqual(errors, []);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].name, 'a, b');
    assert.equal(rows[1].goals, 'x\ny');
    const tab = parseCsv('id\tmoves\n3\t20\n');
    assert.equal(tab.rows[0].moves, '20');
  });
  it('CSV：列数对不上、表头重复报错', () => {
    assert.ok(parseCsv('id,a\n1,2,3\n').errors.length > 0);
    assert.ok(parseCsv('id,id\n1,2\n').errors.length > 0);
  });
  it('一行转成带类型的值：数字、布尔、空格去掉，空格子不给', () => {
    const o = typedRow({ id: ' 4 ', moves: '20', boss: 'true', note: '', goals: 'r:10' });
    assert.equal(o.id, 4);
    assert.equal(o.moves, 20);
    assert.equal(o.boss, true);
    assert.equal(o.note, undefined);
    assert.equal(o.goals, 'r:10');
  });
  it('像素图量化：缩到格子、透明的格子是 -1、相近颜色并成一种、调色板按格子数排', () => {
    // 4×2：左两列红（其中一个偏一点）、右两列蓝，右下角透明
    const px = [
      [255, 0, 0, 255], [250, 8, 4, 255], [0, 0, 255, 255], [0, 0, 255, 255],
      [255, 0, 0, 255], [255, 0, 0, 255], [0, 0, 255, 255], [0, 0, 0, 0],
    ].flat();
    const g = quantizePixels(px, 4, 2, 4, 2, 48);
    assert.equal(g.w, 4);
    assert.equal(g.h, 2);
    assert.equal(g.palette.length, 2, '偏一点的红并进红');
    assert.equal(g.palette[0].count, 4, '红多排前面');
    assert.equal(g.cells[7], -1, '透明');
    assert.equal(g.cells[0], g.cells[1]);
    assert.notEqual(g.cells[0], g.cells[2]);
    const half = quantizePixels(px, 4, 2, 2, 1, 48);
    assert.equal(half.cells.length, 2);
  });
});

describe('关卡索引', () => {
  it('两个玩法块的 config/game/<玩法>/levels.json 都连续编号、每关文件都在', () => {
    for (const g of ['sort', 'tapclear']) {
      const ix = levels(g);
      assert.deepEqual(validateIndex(ix), [], g);
      assert.equal(ix.game, g, '索引写的玩法 id 和目录一致');
      for (const l of ix.levels) assert.ok(existsSync(join(CONFIG, `game/${g}/levels`, `${levelFileName(l.id)}.json`)), `${g} 第 ${l.id} 关`);
      const one = readJson<{ id?: number }>(join(CONFIG, `game/${g}/levels/${levelFileName(1)}.json`));
      assert.equal(one.id, 1);
    }
  });
  it('并入新关：同 id 覆盖、没写类型按间隔排、编号断了报错', () => {
    const ix: LevelIndex = { game: 'x', total: 2, hardEvery: 3, bossEvery: 6, pace: { normal: 100, hard: 150, boss: 200 }, levels: [{ id: 1, kind: 'normal' }, { id: 2, kind: 'normal' }] };
    const m = mergeIndex(ix, [{ id: 2, kind: 'boss' }, { id: 3 }]);
    assert.equal(m.total, 3);
    assert.equal(m.levels[1].kind, 'boss');
    assert.equal(m.levels[2].kind, 'hard');
    assert.ok(validateIndex({ ...m, levels: [m.levels[0], m.levels[2]], total: 2 }).length > 0);
  });
});
