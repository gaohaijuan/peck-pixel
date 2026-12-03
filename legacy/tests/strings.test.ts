// 文字表(src/app/strings.ts):首版只有英文界面,玩家看得到的字里不能混进中文;每一关的画都要有英文名。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { levelName, S, tierName } from '../src/app/strings.ts';
import { TIERS } from '../src/core/config.ts';
import levels from '../src/levels/levels.json' with { type: 'json' };

const CJK = /[　-〿一-鿿＀-￯]/;

/** 把文字表里所有会显示出来的值(含函数的返回值)摊平;对象的 key 不算(档位和关卡名的 key 是中文代号) */
function values(x: unknown, out: string[] = []): string[] {
  if (typeof x === 'string') out.push(x);
  else if (typeof x === 'function') out.push(String((x as (...a: unknown[]) => unknown)(3, 'Normal')));
  else if (Array.isArray(x)) x.forEach((v) => values(v, out));
  else if (x && typeof x === 'object') Object.values(x).forEach((v) => values(v, out));
  return out;
}

test('文字表:显示的文字全是英文', () => {
  for (const v of values(S)) assert.ok(!CJK.test(v), `文字表里有中文:${v}`);
});

test('文字表:每一关的画、每个档位都有英文名', () => {
  for (const lv of levels as unknown as { id: number; name: string }[]) {
    assert.ok(!CJK.test(levelName(lv.name)), `第 ${lv.id} 关「${lv.name}」没有英文名(加到 strings.ts 的 levelNames)`);
  }
  for (const t of TIERS) assert.ok(!CJK.test(tierName(t)), `档位「${t}」没有英文名`);
});
