// 网页版入口
import { startApp } from './app/app.ts';
import { useGameFonts } from './app/draw.ts';
import { S } from './app/strings.ts';
import { VERSION } from './app/version.ts';
import type { LevelDef } from './core/types.ts';
import levels from './levels/levels.json';
import { createWebPlatform } from './platform/web.ts';
import { loadWebFonts, NUM_FONT, UI_FONT } from './platform/webFonts.ts';

document.title = `${S.gameName} ${VERSION}`;
const canvas = document.getElementById('game') as HTMLCanvasElement;
const level = Number(new URLSearchParams(location.search).get('level')) || undefined;
const platform = createWebPlatform(canvas);
// 字体先装好再开始画(糖盒上的数字会缓存成小图,中途换字体会留下旧字)
void loadWebFonts().then((ok) => {
  if (ok) useGameFonts(UI_FONT, NUM_FONT);
  const screen = startApp(platform, levels as unknown as LevelDef[], level);
  // 调试和自动化测试用:在控制台里可以直接看和操作当前这一局
  (window as unknown as { __screen: unknown }).__screen = screen;
});
