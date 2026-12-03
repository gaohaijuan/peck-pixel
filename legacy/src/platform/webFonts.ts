// 网页版 / App 版:把打进包里的两个字体交给浏览器。微信小游戏走 wx.loadFont(见 wechat.ts)。
// 字体来源和重新生成的办法见 tools/build-font.ts。

import num from '../fonts/num.ttf';
import ui from '../fonts/ui.ttf';

export const UI_FONT = 'TangUI';
export const NUM_FONT = 'TangNum';

/** 装好返回 true;老浏览器不支持就返回 false,游戏用系统字体照常跑 */
export async function loadWebFonts(): Promise<boolean> {
  try {
    const faces = [new FontFace(UI_FONT, ui.slice().buffer), new FontFace(NUM_FONT, num.slice().buffer)];
    for (const f of faces) document.fonts.add(await f.load());
    return true;
  } catch {
    return false;
  }
}
