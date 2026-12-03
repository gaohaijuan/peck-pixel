// ./run.sh theme：按主题表（config/theme.json）重画全部界面部件和占位图（docs/theme.md）。
//   ui/skin   按钮、面板、弹窗、格子、条、开关、图标键、白色图标（程序画的立体部件）
//   ui/kit    粒子和特效用的白图
//   ui/icon   金币、生命、星星、宝箱、入口……（占位：新游戏换成 Codex 出的图，尺寸和键名照这里）
//   ui/game   玩法块的图：蚂蚁搬糖 a_*（svg/antsort.ts）、排序玩法 s_*（svg/sort.ts）、点消示例 p_*（换玩法时一起换）
//   ui/decor  布置小空间的房间背景和物件（config/decor.json，一个物件一张透明 PNG；svg/decor.ts）
//   ui/bg、card、boot  背景、收藏卡、吉祥物、Logo（占位）
// 写完更新九宫格边距（tools/art/slices_skin.json）、影子边（config/skin.json）、.meta，记一个戳（tools/art/theme.stamp）。
// ./run.sh check 比对戳：改了主题表没重画会报错。
// 用法：npx tsx tools/art/skin.ts [--check] [--only <名字前缀>] [--preview <png>]（--preview 把全部部件拼成一张总览图）
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';
import { validateTheme, type Theme } from '../../assets/scripts/core/theme';
import { cardPieces, digitPieces, iconPieces, piecePieces, scenePieces } from './svg/icons';
import { resetIds } from './svg/material';
import { skinPieces, type Piece } from './svg/pieces';
import { sortPieces } from './svg/sort';
import { decorPieces } from './svg/decor';
import { antPieces } from './svg/antsort';
import type { DecorConfig } from '../../assets/scripts/core/config';

const CLIENT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const REPO = join(CLIENT, '..');
const RES = join(CLIENT, 'assets/resources');
const THEME = join(RES, 'config/theme.json');
const STAMP = join(CLIENT, 'tools/art/theme.stamp');
const SLICES = join(CLIENT, 'tools/art/slices_skin.json');
const SKIN_META = join(RES, 'config/skin.json');
const FONT = join(CLIENT, 'assets/boot/game.ttf');
/** 画法改了就加一，戳跟着变，check 会提醒重画 */
const GENERATOR = 6;
/** 这些目录里的图全是本工具画的：重画前先清掉旧图（.meta 按路径算 UUID，重画后不变） */
const OWNED = ['ui/skin', 'ui/kit', 'ui/icon', 'ui/game', 'ui/bg', 'ui/bg/thumb', 'card', ...decorTable().spaces.map((s) => `ui/decor/${s.id}`)];
/** 调色板压缩（256 色）：图标、卡面、白图；部件和棋子有大块渐变，保持真彩 */
const PALETTE = new Set(['icon', 'card', 'kit', 'game', 'bg', 'decor']);
/**
 * 美术出的正式图（验收过）不许被占位图冲掉：art_manifest.json 里登记的输出路径，加上 _keep 里的前缀（切图工具切出来的一组图），
 * 重画时不删、不写。路径相对 resources、不带扩展名；boot/ 开头的是 assets/boot
 */
const KEEP = (() => {
  const p = join(CLIENT, 'tools/art/art_manifest.json');
  const m = existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>) : {};
  const exact = new Set(Object.keys(m).filter((k) => !k.startsWith('_')));
  const prefixes = Array.isArray(m._keep) ? (m._keep as string[]) : [];
  return (rel: string): boolean => exact.has(rel) || prefixes.some((x) => rel.startsWith(x));
})();

export function loadTheme(): Theme {
  const raw = JSON.parse(readFileSync(THEME, 'utf8')) as unknown;
  const errs = validateTheme(raw);
  if (errs.length) throw new Error(`主题表有问题（config/theme.json）：\n  ${errs.join('\n  ')}`);
  return raw as Theme;
}

/** 布置小空间的表（config/decor.json）：每个物件按槽的大小画一张占位图 */
function decorTable(): DecorConfig {
  const p = join(dirname(fileURLToPath(import.meta.url)), '../../assets/resources/config/decor.json');
  if (!existsSync(p)) return { spaces: [] };
  return JSON.parse(readFileSync(p, 'utf8')) as DecorConfig;
}

function cardIds(): { ids: string[]; rarity: Map<string, string> } {
  const p = join(RES, 'config/cards.json');
  const cards = (JSON.parse(readFileSync(p, 'utf8')) as { cards: { id: string; rarity: string }[] }).cards;
  return { ids: cards.map((c) => c.id), rarity: new Map(cards.map((c) => [c.id, c.rarity])) };
}

/** 章节 id（economy.json 的 chapters）：每章一张背景（主题背景转个色相） */
function chapterIds(): string[] {
  const e = JSON.parse(readFileSync(join(RES, 'config/economy.json'), 'utf8')) as { chapters?: { id: string }[] };
  return (e.chapters ?? []).map((c) => c.id);
}

/** 除了主题表，画图还用到的输入（卡的稀有度、章节、游戏名）：一起算进戳，改了它们 check 也能发现没重画 */
function inputsText(): string {
  const { ids, rarity } = cardIds();
  return JSON.stringify({ cards: ids.map((id) => `${id}:${rarity.get(id)}`), chapters: chapterIds(), title: gameTitle(), sort: sortKinds(), decor: decorTable() });
}

/** 排序玩法的元素颜色（config/game/sort/tuning.json 的 flowers.kinds[].petal）：没有这个玩法块就不画它的图 */
function sortKinds(): string[] {
  const p = join(RES, 'config/game/sort/tuning.json');
  if (!existsSync(p)) return [];
  const t = JSON.parse(readFileSync(p, 'utf8')) as { flowers?: { kinds?: { petal: string }[] } };
  return (t.flowers?.kinds ?? []).map((k) => k.petal);
}

function gameTitle(): string {
  const g = JSON.parse(readFileSync(join(REPO, 'game.json'), 'utf8')) as { name: Record<string, string> };
  return g.name.en ?? 'Game';
}

/** 全部要画的图（纯函数：同一张主题表每次结果一样） */
export function allPieces(t: Theme): Piece[] {
  resetIds();
  const { ids, rarity } = cardIds();
  const font = 'GameFont, Inter, DejaVu Sans, sans-serif';
  return [...skinPieces(t), ...iconPieces(t), ...cardPieces(t, ids, (id) => rarity.get(id) ?? 'common'), ...digitPieces(t, font), ...scenePieces(t, gameTitle(), font, chapterIds()), ...piecePieces(t), ...(sortKinds().length ? sortPieces(t, sortKinds()) : []), ...decorPieces(t, decorTable()), ...(existsSync(join(RES, 'config/game/antsort')) ? antPieces(t) : [])];
}

export function stampOf(themeText: string): string {
  return createHash('sha1').update(`${GENERATOR}\n${themeText}\n${inputsText()}`).digest('hex').slice(0, 16);
}

function outPath(p: Piece): string {
  const ext = p.format === 'jpg' ? 'jpg' : 'png';
  if (p.dir === 'boot') return join(CLIENT, 'assets/boot', `${p.name}.${ext}`);
  if (p.dir === 'card') return join(RES, 'card', `${p.name}.${ext}`);
  return join(RES, 'ui', p.dir, `${p.name}.${ext}`);
}

async function render(p: Piece): Promise<Buffer> {
  const r = new Resvg(p.svg, { font: { fontFiles: existsSync(FONT) ? [FONT] : [], loadSystemFonts: true, defaultFontFamily: 'GameFont' }, fitTo: { mode: 'original' } });
  const png = r.render().asPng();
  if (p.format === 'jpg') return sharp(png).flatten({ background: '#000000' }).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
  if (PALETTE.has(p.dir.split('/')[0])) {
    const q = await sharp(png).png({ palette: true, quality: 95, effort: 10, dither: 1.0, compressionLevel: 9 }).toBuffer();
    return q.length < png.length ? q : png;
  }
  return sharp(png).png({ compressionLevel: 9 }).toBuffer();
}

async function preview(pieces: Piece[], file: string): Promise<void> {
  const cell = 220;
  const cols = 8;
  const list = pieces.filter((p) => p.dir !== 'bg' && p.format !== 'jpg');
  const rows = Math.ceil(list.length / cols);
  const comps: sharp.OverlayOptions[] = [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const buf = await render(p);
    const k = Math.min(1, (cell - 20) / Math.max(p.w, p.h));
    const img = await sharp(buf).resize(Math.max(1, Math.round(p.w * k)), Math.max(1, Math.round(p.h * k))).toBuffer();
    comps.push({ input: img, left: (i % cols) * cell + 10, top: Math.floor(i / cols) * cell + 10 });
  }
  const t = loadTheme();
  await sharp({ create: { width: cols * cell, height: rows * cell, channels: 4, background: t.palette.bgBottom } })
    .composite(comps)
    .png()
    .toFile(file);
  console.log(`总览：${file}（${list.length} 张）`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const themeText = readFileSync(THEME, 'utf8');
  if (args.includes('--check')) {
    const want = stampOf(themeText);
    const have = existsSync(STAMP) ? readFileSync(STAMP, 'utf8').trim() : '';
    if (want !== have) {
      console.error('✗ 主题表改过但界面部件没重画（或画法升级了）：跑 ./run.sh theme');
      process.exit(1);
    }
    return;
  }
  const t = loadTheme();
  const pieces = allPieces(t);
  const pi = args.indexOf('--preview');
  if (pi >= 0) return preview(pieces, args[pi + 1] ?? join(REPO, 'build/skin-preview.png'));
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : '';
  const names = new Set<string>();
  for (const p of pieces) {
    if (names.has(p.name)) throw new Error(`部件重名：${p.name}（.meta 的九宫格边距按文件名查，要唯一）`);
    names.add(p.name);
  }
  if (!only) {
    for (const d of OWNED) {
      const dir = join(RES, d);
      if (!existsSync(dir)) continue;
      for (const f of readdirSync(dir)) if (/\.(png|jpg)(\.meta)?$/.test(f) && !KEEP(`${d}/${f.replace(/\.(png|jpg)(\.meta)?$/, '')}`)) rmSync(join(dir, f));
    }
  }
  const slices: Record<string, [number, number, number, number]> = {};
  const meta: Record<string, { kind: string; w: number; h: number; m: [number, number, number, number] }> = {};
  let bytes = 0;
  for (const p of pieces) {
    if (only && !p.name.startsWith(only)) continue;
    if (KEEP(p.dir === 'boot' ? `boot/${p.name}` : p.dir === 'card' ? `card/${p.name}` : `ui/${p.dir}/${p.name}`)) continue;
    const file = outPath(p);
    mkdirSync(dirname(file), { recursive: true });
    const buf = await render(p);
    bytes += buf.length;
    writeFileSync(file, buf);
    if (p.slice) slices[p.name] = p.slice;
    if (p.margin || p.kind !== 'image') {
      const m = p.margin ?? { l: 0, t: 0, r: 0, b: 0 };
      meta[`${p.dir}/${p.name}`] = { kind: p.kind, w: p.w, h: p.h, m: [m.l, m.t, m.r, m.b] };
    }
  }
  if (!only) {
    writeFileSync(SLICES, JSON.stringify(slices, null, 2) + '\n');
    writeFileSync(SKIN_META, JSON.stringify({ _comment: '由 ./run.sh theme 生成，不要手改：每个三宫格/九宫格部件的图尺寸和影子边（左 上 右 下，像素），ui/kit.ts 按它摆皮', pieces: meta }, null, 2) + '\n');
    writeFileSync(STAMP, stampOf(themeText) + '\n');
  }
  // 九宫格边距写进 .meta（按路径算的 UUID 不变）
  execFileSync('node', [join(REPO, 'tools/cocos/meta.mjs')], { stdio: 'inherit' });
  console.log(`✓ 主题「${t.name}」：${pieces.length} 张图，${(bytes / 1048576).toFixed(2)} MB`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
