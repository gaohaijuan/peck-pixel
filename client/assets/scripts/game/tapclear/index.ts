// 示例玩法「点消方块」的入口（玩法块，换玩法时整块替换，docs/gameplay-block.md）：实现 ui/gameHost.ts 的 GameplayModule。
// Boot 里一行 useGameplay(gameplay) 登记；外壳（局内页、结算、导入工具、体检、录屏）只认这个接口。
import { Node } from 'cc';
import type { GameplayModule } from '../../ui/gameHost';
import { at, box } from '../../ui/kit';
import { jiggle } from '../../ui/motion';
import * as fx from '../../ui/fx';
import { rules, saveCodec } from './rules';
import { BOMB, CRATE, type DemoLevel } from './rules/types';
import { newState } from './rules/rules';
import { DemoBoard, goalViews, pieceImg } from './view/board';

/** 首页主视觉：一小堆方块叠成金字塔，慢慢飘、时不时有一块跳一下（不抢「开始」按钮） */
function homeHero(parent: Node, w: number, h: number): Node {
  const root = box('hero', parent, w, h);
  const rows = [[0, 1, 2, 3], [4, 5, 1], [2, BOMB], [3]];
  const s = Math.min(w / 4.6, h / 4.4);
  const all: Node[] = [];
  rows.forEach((row, r) => {
    row.forEach((c, i) => {
      const n = pieceImg(root, c, s * 0.96);
      const x = (i - (row.length - 1) / 2) * s;
      const y = -h / 2 + s * 0.6 + r * s * 0.9;
      at(n, x, y);
      n.angle = ((i * 7 + r * 5) % 9) - 4;
      all.push(n);
      fx.popIn(n, 0.1 + (rows.length - r) * 0.05 + i * 0.04, 0.4);
      fx.delay(n, 0.6, () => fx.bob(n, 4 + (i % 2) * 2, 2.6 + r * 0.3, i * 0.7 + r));
    });
  });
  // 每隔一会儿随机一块跳一下 / 颤一下
  let k = 0;
  const poke = (): void => {
    if (!root.isValid) return;
    const n = all[(k * 5 + 3) % all.length];
    if (k % 3 === 2) fx.punch(n, 1.18, 0.22);
    else jiggle(n, 7);
    k++;
    fx.delay(root, 1.4 + (k % 3) * 0.5, poke);
  };
  fx.delay(root, 1.6, poke);
  return root;
}

/** 玩法说明的配图：TIP_CRATE 一排同色块挨着木箱；TIP_BOMB 六块同色 → 炸弹 */
function tipArt(parent: Node, key: string): Node | null {
  const s = 92;
  if (key === 'TIP_CRATE') {
    const n = box('tip', parent, s * 4, s * 2);
    [0, 0, CRATE, 1, 0, 0, 0, 1].forEach((c, i) => at(pieceImg(n, c, s * 0.94), ((i % 4) - 1.5) * s, i < 4 ? s / 2 : -s / 2));
    return n;
  }
  if (key === 'TIP_BOMB') {
    const n = box('tip', parent, s * 5, s * 2);
    for (let i = 0; i < 6; i++) at(pieceImg(n, 1, s * 0.84), ((i % 3) - 2.6) * s * 0.86, i < 3 ? s * 0.44 : -s * 0.44);
    const b = pieceImg(n, BOMB, s * 1.2);
    at(b, s * 1.7, 0);
    fx.delay(b, 0.3, () => fx.punch(b, 1.2, 0.3));
    return n;
  }
  return null;
}

export const gameplay: GameplayModule = {
  rules: rules as unknown as GameplayModule['rules'],
  saveCodec,
  counter: 'moves',
  skills: [
    { id: 'hammer', icon: 'icon/skill_hammer' },
    { id: 'shuffle', icon: 'icon/skill_shuffle' },
    { id: 'moves', icon: 'icon/skill_moves' },
  ],
  createView: (host, level) => new DemoBoard(host, level as DemoLevel),
  goalsOf: (level) => goalViews(newState(level as DemoLevel).goals),
  homeHero,
  tipArt,
  loseKey: () => 'UI_LOSE_MOVES',
  reviveKey: () => 'REVIVE_MOVES',
};
