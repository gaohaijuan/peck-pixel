// 微信小游戏入口(打包成 dist-wx/game.js)
import { startApp } from './app/app.ts';
import { useGameFonts } from './app/draw.ts';
import type { LevelDef } from './core/types.ts';
import levels from './levels/levels.json';
import { createWechatPlatform, loadWechatFonts } from './platform/wechat.ts';

const platform = createWechatPlatform();
const fonts = loadWechatFonts();
if (fonts) useGameFonts(fonts.ui, fonts.num);
startApp(platform, levels as unknown as LevelDef[]);
