// 外围系统（core/meta）的规则：数值从 economy.json 读，不在测试里写死，改了数值测试照样过；改了规则要改这里。
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as Odds from '../assets/scripts/core/meta/odds';
import * as Album from '../assets/scripts/core/meta/album';
import * as Bonus from '../assets/scripts/core/meta/bonus';
import * as Cards from '../assets/scripts/core/meta/cards';
import { Combo, stepWindowFor } from '../assets/scripts/core/meta/combo';
import * as DailyChallenge from '../assets/scripts/core/meta/dailyChallenge';
import * as Endless from '../assets/scripts/core/sort/endless';
import * as Features from '../assets/scripts/core/meta/features';
import * as Iq from '../assets/scripts/core/meta/iq';
import * as Ladder from '../assets/scripts/core/meta/ladder';
import * as LevelChest from '../assets/scripts/core/meta/levelChest';
import * as Lives from '../assets/scripts/core/meta/lives';
import * as Meta from '../assets/scripts/core/meta/meta';
import * as PlayerData from '../assets/scripts/core/meta/playerData';
import * as Settle from '../assets/scripts/core/meta/settle';
import * as SignIn from '../assets/scripts/core/meta/signIn';
import * as Skills from '../assets/scripts/core/meta/skills';
import * as Special from '../assets/scripts/core/meta/special';
import * as Stars from '../assets/scripts/core/meta/stars';
import * as Tasks from '../assets/scripts/core/meta/tasks';
import * as Themes from '../assets/scripts/core/meta/themes';
import * as Wheel from '../assets/scripts/core/meta/wheel';
import { Rng } from '../assets/scripts/core/rng/rng';
import { ads, adsWithInterstitial, cards, eco as loadEco, fresh, ui } from './helpers';

const ECO = loadEco();
const CARDS = cards();
const NOW = 3_000_000;
const DAY = 100;

describe('生命', () => {
  it('按 regenSeconds 恢复，离线只恢复到上限', () => {
    const s = fresh(ECO, 30);
    s.lives.count = 0;
    s.lives.stamp = NOW;
    s.lives.lastNow = NOW;
    assert.equal(Lives.count(s, ECO, NOW + ECO.lives.regenSeconds), 1);
    assert.equal(Lives.count(s, ECO, NOW + ECO.lives.regenSeconds * 100), ECO.lives.max);
  });

  it('补满不比一条条买贵：缺几条 × 单价，refillCoins 封顶；按这个价扣', () => {
    const L = ECO.lives;
    for (let miss = 1; miss <= L.max; miss++) {
      const s = fresh(ECO, 30);
      s.lives.count = L.max - miss;
      s.lives.stamp = NOW;
      s.lives.lastNow = NOW;
      const price = Math.min(L.refillCoins, miss * L.buyOneCoins);
      assert.equal(Lives.refillPrice(s, ECO, NOW), price);
      s.coins = 10_000;
      assert.ok(Lives.buyRefill(s, ECO, NOW));
      assert.equal(s.coins, 10_000 - price);
      assert.equal(Lives.count(s, ECO, NOW), L.max);
      assert.equal(Lives.refillPrice(s, ECO, NOW), 0, '满了');
    }
  });

  it('关掉生命系统（lives.enabled = false）：随时能开局、输了离开都不扣', () => {
    const eco = { ...ECO, lives: { ...ECO.lives, enabled: false } };
    const s = fresh(eco, 30);
    s.lives.count = 0;
    assert.ok(Lives.canStart(s, eco, 30, NOW));
    assert.equal(Lives.lose(s, eco, 30, true, NOW), false);
  });

  it('走过步后直接关掉 App：下次启动补扣 1 条、记一次失败；前几关不扣命；没在打就什么都不做', () => {
    const s = fresh(ECO, 30);
    s.playing = 30;
    const before = Lives.count(s, ECO, NOW);
    assert.equal(Meta.settleAbandoned(s, ECO, NOW), true);
    assert.equal(s.lives.count, before - 1);
    assert.equal(s.playing, 0);
    assert.deepEqual(s.fails, { level: 30, count: 1, gifted: false });
    assert.equal(Meta.settleAbandoned(s, ECO, NOW), false);
    assert.equal(s.lives.count, before - 1);
    s.playing = ECO.lives.freeUntilLevel;
    assert.equal(Meta.settleAbandoned(s, ECO, NOW), false);
    assert.equal(s.playing, 0);
  });

  it('前几关不扣命；无限生命期间不扣', () => {
    const ECO_ON = { ...ECO, lives: { ...ECO.lives, enabled: true } };
    const s = fresh(ECO, 30);
    assert.equal(Lives.lose(s, ECO_ON, ECO_ON.lives.freeUntilLevel, true, NOW), false);
    assert.equal(Lives.lose(s, ECO_ON, 30, true, NOW), true);
    Lives.grantUnlimited(s, 600, NOW);
    assert.equal(Lives.lose(s, ECO_ON, 30, true, NOW + 10), false);
  });
});

describe('新手保护期（docs/01 4.2b）', () => {
  const P = ECO.protect;

  it('配了保护期：前 until 关不扣命，和保护期一样长', () => {
    assert.ok(P);
    assert.equal(ECO.lives.freeUntilLevel, P.until);
  });

  it('输了再进送 1 个已解锁的道具，同一关只送一次；换关清零', () => {
    assert.ok(P);
    const bay = Skills.unlockLevel(ECO, P.gift[0]);
    const lvl = Math.min(P.until, bay + 1);
    const s = fresh(ECO, lvl);
    assert.equal(Skills.retryGift(s, ECO, lvl), null, '没输过不送');
    Meta.failLevel(s, ECO, lvl);
    const before = Skills.count(s, P.gift[0]);
    assert.equal(Skills.retryGift(s, ECO, lvl), P.gift[0]);
    assert.equal(Skills.count(s, P.gift[0]), before + 1);
    Meta.failLevel(s, ECO, lvl);
    assert.equal(Skills.retryGift(s, ECO, lvl), null, '同一关只送一次');
    s.level = lvl + 1;
    Meta.failLevel(s, ECO, lvl + 1);
    assert.equal(s.fails.gifted, false);
    if (lvl + 1 <= P.until) assert.equal(Skills.retryGift(s, ECO, lvl + 1), P.gift[0]);
  });

  it('道具还没解锁的关、保护期以后、重玩旧关都不送', () => {
    assert.ok(P);
    const first = Math.min(...P.gift.map((id) => Skills.unlockLevel(ECO, id)));
    if (first > 1) {
      const s = fresh(ECO, first - 1);
      Meta.failLevel(s, ECO, first - 1);
      assert.equal(Skills.retryGift(s, ECO, first - 1), null);
    }
    const late = fresh(ECO, P.until + 1);
    Meta.failLevel(late, ECO, P.until + 1);
    assert.equal(Skills.retryGift(late, ECO, P.until + 1), null);
    const old = fresh(ECO, P.until);
    Meta.failLevel(old, ECO, P.until);
    assert.equal(Skills.retryGift(old, ECO, P.until - 1), null);
  });

  it('每局第一次输复活免费，第二次起照常；保护期以后、每日挑战（关号 0）不免费', () => {
    assert.ok(P);
    assert.equal(Skills.freeRevive(ECO, 1, 0), P.freeRevive);
    assert.equal(Skills.freeRevive(ECO, P.until, 1), false);
    assert.equal(Skills.freeRevive(ECO, P.until + 1, 0), false);
    assert.equal(Skills.freeRevive(ECO, 0, 0), false);
  });

  it('同一关连输 2 次、4 次各易化一档', () => {
    const s = fresh(ECO, 12);
    assert.equal(Meta.easeFor(s, ECO, 12), 0);
    const got = [1, 2, 3, 4].map(() => Meta.failLevel(s, ECO, 12));
    assert.deepEqual(got, [0, 1, 1, 2]);
    assert.equal(Meta.easeFor(s, ECO, 13), 0);
  });
});

describe('结算与进度', () => {
  it('过当前关：发金币、进度 +1、当天首胜送转盘次数和无限生命', () => {
    const s = fresh(ECO, 7);
    const r = Settle.win(s, ECO, { level: 7, challenge: false, day: DAY, now: NOW });
    assert.equal(s.level, 8);
    assert.equal(r.coins, ECO.levelCoins);
    assert.ok(r.first_win);
    assert.ok(Wheel.spinsLeft(s, ECO, DAY) > 0);
  });

  it('过关金币按盆算（coinsPerPot × 目标盆数，难关一样）', () => {
    assert.ok(ECO.coinsPerPot, 'economy.json 要配 coinsPerPot');
    const s = fresh(ECO, 5);
    const r = Settle.win(s, ECO, { level: 5, challenge: true, day: DAY, now: NOW, pots: 12 });
    assert.equal(r.coins_base, 12 * (ECO.coinsPerPot ?? 0));
  });

  it('结算广告只在难关、超难关、计时无尽结束时有，只抽已经开放的技能；看完发奖', () => {
    const rng = new Rng(3);
    assert.equal(Settle.drawFinishAd(ECO, 'normal', ['undo', 'hint', 'rope'], rng), null);
    assert.ok(Settle.drawFinishAd(ECO, 'endless', ['undo', 'hint', 'rope'], rng));
    for (let i = 0; i < 200; i++) {
      const p = Settle.drawFinishAd(ECO, 'hard', ['undo'], rng);
      assert.ok(p);
      assert.ok(p.kind === 'coins' || p.id === 'undo', '没开放的技能不进奖池');
    }
    const s = fresh(ECO, 10);
    const c0 = s.coins;
    Settle.grantFinishAd(s, { kind: 'coins', amount: 500, weight: 1 });
    assert.equal(s.coins, c0 + 500);
    Settle.grantFinishAd(s, { kind: 'skill', id: 'hint', amount: 3, weight: 1 });
    assert.equal(Skills.count(s, 'hint'), 3);
  });

  it('前 10 关不主动出广告（quietUntilLevel），插屏也是第 11 关起', () => {
    const a = adsWithInterstitial();
    assert.ok(Meta.adsQuiet(a, 10));
    assert.ok(!Meta.adsQuiet(a, 11));
    const s = fresh(ECO, 10);
    s.installDay = DAY - 30;
    assert.ok(!Meta.shouldShowInterstitial(s, a, 10, 1e6, DAY));
    assert.ok(Meta.shouldShowInterstitial(s, a, 11, 1e6, DAY));
  });

  it('插屏关掉（interstitial.enabled=false，果园集市只留激励视频）：什么时候都不弹', () => {
    const s = fresh(ECO, 50);
    s.installDay = DAY - 30;
    const off = ads();
    assert.equal(off.interstitial.enabled, false);
    assert.ok(!Meta.shouldShowInterstitial(s, off, 50, 1e9, DAY));
    assert.ok(Meta.shouldShowInterstitial(s, adsWithInterstitial(), 50, 1e9, DAY));
  });

  it('道具没库存看一次广告给 toolAdGrant 个', () => {
    for (const id of ECO.skills.order) assert.equal(Skills.adGrant(ECO, id), ECO.toolAdGrant?.[id] ?? 1);
    assert.equal(Skills.adGrant({ ...ECO, toolAdGrant: undefined }, 'undo'), 1);
  });

  it('重玩旧关不推进度', () => {
    const s = fresh(ECO, 20);
    Settle.win(s, ECO, { level: 3, challenge: false, day: DAY, now: NOW });
    assert.equal(s.level, 20);
  });

  it('功能按关开放', () => {
    for (const f of Object.keys(ECO.features)) {
      const at = Features.unlockLevel(ECO, f);
      assert.equal(Features.isUnlocked(ECO, f, at - 1), false, f);
      assert.equal(Features.isUnlocked(ECO, f, at), true, f);
    }
  });

  it('关卡不循环：超过总数按最后一关算，进度超过总数 = 全部通关', () => {
    assert.equal(Meta.levelFile(120, 120), 120);
    assert.equal(Meta.levelFile(121, 120), 120);
    assert.equal(Meta.allCleared(120, 120), false);
    assert.equal(Meta.allCleared(121, 120), true);
  });

  it('插屏频控：太早不弹', () => {
    const s = fresh(ECO, 1);
    assert.equal(Meta.shouldShowInterstitial(s, adsWithInterstitial(), 1, NOW, DAY), false);
  });

  it('新玩家插屏保护：装好当天、第二天要先打够局数，冷却也长；之后照常', () => {
    const a = adsWithInterstitial();
    const R = a.interstitial;
    const s = fresh(ECO, 30);
    s.installDay = DAY;
    const at = 1e6;
    const need0 = R.protectByDay?.[0] ?? 0;
    for (let i = 0; i < need0; i++) {
      assert.equal(Meta.shouldShowInterstitial(s, a, 30, at, DAY), false, `当天第 ${i} 局后不该弹`);
      Meta.countGame(s, DAY);
    }
    assert.equal(Meta.shouldShowInterstitial(s, a, 30, at, DAY), true);
    Meta.markInterstitial(s, 30, at);
    const cd0 = R.cdByDay?.[0] ?? R.minSeconds;
    assert.equal(Meta.shouldShowInterstitial(s, a, 31, at + cd0 - 1, DAY), false);
    assert.equal(Meta.shouldShowInterstitial(s, a, 31, at + cd0, DAY), true);
    // 第二天：局数从 0 数起
    const need1 = R.protectByDay?.[1] ?? 0;
    if (need1 > 0) assert.equal(Meta.shouldShowInterstitial(s, a, 31, at + 1e5, DAY + 1), false);
    for (let i = 0; i < need1; i++) Meta.countGame(s, DAY + 1);
    assert.equal(Meta.shouldShowInterstitial(s, a, 31, at + 1e5, DAY + 1), true);
    // 保护期过了：不限局数，冷却 minSeconds
    const late = DAY + (R.protectByDay?.length ?? 0) + 1;
    assert.equal(Meta.shouldShowInterstitial(s, a, 32, at + 1e5, late), true);
    Meta.markInterstitial(s, 32, at + 1e5);
    assert.equal(Meta.shouldShowInterstitial(s, a, 33, at + 1e5 + R.minSeconds, late), true);
  });

  it('插屏：重玩旧关不弹；刚看完激励视频 skipAfterRewardedSeconds 秒内不弹', () => {
    const a = adsWithInterstitial();
    const R = a.interstitial;
    assert.ok(R.skipAfterRewardedSeconds >= 60, '看完激励视频要有保护');
    const s = fresh(ECO, 40);
    s.installDay = DAY - 30;
    const at = 1e6;
    assert.equal(Meta.shouldShowInterstitial(s, a, 30, at, DAY + 10), true);
    assert.equal(Meta.shouldShowInterstitial(s, a, 30, at, DAY + 10, true), false, '重玩');
    Meta.markRewarded(s, at);
    assert.equal(Meta.shouldShowInterstitial(s, a, 30, at + R.skipAfterRewardedSeconds - 1, DAY + 10), false);
    assert.equal(Meta.shouldShowInterstitial(s, a, 30, at + R.skipAfterRewardedSeconds, DAY + 10), true);
  });
});

describe('无尽结算广告', () => {
  it('收满 adMinPots 盆才给，每天最多 adDaily 次，第二天重数', () => {
    const C = ECO.endless;
    assert.ok(C && C.adMinPots !== undefined && C.adDaily !== undefined, 'economy.json 要配 endless.adMinPots、adDaily');
    const s = fresh(ECO, 30);
    assert.equal(Endless.adOk(s, ECO, 1, DAY), false, '收 1 盆就退出不给');
    assert.equal(Endless.adOk(s, ECO, C.adMinPots - 1, DAY), false);
    for (let i = 0; i < C.adDaily; i++) {
      assert.ok(Endless.adOk(s, ECO, C.adMinPots, DAY));
      Endless.noteAd(s, DAY);
    }
    assert.equal(Endless.adOk(s, ECO, 99, DAY), false, '今天看满了');
    assert.ok(Endless.adOk(s, ECO, C.adMinPots, DAY + 1));
  });
});

describe('连击', () => {
  it('startAt 起算，到档位升档，金币封顶', () => {
    const c = new Combo();
    const rng = new Rng(1);
    let coins = 0;
    for (let i = 1; i <= 40; i++) coins += c.hit(i * 0.1, ECO.combo, rng, false).coins;
    assert.equal(c.best, 40);
    assert.equal(coins, ECO.combo.maxCoinsPerLevel);
  });

  it('连击窗口：秒数超了、但步数没超（容量 + base + 难度）还算连上；两样都超才断', () => {
    const cfg = ECO.combo;
    assert.ok(cfg.stepWindow, 'economy.json 要配 combo.stepWindow');
    const w = stepWindowFor(cfg, 5, 'normal');
    assert.equal(w, 5 + (cfg.stepWindow?.base ?? 0) + (cfg.stepWindow?.normal ?? 0));
    const c = new Combo();
    const rng = new Rng(1);
    c.hit(0, cfg, rng, false, 3, w);
    assert.equal(c.hit(cfg.windowSeconds + 50, cfg, rng, false, 3 + w, w).count, 2, '步数没超');
    assert.equal(c.hit(cfg.windowSeconds * 3 + 100, cfg, rng, false, 3 + w * 3, w).count, 1, '都超了');
  });

  it('超过窗口断连', () => {
    const c = new Combo();
    const rng = new Rng(1);
    c.hit(0, ECO.combo, rng);
    const r = c.hit(ECO.combo.windowSeconds + 1, ECO.combo, rng);
    assert.equal(r.count, 1);
  });

  it('续局现场存下的连击读回来接着数：连击金币、最高连击照旧，和没退出一样', () => {
    const rng = new Rng(1);
    const a = new Combo();
    const b = new Combo();
    for (let i = 1; i <= 6; i++) {
      a.hit(i * 0.5, ECO.combo, rng, false, i);
      b.hit(i * 0.5, ECO.combo, rng, false, i);
    }
    const back = Combo.load(JSON.parse(JSON.stringify(b.save())));
    a.hit(3.5, ECO.combo, rng, false, 7);
    back.hit(3.5, ECO.combo, rng, false, 7);
    assert.deepEqual(back.save(), a.save());
    assert.equal(back.coins, a.coins);
    assert.deepEqual(Combo.load(undefined).save(), new Combo().save(), '旧现场没有连击：从 0 算');
  });
});

describe('技能', () => {
  it('没解锁不能用；没库存、没免费次时要买', () => {
    const id = ECO.skills.order[0];
    const at = Skills.unlockLevel(ECO, id);
    const s = fresh(ECO, Math.max(1, at - 1));
    if (at > 1) assert.equal(Skills.canUse(s, ECO, id, 0), 'locked');
    s.level = (ECO.skills.freeAllUntil ?? 0) + 50;
    s.daily.toolFree = Object.fromEntries(ECO.skills.order.map((k) => [k, true]));
    s.daily.day = DAY;
    assert.equal(Skills.tryUse(s, ECO, id, 0, DAY, s.level, 0).reason, 'empty');
    Skills.add(s, id);
    assert.ok(Skills.tryUse(s, ECO, id, 0, DAY, s.level, 0).ok);
  });
});

describe('签到、转盘、任务、宝箱、星级、收藏、每日挑战', () => {
  it('签到一天一次', () => {
    const s = fresh(ECO, 30);
    const rng = new Rng(2);
    assert.ok(SignIn.canClaim(s, DAY));
    SignIn.claim(s, ECO, CARDS, rng, DAY, NOW);
    assert.equal(SignIn.canClaim(s, DAY), false);
    assert.ok(SignIn.canClaim(s, DAY + 1));
  });

  it('转盘：每天的免费次用完就没有了', () => {
    const s = fresh(ECO, 30);
    const rng = new Rng(3);
    const n = Wheel.spinsLeft(s, ECO, DAY);
    for (let i = 0; i < n; i++) Wheel.spin(s, ECO, CARDS, rng, DAY, NOW, 'spin');
    assert.equal(Wheel.spinsLeft(s, ECO, DAY), 0);
  });

  it('转盘概率加起来 100%', () => {
    const sum = Wheel.odds(ECO).reduce((a, o) => a + o.percent, 0);
    assert.ok(Math.abs(sum - 100) < 0.01);
  });

  it('每日任务：每天 count 项，做完能领积分宝箱', () => {
    const s = fresh(ECO, 30);
    const list = Tasks.list(s, ECO, DAY);
    assert.equal(list.length, ECO.tasks?.count);
    for (const t of list) Tasks.add(s, ECO, DAY, t.id, t.goal);
    assert.ok(Tasks.claimable(s, ECO, DAY) > 0);
  });

  it('周任务宝箱的稀有度保底：够格的新卡没有了也不会给低于保底的卡（复查 issue #11）', () => {
    const tiers = Tasks.tiers(ECO, 'week');
    const floorTier = tiers.findIndex((t) => t.card?.minRarity === 'rare' || t.card?.minRarity === 'epic' || t.card?.minRarity === 'legend');
    assert.ok(floorTier >= 0, '周任务里有「稀有以上」的卡档');
    const floor = Cards.rank(ECO, tiers[floorTier].card?.minRarity ?? 'common');
    const unlock = ECO.album.books[0].unlock;
    for (let seed = 0; seed < 16; seed++) {
      const s = fresh(ECO, Math.max(unlock, 11));
      Tasks.sync(s, ECO, DAY);
      s.week.points = tiers[floorTier].points;
      // 首册里够格的卡都已经有了，只缺低稀有度的卡
      for (const c of Album.pool(ECO, CARDS, s.level)) if (Cards.rank(ECO, c.rarity) >= floor) s.cards[c.id] = 1;
      const out = Tasks.claim(s, ECO, CARDS, 'week', floorTier, DAY, NOW, new Rng(seed));
      const card = out.find((p) => p.kind === 'card');
      assert.ok(card && card.kind === 'card', '领到一张卡');
      assert.ok(Cards.rank(ECO, card.rarity ?? '') >= floor, `种子 ${seed}：${card.card_id}（${card.rarity}）低于保底`);
      assert.equal(card.is_new, false, '够格的新卡没有了，给够格的重复卡');
    }
  });

  it('过关宝箱：收藏开放前不出卡', () => {
    const s = fresh(ECO, 2);
    const rng = new Rng(4);
    for (let i = 0; i < 30; i++) assert.notEqual(LevelChest.open(s, ECO, CARDS, 2, false, rng).kind, 'card');
  });

  it('星级：不用道具三颗星', () => {
    assert.equal(Stars.starsFor(ECO, 'normal', 0), 3);
  });

  it('收藏：每一册的卡都在 cards.json 里，开放后卡池只出开放的册子', () => {
    const ids = new Set(CARDS.map((c) => c.id));
    for (const b of ECO.album.books) for (const id of b.cards) assert.ok(ids.has(id), `${id} 不在 cards.json`);
    const pool = Album.pool(ECO, CARDS, ECO.album.books[0].unlock);
    assert.deepEqual(new Set(pool.map((c) => c.id)), new Set(ECO.album.books[0].cards));
  });

  it('收藏：一个场景一册，按场景起始关开放（第一册不早于收藏开放），每张卡只在一册里', () => {
    const chapters = ECO.chapters ?? [];
    assert.equal(ECO.album.books.length, chapters.length);
    ECO.album.books.forEach((b, i) => {
      const ch = chapters[i];
      assert.equal(b.chapter, ch.id);
      assert.equal(b.unlock, Math.max(ch.levelFrom, ECO.features.album ?? 0));
    });
    const all = ECO.album.books.flatMap((b) => b.cards);
    assert.equal(new Set(all).size, all.length);
    assert.equal(all.length, CARDS.length);
  });

  it('每日挑战：当天免费一次，第一步走了才记', () => {
    const s = fresh(ECO, 30);
    assert.ok(DailyChallenge.canStartFree(s, DAY));
    DailyChallenge.enter(s, ECO, DAY, 'free');
    assert.equal(DailyChallenge.isFree(s, DAY), false);
  });

  it('每日挑战重试：看完广告记进存档，进关时用掉一次；没看过不能按广告进，过了那天作废', () => {
    const s = fresh(ECO, 30);
    DailyChallenge.enter(s, ECO, DAY, 'free');
    assert.equal(DailyChallenge.enter(s, ECO, DAY, 'ad'), false, '没看广告');
    DailyChallenge.markAd(s, DAY);
    // 读关卡失败、重启：存档里还在
    const back = PlayerData.load(JSON.parse(JSON.stringify(s)), ECO);
    assert.ok(DailyChallenge.adPaid(back, DAY));
    assert.equal(DailyChallenge.adPaid(back, DAY + 1), false);
    assert.ok(DailyChallenge.enter(back, ECO, DAY, 'ad'));
    assert.equal(DailyChallenge.adPaid(back, DAY), false, '进关用掉');
    assert.equal(DailyChallenge.enter(back, ECO, DAY, 'ad'), false, '一次广告只进一次');
  });

  it('读档：版本不对开新档，缺的字段补默认值', () => {
    const s = PlayerData.load({ version: -1 }, ECO);
    assert.equal(s.level, 1);
    const raw = JSON.parse(JSON.stringify(PlayerData.create(ECO))) as Record<string, unknown>;
    delete raw.stars;
    assert.deepEqual(PlayerData.load(raw, ECO).stars, {});
  });
});

describe('玩家分档', () => {
  const T = ECO.tiers!;
  const pass = (s: ReturnType<typeof fresh>, clean = true) =>
    Settle.win(s, ECO, { level: s.level, challenge: false, day: DAY, now: NOW, clean });

  it('前几关都是 1 档；过了第 startAfter 关从 start 档起步', () => {
    const s = fresh(ECO, 1);
    for (let i = 1; i < T.startAfter; i++) pass(s);
    assert.equal(s.tier.lv, 1);
    assert.equal(Ladder.tierFor(s, ECO, T.startAfter), 1);
    pass(s);
    assert.equal(s.tier.lv, T.start);
    assert.equal(Ladder.tierFor(s, ECO, s.level), T.start);
  });

  it('干净过关连胜够了升一档；用了道具连胜清零；连着失败降一档', () => {
    const s = fresh(ECO, 30);
    s.tier.lv = 2;
    for (let i = 0; i < T.promote[1] - 1; i++) pass(s);
    pass(s, false);
    assert.equal(s.tier.lv, 2, '用了道具，连胜清零');
    for (let i = 0; i < T.promote[1]; i++) pass(s);
    assert.equal(s.tier.lv, 3);
    for (let i = 0; i < T.demoteAfterFails; i++) Meta.failLevel(s, ECO, s.level);
    assert.equal(s.tier.lv, 2);
  });

  it('主线连胜：首次过当前进度关加 1、记最高；当前关失败清零；重玩旧关不算', () => {
    const s = fresh(ECO, 30);
    pass(s);
    pass(s);
    pass(s);
    assert.deepEqual(s.streak, { now: 3, best: 3 });
    Settle.win(s, ECO, { level: 10, challenge: false, day: DAY, now: NOW });
    assert.equal(s.streak.now, 3, '重玩旧关不加');
    Meta.failLevel(s, ECO, 10);
    assert.equal(s.streak.now, 3, '旧关输了不清');
    Meta.failLevel(s, ECO, s.level);
    assert.deepEqual(s.streak, { now: 0, best: 3 });
    pass(s);
    assert.deepEqual(s.streak, { now: 1, best: 3 });
  });

  it('实验 dailyEasyStarts：每天前几次开当前进度关低一档，第二天重新数；不给 day 不看', () => {
    const s = fresh(ECO, 30);
    s.tier.lv = 3;
    const eco = { ...ECO, tiers: { ...T, dailyEasyStarts: 2 } };
    assert.equal(Ladder.tierFor(s, eco, 30, DAY), 2);
    Ladder.noteStart(s, DAY);
    assert.equal(Ladder.tierFor(s, eco, 30, DAY), 2);
    Ladder.noteStart(s, DAY);
    assert.equal(Ladder.tierFor(s, eco, 30, DAY), 3);
    assert.equal(Ladder.tierFor(s, eco, 30, DAY + 1), 2, '第二天重新数');
    assert.equal(Ladder.tierFor(s, eco, 30), 3);
    assert.equal(Ladder.tierFor(s, ECO, 30, DAY + 1), ECO.tiers?.dailyEasyStarts ? 2 : 3);
  });

  it('实验连击判法 steps：只看步数，停多久都不断', () => {
    const C = { ...ECO.combo, trigger: 'steps' as const };
    const c = new Combo();
    const rng = new Rng(1);
    c.hit(0, C, rng, false, 1, 6);
    assert.equal(c.broken(1000, C, 5, 6), false);
    assert.equal(c.broken(1, C, 8, 6), true);
    assert.equal(c.broken(1, ECO.combo, 8, 6), false, '默认判法：秒数没超就连上');
  });

  it('随机发技能：一个都没开放时发第一个技能（不发空的）', () => {
    const s = fresh(ECO, 1);
    const id = Skills.grantRandom(s, ECO, new Rng(1));
    assert.equal(id, Skills.ids(ECO)[0]);
    assert.equal(s.tools[id], (fresh(ECO, 1).tools[id] ?? 0) + 1);
  });

  it('同一关失败 lowerAfterRetries 次临时低一档', () => {
    const s = fresh(ECO, 30);
    s.tier.lv = 4;
    for (let i = 0; i < T.lowerAfterRetries; i++) Meta.failLevel(s, ECO, 30);
    assert.ok(s.tier.lv >= 2);
    assert.equal(Ladder.tierFor(s, ECO, 30), s.tier.lv - 1, '连输降档之外，这一关再临时低一档');
    s.level = 31;
    assert.equal(Ladder.tierFor(s, ECO, 31), s.tier.lv, '下一关不受影响');
  });

  it('重玩旧关：用默认题；输赢都不动当前关的失败记录（降档、加白绳保护）和档位', () => {
    const s = fresh(ECO, 21);
    s.tier.lv = 3;
    for (let i = 0; i < T.lowerAfterRetries; i++) Meta.failLevel(s, ECO, 21);
    const fails = { ...s.fails };
    const lv = s.tier.lv;
    const ease = Meta.easeFor(s, ECO, 21);
    assert.ok(ease > 0);
    assert.equal(Ladder.tierFor(s, ECO, 20), 1, '旧关用默认题');
    assert.equal(Meta.failLevel(s, ECO, 5), 0);
    Settle.win(s, ECO, { level: 5, challenge: false, day: DAY, now: NOW, clean: true });
    assert.deepEqual(s.fails, fails);
    assert.equal(s.tier.lv, lv);
    assert.equal(Meta.easeFor(s, ECO, 21), ease);
    assert.equal(s.level, 21);
  });

  it('重试过关不算干净连胜', () => {
    const s = fresh(ECO, 30);
    s.tier.lv = 2;
    for (let i = 0; i < T.promote[1] - 1; i++) pass(s);
    Meta.failLevel(s, ECO, s.level);
    s.tier.lv = 2;
    pass(s);
    assert.equal(s.tier.lv, 2, '失败过一次再过，连胜清零');
    assert.equal(s.tier.streak, 0);
  });
});

describe('双倍金币、存钱罐', () => {
  const D = ECO.doubleCoins!;
  const P = ECO.piggy!;
  const winHard = (s: ReturnType<typeof fresh>, level = s.level) =>
    Settle.win(s, ECO, { level, challenge: true, day: DAY, now: NOW, pots: 10 });

  it('第 from 关起的难关首次通关金币翻倍，每天最多 daily 次；重玩不翻倍', () => {
    const s = fresh(ECO, D.from);
    const plain = Settle.baseCoins(ECO, 'hard', 10);
    for (let i = 0; i < D.daily; i++) {
      const r = winHard(s);
      assert.equal(r.doubled, true);
      assert.equal(r.coins_base, plain * 2);
    }
    assert.equal(winHard(s).doubled, false, '今天拿满了');
    const t = fresh(ECO, D.from + 5);
    assert.equal(winHard(t, D.from).doubled, false, '重玩旧关');
    assert.equal(winHard(fresh(ECO, D.from - 1)).doubled, false, '还没到第 from 关');
  });

  it('存钱罐关位：from 起每 every 关；只有一盆的颜色里挑换绳最晚出来的；收满通关多得 coins', () => {
    assert.equal(Bonus.isPiggyLevel(ECO, P.from), true);
    assert.equal(Bonus.isPiggyLevel(ECO, P.from + P.every), true);
    assert.equal(Bonus.isPiggyLevel(ECO, P.from + 1), false);
    const lv = {
      id: 0, kind: 'normal' as const, colors: 4, target: 4, ref: [],
      ropes: [{ cap: 2, pot: 0, f: [] }, { cap: 2, pot: 1, f: [] }, { cap: 2, pot: -1, f: [] }],
      waves: [{ cap: 2, pot: 2, f: [] }, { cap: 2, pot: 0, f: [] }, { cap: 2, pot: 3, f: [] }],
    };
    assert.equal(Bonus.piggyColor(lv), 3);
    assert.equal(Bonus.piggyColor({ ...lv, waves: [{ cap: 2, pot: 0, f: [] }, { cap: 2, pot: 1, f: [] }] }), -1);
    const s = fresh(ECO, 30);
    const r = Settle.win(s, ECO, { level: 30, challenge: false, day: DAY, now: NOW, pots: 10, piggy: true });
    assert.equal(r.coins_piggy, P.coins);
    assert.equal(r.coins, r.coins_base + r.coins_combo + r.coins_best + P.coins);
  });
});

describe('结算 IQ 分', () => {
  const C = ECO.iq!;
  const base = { bestCombo: 0, steps: 50, refSteps: 50, items: 1, seconds: 200, estSeconds: 100 };
  it('连击、省步、不用道具、比预估快都加分；夹在 [min, max]', () => {
    const plain = Iq.score(C, base);
    assert.equal(plain, C.base + C.effPoints);
    assert.equal(Iq.score(C, { ...base, bestCombo: 3 }), plain + 3 * C.perCombo);
    assert.equal(Iq.score(C, { ...base, bestCombo: 99 }), plain + C.comboMax);
    assert.equal(Iq.score(C, { ...base, items: 0 }), plain + C.clean);
    assert.ok(Iq.score(C, { ...base, steps: 100 }) < plain, '走得多扣分');
    assert.ok(Iq.score(C, { ...base, seconds: 50 }) > plain, '比预估快加分');
    assert.equal(Iq.score(C, { ...base, steps: 1, bestCombo: 99, items: 0, seconds: 0 }), Math.min(C.max, Math.round(C.base + C.comboMax + C.effPoints * C.effCap + C.clean + C.fast)));
    assert.ok(Iq.score(C, { ...base, steps: 100000 }) >= C.min);
  });
});

describe('特殊挑战', () => {
  const C = ECO.special!;
  it('过了第 from 关开放，之后每过 every 关多一次机会；打赢一次少一次，题库轮着用', () => {
    assert.equal(Special.available(fresh(ECO, C.from), ECO), 0, '还没过第 from 关');
    const s = fresh(ECO, C.from + 1);
    assert.equal(Special.available(s, ECO), 1);
    assert.equal(Special.nextAt(s, ECO), C.from + C.every);
    s.level = C.from + C.every * 2 + 1;
    assert.equal(Special.available(s, ECO), 3);
    assert.equal(Special.nextIndex(s, ECO), 1);
    const coins = s.coins;
    const undo = Skills.count(s, 'undo');
    const r = Special.win(s, ECO, new Rng(3));
    assert.ok(r);
    assert.equal(Special.available(s, ECO), 2);
    assert.equal(Special.nextIndex(s, ECO), 2);
    assert.equal(s.coins, coins + (r.coins ?? 0));
    assert.equal(Skills.count(s, 'undo'), undo + (r.tools?.undo ?? 0));
    s.special.done = C.bank;
    assert.equal(Special.nextIndex(s, ECO), 1, '题库打完从头再来');
  });
});

describe('主题轮换', () => {
  const C = ECO.themes!;
  it('第 from 关起每 every 关换主题、轮着来；别的关不换；特殊挑战按题号轮着来', () => {
    assert.equal(Themes.forLevel(ECO, C.from - C.every), '');
    assert.equal(Themes.forLevel(ECO, C.from), C.list[0]);
    assert.equal(Themes.forLevel(ECO, C.from + 1), '');
    assert.equal(Themes.forLevel(ECO, C.from + C.every), C.list[1 % C.list.length]);
    assert.equal(Themes.forSpecial(ECO, 1), C.special ? C.list[0] : '');
    assert.equal(Themes.forSpecial(ECO, 2), C.special ? C.list[1 % C.list.length] : '');
  });
});


describe('日期往回调（跨时区、改系统时间）', () => {
  // 2026-11-23 是周一：自 1970-01-01 起第 20415 天
  const MON = 20415;
  it('每日次数、周积分只往前换：回到前一天再回来不重置、不多领', () => {
    const s = fresh(ECO, 30);
    let got = 0;
    while (Meta.takeFreeCoin(s, ECO, MON)) got++;
    s.week.points = 40;
    s.week.taskClaimed = [0];
    assert.equal(Meta.freeCoinLeft(s, ECO, MON - 1), 0, '前一天（上周日）也不能再领');
    while (Meta.takeFreeCoin(s, ECO, MON)) got++;
    assert.equal(got, ECO.freeCoin.daily, '同一天只领满一次');
    assert.equal(s.week.points, 40, '周积分不清');
    assert.deepEqual(s.week.taskClaimed, [0]);
    assert.equal(Meta.freeCoinLeft(s, ECO, MON + 1), ECO.freeCoin.daily, '真到了第二天照常换新');
  });

  it('签到、每日任务、每日挑战：日期往回调不能重签、重领、重打', () => {
    const s = fresh(ECO, 30);
    const rng = new Rng(1);
    assert.ok(SignIn.claim(s, ECO, cards(), rng, MON, 0));
    assert.equal(SignIn.canClaim(s, MON - 1), false);
    assert.equal(SignIn.claim(s, ECO, cards(), rng, MON - 1, 0), null);
    assert.equal(SignIn.canClaim(s, MON + 1), true);
    Tasks.sync(s, ECO, MON);
    const ids = s.tasks.ids.slice();
    Tasks.add(s, ECO, MON, 'play');
    Tasks.sync(s, ECO, MON - 1);
    assert.deepEqual(s.tasks.ids, ids, '任务表不换');
    assert.equal(s.tasks.day, MON);
    assert.ok(DailyChallenge.enter(s, ECO, MON, 'free'));
    DailyChallenge.win(s, ECO, cards(), MON, 0, rng);
    assert.ok(DailyChallenge.wonToday(s, MON - 1), '回到前一天也算今天过了');
    assert.equal(DailyChallenge.isFree(s, MON - 1), false);
  });
});

describe('概率公示（工作室基线第 30 条，core/meta/odds.ts）', () => {
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  it('宝箱抽奖各奖品加起来 100%，和配置的 weight 占比一致', () => {
    const o = Odds.wheel(ECO);
    assert.ok(Math.abs(sum(o.map((r) => r.percent)) - 100) < 1e-9);
    const total = sum(ECO.wheel.prizes.map((p) => p.weight));
    ECO.wheel.prizes.forEach((p, i) => assert.ok(Math.abs(o[i].percent - (p.weight / total) * 100) < 1e-9));
  });
  it('过关宝箱：普通关金币 + 道具 + 卡 = 100%；难关必出卡、稀有及以上更多', () => {
    const n = Odds.levelChest(ECO, false);
    assert.equal(n.coins + n.skill + n.card, 100);
    assert.equal(n.coins, ECO.chest.normal.coins);
    const c = Odds.levelChest(ECO, true);
    assert.equal(c.card, 100);
    for (const r of [n, c]) assert.ok(Math.abs(sum(r.rarities.map((x) => x.percent)) - 100) < 1e-9);
    const rare = (r: { rarities: { rarity: string; percent: number }[] }) => sum(r.rarities.filter((x) => ['rare', 'epic', 'legend'].includes(x.rarity)).map((x) => x.percent));
    assert.ok(rare(c) > rare(n));
  });
  it('特殊挑战奖包加起来 100%；连击送卡按连击数从小到大', () => {
    assert.ok(Math.abs(sum(Odds.special(ECO).map((r) => r.percent)) - 100) < 1e-9);
    const cc = Odds.comboCard(ECO);
    for (let i = 1; i < cc.length; i++) assert.ok(cc[i].at > cc[i - 1].at);
  });
  it('百分比显示最多两位小数', () => {
    assert.equal(Odds.pct(53), '53%');
    assert.equal(Odds.pct(0.30927835), '0.31%');
  });
});

describe('应用内评价（docs/01 4.20）', () => {
  const rule = ui().review;
  const T = 1_800_000_000;

  it('game_ui.json 按定的：第 9 关起、30 天一次', () => {
    assert.equal(rule.minLevel, 9);
    assert.equal(rule.cooldownDays, 30);
  });

  it('新档在第 minLevel 关起、没复活过关才请求', () => {
    const s = fresh(ECO);
    assert.equal(s.reviewAt, 0);
    assert.equal(Meta.shouldAskReview(s, rule, rule.minLevel - 1, false, T), false);
    assert.equal(Meta.shouldAskReview(s, rule, rule.minLevel, true, T), false);
    assert.equal(Meta.shouldAskReview(s, rule, rule.minLevel, false, T), true);
  });

  it('请求过以后 30 天内不再请求，满 30 天再请求', () => {
    const s = fresh(ECO);
    Meta.markReview(s, T);
    assert.equal(Meta.shouldAskReview(s, rule, 20, false, T + 29 * 86400), false);
    assert.equal(Meta.shouldAskReview(s, rule, 20, false, T + 30 * 86400), true);
  });

  it('系统时间往回调过：不连着请求；旧存档没有 reviewAt 按没请求过', () => {
    const s = fresh(ECO);
    Meta.markReview(s, T);
    assert.equal(Meta.shouldAskReview(s, rule, 20, false, T - 86400), false);
    const old = fresh(ECO) as Partial<ReturnType<typeof PlayerData.create>>;
    delete old.reviewAt;
    assert.equal(Meta.shouldAskReview(old as ReturnType<typeof PlayerData.create>, rule, 20, false, T), true);
  });
});
