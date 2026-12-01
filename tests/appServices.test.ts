import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adPath, adultCanLoad, analyticsPlan, audienceMatches, createRewardedRunner, toAnalyticsParams, type RewardedBackend } from '../src/platform/appServices.ts';

test('App 打点:布尔改成 1/0,太长的名字和字符串截断,最多 25 个参数', () => {
  const props: Record<string, string | number | boolean> = { ok: true, no: false, level: 7, name: 'x'.repeat(150), ['k'.repeat(50)]: 1, bad: Number.NaN };
  for (let i = 0; i < 30; i++) props[`p${i}`] = i;
  const out = toAnalyticsParams(props);
  assert.equal(out.ok, 1);
  assert.equal(out.no, 0);
  assert.equal(out.level, 7);
  assert.equal((out.name as string).length, 100);
  assert.ok('k'.repeat(40) in out, '参数名截到 40 个字');
  assert.ok(!('bad' in out), 'NaN 丢掉');
  assert.equal(Object.keys(out).length, 25);
});

/** 假的广告后台:load / show 的结果按顺序给 */
function fakeBackend(loads: boolean[], shows: boolean[]): RewardedBackend & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    load: () => {
      calls.push('load');
      return loads.shift() ?? true ? Promise.resolve() : Promise.reject(new Error('no fill'));
    },
    show: () => {
      calls.push('show');
      return Promise.resolve(shows.shift() ?? true);
    },
  };
}

test('App 激励视频:先预加载,点了就放,放完马上加载下一条;同时点两次只放一次', async () => {
  const b = fakeBackend([true, true, true], [true, false]);
  const ads = createRewardedRunner(b);
  assert.equal(await ads.preload(), true);
  assert.equal(ads.isReady(), true);
  const [first, second] = await Promise.all([ads.show(), ads.show()]);
  assert.equal(first, 'earned', '看完拿到奖励');
  assert.equal(second, 'closed', '前一条还在放,第二次点不算');
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(b.calls, ['load', 'show', 'load'], '放完马上加载下一条');
  assert.equal(await ads.show(), 'closed', '中途关掉 = 没拿到奖励');
});

test('App 激励视频:没加载好就现场加载;加载失败返回 none(提示“现在没有视频”),下次还能再试', async () => {
  const b = fakeBackend([false, true, true], [true]);
  const ads = createRewardedRunner(b);
  assert.equal(await ads.show(), 'none', '没广告可放');
  assert.equal(await ads.show(), 'earned', '下次重新加载成功就能放');
});

test('年龄分流:未答不出广告;12 岁及以下、13–17 走儿童待遇;18+ 成人', () => {
  assert.equal(adPath(null), 'none');
  assert.equal(adPath('child'), 'child');
  assert.equal(adPath('teen'), 'child');
  assert.equal(adPath('adult'), 'adult');
});

test('请求配置读回:儿童要 CHILD + G,成人不设年龄待遇、分级 T;对不上就不加载', () => {
  assert.ok(audienceMatches('child', { child: true, rating: 'G' }));
  assert.ok(!audienceMatches('child', { child: true, rating: 'T' }));
  assert.ok(!audienceMatches('child', { child: false, rating: 'G' }));
  assert.ok(audienceMatches('adult', { child: false, rating: 'T' }));
  assert.ok(!audienceMatches('adult', { child: true, rating: 'T' }));
});

test('成人广告资格:canRequestAds,且 GDPR 适用时第 1 项已同意', () => {
  assert.ok(adultCanLoad(true, { gdprApplies: 0, purpose1: false }));
  assert.ok(adultCanLoad(true, { gdprApplies: 1, purpose1: true }));
  assert.ok(!adultCanLoad(true, { gdprApplies: 1, purpose1: false }));
  assert.ok(!adultCanLoad(false, { gdprApplies: 0, purpose1: true }));
});

test('统计资格:未答、未满 18 不收;18+ 非欧洲自动开,欧洲跟 UMP,第 1 项被拒就拒;地区没判出来先不开', () => {
  const nonEu = { gdprApplies: 0, purpose1: false };
  const euYes = { gdprApplies: 1, purpose1: true };
  const euNo = { gdprApplies: 1, purpose1: false };
  for (const age of [null, 'child', 'teen'] as const) {
    for (const tcf of [nonEu, euYes, euNo]) assert.deepEqual(analyticsPlan(age, tcf), { enabled: false, storage: 'deny' });
  }
  assert.deepEqual(analyticsPlan('adult', nonEu), { enabled: true, storage: 'grant' });
  assert.deepEqual(analyticsPlan('adult', euYes), { enabled: true, storage: 'ump' });
  assert.deepEqual(analyticsPlan('adult', euNo), { enabled: true, storage: 'deny' });
  assert.deepEqual(analyticsPlan('adult', { gdprApplies: -1, purpose1: false }), { enabled: false, storage: 'deny' });
});
