// 颜色盒着色后,同一关里不同的颜色必须还分得开(0.1.9 第 10 关:暗红盒子被画成和黑盒子一样的深灰)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LevelDef } from '../src/core/types.ts';
import { colorGap, crateTint, displayPalette } from '../src/app/draw.ts';
import levels from '../src/levels/levels.json' with { type: 'json' };

test('每关颜色盒着色后任意两色仍分得开', () => {
  for (const def of levels as unknown as LevelDef[]) {
    const shown = def.handmade ? Object.values(def.palette) : displayPalette(Object.values(def.palette));
    const tints = shown.map(crateTint);
    for (let i = 0; i < tints.length; i++)
      for (let j = i + 1; j < tints.length; j++) {
        const g = colorGap(tints[i], tints[j]);
        assert.ok(g >= 0.1, `第 ${def.id} 关:${shown[i]} 和 ${shown[j]} 的盒子着色后太像(差 ${g.toFixed(3)})`);
      }
  }
});
