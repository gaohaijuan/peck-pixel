// 离屏小图缓存:按像素封顶、先删最久没用的、删掉的画布立刻释放
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SpriteCache, type Canvasish } from '../src/app/spriteCache.ts';

const canvas = (w: number, h: number): Canvasish => ({ width: w, height: h, getContext: () => null });

test('超出像素预算时先删最久没用的，并把它的尺寸清零', () => {
  const c = new SpriteCache(250);
  const a = canvas(10, 10);
  const b = canvas(10, 10);
  c.set('a', a);
  c.set('b', b);
  assert.equal(c.get('a'), a); // a 刚用过，b 变成最久没用的
  const d = canvas(10, 10);
  c.set('d', d); // 300 > 250 → 删 b
  assert.equal(c.get('b'), undefined);
  assert.equal(b.width, 0);
  assert.equal(b.height, 0);
  assert.equal(c.get('a'), a);
  assert.equal(c.get('d'), d);
  assert.equal(c.pixels, 200);
  assert.equal(c.size, 2);
});

test('单张就超预算时也留下刚放进来的那张', () => {
  const c = new SpriteCache(50);
  c.set('a', canvas(5, 5));
  const big = canvas(20, 20);
  c.set('big', big);
  assert.equal(c.size, 1);
  assert.equal(c.get('big'), big);
  assert.equal(big.width, 20);
});

test('clear 释放全部画布并清零计数', () => {
  const c = new SpriteCache(1000);
  const a = canvas(4, 4);
  c.set('a', a);
  c.clear();
  assert.equal(c.size, 0);
  assert.equal(c.pixels, 0);
  assert.equal(a.width, 0);
});

test('同一个键换新图时旧图被释放、计数不重复', () => {
  const c = new SpriteCache(1000);
  const a = canvas(4, 4);
  c.set('k', a);
  c.set('k', canvas(2, 2));
  assert.equal(a.width, 0);
  assert.equal(c.pixels, 4);
});
