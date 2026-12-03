// 排序玩法读自己的两份配置：局内手感 config/game/sort/tuning.json（SortUiConfig）、出题参数 config/game/sort/gen.json（LevelsConfig，局内的提示、死局检查预算在里面）。
// 外壳启动时按 GameplayModule.configFiles 读好放在 App.config.tuning / App.config.game.gen。
import type { LevelsConfig, SortUiConfig } from '../../core/sort/config';
import { App } from '../../services/app';

export function sortUi(): SortUiConfig {
  return App.config.tuning as unknown as SortUiConfig;
}

export function sortGen(): LevelsConfig {
  return App.config.game.gen as LevelsConfig;
}
