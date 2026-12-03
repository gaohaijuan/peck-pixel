// 部件图集(npm run kit 生成)要齐:代码里用到的每个部件都在 kit.json 里,九宫边不超过部件本身
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const meta = JSON.parse(readFileSync(new URL('../src/art/kit.json', import.meta.url), 'utf8')) as {
  w: number;
  h: number;
  tintGain: number;
  parts: Record<string, { x: number; y: number; w: number; h: number; nine?: number[]; face?: number[] }>;
};
const src = readFileSync(new URL('../src/app/kit.ts', import.meta.url), 'utf8');
const names = [...src.slice(src.indexOf('export type PartName'), src.indexOf('export type KitMeta')).matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);

test('代码里用到的部件都在图集里', () => {
  assert.ok(names.length >= 30);
  for (const n of names) assert.ok(meta.parts[n], `图集里缺部件 ${n}(重跑 npm run kit)`);
});

test('部件都在图集范围内,九宫边和可写区合理', () => {
  for (const [n, p] of Object.entries(meta.parts)) {
    assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= meta.w && p.y + p.h <= meta.h, `${n} 超出图集`);
    if (p.nine) assert.ok(p.nine[0] + p.nine[2] <= p.w && p.nine[1] + p.nine[3] <= p.h, `${n} 九宫边比部件还大`);
    if (p.face) assert.ok(p.face[0] < p.face[2] && p.face[1] < p.face[3] && p.face[2] <= p.w && p.face[3] <= p.h, `${n} 可写区不对`);
  }
  assert.ok(meta.tintGain >= 1 && meta.tintGain < 2);
});
