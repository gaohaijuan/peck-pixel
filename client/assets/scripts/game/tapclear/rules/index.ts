// 示例玩法的规则层入口：实现 core/gameplay.ts 的 GameRules。工具（导入、校验、挑候选、体检、录屏）和局内都从这里取。
import type { GameRules, GameSaveCodec } from '../../../core/gameplay';
import { play } from './bot';
import { fromParams, fromPixels, levelToJson, parseLevel } from './level';
import { legalMoves, newState, result, revive, tap } from './rules';
import type { DemoLevel, DemoState } from './types';

export const RULES_ID = 'tapclear';

export const rules: GameRules<DemoLevel, DemoState, number> = {
  id: RULES_ID,
  version: 1,
  fromParams,
  parseLevel,
  fromPixels,
  serialize: levelToJson,
  newState,
  status: (s) => s.status,
  legalMoves,
  apply: tap,
  bot: play,
  // 一局多长：每步约 1.8 秒（看、点、等动画），基准 02 的 pace
  paceSeconds: (_lv, run) => run.moves.length * 1.8,
  revive,
  result,
};

/** 玩法自己的存档块：示例玩法只记每关最少用了几步（展示用），新玩法按需加字段、加版本迁移 */
export const saveCodec: GameSaveCodec = {
  id: RULES_ID,
  version: 1,
  fresh: () => ({ bestSteps: {} as Record<string, number> }),
  migrate: () => null,
};
