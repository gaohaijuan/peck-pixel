// 蚂蚁搬糖的玩法块入口（docs/gameplay-block.md）：实现 ui/gameHost.ts 的 GameplayModule，Boot 里一行登记。
// 规则 rules/（纯逻辑）、场地 view.ts、图 ui/game/a_*（tools/art/svg/antsort.ts 程序画）、数值 config/game/antsort/。
import { Node } from 'cc';
import { App } from '../../services/app';
import * as fx from '../../ui/fx';
import type { GameplayModule } from '../../ui/gameHost';
import { at, box, img } from '../../ui/kit';
import { pieceColor } from '../../ui/theme';
import { Sprite } from 'cc';
import { setRuleConfig, type RuleConfig } from './rules/config';
import { rules, saveCodec } from './rules/index';
import type { AntLevel } from './rules/types';
import { AntField } from './view';

/** 首页主视觉：一块小方糖画（包糖纸的糖），两只戴帽子的蚂蚁绕着走 */
function homeHero(parent: Node, w: number, h: number): Node {
  const root = box('hero', parent, w, h);
  const art = ['.1.000.1.', '110000011', '112222211', '110000011', '.1.000.1.'];
  const s = Math.min(w / 11, h / 8);
  const cubes: Node[] = [];
  art.forEach((row, y) =>
    row.split('').forEach((ch, x) => {
      if (ch === '.') return;
      const n = img(root, `game/a_cube_${ch}`, s, s, 'c');
      at(n, (x - 4) * s, (2 - y) * s + s * 0.6);
      cubes.push(n);
      fx.popIn(n, 0.1 + (x + y) * 0.03, 0.3);
    }),
  );
  [0, 6].forEach((c, i) => {
    const a = box('ant', root, s * 1.3, s * 1.3);
    img(a, 'game/a_ant', s * 1.3, s * 1.3, 'body');
    const hat = img(a, 'game/a_hat', s * 0.45, s * 0.45, 'hat');
    at(hat, 0, s * 0.3);
    (hat.getComponent(Sprite) as Sprite).color = pieceColor(c);
    at(a, (i ? 1 : -1) * s * 5.4, -s * 2.2);
    a.angle = i ? 30 : -30;
    fx.delay(a, 0.6, () => fx.bob(a, 6, 1.4, i));
  });
  return root;
}

export const gameplay: GameplayModule = {
  rules: rules as unknown as GameplayModule['rules'],
  saveCodec,
  counter: 'none',
  configFiles: ['rules'],
  onConfig: () => setRuleConfig(App.config.game.rules as RuleConfig),
  // 道具（顺序 = 道具栏顺序，和 economy.json 的 skills.order 一致）：时光倒流、提示。0.3.0 先接这两个，加个窝 / 随手拿 / 弹弓 / 大胃王后面接
  skills: [
    { id: 'undo', icon: 'icon/skill_undo' },
    { id: 'hint', icon: 'icon/skill_hint' },
  ],
  createView: (host, level) => new AntField(host, level as AntLevel),
  goalsOf: () => [],
  homeHero,
  homeFrames: ['game/a_cube_0', 'game/a_cube_1', 'game/a_cube_2', 'game/a_ant', 'game/a_hat'],
  tipArt: () => null,
  tipKey: () => null,
  loseKey: () => 'UI_LOSE_NESTS',
  reviveKey: () => 'REVIVE_NEST',
};
