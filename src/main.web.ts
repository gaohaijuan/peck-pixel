// 网页版入口
import { startApp } from './app/app.ts';
import { S } from './app/strings.ts';
import { VERSION } from './app/version.ts';
import type { LevelDef } from './core/types.ts';
import levels from './levels/levels.json';
import { createWebPlatform } from './platform/web.ts';

document.title = `${S.gameName} ${VERSION}`;
const canvas = document.getElementById('game') as HTMLCanvasElement;
const level = Number(new URLSearchParams(location.search).get('level')) || undefined;
const platform = createWebPlatform(canvas);
const screen = startApp(platform, levels as unknown as LevelDef[], level);
// 调试和自动化测试用:在控制台里可以直接看和操作当前这一局
(window as unknown as { __screen: unknown }).__screen = screen;
