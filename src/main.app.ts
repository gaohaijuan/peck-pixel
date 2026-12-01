// App 壳入口(安卓 / 苹果,打包成 dist/app/game.js,再由 Capacitor 拷进原生工程)
import { startApp } from './app/app.ts';
import { useGameFonts } from './app/draw.ts';
import { S } from './app/strings.ts';
import { VERSION } from './app/version.ts';
import type { LevelDef } from './core/types.ts';
import levels from './levels/levels.json';
import { createCapacitorPlatform } from './platform/capacitor.ts';
import { loadWebFonts, NUM_FONT, UI_FONT } from './platform/webFonts.ts';

document.title = `${S.gameName} ${VERSION}`;
const canvas = document.getElementById('game') as HTMLCanvasElement;
// 字体先装好再开始画
void loadWebFonts().then((ok) => {
  if (ok) useGameFonts(UI_FONT, NUM_FONT);
  startApp(createCapacitorPlatform(canvas), levels as unknown as LevelDef[]);
});
