// npm run draw [-- --out 目录]
// 把下面这张表里的 Twemoji 图案转成像素画,写出 levels/src/NNN-名字.json(画多大、至少几色按难度公式)。
// 写完跑 npm run preview 看认不认得出来,再跑 npm run levels 出题。
// 图案来源和授权:tools/twemoji/LICENSE.md(CC-BY 4.0,游戏里有署名)。

import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { artSpec, levelDifficulty, mechanicsOf } from '../src/gen/formula.ts';
import { emojiArt, OUTLINE } from './emoji-art.ts';

const root = join(import.meta.dirname, '..');
const i = process.argv.indexOf('--out');
const outDir = i >= 0 ? process.argv[i + 1] : join(root, 'levels/src');

type Entry = {
  id: number;
  slug: string;
  name: string;
  /** Twemoji 文件名(码位) */
  emoji: string;
  aha: string;
  /** 冰块关:冻住哪种颜色。不写就自动挑一种格子数适中的颜色 */
  iceColor?: string;
};

// 每 5 关一段(机关编排见 docs/DIFFICULTY.md 第 3 节);逢 5 是难关,要挑颜色多、一圈套一圈的图案
const LEVELS: Entry[] = [
  // 1–5 基本
  { id: 1, slug: 'strawberry', name: '草莓', emoji: '1f353', aha: '先放外面那圈深色轮廓的蚂蚁,里面的颜色才会露出来。' },
  { id: 2, slug: 'donut', name: '甜甜圈', emoji: '1f369', aha: '彩色糖针藏在巧克力里:先搬巧克力,糖针露出来再放它们的盒子。' },
  { id: 3, slug: 'frog', name: '青蛙', emoji: '1f438', aha: '绿色分深浅两种:外圈的深绿先搬完,浅绿才露得出来。' },
  { id: 4, slug: 'house', name: '小房子', emoji: '1f3e0', aha: '窗户和门在墙里面:墙没搬开之前,蓝色和棕色的盒子先别放。' },
  { id: 5, slug: 'lollipop', name: '棒棒糖', emoji: '1f36d', aha: '一圈套一圈:外圈的颜色快搬完了,再去拿里面那一圈的颜色。' },
  // 6–10 问号盒
  { id: 6, slug: 'penguin', name: '企鹅', emoji: '1f427', aha: '问号盒翻开才知道是什么颜色:窝里留个空位再去翻它。' },
  { id: 7, slug: 'owl', name: '猫头鹰', emoji: '1f989', aha: '眼睛在身体里面:问号盒要是翻出黄色,先别急着放,等眼睛露出来。' },
  { id: 8, slug: 'pizza', name: '披萨', emoji: '1f355', aha: '饼边一圈最先露出来;馅料的颜色藏在里面,问号盒留到后面翻。' },
  { id: 9, slug: 'egg', name: '煎蛋', emoji: '1f373', aha: '锅把和锅沿是同一种深色,搬完它们,蛋白和蛋黄才露出来。' },
  { id: 10, slug: 'sunflower', name: '向日葵', emoji: '1f33b', aha: '花瓣一圈、花心一圈:窝快满的时候别翻问号盒,翻出用不上的颜色就堵死了。' },
  // 11–15 连体盒
  { id: 11, slug: 'snail', name: '蜗牛', emoji: '1f40c', aha: '连体盒两半一起进窝,要有两个空位才能拿。' },
  { id: 12, slug: 'car', name: '小汽车', emoji: '1f697', aha: '连体盒里两种颜色都要露在外面才有用:车身先搬,车窗和轮子后搬。' },
  { id: 13, slug: 'giraffe', name: '长颈鹿', emoji: '1f992', aha: '花斑在身体里面:连体盒的另一半是花斑色时,先等它露出来。' },
  { id: 14, slug: 'burger', name: '汉堡', emoji: '1f354', aha: '一层一层往里搬:面包、生菜、肉饼,连体盒要等两层都露出来再拿。' },
  { id: 15, slug: 'cake', name: '生日蛋糕', emoji: '1f382', aha: '蜡烛、奶油、蛋糕一层套一层:连体盒占两个窝,别在窝快满时拿。' },
  // 16–20 问号盒 + 连体盒
  { id: 16, slug: 'bear', name: '小熊', emoji: '1f43b', aha: '耳朵、脸、鼻子分好几层:问号盒和连体盒都留到窝里宽松的时候再碰。' },
  { id: 17, slug: 'ufo', name: '飞碟', emoji: '1f6f8', aha: '舱罩和彩灯在飞碟里面:先把外壳搬开,再翻问号盒。' },
  { id: 18, slug: 'bus', name: '巴士', emoji: '1f68c', aha: '车窗和轮子在车身里面:连体盒里有它们的颜色,先别拿。' },
  { id: 19, slug: 'popcorn', name: '爆米花', emoji: '1f37f', aha: '爆米花堆在纸盒上面:先搬上面的花,红白条纹的盒子留到后面。' },
  { id: 20, slug: 'crown', name: '皇冠', emoji: '1f451', aha: '宝石嵌在皇冠里面:每次只放一种马上能搬的颜色,问号盒和连体盒压到最后。' },
  // 21–25 冰块
  { id: 21, slug: 'snowman', name: '雪人', emoji: '26c4', aha: '冰块要搬两次:盒子上的数字已经把这一口算进去了。' },
  { id: 22, slug: 'icecream', name: '冰淇淋', emoji: '1f366', aha: '结冰的颜色要搬两遍,它的盒子会在窝里待得更久,别让它挡住别人。' },
  { id: 23, slug: 'cupcake', name: '纸杯蛋糕', emoji: '1f9c1', aha: '纸杯结了冰:先搬上面的奶油,纸杯留到窝里有空位的时候。' },
  { id: 24, slug: 'xmastree', name: '圣诞树', emoji: '1f384', aha: '彩球挂在树里面:树叶结了冰要搬两遍,彩球的盒子别放太早。' },
  { id: 25, slug: 'carousel', name: '旋转木马', emoji: '1f3a0', aha: '颜色多、一圈套一圈:先把外面一圈拿完,冰块留到窝里有两个空位的时候再碰。' },
  // 26–30 冰块 + 问号盒
  { id: 26, slug: 'cat', name: '小猫', emoji: '1f431', aha: '问号盒翻出结冰的颜色会占窝很久:窝里只剩一个空位时别翻。' },
  { id: 27, slug: 'fox', name: '狐狸', emoji: '1f98a', aha: '白色的脸颊在里面:先把橙色的毛搬开,再翻问号盒。' },
  { id: 28, slug: 'peacock', name: '孔雀', emoji: '1f99a', aha: '尾羽一层套一层:冰块那层搬两遍,留够窝再碰。' },
  { id: 29, slug: 'tiger', name: '小老虎', emoji: '1f42f', aha: '条纹和毛色交错:每次只放马上能搬的颜色,问号盒等窝空了再翻。' },
  { id: 30, slug: 'shortcake', name: '草莓蛋糕', emoji: '1f370', aha: '最后一关:冰块、问号盒都有,先算好哪种颜色最先露出来,一步一步往里搬。' },
];

mkdirSync(outDir, { recursive: true });
let warned = 0;
for (const e of LEVELS) {
  const d = levelDifficulty(e.id);
  const spec = artSpec(d);
  const { mechanics } = mechanicsOf(e.id);
  const r = emojiArt(e.emoji, { side: spec.side, colorsMin: spec.colorsMin });
  const cells = r.art.reduce((s, row) => s + [...row].filter((c) => c !== '.').length, 0);
  const keys = Object.keys(r.palette);
  const out: Record<string, unknown> = { id: e.id, name: e.name, aha: e.aha, palette: r.palette, art: r.art };
  if (mechanics.includes('ice')) {
    // 自动挑:不是轮廓、格子数最接近总数 15% 的那种颜色
    const key =
      (e.iceColor && keys.find((k) => r.palette[k] === e.iceColor)) ||
      keys.filter((k) => r.palette[k] !== OUTLINE).sort((a, b) => Math.abs(r.counts[a] - cells * 0.15) - Math.abs(r.counts[b] - cells * 0.15))[0];
    out.ice = r.art.map((row) => [...row].map((c) => (c === key ? '#' : '.')).join(''));
  }
  const name = `${String(e.id).padStart(3, '0')}-${e.slug}.json`;
  for (const f of readdirSync(outDir)) if (f.startsWith(`${String(e.id).padStart(3, '0')}-`) && f !== name) rmSync(join(outDir, f));
  // 画按行排开,方便直接看源文件
  const rows = (k: string, v: string[]): string => `  "${k}": [\n${v.map((s) => `    ${JSON.stringify(s)}`).join(',\n')}\n  ]`;
  const parts = [`  "id": ${e.id}`, `  "name": ${JSON.stringify(e.name)}`, `  "aha": ${JSON.stringify(e.aha)}`, `  "palette": ${JSON.stringify(r.palette)}`, rows('art', r.art)];
  if (out.ice) parts.push(rows('ice', out.ice as string[]));
  writeFileSync(join(outDir, name), `{\n${parts.join(',\n')}\n}\n`);
  const issues: string[] = [];
  const side = Math.max(r.art.length, r.art[0].length);
  if (Math.abs(side - spec.side) > 2) issues.push(`边长 ${side},该是 ${spec.side}`);
  if (cells < spec.cellsMin || cells > spec.cellsMax) issues.push(`${cells} 格,该在 ${spec.cellsMin}–${spec.cellsMax}`);
  if (keys.length < spec.colorsMin) issues.push(`${keys.length} 色,至少要 ${spec.colorsMin}`);
  if (issues.length) warned++;
  console.log(
    `${issues.length ? '⚠' : '✓'} 第 ${String(e.id).padStart(2)} 关 ${e.name.padEnd(5, ' ')} d=${String(d).padStart(2)}  ${r.art[0].length}×${r.art.length}  ${cells} 格  ${keys.length} 色${mechanics.length ? '  ' + mechanics.join('+') : ''}${issues.length ? '   ← ' + issues.join(';') : ''}`,
  );
}
console.log(warned ? `\n${warned} 关不合公式,换图案或调 tools/emoji-art.ts` : '\n全部合公式');
