// 云存档选哪一份（core/meta/cloud.ts，docs/01 4.13）：关数高的赢，一样时存得晚的赢；没同步过的设备关数一样时让云端。
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as Cloud from '../assets/scripts/core/meta/cloud';
import { eco, fresh, ui } from './helpers';

const E = eco();

function cloudOf(level: number, at: number, patch: (s: ReturnType<typeof fresh>) => void = () => undefined): Cloud.CloudPayload {
  const s = fresh(E, level);
  s.savedAt = at;
  patch(s);
  const p = Cloud.unpack(Cloud.pack(s));
  assert.ok(p);
  return p;
}

describe('云存档', () => {
  it('打包再解开还是同一份', () => {
    const s = fresh(E, 7);
    s.savedAt = 123;
    s.coins = 55;
    const p = Cloud.unpack(Cloud.pack(s));
    assert.ok(p);
    assert.equal(p.level, 7);
    assert.equal(p.at, 123);
    assert.deepEqual(p.save, JSON.parse(JSON.stringify(s)));
  });

  it('云端没有、坏了、外壳不对都当没有', () => {
    assert.equal(Cloud.unpack(''), null);
    assert.equal(Cloud.unpack('{坏了'), null);
    assert.equal(Cloud.unpack('{"v":2,"level":1,"at":0,"save":{}}'), null);
    assert.equal(Cloud.unpack('{"v":1,"level":"3","at":0,"save":{}}'), null);
    assert.equal(Cloud.choose(fresh(E, 3), null, true), 'local');
  });

  it('关数高的赢，不管谁存得晚', () => {
    const local = fresh(E, 10);
    local.savedAt = 1000;
    assert.equal(Cloud.choose(local, cloudOf(12, 10), true), 'cloud');
    assert.equal(Cloud.choose(local, cloudOf(8, 5000), true), 'local');
    assert.equal(Cloud.choose(local, cloudOf(8, 5000), false), 'local');
  });

  it('关数一样：存得晚的赢；一模一样就不动', () => {
    const local = fresh(E, 10);
    local.savedAt = 1000;
    assert.equal(Cloud.choose(local, cloudOf(10, 1001), true), 'cloud');
    assert.equal(Cloud.choose(local, cloudOf(10, 999), true), 'local');
    assert.equal(Cloud.choose(local, cloudOf(10, 1000), true), 'same');
  });

  it('新装（没同步过）关数一样时用云端的：第 1 关不盖掉另一台设备攒的金币', () => {
    const local = fresh(E, 1);
    local.savedAt = 5000;
    assert.equal(Cloud.choose(local, cloudOf(1, 10, (s) => (s.coins = 300)), false), 'cloud');
  });

  it('云端是别的存档版本：不读也不写', () => {
    const local = fresh(E, 1);
    assert.equal(Cloud.choose(local, cloudOf(30, 10, (s) => (s.version = 999)), true), 'skip');
  });

  it('换成云端的：留本机的设置，清掉正在打的关，第一次打开取早的那天', () => {
    const local = fresh(E, 1);
    local.settings = { sound: false, music: false, vibrate: true, lang: 'ja' };
    local.installDay = 200;
    const cloud = cloudOf(20, 10, (s) => {
      s.coins = 777;
      s.playing = 20;
      s.installDay = 150;
      s.settings.lang = 'en';
    });
    const got = Cloud.adopt(local, cloud, E);
    assert.equal(got.level, 20);
    assert.equal(got.coins, 777);
    assert.equal(got.playing, 0);
    assert.equal(got.installDay, 150);
    assert.deepEqual(got.settings, local.settings);
    assert.notEqual(got.settings, local.settings);
    // 本机还没记第一次打开那天（-1）时用云端的
    local.installDay = -1;
    assert.equal(Cloud.adopt(local, cloud, E).installDay, 150);
  });

  it('换成云端的：缺的字段补默认值', () => {
    const cloud = cloudOf(5, 10);
    delete (cloud.save as Record<string, unknown>).stars;
    const got = Cloud.adopt(fresh(E, 1), cloud, E);
    assert.deepEqual(got.stars, {});
  });

  it('game_ui.json 有云存档的几个时间', () => {
    const c = ui().cloud;
    for (const k of ['bootWait', 'uploadDelay', 'resumeGap'] as const) assert.ok(c[k] > 0, k);
  });
});
