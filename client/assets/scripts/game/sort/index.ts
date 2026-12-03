// 默认玩法「排序」的入口（玩法块，docs/gameplay-block.md）：规则、关卡、场地、手感都是果园 Flower Sort 原样搬来的，
// 画面换成通用的占位图（ui/game/s_*，./run.sh theme 按主题表程序画；新游戏照键名换成 Codex 出的图）。
// Boot 里一行 useGameplay(gameplay) 登记；外壳（局内页、结算、导入工具、体检、录屏）只认这个接口。
import { Node } from 'cc';
import type { GameplayModule, GameView } from '../../ui/gameHost';
import { at, box } from '../../ui/kit';
import { jiggle } from '../../ui/motion';
import * as fx from '../../ui/fx';
import { sortGen, sortUi } from './cfg';
import { artIndex, drawBeam, drawFlower, drawPot, drawRope, POT_ASPECT } from './draw';
import { rules, saveCodec, setGen, type SortGameLevel } from './rules';
import { tipArt } from './tipArt';
import { SortView } from './view';

/**
 * 首页主视觉：一根横杆挂四串，杆上四个篮子；每串的元素慢慢晃、时不时有一个跳一下（不抢「开始」按钮）
 */
function homeHero(parent: Node, w: number, h: number): Node {
  const root = box('hero', parent, w, h);
  const fc = sortUi().flowers;
  const cols = [
    [0, 1, 0],
    [2, 2, 1],
    [1, 0, 2, 3],
    [3, 3],
  ];
  const n = cols.length;
  const colW = Math.min(w / (n + 0.6), h / 3.4);
  const f = colW * 0.82;
  const potW = f * 1.25;
  const potH = potW * POT_ASPECT;
  const beamH = f * 0.4;
  const xs = cols.map((_, i) => (i - (n - 1) / 2) * colW);
  const top = h / 2 - potH - 6;
  const beam = drawBeam(root, colW * n + colW * 0.4, beamH, fc, xs, [], 'beam');
  at(beam, 0, top - beamH / 2);
  const all: Node[] = [];
  cols.forEach((fruit, i) => {
    const x = xs[i];
    const pot = drawPot(root, potW, [0, 2, 1, 3][i], fc, `pot${i}`);
    at(pot, x, top + potH / 2 - 4);
    fx.popIn(pot, 0.05 + i * 0.06, 0.36);
    const cell = f * 1.18;
    const line = drawRope(root, cell * 4.2, [0, 2, 1, 3][i], fc, `rope${i}`);
    at(line, x, top - beamH);
    fruit.forEach((c, k) => {
      const node = drawFlower(root, c, f, fc, `f${i}_${k}`);
      at(node, x, top - beamH - f * 0.6 - k * cell);
      all.push(node);
      fx.popIn(node, 0.2 + i * 0.07 + k * 0.05, 0.4);
      fx.delay(node, 0.7, () => fx.bob(node, 3 + (k % 2) * 2, 2.4 + i * 0.3, i * 0.9 + k));
    });
  });
  let k = 0;
  const poke = (): void => {
    if (!root.isValid) return;
    const node = all[(k * 5 + 3) % all.length];
    if (k % 3 === 2) fx.punch(node, 1.18, 0.22);
    else jiggle(node, 7);
    k++;
    fx.delay(root, 1.4 + (k % 3) * 0.5, poke);
  };
  fx.delay(root, 1.6, poke);
  return root;
}

const TIP_OF: Record<string, string> = { bag: 'TIP_HIDDEN', vine: 'TIP_LOCK', ice: 'TIP_ICE', tie: 'TIP_TIE', rows: 'TIP_ROWS', swap: 'TIP_SWAP' };

export const gameplay: GameplayModule = {
  rules: rules as unknown as GameplayModule['rules'],
  saveCodec,
  counter: 'none',
  configFiles: ['gen'],
  onConfig: () => setGen(sortGen()),
  // 道具（顺序 = 道具栏顺序，和 economy.json 的 skills.order 一致）：撤销、提示、加一根空绳、直接收一篮
  skills: [
    { id: 'undo', icon: 'icon/skill_undo' },
    { id: 'hint', icon: 'icon/skill_hint' },
    { id: 'rope', icon: 'icon/skill_rope' },
    { id: 'fill', icon: 'icon/skill_fill' },
  ],
  createView: (host, level) => new SortView(host, level as SortGameLevel),
  goalsOf: () => [],
  resultItems: (view: GameView) => (view as SortView).s.collected.map((c) => `game/s_item_${artIndex(c)}`),
  homeHero,
  tipArt,
  // 机制第一次出现弹哪条说明（mechanicsOf 的名字 → 文案键）；换绳（waves）不弹
  tipKey: (m) => TIP_OF[m] ?? null,
  // 首页主视觉用到的图：横杆、绳、盆、前四种元素
  homeFrames: ['game/s_rail', 'game/s_rope', 'game/s_rope_end', ...[0, 1, 2, 3].map((i) => `game/s_cup_${i}`), ...[0, 1, 2, 3].map((i) => `game/s_item_${i}`)],
  loseKey: (reason) => (reason === 'clock' ? 'UI_LOSE_TIMEOUT' : 'UI_LOSE_STUCK'),
  reviveKey: (reason) => (reason === 'clock' ? 'REVIVE_CLOCK' : 'REVIVE_STUCK'),
};
