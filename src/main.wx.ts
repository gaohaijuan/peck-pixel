// 微信小游戏入口(打包成 dist-wx/game.js)
import { startApp } from './app/app.ts';
import type { LevelDef } from './core/types.ts';
import levels from './levels/levels.json';
import { createWechatPlatform } from './platform/wechat.ts';

const platform = createWechatPlatform();
startApp(platform, levels as unknown as LevelDef[]);
