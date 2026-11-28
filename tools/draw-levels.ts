// npm run draw
// 用画笔(tools/pixel.ts)把每一关的画拼出来,写成 levels/src/NNN-名字.json(只有画、调色板、名字、顿悟点;
// 难度、机关、托盘都由公式和出题工具决定)。写完跑 npm run preview 看图,再跑 npm run levels 出题。
//
// 这里画过的关,以这个文件为准:要改画就改这里再重跑,直接改 json 会被下次 npm run draw 盖掉。
// 没在这里出现的关卡文件不会被动,所以新关卡也可以不用画笔,直接手写 json。
//
// 画一幅新画之前先看 docs/DIFFICULTY.md 第 4 节“画怎么配合难度”:
// 难关的画要一圈套一圈(同一时间露在外面的颜色越少越难),教学关和轻松关的画可以平铺。

import { readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BED_COLOR } from '../src/core/config.ts';
import { artSpec, levelDifficulty } from '../src/gen/formula.ts';
import { colorGap, MIN_COLOR_GAP } from '../src/gen/standard.ts';
import { Pix } from './pixel.ts';

const srcDir = join(import.meta.dirname, '../levels/src');

/** 常用颜色。同一关里任意两种颜色要差得够远(MIN_COLOR_GAP),下面有些颜色不能同时用,脚本会报出来 */
const C = {
  sky: '#8ecdf0',
  blue: '#4f8fe0',
  navy: '#5b6ea8',
  dusk: '#7f93cf',
  ice: '#a9d4f0',
  mint: '#9fe0c8',
  green: '#6cbf5a',
  dgreen: '#3f8f4f',
  lime: '#b5e06a',
  yellow: '#ffc93c',
  cream: '#f0d08c',
  orange: '#f28c38',
  red: '#e8554e',
  rust: '#9c3d1f',
  pink: '#f59bb4',
  purple: '#9a77d6',
  brown: '#a8703f',
  white: '#fff7e8',
  gray: '#6b7280',
  ink: '#4a3b3b',
  wine: '#a83236',
  magenta: '#d6408f',
  teal: '#2a9d8f',
  cyan: '#5fd3e0',
  plum: '#6b2f5a',
  indigo: '#4046b0',
  dpurple: '#5b3d8f',
};

/** 写进 levels/src 的最大关卡号;编号更大的是备用的画 */
const MAX_LEVEL = 30;

type Entry = { id: number; slug: string; name: string; aha: string; palette: Record<string, string>; art: Pix; ice?: string[] };
const L: Entry[] = [];
function level(id: number, slug: string, name: string, aha: string, palette: Record<string, string>, art: Pix, ice?: string[]): void {
  L.push({ id, slug, name, aha, palette, art, ice });
}

/** 小十字(星星、雪花、闪光) */
const plus = (a: Pix, x: number, y: number, ch: string, over?: string): void => {
  a.rect(x - 1, y, x + 1, y, ch, over);
  a.rect(x, y - 1, x, y + 1, ch, over);
};

/** 大一点的闪光:十字 + 中间 3×3 */
const star = (a: Pix, x: number, y: number, ch: string): void => {
  a.rect(x - 2, y, x + 2, y, ch).rect(x, y - 2, x, y + 2, ch).rect(x - 1, y - 1, x + 1, y + 1, ch);
};

let a: Pix;
// ───────────────────────── 1–5:基本玩法 ─────────────────────────

// 1 爱心
a = new Pix(18, 18, 's');
a.ell(5.3, 6.3, 3.9, 3.9, 'r').ell(11.7, 6.3, 3.9, 3.9, 'r').poly([[1.6, 8], [15.4, 8], [8.5, 15.6]], 'r');
a.outline('k', 's');
a.rect(3, 5, 4, 7, 'w').rect(4, 4, 6, 4, 'w').px(5, 5, 'w');
level(1, 'heart', '爱心', '外面露着什么颜色,就先放什么颜色。', { s: C.sky, r: C.red, k: C.ink, w: C.white }, a);

// 2 草莓
a = new Pix(22, 22, 'p');
a.ell(10.5, 10.5, 7.4, 5.8, 'r').poly([[3.4, 11.5], [17.6, 11.5], [10.5, 20.3]], 'r');
a.rect(10, 1, 11, 4, 'G').ell(10.5, 5, 5.6, 1.7, 'G');
a.poly([[4.6, 5], [8, 5], [6, 8.4]], 'G').poly([[8.8, 5], [12.2, 5], [10.5, 9]], 'G').poly([[13, 5], [16.4, 5], [15, 8.4]], 'G');
a.outline('k', 'p');
a.ell(10.5, 5, 4.4, 0.8, 'l', 'G').rect(10, 2, 10, 4, 'l', 'G').line(6, 6, 6, 7, 'l', 'G').line(10, 6, 10, 8, 'l', 'G').line(15, 6, 15, 7, 'l', 'G');
a.fill((x, y) => x - 0.45 * y > 8.6, 'd', 'r');
for (const [x, y] of [[6, 10], [14, 10], [10, 11], [8, 13], [12, 13], [15, 13], [5, 13], [10, 15], [13, 16], [7, 16], [10, 18]]) a.px(x, y, 'y', 'rd');
star(a, 2, 17, 'y');
star(a, 19, 3, 'w');
level(2, 'strawberry', '草莓', '红色要等黑边搬走才露出来:现在搬不了的颜色先别放,它会一直占着窝。', { p: C.pink, r: C.red, d: C.wine, G: C.dgreen, l: C.lime, k: C.ink, y: C.yellow, w: C.white }, a);

// 3 小猪
a = new Pix(23, 23, 's');
a.rect(0, 20, 22, 22, 'g');
a.poly([[3, 1.6], [9.5, 4.6], [4.4, 9.4]], 'p').poly([[19, 1.6], [12.5, 4.6], [17.6, 9.4]], 'p');
a.ell(11, 11.5, 8.6, 7.2, 'p');
a.outline('k', 's');
a.poly([[4.2, 3.4], [8, 5.2], [5.2, 7.8]], 'm', 'p').poly([[17.8, 3.4], [14, 5.2], [16.8, 7.8]], 'm', 'p');
a.rect(6, 9, 7, 10, 'k').px(6, 9, 'w').rect(15, 9, 16, 10, 'k').px(15, 9, 'w');
a.ell(11, 13.4, 3.7, 2.4, 'm').rect(9, 13, 9, 14, 'k').rect(13, 13, 13, 14, 'k').rect(10, 11, 12, 11, 'w', 'm');
a.rect(3, 13, 4, 14, 'm').rect(18, 13, 19, 14, 'm');
a.rect(10, 17, 12, 17, 'k').px(9, 16, 'k').px(13, 16, 'k');
a.rect(8, 6, 10, 6, 'w', 'p').px(7, 7, 'w', 'p');
for (const [x, y, ch] of [[2, 21, 'y'], [6, 20, 'w'], [11, 21, 'y'], [16, 20, 'w'], [20, 21, 'y']] as [number, number, string][]) a.px(x, y, ch);
level(3, 'pig', '小猪', '看一眼后两排:哪一列下面压着马上要用的颜色,就先挖哪一列。', { s: C.sky, g: C.green, p: C.pink, m: C.magenta, k: C.ink, w: C.white, y: C.yellow }, a);

// 4 西瓜:瓜皮一圈套一圈
a = new Pix(26, 19, 'p');
a.clip(0, 3, 25, 18);
a.ell(12.5, 3, 12, 13.5, 'G').ell(12.5, 3, 10.8, 12.2, 'l').ell(12.5, 3, 9.8, 11.1, 'w').ell(12.5, 3, 8.8, 10, 'r');
a.clip();
a.outline('k', 'p');
for (const [x, y] of [[6, 5], [10, 5], [15, 5], [19, 5], [8, 8], [12, 8], [17, 8], [10, 10], [15, 10]]) a.rect(x, y, x, y + 1, 'k', 'r');
level(4, 'melon', '西瓜', '瓜皮一圈套一圈:外面一圈快搬完了,再去拿里面那一圈的颜色。', { p: C.pink, k: C.ink, G: C.dgreen, l: C.lime, w: C.white, r: C.red }, a);

// 5 潜水艇(难关):水 → 艇身黑边 → 黄色艇身 → 舷窗一圈一圈
a = new Pix(25, 25, 's');
a.rect(0, 0, 24, 1, 'w').fill((x, y) => y === 2 && x % 5 < 3, 'w');
a.rect(0, 20, 24, 24, 'u').fill((x, y) => y === 19 && x % 6 < 3, 'u');
a.rect(1, 17, 1, 22, 'g').rect(2, 19, 2, 22, 'g').rect(22, 16, 22, 22, 'g').rect(23, 18, 23, 22, 'g');
a.ell(11, 12.5, 8.6, 5.2, 'y');
a.rect(8, 5, 13, 8, 'y');
a.rect(11, 2, 11, 4, 'v').rect(11, 2, 13, 2, 'v');
a.rect(21, 9, 21, 15, 'v').rect(20, 11, 22, 13, 'v');
a.outline('k', 'swu');
a.fill((_x, y) => y >= 15, 'o', 'y').rect(8, 5, 13, 5, 'o', 'y');
a.ell(7.5, 12, 3, 3, 'v').ell(7.5, 12, 2, 2, 'p').ell(7.5, 12, 1, 1, 'w');
a.ell(14.5, 12, 2.2, 2.2, 'v').ell(14.5, 12, 1.1, 1.1, 'w');
for (const [x, y] of [[3, 6], [2, 9], [4, 11], [21, 5], [19, 3]]) a.px(x, y, 'w');
level(5, 'submarine', '潜水艇', '留一个空窝,专门用来接“挡路但暂时没用”的盒子。', { s: C.sky, w: C.white, u: C.blue, g: C.green, y: C.yellow, v: C.purple, k: C.ink, o: C.orange, p: C.pink }, a);

// ───────────────────────── 6–10:问号盒 ─────────────────────────

// 6 甜甜圈
a = new Pix(23, 23, 's');
a.ell(11, 11, 9.7, 9.7, 'c');
a.ell(11, 11, 7.5, 7.5, 'p');
for (let k = 0; k < 8; k++) a.ell(11 + 7.3 * Math.cos((k * 45 + 22.5) * (Math.PI / 180)), 11 + 7.3 * Math.sin((k * 45 + 22.5) * (Math.PI / 180)), 1.5, 1.5, 'p');
a.ell(11, 11, 4.3, 4.3, 'c').ell(11, 11, 3.1, 3.1, 's');
a.outline('k', 's');
for (let k = 0; k < 12; k++) {
  const t = (k * 30 + 15) * (Math.PI / 180);
  const x = Math.round(11 + 6 * Math.cos(t));
  const y = Math.round(11 + 6 * Math.sin(t));
  const ch = 'wyu'[k % 3];
  a.px(x, y, ch, 'p').px(k % 2 ? x + 1 : x, k % 2 ? y : y + 1, ch, 'p');
}
level(6, 'donut', '甜甜圈', '问号盒到最前排才亮出颜色:它快到前排时,先空出一个窝等它。', { s: C.sky, c: C.cream, p: C.pink, k: C.ink, w: C.white, y: C.yellow, u: C.blue }, a);

// 7 企鹅
a = new Pix(24, 24, 's');
a.rect(0, 21, 23, 23, 'w');
a.ell(11.5, 7.5, 7, 6, 'n').ell(11.5, 15.5, 6.2, 5.5, 'n');
a.ell(4.8, 15, 1.6, 3.6, 'n').ell(18.2, 15, 1.6, 3.6, 'n');
a.rect(7, 20, 10, 21, 'o').rect(13, 20, 16, 21, 'o');
a.outline('k', 'sw');
a.ell(9, 8, 2.8, 2.9, 'w').ell(14, 8, 2.8, 2.9, 'w').rect(8, 9, 15, 11, 'w');
a.rect(7, 8, 8, 8, 'k').rect(15, 8, 16, 8, 'k');
a.poly([[10.2, 9.4], [12.8, 9.4], [11.5, 11.6]], 'o');
a.rect(6, 10, 7, 11, 'p').rect(16, 10, 17, 11, 'p');
a.ell(11.5, 16.5, 4.4, 4, 'w');
a.rect(6, 12, 17, 13, 't', 'nwk').rect(14, 14, 15, 16, 't');
a.line(7, 14, 11, 18, 'o', 'wn').rect(10, 17, 13, 19, 'o', 'wn');
for (const [x, y] of [[2, 3], [21, 2], [3, 15], [21, 12]]) plus(a, x, y, 'w');
level(7, 'penguin', '企鹅', '别急着翻问号盒:窝快满的时候翻出一个用不上的颜色,就堵死了。', { s: C.sky, w: C.white, n: C.navy, o: C.orange, k: C.ink, p: C.pink, t: C.teal }, a);

// 8 鲨鱼
a = new Pix(26, 22, 'u');
a.rect(0, 19, 25, 21, 'c');
a.rect(2, 14, 2, 18, 'g').rect(3, 16, 3, 18, 'g').rect(23, 13, 23, 18, 'g').rect(22, 15, 22, 18, 'g');
a.ell(10.5, 10.5, 8.8, 5.6, 'a');
a.poly([[16, 7.5], [21, 9.5], [21, 12], [16, 14]], 'a');
a.poly([[20, 10.8], [24.4, 5], [24.4, 16.5]], 'a');
a.poly([[9, 5.5], [14, 1.6], [14.6, 6]], 'a');
a.poly([[9, 14.5], [13, 14.5], [11, 18]], 'a');
a.outline('k', 'uc');
a.poly([[11, 4.6], [13.6, 2.8], [13.8, 5.6]], 't', 'a').poly([[21, 10.6], [23.4, 6.6], [23.4, 14.6]], 't', 'a').poly([[10, 15], [12.4, 15], [11, 17]], 't', 'a');
a.rect(14, 9, 14, 11, 't').rect(16, 9, 16, 11, 't');
a.ell(7, 13, 5.4, 2.6, 'w', 'a');
a.rect(4, 8, 4, 9, 'k').rect(9, 8, 9, 9, 'k');
a.rect(5, 12, 8, 12, 'r').px(5, 11, 'r').px(8, 11, 'r');
a.rect(2, 10, 3, 11, 'p', 'a').rect(10, 10, 11, 11, 'p', 'a');
for (const [x, y] of [[3, 3], [4, 1], [20, 3], [22, 1]]) a.px(x, y, 'w');
level(8, 'shark', '鲨鱼', '窝里已经等着两个盒子时,不要再去碰问号盒那一列。', { u: C.blue, c: C.cream, g: C.green, a: C.cyan, k: C.ink, t: C.teal, w: C.white, r: C.red, p: C.pink }, a);

// 9 煎蛋:锅边 → 锅底 → 蛋白 → 蛋黄
a = new Pix(25, 25, 's');
a.rect(20, 11, 24, 13, 'n');
a.outline('k', 's');
a.ell(10.5, 12.5, 10.2, 10.2, 'k');
a.ell(10.5, 12.5, 8.8, 8.8, 'a');
a.ell(8, 11, 5, 4.4, 'w').ell(10, 13.6, 4.4, 3.8, 'w').ell(5.6, 13.6, 2.8, 2.6, 'w');
a.ell(8.5, 11.5, 2.9, 2.9, 'y').ell(8.5, 11.5, 1.7, 1.7, 'o').px(7, 10, 'w');
a.rect(15, 8, 17, 17, 'r').rect(16, 8, 16, 17, 'p').px(15, 10, 'p').px(17, 13, 'p').px(15, 16, 'p');
level(9, 'egg', '煎蛋', '从锅边往里一层一层来:锅底没露出来之前,蛋白和蛋黄的盒子都只会占窝。', { s: C.sky, k: C.ink, n: C.brown, a: C.gray, w: C.white, y: C.yellow, o: C.orange, r: C.red, p: C.pink }, a);

// 10 猫头鹰(难关)
a = new Pix(26, 26, 'n');
a.ell(12.5, 12.5, 12.3, 12.6, 'm');
a.ell(21.5, 3.5, 2.4, 2.4, 'y');
plus(a, 3, 3, 'y');
plus(a, 2, 13, 'y');
a.rect(0, 22, 25, 23, 'd');
a.ell(2.5, 20.4, 2.2, 1.3, 'g').ell(23, 20.4, 2.2, 1.3, 'g');
a.ell(12.5, 13, 8, 9, 'b');
a.poly([[5.5, 8], [6, 2.6], [10.5, 5]], 'b').poly([[19.5, 8], [19, 2.6], [14.5, 5]], 'b');
a.outline('k', 'nm');
a.ell(5.2, 14.5, 1.5, 4.6, 'd', 'b').ell(19.8, 14.5, 1.5, 4.6, 'd', 'b');
a.ell(12.5, 16.5, 4.6, 4.8, 'c');
for (const [x, y] of [[10, 15], [13, 15], [15, 16], [11, 17], [14, 18], [10, 19], [12, 20]]) a.px(x, y, 'b', 'c');
a.ell(8.7, 9.5, 3.5, 3.5, 'w').ell(16.3, 9.5, 3.5, 3.5, 'w');
a.ell(8.7, 9.5, 2.2, 2.2, 'y').ell(16.3, 9.5, 2.2, 2.2, 'y');
a.ell(8.7, 9.5, 1.1, 1.1, 'k').ell(16.3, 9.5, 1.1, 1.1, 'k');
a.poly([[11.3, 11], [13.7, 11], [12.5, 13.6]], 'o');
a.rect(9, 22, 10, 22, 'o').rect(15, 22, 16, 22, 'o');
level(10, 'owl', '猫头鹰', '黑色要用好几回(黑边、眼珠):盒子上的数字比现在露出来的多,就先别放。', { n: C.navy, m: C.dusk, k: C.ink, b: C.brown, c: C.cream, w: C.white, y: C.yellow, o: C.orange, g: C.green, d: C.rust }, a);

// ───────────────────────── 11–15:连体盒 ─────────────────────────

// 11 小房子
a = new Pix(24, 24, 's');
a.ell(20, 3.5, 2.5, 2.5, 'y');
a.rect(5, 3, 6, 8, 'n');
a.rect(5, 11, 18, 20, 'c');
a.poly([[11.5, 2.6], [2, 11], [21, 11]], 'r');
a.outline('k', 's');
a.rect(0, 20, 23, 23, 'g');
a.rect(10, 15, 13, 19, 'n').px(12, 17, 'y');
a.rect(6, 13, 8, 15, 'w').rect(7, 13, 7, 15, 'u').rect(6, 14, 8, 14, 'u');
a.rect(15, 13, 17, 15, 'w').rect(16, 13, 16, 15, 'u').rect(15, 14, 17, 14, 'u');
a.ell(11.5, 7.6, 1.6, 1.6, 'w');
a.px(2, 21, 'y').px(8, 22, 'y').px(16, 21, 'y').px(21, 22, 'y').px(4, 22, 'w').px(19, 21, 'w');
level(11, 'house', '小房子', '连体盒要两个空窝:两半都到前排之前,先别把窝塞满。', { s: C.sky, y: C.yellow, n: C.brown, c: C.cream, r: C.red, k: C.ink, g: C.green, w: C.white, u: C.blue }, a);

// 12 消防车
a = new Pix(26, 22, 's');
a.ell(5, 2.5, 3, 1.4, 'w').ell(19.5, 2, 3.4, 1.4, 'w');
a.rect(0, 18, 25, 21, 'a');
a.rect(2, 6, 9, 16, 'r').rect(1, 9, 1, 16, 'r').rect(10, 8, 24, 16, 'r');
a.rect(4, 4, 6, 5, 'o');
a.outline('k', 'saw');
a.fill((x, y) => y === 20 && x % 6 < 3, 'y', 'a');
a.rect(3, 7, 8, 10, 'u').rect(6, 7, 6, 10, 'r').px(3, 7, 'w').px(7, 7, 'w');
a.rect(12, 9, 12, 15, 'k').rect(15, 9, 15, 15, 'k').rect(13, 10, 14, 10, 'k').rect(13, 12, 14, 12, 'k').rect(13, 14, 14, 14, 'k');
a.rect(10, 8, 10, 16, 'k');
a.rect(18, 9, 23, 11, 'o').rect(18, 13, 23, 14, 'o');
a.rect(7, 12, 8, 12, 'o');
a.rect(0, 15, 1, 16, 'y').rect(24, 15, 25, 16, 'y');
a.ell(6, 17, 2.9, 2.9, 'k').ell(19.5, 17, 2.9, 2.9, 'k');
a.ell(6, 17, 1, 1, 'w').ell(19.5, 17, 1, 1, 'w');
// 外面围一圈绿篱笆,多一层
const yard = new Pix(28, 26, 'g');
yard.stamp(1, 2, a.rows());
yard.fill((x, y) => (y === 0 || y === 25) && x % 4 === 1, 'p');
a = yard;
level(12, 'firetruck', '消防车', '连体盒的两半颜色不一样:等两种颜色都露出来了再拿,不然一半走了,另一半赖着不走。', { g: C.dgreen, p: C.pink, s: C.sky, w: C.white, a: C.gray, y: C.yellow, r: C.red, o: C.orange, k: C.ink, u: C.blue }, a);

// 13 长颈鹿
a = new Pix(24, 26, 's');
a.ell(4, 3, 3, 1.3, 'w').ell(9.5, 2.5, 1.6, 1.6, 'o');
a.ell(12, 25, 15, 3.6, 'g').rect(0, 23, 23, 25, 'g');
a.ell(16, 5.5, 3.6, 2.6, 'y').ell(19, 6.6, 2.3, 1.7, 'y');
a.rect(14, 1, 14, 3, 'y').rect(17, 1, 17, 3, 'y');
a.poly([[12.5, 6], [16.5, 6], [15, 15], [10.5, 15]], 'y');
a.ell(9, 17, 6.6, 3.6, 'y');
for (const x of [4, 7, 11, 14]) a.rect(x, 19, x + 1, 23, 'y');
a.line(2, 15, 1, 19, 'y');
a.outline('v', 'sgw');
a.rect(21, 15, 22, 23, 'n', 's').ell(21.5, 12.4, 2.4, 3.2, 'g', 's').px(21, 11, 'r', 'g').px(22, 13, 'r', 'g');
a.px(14, 1, 'o').px(17, 1, 'o').px(1, 19, 'n');
a.ell(19.3, 7, 1.8, 1.1, 'c', 'y');
a.rect(16, 4, 16, 5, 'k').rect(17, 6, 18, 6, 'p');
for (const [x, y] of [[13, 8], [14, 11], [12, 13], [5, 16], [8, 15], [11, 17], [4, 18], [9, 18], [13, 16]]) a.rect(x, y, x + 1, y, 'o', 'y').px(x, y + 1, 'o', 'y');
for (const x of [4, 7, 11, 14]) a.rect(x, 23, x + 1, 23, 'n');
for (const [x, y] of [[2, 24], [8, 24], [19, 24], [21, 23]]) plus(a, x, y, 'p');
level(13, 'giraffe', '长颈鹿', '长颈鹿身上的橙点要等黄色搬开才露出来:连体盒里有一半是橙色,就晚一点再拿。', { s: C.sky, w: C.white, g: C.green, y: C.yellow, v: C.dpurple, o: C.orange, n: C.brown, c: C.cream, k: C.ink, p: C.pink, r: C.red }, a);

// 14 披萨:盘子 → 饼边 → 芝士 → 配料
a = new Pix(26, 26, 'G');
a.ell(12.5, 12.5, 12.5, 12.5, 'w');
a.ell(12.5, 12.5, 11, 11, 'k');
a.ell(12.5, 12.5, 10.1, 10.1, 'o');
a.ell(12.5, 12.5, 8.3, 8.3, 'y');
for (const [x, y] of [[17.3, 14.2], [12.3, 17.6], [7.6, 14], [9.6, 8.2], [15.7, 8.4]]) a.ell(x, y, 1.9, 1.9, 'r').ell(x, y, 0.8, 0.8, 'd');
for (const [x, y] of [[12, 12], [6, 10], [15, 17], [19, 11], [12, 6]]) a.rect(x, y, x + 1, y + 1, 'k', 'y');
for (const [x, y] of [[9, 12], [15, 12], [9, 17], [18, 16], [13, 9]]) a.rect(x, y, x + 1, y, 'g', 'y').px(x, y + 1, 'g', 'y');
level(14, 'pizza', '披萨', '盘子、饼边、芝士、配料,从外到里;连体盒里有一半是里圈的颜色时,晚一点再拿。', { G: C.dgreen, w: C.white, k: C.ink, o: C.orange, y: C.yellow, r: C.red, d: C.rust, g: C.green }, a);

// 15 火箭(难关)
a = new Pix(27, 27, 'n');
a.ell(13, 13, 12.2, 13.2, 'm');
for (const [x, y] of [[2, 2], [24, 3], [2, 22], [24, 20]]) plus(a, x, y, 'y');
a.ell(5, 9.5, 2.3, 2.3, 'g');
a.ell(21.5, 12, 1.8, 1.8, 'c');
a.clip(0, 0, 26, 19);
a.ell(13, 12, 4.7, 10.2, 'w');
a.clip();
a.rect(8, 2, 18, 6, 'r', 'w');
a.poly([[9.4, 13], [4.4, 20.4], [9.4, 19]], 'r').poly([[16.6, 13], [21.6, 20.4], [16.6, 19]], 'r');
a.rect(10, 20, 16, 20, 'k');
a.poly([[9.6, 21], [16.4, 21], [13, 26.4]], 'o');
a.outline('k', 'nm');
a.poly([[11.5, 21], [14.5, 21], [13, 24.4]], 'y');
a.ell(13, 10.5, 2.7, 2.7, 'r').ell(13, 10.5, 1.6, 1.6, 'a');
a.rect(9, 16, 17, 16, 'r', 'w');
level(15, 'rocket', '火箭', '先在脑子里排一遍:要拿到后排那个颜色,得先放走它前面的几个盒子,窝够不够?', { n: C.navy, m: C.dusk, y: C.yellow, g: C.green, c: C.cream, w: C.white, r: C.red, k: C.ink, o: C.orange, a: C.sky }, a);

// ───────────────────────── 16–20:问号盒 + 连体盒 ─────────────────────────

// 16 熊猫画家
a = new Pix(25, 25, 'm');
a.ell(5, 3.8, 2.6, 2.6, 'k').ell(18, 3.8, 2.6, 2.6, 'k');
a.ell(11.5, 9, 8, 6.6, 'w');
a.ell(11.5, 18.5, 5.6, 4.6, 'w');
a.ell(5, 16.5, 2, 2.6, 'k').ell(18, 16.5, 2, 2.6, 'k');
a.rect(7, 21, 10, 23, 'k').rect(13, 21, 16, 23, 'k');
a.outline('k', 'm');
a.ell(8, 9, 1.8, 2.2, 'k').ell(15, 9, 1.8, 2.2, 'k').px(8, 8, 'w').px(15, 8, 'w');
a.rect(11, 11, 12, 11, 'k').px(10, 12, 'k').px(13, 12, 'k');
a.rect(5, 11, 6, 12, 'p').rect(17, 11, 18, 12, 'p');
a.rect(7, 15, 16, 15, 'g', 'w');
a.rect(1, 12, 1, 21, 'n').ell(1, 10.4, 1.2, 1.8, 'u');
a.ell(20.6, 19.6, 3.6, 2.8, 'c');
for (const [x, y, ch] of [[18, 17, 'r'], [21, 17, 'g'], [21, 20, 'u'], [18, 20, 'y']] as [number, number, string][]) a.rect(x, y, x + 1, y + 1, ch);
level(16, 'panda', '熊猫画家', '问号盒和连体盒在同一列时,先处理另外几列,给它们留出两个空窝。', { m: C.mint, k: C.ink, w: C.white, p: C.pink, g: C.green, n: C.brown, u: C.blue, c: C.cream, r: C.red, y: C.yellow }, a);

// 17 乌龟:水 → 浅水 → 四肢 → 壳边 → 壳 → 花纹
a = new Pix(25, 25, 'u');
a.ell(12, 12.3, 11.8, 12.2, 's');
a.ell(12, 3.8, 2.6, 2.9, 'g');
a.ell(4.4, 7.4, 3.2, 2.1, 'g').ell(19.6, 7.4, 3.2, 2.1, 'g').ell(4.8, 18.6, 2.7, 1.9, 'g').ell(19.2, 18.6, 2.7, 1.9, 'g');
a.poly([[10.8, 20.5], [13.2, 20.5], [12, 23.6]], 'g');
a.ell(12, 12.8, 7.7, 8.6, 'G');
a.outline('k', 's');
a.ell(12, 12.8, 6.5, 7.4, 'n');
a.ell(12, 12.8, 2.5, 2.9, 'o');
for (const [x, y] of [[12, 7.6], [12, 18], [7.8, 10.2], [16.2, 10.2], [7.8, 15.4], [16.2, 15.4]]) a.ell(x, y, 1.6, 1.8, 'o', 'n');
a.ell(12, 12.8, 1.1, 1.5, 'y');
for (const [x, y] of [[12, 8], [12, 18], [8, 10], [16, 10], [8, 15], [16, 15]]) a.px(x, y, 'y', 'o');
a.px(11, 3, 'k').px(13, 3, 'k');
level(17, 'turtle', '乌龟', '龟壳没露出来之前,壳上花纹的颜色一个都别放。', { u: C.blue, s: C.sky, g: C.green, G: C.dgreen, k: C.ink, n: C.brown, o: C.orange, y: C.yellow }, a);

// 18 游戏手柄
a = new Pix(28, 20, '.');
a.rect(5, 3, 22, 12, 'w').ell(5, 8, 4.6, 5, 'w').ell(22.5, 8, 4.6, 5, 'w');
a.ell(5, 13, 4.2, 5.4, 'p').ell(22.5, 13, 4.2, 5.4, 'p');
a.outline('v', '.');
// 外轮廓里面再描一圈蓝边,多一层
a.fill((x, y) => 'wp'.includes(a.get(x, y)) && [a.get(x - 1, y), a.get(x + 1, y), a.get(x, y - 1), a.get(x, y + 1)].includes('v'), 'u');
a.rect(6, 3, 21, 4, 'u').rect(9, 3, 18, 3, 'm');
a.ell(5, 14.5, 3, 3.6, 'm', 'p').ell(22.5, 14.5, 3, 3.6, 'm', 'p');
a.rect(3, 7, 7, 7, 'u').rect(5, 5, 5, 9, 'u');
a.ell(10, 11, 1.7, 1.7, 'v').ell(17.5, 11, 1.7, 1.7, 'v').px(10, 11, 'u').px(17.5, 11, 'u');
a.rect(12, 6, 13, 6, 'v').rect(15, 6, 16, 6, 'v');
plus(a, 22, 5, 'y');
plus(a, 19.5, 7.5, 'g');
plus(a, 25, 7, 'r');
plus(a, 22, 9.5, 'u');
// 放到带边框的桌垫上:外圈薄荷绿、里面奶油色
const pad = new Pix(30, 24, 'l');
pad.rect(2, 2, 27, 21, 'c').stamp(1, 2, a.rows().map((r) => r.replaceAll('.', ' ')));
a = pad;
level(18, 'gamepad', '游戏手柄', '同一种颜色分在好几个地方(手柄两头都是粉色):看清楚是哪一头先露出来,再放这个颜色。', { l: C.mint, c: C.cream, w: C.white, p: C.pink, v: C.dpurple, u: C.blue, m: C.magenta, y: C.yellow, g: C.green, r: C.red }, a);

// 19 章鱼
a = new Pix(26, 26, 'u');
a.ell(12.5, 11.5, 12.3, 11.6, 's');
a.rect(0, 23, 25, 25, 'c');
a.rect(1, 17, 1, 22, 'g').rect(2, 19, 2, 22, 'g').rect(24, 16, 24, 22, 'g').rect(23, 19, 23, 22, 'g');
plus(a, 5, 24, 'o');
plus(a, 20, 24, 'o');
a.ell(12.5, 8.6, 7, 6.4, 'v');
a.ell(12.5, 13.6, 8.6, 3, 'v');
a.rect(4, 14, 5, 19, 'v').rect(8, 15, 9, 20, 'v').rect(12, 15, 13, 21, 'v').rect(16, 15, 17, 20, 'v').rect(20, 14, 21, 19, 'v');
a.rect(3, 19, 4, 20, 'v').rect(21, 19, 22, 20, 'v');
a.outline('k', 's');
for (const [x, y] of [[4, 16], [5, 18], [8, 17], [9, 19], [12, 17], [13, 19], [16, 17], [17, 19], [21, 16], [20, 18]]) a.px(x, y, 'p');
a.ell(7.2, 11.2, 1.5, 1.1, 'p').ell(17.8, 11.2, 1.5, 1.1, 'p');
a.ell(9.6, 7.8, 2, 2.4, 'w').ell(15.4, 7.8, 2, 2.4, 'w');
a.rect(10, 8, 10, 9, 'k').rect(15, 8, 15, 9, 'k');
a.rect(12, 11, 13, 11, 'k').px(11, 10, 'k').px(14, 10, 'k');
a.px(22, 3, 'w').px(23, 6, 'w').px(3, 4, 'w');
level(19, 'octopus', '章鱼', '窝里永远留一个空位:问号盒翻开、连体盒下来,都要靠它。', { u: C.blue, s: C.sky, c: C.cream, g: C.green, o: C.orange, v: C.purple, k: C.ink, p: C.pink, w: C.white }, a);

// 20 向日葵(难关):花盘一圈一圈
a = Pix.from([
  'ssssssssssssssssssssssssssss',
  'swwwsssssssyyyyyysssssssssss',
  'wwwwsssssyyyyyyyyyysssssswws',
  'sssssssyyyyyooooyyyyyssswwww',
  'ssssssyyyooooooooooyyyssswws',
  'sssssyyyooooddddooooyyysssss',
  'sssssyyoooddddddddoooyysssss',
  'ssssyyyoodddkkkkdddooyyyssss',
  'ssssyyoodddkkkkkkdddooyyssss',
  'ssssyyooddkkkrrkkkddooyyssss',
  'sssyyyooddkkrrrrkkddooyyysss',
  'sssyyyooddkkrrrrkkddooyyysss',
  'sssyyyooddkkrrrrkkddooyyysss',
  'ssssyyooddkkkkkkkkddooyyssss',
  'ssssyyoooddkkkkkkddoooyyssss',
  'ssssyyyooddddddddddooyyyssss',
  'sssssyyyoooddddddoooyyywwwss',
  'ssswssyyyooooooooooyyyswwwss',
  'sswwwssyyyyooooooyyyysswwwss',
  'sswwwsssyyyyyyyyyyyyGGssssss',
  'sssssssGGGyyyyyyyyGGGGssssss',
  'ssssssGGGGGGGgggGGGGGsssssss',
  'sssssssGGGGGGgggssssssssssss',
  'nnnnnnnnnnnnggggnnnnnnnnnnnn',
  'nnnnnnnnnnnnggggnnnnnnnnnnnn',
  'nnnnnnnnnnnnggggnnnnnnnnnnnn',
  'nnnnnnnnnnnnggggnnnnnnnnnnnn',
  'nnnnnnnnnnnnnnnnnnnnnnnnnnnn',
]);
level(20, 'sunflower', '向日葵', '一圈一圈来:哪一圈露出来了,才轮到哪种颜色。', { s: C.sky, n: C.brown, g: C.green, G: C.dgreen, y: C.yellow, o: C.orange, d: C.rust, k: C.ink, r: C.red, w: C.white }, a);

// ───────────────────────── 21–25:冰块 ─────────────────────────

// 21 雪人
a = new Pix(22, 26, 'n');
a.ell(10.5, 12, 10.4, 12.6, 'm');
a.rect(0, 23, 21, 25, 'c');
a.ell(10.5, 17, 6, 5.6, 'w').ell(10.5, 8.8, 4.2, 4, 'w');
a.rect(8, 1, 13, 4, 'r').rect(6, 5, 15, 5, 'r');
a.outline('k', 'nm');
a.rect(8, 4, 13, 4, 'o');
a.px(9, 8, 'k').px(12, 8, 'k').rect(10, 10, 12, 10, 'o');
a.rect(6, 12, 15, 13, 'g', 'wk').rect(13, 14, 14, 16, 'g');
a.px(10, 16, 'k').px(10, 18, 'k').px(10, 20, 'k');
a.line(4, 15, 1, 12, 'b').line(17, 15, 20, 12, 'b').px(1, 14, 'b').px(20, 14, 'b');
for (const [x, y] of [[2, 3], [19, 3], [18, 9]]) plus(a, x, y, 'y');
level(
  21, 'snowman', '雪人', '结冰的地方要搬两趟:这种颜色会在窝里待得久,多留一个空位。',
  { n: C.navy, m: C.dusk, c: C.ice, w: C.white, r: C.red, k: C.ink, o: C.orange, g: C.green, b: C.brown, y: C.yellow }, a,
  a.mask((_x, y, ch) => ch === 'w' && y >= 14),
);

// 22 冰棍:三色冰棍,最上面一截结冰
a = new Pix(26, 26, 's');
a.ell(12.5, 12, 11.6, 11.6, 'p');
for (const [x, y] of [[2, 2], [23, 2], [2, 23], [23, 23]]) star(a, x, y, 'w');
a.rect(11, 19, 14, 24, 'c');
a.rect(6, 5, 19, 18, 'n').ell(12.5, 5.5, 6.5, 3.6, 'n');
a.outline('k', 'sp');
a.fill((_x, y) => y <= 8, 'r', 'n').fill((_x, y) => y >= 9 && y <= 13, 'y', 'n').fill((_x, y) => y >= 14, 'g', 'n');
a.rect(8, 5, 8, 8, 'w', 'r').rect(8, 10, 8, 12, 'w', 'y').rect(8, 14, 8, 17, 'w', 'g');
level(
  22, 'popsicle', '冰棍', '冰棍顶上那一截结了冰,搬得慢:趁它慢慢搬的时候,先把后排要用的颜色挖出来。',
  { s: C.sky, p: C.pink, w: C.white, c: C.cream, k: C.ink, r: C.red, y: C.yellow, g: C.green }, a,
  a.mask((_x, _y, ch) => ch === 'r'),
);

// 23 樱桃
a = new Pix(26, 24, 's');
a.ell(7.5, 16.5, 6.4, 6.2, 'r').ell(18.5, 15.5, 5.8, 5.6, 'r');
a.bar(8, 10, 12.5, 3, 0.6, 'g').bar(18, 10, 13, 3, 0.6, 'g');
a.poly([[13, 4], [18, 1], [25, 2.6], [21, 8]], 'G');
a.rect(12, 2, 13, 3, 'n');
a.outline('k', 's');
a.ell(7.5, 16.5, 6.4, 6.2, 'm', 'r').ell(8.3, 15.6, 6, 5.8, 'r', 'm');
a.ell(18.5, 15.5, 5.8, 5.6, 'm', 'r').ell(19.2, 14.7, 5.4, 5.2, 'r', 'm');
a.ell(10, 13.5, 2.8, 2.2, 'o', 'r').ell(20.6, 12.8, 2.4, 2, 'o', 'r');
a.rect(9, 13, 10, 13, 'w').px(9, 14, 'w').rect(20, 12, 21, 12, 'w').px(20, 13, 'w');
a.bar(14, 4, 23, 3, 0.5, 'g', 'G');
for (const [x, y] of [[3, 3], [2, 8]]) star(a, x, y, 'y');
level(
  23, 'cherry', '樱桃', '冰块一格要两只蚂蚁:看盒子上的数字,不够搬完就得再等一盒。',
  { s: C.sky, r: C.red, g: C.green, G: C.dgreen, n: C.brown, k: C.ink, m: C.magenta, o: C.orange, w: C.white, y: C.yellow }, a,
  a.mask((_x, _y, ch) => ch === 'm' || ch === 'G'),
);

// 24 圣诞树
a = new Pix(27, 27, 'n');
a.ell(13, 12.5, 12.6, 13, 'm');
a.rect(0, 24, 26, 26, 'w');
a.rect(12, 21, 14, 24, 'b');
a.poly([[13, 3], [7, 10], [19, 10]], 'G').poly([[13, 7], [4.5, 16], [21.5, 16]], 'G').poly([[13, 12], [2, 22], [24, 22]], 'G');
a.ell(13, 2.4, 1.7, 1.7, 'y').px(13, 0, 'y').px(11, 2, 'y').px(15, 2, 'y');
a.outline('k', 'nm');
a.poly([[13, 5.4], [9.6, 9], [16.4, 9]], 'g').poly([[13, 10], [7.4, 15], [18.6, 15]], 'g').poly([[13, 15], [5, 21], [21, 21]], 'g');
for (const [x, y, ch] of [[12, 7, 'r'], [10, 13, 'p'], [15, 12, 'y'], [8, 19, 'r'], [13, 18, 'p'], [17, 19, 'y'], [11, 17, 'y'], [16, 16, 'r']] as [number, number, string][]) a.rect(x, y, x + 1, y + 1, ch);
a.rect(2, 21, 5, 24, 'r').rect(3, 21, 4, 24, 'y');
a.rect(21, 22, 24, 24, 'p').rect(22, 22, 23, 24, 'y');
level(
  24, 'xmastree', '圣诞树', '结冰的颜色最占窝:同时只让一个冰块颜色的盒子待在窝里。',
  { n: C.navy, m: C.dusk, w: C.white, b: C.brown, G: C.dgreen, g: C.green, y: C.yellow, k: C.ink, r: C.red, p: C.pink }, a,
  a.mask((_x, _y, ch) => ch === 'w' || ch === 'G'),
);

// 25 棒棒糖(难关):十种颜色,从外到里十来圈
a = new Pix(27, 27, 'v');
a.ell(13, 12, 12.9, 12.6, 'p');
for (const [x, y] of [[1, 1], [25, 1], [2, 24], [24, 24]]) plus(a, x, y, 'w');
a.ell(13, 11, 9.6, 9.6, 'r');
a.rect(12, 20, 14, 26, 'c');
a.outline('k', 'vp');
a.ell(13, 11, 8.2, 8.2, 'w').ell(13, 11, 6.8, 6.8, 'o').ell(13, 11, 5.4, 5.4, 'y').ell(13, 11, 4, 4, 'g').ell(13, 11, 2.6, 2.6, 'u').ell(13, 11, 1.2, 1.2, 'w');
a.poly([[8, 21.4], [12.4, 23], [8, 24.6]], 'u').poly([[18, 21.4], [13.6, 23], [18, 24.6]], 'u');
level(
  25, 'lollipop', '棒棒糖', '从外到里一共十来圈:每放一个盒子之前,先确认它的颜色现在就露在外面。',
  { v: C.purple, p: C.pink, w: C.white, r: C.red, c: C.cream, k: C.ink, o: C.orange, y: C.yellow, g: C.green, u: C.blue }, a,
  a.mask((_x, _y, ch) => ch === 'r' || ch === 'o'),
);

// ───────────────────────── 26–30:冰块 + 问号盒 ─────────────────────────

// 26 巫师帽
a = new Pix(24, 24, 'y');
a.fill((x) => Math.floor(x / 4) % 2 === 1, 'l');
a.poly([[11, 3], [5.6, 15.5], [17.4, 15.5]], 'v').poly([[11, 3], [15, 2.6], [19, 6], [14, 6]], 'v');
a.ell(11.5, 17.5, 10.4, 3, 'v');
a.outline('d', 'yl');
a.rect(6, 13, 17, 15, 'n', 'v').rect(7, 14, 16, 14, 'o', 'n');
a.rect(10, 13, 13, 15, 'a').rect(11, 14, 12, 14, 'v');
for (const [x, y] of [[3, 3], [20, 10]]) star(a, x, y, 'w');
star(a, 3, 21, 'o');
star(a, 20, 21, 'o');
level(
  26, 'witchhat', '巫师帽', '帽檐结了冰:问号盒翻出紫色时,先看帽檐露出来了没有。',
  { y: C.yellow, l: C.mint, v: C.purple, d: C.dpurple, n: C.brown, o: C.orange, a: C.cyan, w: C.white }, a,
  a.mask((_x, y, ch) => ch === 'v' && y >= 16),
);

// 27 小猫
a = new Pix(25, 25, 'p');
a.poly([[6.5, 7], [7.5, 0.8], [11.6, 4.2]], 'u').poly([[18.5, 7], [17.5, 0.8], [13.4, 4.2]], 'u');
a.ell(12.5, 8, 6.6, 5.2, 'u');
a.ell(12.5, 18.5, 5.4, 5, 'u');
a.bar(16, 22.6, 21, 22.6, 1.2, 'u').bar(21, 22.6, 22, 15, 1.2, 'u');
a.outline('k', 'p');
a.poly([[8, 4.6], [8.2, 2.4], [10.4, 4.2]], 'c', 'u').poly([[17, 4.6], [16.8, 2.4], [14.6, 4.2]], 'c', 'u');
a.rect(10, 4, 10, 5, 'v').rect(12, 3, 13, 5, 'v').rect(15, 4, 15, 5, 'v');
a.fill((x, y) => y % 2 === 0 && (x >= 18 || y >= 22) && x > 16, 'v', 'u');
a.ell(12.5, 10.4, 3, 1.6, 'w', 'u');
a.rect(9, 7, 10, 8, 'k').px(10, 7, 'w').rect(15, 7, 16, 8, 'k').px(16, 7, 'w');
a.rect(12, 9, 13, 9, 'k').px(11, 10, 'k').px(14, 10, 'k');
a.ell(12.5, 18, 2.6, 3.6, 'w', 'u');
a.rect(7, 13, 18, 13, 'v', 'uk').rect(12, 14, 13, 15, 'y');
a.rect(12, 21, 13, 23, 'u', 'w');
a.rect(8, 22, 11, 23, 'c', 'uw').rect(14, 22, 17, 23, 'c', 'uw');
star(a, 3, 4, 'o');
star(a, 21, 5, 'y');
star(a, 4, 19, 'y');
plus(a, 3, 12, 'k');
plus(a, 22, 11, 'o');
level(
  27, 'cat', '小猫', '猫身上结了冰,蓝色和紫色都慢:两种冰块颜色别同时请进窝,窝会被它们占满。',
  { p: C.pink, u: C.blue, k: C.plum, c: C.cream, v: C.purple, w: C.white, y: C.yellow, o: C.orange }, a,
  a.mask((_x, y, ch) => (ch === 'v' || ch === 'u') && y >= 14),
);

// 28 独角兽
const HEART = [' xx xx ', 'xxxxxxx', 'xxxxxxx', ' xxxxx ', '  xxx  ', '   x   '];
a = new Pix(27, 26, 's');
a.ell(22, 9, 2.8, 1.2, 'w').ell(20, 8.4, 1.6, 1, 'w');
a.rect(0, 22, 26, 25, 'g');
a.ell(7, 8.6, 4.6, 4, 'p').ell(4.6, 11.2, 3, 2.4, 'p');
a.poly([[9, 5.4], [10.6, 2.4], [11, 5.6]], 'p');
a.poly([[8, 8.6], [12.6, 8], [14.6, 14], [9.6, 15]], 'p');
a.ell(16.5, 16, 7.6, 4.2, 'p');
for (const x of [10, 13, 19, 22]) a.rect(x, 19, x + 1, 23, 'p');
a.ell(24.6, 13.6, 1.8, 3, 'm');
a.poly([[5, 5.6], [3, 0], [8.4, 4.8]], 'o');
a.outline('k', 'sgw');
// 身后一道彩虹(一圈套一圈,只画在天空上)
a.fill((x, y) => Math.hypot(x - 13, y - 27) < 17 && Math.hypot(x - 13, y - 27) >= 12, 'r', 's');
for (const [r0, ch] of [[16, 'o'], [15, 'y'], [14, 'u'], [13, 'v']] as [number, string][]) a.fill((x, y) => Math.hypot(x - 13, y - 27) < r0 && Math.hypot(x - 13, y - 27) >= 12, ch, 'roy u');
a.bar(9, 4.6, 12.8, 13.6, 1.3, 'm', 'p');
a.ell(24.6, 13.6, 1.8, 3, 'm');
a.px(4, 2, 'y').px(5, 4, 'y');
for (const x of [10, 13, 19, 22]) a.rect(x, 23, x + 1, 23, 'v');
a.rect(6, 8, 7, 9, 'k').px(6, 8, 'w').px(3, 11, 'k').rect(7, 11, 8, 11, 'm', 'p');
a.stamp(14, 1, HEART.map((r) => r.replaceAll('x', 'm')));
a.stamp(20, 0, HEART.map((r) => r.replaceAll('x', 'o')));
plus(a, 3, 22, 'm');
a.px(3, 22, 'y');
plus(a, 7, 23, 'y');
level(
  28, 'unicorn', '独角兽', '鬃毛和尾巴结了冰,又是同一种颜色:先算好冰块要几只蚂蚁,再决定放几个洋红盒子。',
  { s: C.sky, w: C.white, g: C.green, p: C.pink, m: C.magenta, o: C.orange, k: C.ink, y: C.yellow, v: C.purple, r: C.red, u: C.blue }, a,
  a.mask((_x, _y, ch) => ch === 'm' && _y > 4),
);

// 29 宝剑(难关):夜空 → 光晕 → 黑边 → 剑身
a = new Pix(27, 27, 'n');
a.bar(9, 18, 22.4, 4.6, 2.2, 'w');
a.bar(5.6, 14.6, 11.4, 20.4, 1.2, 'y');
a.bar(3.6, 23.4, 7.6, 19.4, 1, 'r');
a.ell(3, 24, 1.5, 1.5, 'o');
a.outline('k', 'n');
a.outline('a', 'n').outline('a', 'n');
a.fill((x, y) => x + y > 27.4, 'G', 'w');
a.bar(5.6, 14.6, 11.4, 20.4, 0.5, 'b', 'y');
for (const [x, y] of [[4, 5], [9, 2], [22, 21], [19, 25]]) star(a, x, y, 'y');
level(
  29, 'sword', '宝剑', '光晕结了冰,一圈要搬两趟:光晕没搬完之前,剑身的颜色一个都别放。',
  { n: C.indigo, w: C.white, y: C.yellow, r: C.red, o: C.orange, k: C.ink, a: C.cyan, G: C.gray, b: C.brown }, a,
  a.mask((_x, _y, ch) => ch === 'a'),
);

// 30 鳄鱼国王(难关)
a = new Pix(28, 28, 's');
a.rect(0, 25, 27, 27, 'n');
a.poly([[17, 9], [22, 9], [26.4, 24.4], [15, 24.4]], 'v');
a.bar(21, 22.6, 26, 19, 1.4, 'g');
a.ell(14, 16, 4.8, 7.4, 'g');
a.rect(11, 22, 13, 24, 'g').rect(16, 22, 18, 24, 'g');
a.rect(4, 4, 18, 7, 'g').ell(16.5, 5.6, 3.2, 3.4, 'g').rect(5, 9, 16, 9, 'g').ell(4.6, 5.5, 1.6, 1.6, 'g');
a.bar(11, 15, 5, 15, 1.2, 'g');
a.rect(14, 0, 19, 2, 'y');
a.rect(3, 4, 3, 26, 'o').ell(3, 2, 1.6, 1.6, 'y');
a.outline('k', 'sn');
a.fill((x, y) => y === 0 && x % 2 === 1, 's', 'y');
a.px(15, 1, 'r').px(18, 1, 'v').px(3, 2, 'r');
a.rect(5, 8, 15, 8, 'w').fill((x, y) => y === 8 && x % 2 === 1, 'k', 'w');
a.rect(15, 4, 16, 5, 'w').px(16, 5, 'k');
a.rect(5, 4, 13, 4, 'G', 'g').px(5, 5, 'k');
a.rect(10, 12, 17, 21, 'r', 'g');
a.ell(14, 17, 2, 3.4, 'l', 'r');
a.bar(10, 12, 14, 15, 0.5, 'y', 'rl').bar(17, 12, 14, 15, 0.5, 'y', 'rl').rect(13, 15, 14, 16, 'y');
a.bar(17, 9.4, 15.6, 24, 0.8, 'w', 'v');
for (const [x, y] of [[16, 13], [16, 18], [15, 22]]) a.px(x, y, 'k', 'w');
a.fill((x, y) => x + y > 40 && y < 24, 'p', 'v');
a.bar(22, 21, 26, 18.6, 0.4, 'G', 'g');
level(
  30, 'crocking', '鳄鱼国王', '颜色多、袍子结了冰:先把外面一圈的颜色拿完,冰袍子留到窝里有两个空位的时候再碰。',
  { s: C.sky, n: C.brown, v: C.purple, g: C.green, y: C.yellow, o: C.orange, k: C.ink, r: C.red, w: C.white, G: C.dgreen, l: C.lime, p: C.pink }, a,
  a.mask((_x, _y, ch) => ch === 'v'),
);

// ───────────────────────── 备用的画(编号 101 起,不写文件)─────────────────────────
// 加关卡时挑一幅,改成正式关卡号;冰块遮罩、顿悟点按那一关的机关重写。

// 101 蘑菇
a = Pix.from([
  'ssssssssssssssssssssssss',
  'ssssssssssssssssssssssss',
  'sssssskkkkkkkkksssssssss',
  'ssssskrrrrrrrrrkssssssss',
  'sssskrrrrrrrrrrrksssssss',
  'ssskrrrrrrrrwwwrrkssssss',
  'sskrrrwwrrrrwwwrrrksssss',
  'skrrrwwwrrrrrrrrrrrkssss',
  'skrrrrwwrrrrrrrrrrrkssss',
  'skrrwrrrrrwrrrrwwrrkssss',
  'skrwwwrrrwwwrrwwwrrkssss',
  'sskrwrrrrrwrrrrwwrksssss',
  'ssskrrrrrrrrrrrrrkkkksss',
  'ssknnnnnnnnnnnnnnnvvvkks',
  'ssknnnnnnnnnnnnnvvvvvvvk',
  'ssskkkkccccccckkvvvvvvvk',
  'sssssskccccccckskkccckks',
  'sssssskcccccccksskccckss',
  'sssssskcccccccksskccckss',
  'gggggggcccccccggggcccggg',
  'gggggggcccccccggggcccggg',
  'gggggggggggggggggggggggg',
  'gggggggggggggggggggggggg',
  'gggggggggggggggggggggggg',
]);
level(101, 'mushroom', '蘑菇', '看一眼后两排:哪一列下面压着马上要用的颜色,就先挖哪一列。', { s: C.sky, g: C.green, k: C.ink, r: C.red, w: C.white, c: C.cream, n: C.brown, v: C.purple }, a);

// 102 冰淇淋
a = new Pix(24, 24, 's');
a.poly([[5.6, 13.5], [17.4, 13.5], [11.5, 23.2]], 'c');
a.ell(11.5, 10.5, 7, 4.6, 'p');
for (const x of [6.5, 9.8, 13.2, 16.5]) a.ell(x, 14.2, 1.6, 1.5, 'p');
a.ell(11.5, 6, 5, 3.9, 'w');
a.ell(11.5, 2.2, 1.7, 1.5, 'r');
a.outline('k', 's');
a.fill((x, y) => (x + y) % 4 === 0 || (x - y + 40) % 4 === 0, 'n', 'c');
level(102, 'icecream', '冰淇淋', '别急着翻问号盒:窝快满的时候翻出一个用不上的颜色,就堵死了。', { s: C.sky, c: C.cream, n: C.brown, p: C.pink, w: C.white, r: C.red, k: C.ink }, a);

// 103 小鸭子
a = new Pix(24, 24, 's');
a.ell(18.5, 3.5, 3.4, 1.7, 'w').ell(16.5, 2.6, 1.8, 1.3, 'w');
a.ell(13, 14.5, 8.2, 5.6, 'y').poly([[17, 11], [22.4, 7], [21.5, 14]], 'y');
a.ell(7.5, 8.5, 4.6, 4.4, 'y');
a.rect(1, 8, 3, 9, 'o');
a.outline('k', 's');
a.rect(0, 19, 23, 23, 'u');
a.fill((x, y) => y === 19 && x % 4 < 2, 'w');
a.ell(3, 21.6, 2.6, 1, 'g').ell(20.5, 22, 2.4, 0.9, 'g');
a.rect(5, 6, 6, 7, 'k').px(5, 6, 'w');
a.ell(14, 14.5, 4.2, 2.6, 'o').ell(14, 13.8, 3.2, 1.7, 'y');
level(103, 'duck', '小鸭子', '窝里已经等着两个盒子时,不要再去碰问号盒那一列。', { s: C.sky, w: C.white, y: C.yellow, o: C.orange, k: C.ink, u: C.blue, g: C.green }, a);

// 104 小汽车
a = new Pix(26, 24, 's');
a.ell(5, 3.5, 3.2, 1.6, 'w').ell(7.5, 2.6, 2, 1.4, 'w').ell(20, 4.5, 2.6, 1.3, 'w');
a.rect(3, 11, 22, 17, 'r').rect(2, 12, 23, 16, 'r');
a.poly([[6.5, 11], [9.5, 5], [17, 5], [20.5, 11]], 'r');
a.outline('k', 's');
a.rect(0, 20, 25, 23, 'a');
for (const x of [1, 9, 17]) a.rect(x, 22, x + 3, 22, 'y');
a.poly([[9, 10], [10.6, 6.4], [13, 6.4], [13, 10]], 'u').poly([[15, 10], [15, 6.4], [16.6, 6.4], [18.6, 10]], 'u');
a.ell(7.5, 17.5, 3, 3, 'k').ell(18.5, 17.5, 3, 3, 'k');
a.ell(7.5, 17.5, 1.4, 1.4, 'w').ell(18.5, 17.5, 1.4, 1.4, 'w');
a.rect(22, 12, 23, 13, 'y').rect(2, 12, 2, 13, 'o').rect(12, 13, 13, 13, 'k');
level(104, 'car', '小汽车', '连体盒的两半颜色不一样:等两种颜色都露出来了再拿,不然一半走了,另一半赖着不走。', { s: C.sky, w: C.white, r: C.red, k: C.ink, a: C.gray, y: C.yellow, u: C.blue, o: C.orange }, a);

// 105 蜗牛:壳一圈一圈
a = new Pix(25, 25, 's');
a.rect(0, 21, 24, 24, 'g');
a.ell(12.5, 18.6, 10.6, 2.4, 'c');
a.ell(4, 15.5, 2.4, 4.4, 'c');
a.rect(2, 8, 2, 11, 'c').rect(5, 8, 5, 11, 'c').px(2, 7, 'k').px(5, 7, 'k');
a.ell(14.5, 10.6, 8.3, 8.3, 'n');
a.outline('k', 's');
a.rect(0, 21, 24, 21, 'g');
a.ell(14.5, 10.6, 6.9, 6.9, 'o').ell(14.2, 10.9, 5.5, 5.5, 'y').ell(13.9, 11.2, 4.1, 4.1, 'o').ell(13.6, 11.5, 2.7, 2.7, 'n').ell(13.3, 11.8, 1.3, 1.3, 'r');
a.px(3, 16, 'k').px(4, 18, 'r').px(3, 18, 'r');
for (const [x, y] of [[2, 23], [9, 22], [15, 23], [21, 22]]) a.px(x, y, 'r').px(x + 1, y, 'y');
level(105, 'snail', '蜗牛', '壳是一圈一圈的:同一种颜色要用好几回,别一口气把它的盒子全放进去。', { s: C.sky, g: C.green, c: C.cream, k: C.ink, n: C.brown, o: C.orange, y: C.yellow, r: C.red }, a);

// 106 小熊
a = new Pix(25, 25, 'm');
a.ell(5, 5.5, 3.6, 3.6, 'b').ell(19, 5.5, 3.6, 3.6, 'b');
a.ell(12, 12.6, 9.6, 8.6, 'b');
a.poly([[7.5, 20.6], [12, 22.4], [7.5, 24.2]], 'r').poly([[16.5, 20.6], [12, 22.4], [16.5, 24.2]], 'r');
a.outline('k', 'm');
a.ell(5, 5.5, 1.8, 1.8, 'c').ell(19, 5.5, 1.8, 1.8, 'c');
a.ell(12, 15.6, 4.2, 3.4, 'c');
a.ell(12, 14, 1.6, 1.1, 'k').px(12, 15, 'k').px(12, 16, 'k').px(11, 17, 'k').px(13, 17, 'k').px(10, 16, 'k').px(14, 16, 'k');
a.rect(7, 9, 8, 11, 'k').rect(16, 9, 17, 11, 'k').px(7, 9, 'w').px(16, 9, 'w');
a.ell(5.4, 14.6, 1.7, 1.2, 'p').ell(18.6, 14.6, 1.7, 1.2, 'p');
a.rect(11, 22, 13, 23, 'y');
for (const [x, y] of [[1, 12], [23, 12], [2, 21], [22, 21], [12, 1]]) plus(a, x, y, 'w', 'm');
for (const [x, y] of [[1, 12], [23, 12], [2, 21], [22, 21], [12, 1]]) a.px(x, y, 'y');
level(106, 'bear', '小熊', '问号盒和连体盒在同一列时,先处理另外几列,给它们留出两个空窝。', { m: C.mint, b: C.brown, k: C.ink, c: C.cream, p: C.pink, w: C.white, r: C.red, y: C.yellow }, a);

// 107 瓢虫:天 → 叶子边 → 叶子 → 瓢虫
a = new Pix(26, 26, 's');
a.ell(12.5, 13.5, 12.2, 10.6, 'G').ell(12.5, 13.5, 11, 9.4, 'g');
a.rect(2, 13, 23, 13, 'G', 'g');
for (const x of [5, 9, 16, 20]) a.line(x, 13, x - 2, 9, 'G', 'g').line(x, 13, x - 2, 17, 'G', 'g');
for (const [x, y] of [[2.5, 2.5], [22.5, 2.5]]) a.ell(x, y, 2.1, 2.1, 'p').rect(x - 0.5, y - 0.5, x + 0.5, y + 0.5, 'y');
a.line(11, 6, 9, 4, 'k').line(13, 6, 15, 4, 'k');
a.line(6, 11, 4, 9, 'k').line(6, 14, 3, 14, 'k').line(6, 17, 4, 19, 'k');
a.line(18, 11, 20, 9, 'k').line(18, 14, 21, 14, 'k').line(18, 17, 20, 19, 'k');
a.ell(12, 8.2, 3.2, 2.6, 'k');
a.ell(12, 14.4, 6.6, 6.2, 'k');
a.ell(12, 14.4, 5.6, 5.2, 'r');
a.rect(12, 9, 12, 20, 'k');
for (const [x, y] of [[8.6, 12.4], [15.4, 12.4], [9.2, 16.8], [14.8, 16.8]]) a.ell(x, y, 1.3, 1.3, 'k', 'r');
a.rect(10, 7, 11, 8, 'w').rect(13, 7, 14, 8, 'w');
level(107, 'ladybug', '瓢虫', '叶子搬完才轮到瓢虫:数一数叶子还剩多少,再决定要不要把红色先请进窝。', { s: C.sky, G: C.dgreen, g: C.green, k: C.ink, r: C.red, w: C.white, y: C.yellow, p: C.pink }, a);

// 108 企鹅
a = new Pix(26, 26, 'n');
a.ell(12.5, 12, 12.3, 12.2, 'm');
for (const [x, y] of [[3, 3], [22, 4], [2, 14]]) plus(a, x, y, 'y');
a.rect(0, 22, 25, 25, 'c');
a.ell(12.5, 13, 7.6, 9.4, 'k');
a.ell(4.6, 14.5, 1.9, 4.4, 'k').ell(20.4, 14.5, 1.9, 4.4, 'k');
a.ell(12.5, 15.6, 5.2, 6.4, 'w');
a.ell(10, 8.6, 2.3, 2.3, 'w').ell(15, 8.6, 2.3, 2.3, 'w');
a.rect(10, 8, 10, 9, 'k').rect(15, 8, 15, 9, 'k');
a.poly([[11.3, 10], [13.7, 10], [12.5, 12.4]], 'o');
a.rect(6, 11, 19, 12, 'r', 'kw').rect(17, 13, 18, 16, 'r');
a.rect(8, 11, 8, 12, 'y', 'r').rect(12, 11, 12, 12, 'y', 'r').rect(16, 11, 16, 12, 'y', 'r');
a.rect(8, 22, 11, 23, 'o').rect(14, 22, 17, 23, 'o');
level(
  108, 'penguin', '企鹅', '冰面一格要两只蚂蚁:看盒子上的数字,不够搬完就得再等一盒。',
  { n: C.navy, m: C.dusk, y: C.yellow, c: C.ice, k: C.ink, w: C.white, o: C.orange, r: C.red }, a,
  a.mask((_x, _y, ch) => ch === 'c'),
);

// 109 小鱼(难关):水、浅水、鱼身一圈一圈
a = new Pix(26, 26, 'u');
a.ell(12.5, 11.5, 12.2, 11, 's');
a.rect(0, 22, 25, 25, 'c');
a.rect(2, 16, 2, 21, 'g').rect(3, 18, 3, 21, 'g').rect(23, 15, 23, 21, 'g').rect(22, 18, 22, 21, 'g');
a.ell(11, 11.5, 8.4, 6.3, 'k').poly([[17.5, 11.5], [24.4, 5], [24.4, 18]], 'k');
a.ell(11, 11.5, 7.4, 5.3, 'o').poly([[19.8, 11.5], [23.4, 7.8], [23.4, 15.2]], 'y');
a.ell(11, 11.5, 5.6, 3.8, 'y').ell(11, 11.5, 3.9, 2.5, 'r').ell(11, 11.5, 2.1, 1.2, 'w');
a.rect(5, 9, 6, 10, 'w').px(5, 10, 'k');
a.px(2, 6, 'w').px(3, 4, 'w').px(1, 3, 'w');
level(109, 'fish', '小鱼', '留一个空窝,专门用来接“挡路但暂时没用”的盒子。', { u: C.blue, s: C.sky, c: C.cream, g: C.green, k: C.ink, o: C.orange, y: C.yellow, r: C.red, w: C.white }, a);

// ───────────────────────── 检查 + 写文件 ─────────────────────────

let warned = 0;
const warn = (id: number, msg: string): void => {
  warned++;
  console.log(`  ! 第 ${id} 关:${msg}`);
};

for (const e of L) {
  if (e.id > MAX_LEVEL) continue;
  const rows = e.art.rows();
  const count = e.art.count();
  const used = Object.keys(count);
  for (const ch of used) if (!(ch in e.palette)) throw new Error(`第 ${e.id} 关:画里用了调色板没有的颜色 "${ch}"`);
  const palette = Object.fromEntries(Object.entries(e.palette).filter(([ch]) => ch in count));
  const keys = Object.keys(palette);
  const d = levelDifficulty(e.id);
  const spec = artSpec(d);
  const cells = e.art.w * e.art.h;
  console.log(`第 ${String(e.id).padStart(2)} 关 ${e.name}  ${e.art.w}×${e.art.h} = ${cells} 格  ${keys.length} 色  ` + keys.map((ch) => `${ch}${count[ch]}`).join(' '));
  if (cells < spec.cellsMin || cells > spec.cellsMax) warn(e.id, `难度 ${d} 的画该有 ${spec.cellsMin}–${spec.cellsMax} 格`);
  if (keys.length < spec.colorsMin) warn(e.id, `难度 ${d} 至少要 ${spec.colorsMin} 种颜色`);
  for (const ch of keys) if (count[ch] < 6) warn(e.id, `颜色 "${ch}" 只有 ${count[ch]} 格,盒子会小得可怜`);
  for (let i = 0; i < keys.length; i++) {
    if (colorGap(palette[keys[i]], BED_COLOR) < MIN_COLOR_GAP) warn(e.id, `"${keys[i]}" 和画板底色太接近`);
    for (let j = i + 1; j < keys.length; j++) if (colorGap(palette[keys[i]], palette[keys[j]]) < MIN_COLOR_GAP) warn(e.id, `"${keys[i]}" 和 "${keys[j]}" 太接近`);
  }

  const prefix = String(e.id).padStart(3, '0');
  const file = `${prefix}-${e.slug}.json`;
  // 同一个关卡号换了名字:把旧文件删掉
  for (const f of readdirSync(srcDir)) if (f.startsWith(`${prefix}-`) && f !== file) rmSync(join(srcDir, f));
  const lines = ['{', `  "id": ${e.id},`, `  "name": ${JSON.stringify(e.name)},`, `  "aha": ${JSON.stringify(e.aha)},`, `  "palette": ${JSON.stringify(palette)},`];
  const block = (key: string, body: string[], last: boolean): void => {
    lines.push(`  "${key}": [`, body.map((r) => `    ${JSON.stringify(r)}`).join(',\n'), last ? '  ]' : '  ],');
  };
  block('art', rows, !e.ice);
  if (e.ice) block('ice', e.ice, true);
  lines.push('}');
  writeFileSync(join(srcDir, file), lines.join('\n') + '\n');
}
console.log(`\n写了 ${L.filter((e) => e.id <= MAX_LEVEL).length} 关到 levels/src/${warned ? `,${warned} 处要改` : ''}`);
