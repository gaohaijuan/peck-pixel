// 测试共用：读配置、建存档。
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { AdsConfig, CardDef, EconomyConfig, ShellUiConfig } from '../assets/scripts/core/config';
import type { LevelIndex } from '../assets/scripts/core/levels/table';
import type { LevelsConfig } from '../assets/scripts/core/sort/config';
import type { Theme } from '../assets/scripts/core/theme';
import * as PlayerData from '../assets/scripts/core/meta/playerData';
import type { SaveData } from '../assets/scripts/core/meta/save';

export const CLIENT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const ROOT = join(CLIENT, '..');
export const CONFIG = join(CLIENT, 'assets/resources/config');

export function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

export const eco = (): EconomyConfig => readJson<EconomyConfig>(join(CONFIG, 'economy.json'));
export const ads = (): AdsConfig => readJson<AdsConfig>(join(CONFIG, 'ads.json'));
/** 插屏规则的用例：按「打开插屏」测（底座默认 ads.json 里 interstitial.enabled=false，关掉时另有用例） */
export const adsWithInterstitial = (): AdsConfig => {
  const a = ads();
  return { ...a, interstitial: { ...a.interstitial, enabled: true } };
};
/** 当前玩法（默认 sort）的关卡索引（外壳读的那份）和排序玩法的出题参数 */
export const levels = (game = 'sort'): LevelIndex => readJson<LevelIndex>(join(CONFIG, `game/${game}/levels.json`));
export const sortGen = (): LevelsConfig => readJson<LevelsConfig>(join(CONFIG, 'game/sort/gen.json'));
export const ui = (): ShellUiConfig => readJson<ShellUiConfig>(join(CONFIG, 'shell_ui.json'));
export const theme = (): Theme => readJson<Theme>(join(CONFIG, 'theme.json'));
export const tuning = (game = 'sort'): Record<string, number> => readJson<Record<string, number>>(join(CONFIG, `game/${game}/tuning.json`));
export const cards = (): CardDef[] => readJson<{ cards: CardDef[] }>(join(CONFIG, 'cards.json')).cards;

/** 一份新存档，进度在第 level 关 */
export function fresh(e: EconomyConfig, level = 1): SaveData {
  const s = PlayerData.create(e);
  s.level = level;
  return s;
}
