// 主循环:把平台、存档、游戏页接在一起。目前只有游戏页这一个页面;
// 以后加首页、选关页时,在这里加“当前页面”的切换(每个页面实现 update / draw / pointer / layout)。

import type { LevelDef } from '../core/types.ts';
import type { Platform } from '../platform/types.ts';
import { GameScreen } from './gameScreen.ts';
import { Progress } from './progress.ts';

export function startApp(p: Platform, levels: LevelDef[], startLevel?: number): GameScreen {
  const ctx = p.canvas.getContext('2d');
  if (!ctx) throw new Error('拿不到画布');
  const progress = new Progress(p);
  const screen = new GameScreen(p, progress, levels);
  const wanted = startLevel ?? progress.data.unlocked;
  screen.load(Math.max(1, Math.min(wanted, levels.length)));

  p.onPointer((kind, x, y) => screen.pointer(kind, x, y));
  p.onResize(() => screen.layout());
  let last = 0;
  p.onVisibility(() => (last = 0)); // 切回来时不要把离开的那段时间一口气补上

  const loop = (ms: number): void => {
    const dt = last ? Math.min((ms - last) / 1000, 0.05) : 0;
    last = ms;
    screen.update(dt);
    const { dpr } = p.size();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    screen.draw(ctx);
    p.frame(loop);
  };
  p.frame(loop);
  return screen;
}
