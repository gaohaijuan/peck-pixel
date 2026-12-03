// 排序玩法（core/sort，果园 Flower Sort 的关卡底层）原有单测的夹具：果园的出题参数、160 关题面、特殊挑战题库、经济表，
// 放在 tests/fixtures/sort/（不进游戏包，只给 sort.test.ts 证明搬来的代码照旧能过）。游戏包里的排序关卡在 config/game/sort/。
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LevelsConfig } from '../assets/scripts/core/sort/config';

export const CONFIG = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/sort');

export function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

export const levels = (): LevelsConfig => readJson<LevelsConfig>(join(CONFIG, 'levels.json'));
