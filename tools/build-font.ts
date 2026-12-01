// npm run font —— 把界面用到的字从完整字体里挑出来,生成两个很小的字体文件(src/fonts/)。
//
// 游戏里的字用两款可免费商用的字体(SIL OFL 1.1,授权文件在 tools/fonts/):
//   · 站酷快乐体(ZCOOL KuaiLe):中文和全角标点
//   · Lilita One:数字和英文字母(盒子上的大数字、版本号)
// 完整的中文字体有 1.5 MB,游戏只用到两三百个字,所以只留用到的字。
//
// 什么时候要重跑:改了 src/app/strings.ts 里的文字、改了关卡名字或档位名字之后。
// 打包(tools/build.ts)时会检查有没有漏字,漏了就不让打。

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import * as fontkit from 'fontkit';
import subsetFont from 'subset-font';

const root = join(import.meta.dirname, '..');

/** 游戏里会画出来的所有非英文字符:文字表 + 关卡名字 + 档位名字 */
export function neededChars(): string {
  const strings = readFileSync(join(root, 'src/app/strings.ts'), 'utf8');
  const levels = JSON.parse(readFileSync(join(root, 'src/levels/levels.json'), 'utf8')) as { name: string; tier: string }[];
  const all = strings + levels.map((l) => l.name + l.tier).join('');
  const set = new Set<string>();
  for (const ch of all) if (ch.codePointAt(0)! > 0x7e && ch.trim()) set.add(ch);
  return [...set].sort().join('');
}

const ASCII = Array.from({ length: 0x7e - 0x20 + 1 }, (_, i) => String.fromCharCode(0x20 + i)).join('');

if (import.meta.main) {
  const cjk = neededChars();
  const zcool = readFileSync(join(root, 'tools/fonts/ZCOOLKuaiLe-Regular.ttf'));
  const lilita = readFileSync(join(root, 'tools/fonts/LilitaOne-Regular.ttf'));
  const probe = fontkit.create(zcool);
  const missing = [...cjk].filter((ch) => !probe.hasGlyphForCodePoint(ch.codePointAt(0)!));
  if (missing.length) {
    console.error(`站酷快乐体里没有这些字,换个说法或者换字体:${missing.join(' ')}`);
    process.exit(1);
  }
  const out = join(root, 'src/fonts');
  mkdirSync(out, { recursive: true });
  const ui = await subsetFont(zcool, cjk + ASCII, { targetFormat: 'truetype' });
  const num = await subsetFont(lilita, ASCII + '×', { targetFormat: 'truetype' });
  writeFileSync(join(out, 'ui.ttf'), ui);
  writeFileSync(join(out, 'num.ttf'), num);
  writeFileSync(join(out, 'chars.txt'), cjk + '\n');
  console.log(`字体:${[...cjk].length} 个中文字符,ui.ttf ${(ui.length / 1024).toFixed(0)} KB,num.ttf ${(num.length / 1024).toFixed(0)} KB`);
}
