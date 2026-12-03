// 布置小空间（core/meta/decor.ts，docs/01 4.21）
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { DecorConfig } from '../assets/scripts/core/config';
import * as Decor from '../assets/scripts/core/meta/decor';
import * as PlayerData from '../assets/scripts/core/meta/playerData';
import { CONFIG, eco as loadEco, readJson } from './helpers';

const eco = loadEco();
const table = (): DecorConfig => readJson<DecorConfig>(join(CONFIG, 'decor.json'));

/** 两个小空间：A 两个槽，B 在 A 完成后开 */
const mini = (): DecorConfig => ({
  spaces: [
    {
      id: 'a',
      name: 'A',
      w: 100,
      h: 100,
      reward: { coins: 50, skills: { hint: 1 } },
      slots: [
        { id: 's1', name: 'S1', x: 0, y: 0, w: 10, h: 10, styles: [{ id: 'a1', price: 100 }, { id: 'a2', price: 200 }] },
        { id: 's2', name: 'S2', x: 0, y: 0, w: 10, h: 10, styles: [{ id: 'b1', price: 150 }, { id: 'b2', price: 250 }, { id: 'b3', price: 400 }] },
      ],
    },
    { id: 'b', name: 'B', unlock: { level: 10, after: 'a' }, w: 100, h: 100, reward: {}, slots: [{ id: 's', name: 'S', x: 0, y: 0, w: 1, h: 1, styles: [{ id: 'c1', price: 10 }, { id: 'c2', price: 20 }] }] },
  ],
});

describe('布置小空间', () => {
  it('发行的表自查通过：id 不重、每槽 2–3 种样式、价格正整数、奖励道具在 economy 里', () => {
    assert.deepEqual(Decor.validate(table(), eco), []);
  });

  it('示例：1 个空间 6 个槽；填满约 6 关的金币（每过一关 0.5–1 件），完成奖励不超过一件基础款的两倍', () => {
    const t = table();
    assert.equal(t.spaces.length, 1);
    const sp = t.spaces[0];
    assert.equal(sp.slots.length, 6);
    const { fill, all } = Decor.totals(sp);
    // 一关净剩约 260 金币（eco-sim，有广告）：基础款 200–320，填满 1200–1900
    for (const sl of sp.slots) {
      const cheapest = sl.styles.reduce((m, s) => Math.min(m, s.price), Infinity);
      assert.ok(cheapest >= 130 && cheapest <= 520, `${sl.id} 最便宜 ${cheapest}`);
    }
    assert.ok(fill >= 6 * 130 && fill <= 6 * 520, `填满 ${fill}`);
    assert.ok(all > fill * 3, '买齐所有样式远多于只填满');
    assert.ok((sp.reward.coins ?? 0) <= 2 * 320);
  });

  it('买：扣钱、摆上、记下买过；钱不够、已经有了、没开都买不了', () => {
    const cfg = mini();
    const s = PlayerData.create(eco);
    s.coins = 120;
    assert.equal(Decor.canBuy(cfg, s, 'a', 's1', 'a2', 1), 'coins');
    assert.equal(Decor.canBuy(cfg, s, 'a', 'nope', 'a1', 1), 'missing');
    const r = Decor.buy(cfg, s, 'a', 's1', 'a1', 1);
    assert.ok(r.ok);
    assert.equal(s.coins, 20);
    assert.equal(Decor.chosen(s, 'a', 's1'), 'a1');
    assert.deepEqual(Decor.owned(s, 'a', 's1'), ['a1']);
    assert.equal(Decor.canBuy(cfg, s, 'a', 's1', 'a1', 1), 'owned');
    assert.equal(Decor.canBuy(cfg, s, 'b', 's', 'c1', 99), 'locked', 'B 要 A 完成');
    assert.deepEqual(Decor.progress(s, cfg.spaces[0]), { filled: 1, total: 2 });
  });

  it('买过的样式之间免费换；没买过的换不了；换样式不影响完成度', () => {
    const cfg = mini();
    const s = PlayerData.create(eco);
    s.coins = 1000;
    Decor.buy(cfg, s, 'a', 's1', 'a1', 1);
    Decor.buy(cfg, s, 'a', 's1', 'a2', 1);
    assert.equal(Decor.chosen(s, 'a', 's1'), 'a2');
    assert.equal(s.coins, 700);
    assert.ok(Decor.choose(s, 'a', 's1', 'a1'));
    assert.equal(Decor.chosen(s, 'a', 's1'), 'a1');
    assert.equal(s.coins, 700, '换不花钱');
    assert.equal(Decor.choose(s, 'a', 's2', 'b1'), false);
    assert.deepEqual(Decor.progress(s, cfg.spaces[0]), { filled: 1, total: 2 });
  });

  it('填满最后一个槽：空间完成，发一次奖励（金币 + 道具）；之后再买别的样式不再发；下一个空间按条件开', () => {
    const cfg = mini();
    const s = PlayerData.create(eco);
    s.coins = 1000;
    Decor.buy(cfg, s, 'a', 's1', 'a1', 1);
    const hint0 = s.tools.hint ?? 0;
    const r = Decor.buy(cfg, s, 'a', 's2', 'b1', 1);
    assert.deepEqual(r.completed, { space: 'a', coins: 50, skills: { hint: 1 } });
    assert.equal(s.coins, 1000 - 100 - 150 + 50);
    assert.equal(s.tools.hint, hint0 + 1);
    assert.ok(Decor.isDone(s, 'a'));
    const again = Decor.buy(cfg, s, 'a', 's2', 'b2', 1);
    assert.ok(again.ok && !again.completed);
    assert.equal(Decor.spaceOpen(cfg, s, cfg.spaces[1], 9), false, '还没到第 10 关');
    assert.equal(Decor.spaceOpen(cfg, s, cfg.spaces[1], 10), true);
    assert.equal(Decor.currentSpace(cfg, s, 10)?.id, 'b');
    assert.equal(Decor.currentSpace(cfg, s, 5)?.id, 'a', 'B 没开时停在 A（已完成，欣赏用）');
  });

  it('最便宜的下一件先补空槽；红点 = 当前空间有空槽且买得起', () => {
    const cfg = mini();
    const s = PlayerData.create(eco);
    s.coins = 1000;
    assert.equal(Decor.cheapestNext(s, cfg.spaces[0])?.style.id, 'a1');
    Decor.buy(cfg, s, 'a', 's1', 'a1', 1);
    // s1 已填：先补空的 s2（b1 150），而不是 s1 的 a2（200）——也不是更便宜的已填槽
    assert.equal(Decor.cheapestNext(s, cfg.spaces[0])?.style.id, 'b1');
    s.coins = 100;
    assert.equal(Decor.hasAffordable(cfg, s, 1), false);
    s.coins = 150;
    assert.equal(Decor.hasAffordable(cfg, s, 1), true);
    Decor.buy(cfg, s, 'a', 's2', 'b1', 1);
    assert.equal(Decor.hasAffordable(cfg, s, 1), false, '完成了就不亮');
  });

  it('自查能抓出：样式只有 1 种、价格不是正整数、after 指向不存在的空间、奖励道具不存在', () => {
    const cfg = mini();
    cfg.spaces[0].slots[0].styles = [{ id: 'x', price: 0 }];
    cfg.spaces[1].unlock = { after: 'zzz' };
    cfg.spaces[0].reward.skills = { nope: 1 };
    const errs = Decor.validate(cfg, eco).join('\n');
    assert.match(errs, /2–3 种样式/);
    assert.match(errs, /价格要是正整数/);
    assert.match(errs, /不存在的 zzz/);
    assert.match(errs, /nope/);
  });

  it('老存档没有 decor 字段：读档补上空的', () => {
    const raw = JSON.parse(JSON.stringify(PlayerData.create(eco))) as Record<string, unknown>;
    delete raw.decor;
    const s = PlayerData.load(raw, eco);
    assert.deepEqual(s.decor, { owned: {}, chosen: {}, done: [] });
  });
});
