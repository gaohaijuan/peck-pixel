// 显示用的糖果色(draw.ts 的 displayPalette):每一关换完颜色以后,任意两种颜色都一眼分得开,轮廓是纯黑。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BED_COLOR } from '../src/core/config.ts';
import { colorGap, displayPalette } from '../src/app/draw.ts';
import levels from '../src/levels/levels.json' with { type: 'json' };

// 手画的关卡(handmade)按原色显示,门槛按手画标准 0.1(docs/art/level-art-standard.md);Twemoji 转来的走 displayPalette,门槛 0.135
test('显示配色:每一关的颜色两两分得开,和画板底色也分得开,而且有纯黑', () => {
  for (const lv of levels as unknown as { id: number; handmade?: boolean; palette: Record<string, string> }[]) {
    const shown = lv.handmade ? Object.values(lv.palette) : displayPalette(Object.values(lv.palette));
    const gap = lv.handmade ? 0.1 : 0.135;
    assert.ok(shown.includes('#121212'), `第 ${lv.id} 关没有纯黑的轮廓`);
    for (let i = 0; i < shown.length; i++) {
      assert.ok(colorGap(shown[i], BED_COLOR) >= 0.07, `第 ${lv.id} 关:${shown[i]} 和画板底色太像`);
      for (let j = i + 1; j < shown.length; j++) {
        assert.ok(colorGap(shown[i], shown[j]) >= gap, `第 ${lv.id} 关:${shown[i]} 和 ${shown[j]} 太像(${colorGap(shown[i], shown[j]).toFixed(3)})`);
      }
    }
  }
});
