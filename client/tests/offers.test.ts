// 内购商品规则（core/meta/offers）和商品表（config/offers.json）的对齐。
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { OffersConfig } from '../assets/scripts/core/config';
import * as Offers from '../assets/scripts/core/meta/offers';
import * as PlayerData from '../assets/scripts/core/meta/playerData';
import * as Skills from '../assets/scripts/core/meta/skills';
import { CONFIG, eco as loadEco, fresh, readJson } from './helpers';

const ECO = loadEco();
const CFG = readJson<OffersConfig>(join(CONFIG, 'offers.json'));
const get = (id: string) => {
  const o = Offers.byId(CFG, id);
  assert.ok(o, `商品表里有 ${id}`);
  return o;
};

describe('内购商品表', () => {
  it('商品 ID 不重复、只用小写字母数字下划线（两端商店都认）；价格、种类、道具都对得上', () => {
    const ids = CFG.offers.map((o) => o.id);
    assert.equal(new Set(ids).size, ids.length);
    const skills = Skills.ids(ECO);
    for (const o of CFG.offers) {
      assert.match(o.id, /^[a-z][a-z0-9_]{2,40}$/, o.id);
      assert.ok(o.usd > 0, `${o.id} 有参考价`);
      assert.ok(['noads', 'bundle', 'coins', 'fail'].includes(o.kind), `${o.id} 种类`);
      for (const k of Object.keys(o.skills ?? {})) assert.ok(skills.includes(k), `${o.id} 里的道具 ${k} 在 economy.json 的 skills 里`);
      if (o.kind === 'coins') assert.ok(o.consumable && (o.coins ?? 0) > 0, `${o.id} 金币包是消耗型、有金币`);
      if (o.kind === 'noads') assert.ok(!o.consumable && o.noAds, `${o.id} 去广告是非消耗型`);
      if (o.once) assert.ok(!o.consumable, `${o.id} 只能买一次的是非消耗型（能恢复购买）`);
    }
  });

  it('金币包越贵每美元给的金币越多（不然大包没人买）', () => {
    const packs = CFG.offers.filter((o) => o.kind === 'coins').sort((a, b) => a.usd - b.usd);
    for (let i = 1; i < packs.length; i++) {
      const prev = (packs[i - 1].coins ?? 0) / packs[i - 1].usd;
      const cur = (packs[i].coins ?? 0) / packs[i].usd;
      assert.ok(cur > prev, `${packs[i].id} 每美元 ${cur.toFixed(0)} 应多于 ${packs[i - 1].id} 的 ${prev.toFixed(0)}`);
    }
  });

  it('首版只卖去广告（CLAUDE.md 第 11 条）', () => {
    assert.deepEqual(
      CFG.offers.filter((o) => o.live).map((o) => o.kind),
      ['noads'],
    );
  });
});

describe('内购发货', () => {
  it('金币包：发金币，同一个订单号只发一次', () => {
    const s = fresh(ECO, 20);
    const c0 = s.coins;
    const o = get('coins_t2');
    const got = Offers.grant(s, ECO, o, 'A1');
    assert.deepEqual(got, [{ kind: 'coin', amount: o.coins }]);
    assert.equal(s.coins, c0 + (o.coins ?? 0));
    assert.equal(Offers.grant(s, ECO, o, 'A1'), null);
    assert.equal(s.coins, c0 + (o.coins ?? 0));
    Offers.grant(s, ECO, o, 'A2');
    assert.equal(s.coins, c0 + 2 * (o.coins ?? 0));
    assert.equal(s.iap.count, 2);
  });

  it('新手礼包：金币 + 道具，只能买一次，买过就不再显示', () => {
    const s = fresh(ECO, 20);
    const o = get('starter_pack');
    assert.ok(Offers.visible(CFG, s, 20, true).some((x) => x.id === o.id));
    Offers.grant(s, ECO, o, 'B1');
    for (const [id, n] of Object.entries(o.skills ?? {})) assert.equal(Skills.count(s, id), n);
    assert.ok(Offers.owns(s, o.id));
    assert.ok(!Offers.visible(CFG, s, 20, true).some((x) => x.id === o.id));
    // 商店重发同一件（另一个订单号）：不重复发金币
    const c = s.coins;
    assert.deepEqual(Offers.grant(s, ECO, o, 'B2'), []);
    assert.equal(s.coins, c);
  });

  it('去广告：买了立即生效，不再显示去广告卡', () => {
    const s = fresh(ECO, 5);
    assert.equal(Offers.adsRemoved(s), false);
    Offers.grant(s, ECO, get('no_ads'), 'C1');
    assert.equal(Offers.adsRemoved(s), true);
    assert.ok(!Offers.visible(CFG, s, 5, true).some((x) => x.kind === 'noads'));
  });

  it('显示：没到 from 关不出现；正式包只出 live 的；失败礼包能单独取', () => {
    const s = fresh(ECO, 1);
    const fail = get('fail_pack');
    assert.ok(!Offers.visible(CFG, s, fail.from - 1, true).some((x) => x.id === fail.id));
    assert.deepEqual(
      Offers.visible(CFG, s, fail.from, true, 'fail').map((x) => x.id),
      [fail.id],
    );
    assert.ok(Offers.visible(CFG, s, 100, false).every((x) => x.live));
  });

  it('恢复购买：补上非消耗型（去广告、礼包），消耗型和不认识的忽略；已经有的不再发', () => {
    const s = fresh(ECO, 10);
    const done = Offers.restore(s, ECO, CFG, ['no_ads', 'coins_t1', 'nope', 'starter_pack']);
    assert.deepEqual(done, ['no_ads', 'starter_pack']);
    assert.ok(Offers.adsRemoved(s));
    assert.deepEqual(Offers.restore(s, ECO, CFG, ['no_ads', 'starter_pack']), []);
  });

  it('订单号只记最近 ORDER_MEMORY 个', () => {
    const s = fresh(ECO, 10);
    const o = get('coins_t1');
    for (let i = 0; i < Offers.ORDER_MEMORY + 10; i++) Offers.grant(s, ECO, o, `O${i}`);
    assert.equal(s.iap.orders.length, Offers.ORDER_MEMORY);
    assert.equal(s.iap.orders[0], 'O10');
  });

  it('金币包角标「多给几成」：最便宜那档 0，越大的包越多', () => {
    const packs = CFG.offers.filter((o) => o.kind === 'coins').sort((a, b) => a.usd - b.usd);
    assert.equal(Offers.bonusPct(CFG, packs[0]), 0);
    const pcts = packs.map((p) => Offers.bonusPct(CFG, p));
    for (let i = 1; i < pcts.length; i++) assert.ok(pcts[i] >= pcts[i - 1]);
    assert.ok(pcts[pcts.length - 1] > 0);
  });

  it('旧存档没有 iap 字段：读档补上默认值', () => {
    const raw = JSON.parse(JSON.stringify(PlayerData.create(ECO))) as Record<string, unknown>;
    delete raw.iap;
    const s = PlayerData.load(raw, ECO);
    assert.deepEqual(s.iap, { owned: [], noAds: false, orders: [], count: 0 });
  });
});
