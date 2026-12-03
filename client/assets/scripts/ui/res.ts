// 界面资源缓存（docs/04 第 7 节）：启动时读界面部件、图标、字体和首页要用的卡面，之后同步取用；
// 其余的图（收藏册封面、其余卡面、背景）用到时再读——kit 的 img() 遇到还没读的图会先建空节点、读到再显示。
// 微信版的 resources 是放在网上的远程包（tools/wechat/remote.mjs），所以这里每一步都可能因为网络失败，失败就抛出，由加载页重试。
// 字体在本地 boot 包里（不在 resources）：微信下载来的 TTF 注册失败时引擎会静默退回 Arial，整个界面变成系统字。
import { AssetManager, Font, JsonAsset, SpriteFrame, TTFFont, assetManager, resources } from 'cc';

const frames = new Map<string, SpriteFrame>();
const pending = new Map<string, Promise<SpriteFrame | null>>();
let font: Font | null = null;

/** 进度回调：已完成数、总数 */
export type Progress = (done: number, total: number) => void;

/** 读 resources 包本身（微信版要从网上下它的目录；别的平台引擎启动时已经读好，这里直接返回） */
export function ensureResources(): Promise<void> {
  if (assetManager.getBundle('resources')) return Promise.resolve();
  return new Promise((resolve, reject) => {
    assetManager.loadBundle('resources', (err: Error | null) => (err ? reject(err) : resolve()));
  });
}

let bootBundle: Promise<AssetManager.Bundle> | null = null;

/** 读本地的 boot 包（加载页的背景、logo、文案、字体，打在安装包里）；只读一次，失败了下次再试 */
export function loadBootBundle(): Promise<AssetManager.Bundle> {
  if (!bootBundle) {
    bootBundle = new Promise<AssetManager.Bundle>((resolve, reject) => {
      assetManager.loadBundle('boot', (err: Error | null, b: AssetManager.Bundle) => (err ? reject(err) : resolve(b)));
    });
    bootBundle.catch(() => (bootBundle = null));
  }
  return bootBundle;
}

/** 图的键（'skin/j_btn_green'、'card/c01'）→ resources 里的路径 */
function assetPath(key: string): string {
  return key.startsWith('card/') ? `${key}/spriteFrame` : `ui/${key}/spriteFrame`;
}

/** 键 ← resources 里的路径 */
function keyOf(path: string): string {
  return path.replace(/^ui\//, '').replace(/\/spriteFrame$/, '');
}

/** 正在读的批次：键 → 那一批的 Promise。同一张图别的批次已经在读，就等那一批，不再发一次请求 */
const inflight = new Map<string, Promise<void>>();

/** 一次读一批图（读过的跳过、正在读的等着），按文件数报进度 */
export function loadFrames(keys: string[], onProgress?: Progress): Promise<void> {
  const want = Array.from(new Set(keys)).filter((k) => !frames.has(k));
  const waits = new Set<Promise<void>>();
  const todo: string[] = [];
  for (const k of want) {
    const p = inflight.get(k);
    if (p) waits.add(p);
    else todo.push(k);
  }
  if (todo.length === 0 && waits.size === 0) {
    onProgress?.(1, 1);
    return Promise.resolve();
  }
  const mine =
    todo.length === 0
      ? Promise.resolve()
      : new Promise<void>((resolve, reject) => {
          resources.load(
            todo.map(assetPath),
            SpriteFrame,
            (done: number, total: number) => onProgress?.(done, total),
            (err: Error | null, list: SpriteFrame[]) => {
              for (const k of todo) inflight.delete(k);
              if (err) return reject(err);
              todo.forEach((k, i) => list[i] && frames.set(k, list[i]));
              resolve();
            },
          );
        });
  for (const k of todo) inflight.set(k, mine);
  // 别的批次读失败不算这一批失败：漏下的图 img() 用到时再读
  // 不展开 waits（Set）：Cocos 构建用的 Babel 是宽松模式，展开 Set 会变成 [].concat(set)，拿到的是 Set 本身（p.catch is not a function）
  return Promise.all([mine, ...Array.from(waits).map((p) => p.catch(() => undefined))]).then(() => {
    if (todo.length === 0) onProgress?.(1, 1);
  });
}

/** 目录里所有图的键（只看目录表，不下载） */
export function keysIn(dir: string): string[] {
  return resources.getDirWithPath(dir, SpriteFrame).map((i) => keyOf(i.path));
}

/**
 * 首页用不到的大图：局内特效和夸奖字、美术数字、卡面、奖牌、宝箱（约 5 MB）。
 * 不挡首页：首页出来以后在后台读（Boot），进关前等它们读好（gameView.start）。按钮（j_btn_*）和首页装饰用的 j_orb 留在启动里
 */
const LATER = /^(skin\/j_(?!btn_|orb$)|skin\/f_card_(common|uncommon|rare|epic|legend)$|icon\/(chest|card_back)|game\/)/;

/** 包里有、代码里没用到的图：哪批都不读（只占内存） */
const UNUSED = /^kit\/(tab_divider)$/;
/** 只有简体中文才显示的艺术字（夸奖、「连击」）：别的语言不读 */
const ZH_ONLY = /^skin\/j_(praise_\d|combo_word)$/;

function uiFrames(): string[] {
  return allFrames().filter((k) => !UNUSED.test(k));
}

function allFrames(): string[] {
  return [...keysIn('ui/kit'), ...keysIn('ui/skin'), ...keysIn('ui/icon'), ...keysIn('ui/game')];
}

/**
 * LATER 里结算、开箱、收藏才用的：卡面、奖牌、宝箱（约 1.7 MB）。进关不等它们，一局打完早就在后台读好了。
 * 卡背（icon/card_back）局内的连击目标卡、幸运泡也用，归局内
 */
const REWARD = /^(skin\/j_(card_|medal_)|skin\/f_card_(common|uncommon|rare|epic|legend)$|icon\/chest)/;

/**
 * 首页出来之前要读好的界面图：部件、按钮、图标和首页背景（约 1.5 MB）。原来界面图全部读完才进首页（约 6.5 MB），
 * 4G 下微信版冷启动二十几秒（按 CPU 4 倍慢、9 Mbps 网速量的）。卡面不在这里，由 Boot 另读。
 * 首页背景原来是用到时才读，现在要和后台那几 MB 抢网速，网慢时会空好几秒，所以放进来
 */
export function startupFrames(): string[] {
  return [...uiFrames().filter((k) => !LATER.test(k)), 'bg/home'];
}

/** 进关前要读好的局内图（LATER 里除了 REWARD）。lang：简中才带艺术字 */
export function gameFrames(lang: string): string[] {
  return uiFrames().filter((k) => LATER.test(k) && !REWARD.test(k) && (lang === 'zh_CN' || !ZH_ONLY.test(k)));
}


/** 进关前这批图里「没有它场地就是坏的」的：玩法块的图（game/）。特效这类缺了不影响玩的不算（用到时再读） */
export function boardFrames(keys: string[]): string[] {
  return keys.filter((k) => k.startsWith('game/'));
}

/** keys 里还没读好的（后台那一批读失败时，进关等它也不报错，要自己查漏） */
export function missingFrames(keys: string[]): string[] {
  return keys.filter((k) => !frames.has(k));
}

/** 首页出来以后在后台读的结算、开箱、收藏用图（REWARD），排在局内图后面 */
export function rewardFrames(): string[] {
  return uiFrames().filter((k) => REWARD.test(k));
}

let fontLoading: Promise<Font> | null = null;
let baseFont: Font | null = null;
/** 另用一套字体的语言（client/tools/font_subset.py 裁出来）：游戏字体（霞鹜 975 圆体 700）没有韩文，韩文用 Jua；日文汉字要日本字形，日文用 M PLUS Rounded 1c Bold。
 * 放在 resources 而不是 boot 包：微信版不带韩文，不占微信的主包 */
const LANG_FONT: Record<string, string> = { ko: 'font/game_ko', ja: 'font/game_ja' };
const langFonts = new Map<string, Font>();

/** 读游戏字体（boot 包的 game.ttf）；加载页和启动步骤都会调，只读一次 */
function loadBaseFont(): Promise<Font> {
  if (baseFont) return Promise.resolve(baseFont);
  if (!fontLoading) {
    fontLoading = loadBootBundle().then(
      (b) =>
        new Promise<Font>((resolve, reject) => {
          b.load('game', TTFFont, (err: Error | null, f: TTFFont) => {
            if (err) return reject(err);
            // 小游戏上 wx.loadFont 失败时引擎不报错，family 静默变成 'Arial'，界面全成系统字——这里报出来
            const family: unknown = Reflect.get(f, '_fontFamily');
            if (typeof family !== 'string' || !family || family === 'Arial') console.warn(`游戏字体没装上（family=${String(family)}），界面会用系统字体`);
            else console.log(`游戏字体：${family}`);
            baseFont = f;
            resolve(f);
          });
        }),
    );
    fontLoading.catch(() => (fontLoading = null));
  }
  return fontLoading;
}

/** 这种语言专用的字体（只有韩文有），不改界面字体；没有专用字体返回 null */
export async function langFont(lang: string): Promise<Font | null> {
  const path = LANG_FONT[lang];
  if (!path) return null;
  let f = langFonts.get(lang);
  if (!f) {
    f = await new Promise<Font>((resolve, reject) => {
      resources.load(path, TTFFont, (err: Error | null, t: TTFFont) => (err ? reject(err) : resolve(t)));
    });
    langFonts.set(lang, f);
  }
  return f;
}

/** 读这种语言要用的字体，并把它设成界面字体（换语言前先调它，读好了再换，免得新界面闪一下系统字） */
export async function loadFont(lang = ''): Promise<Font> {
  font = await fontFor(lang);
  return font;
}

/** 把界面字体设成已经读好的 f（换语言时先用 fontFor 读，确认这次选择还是最新的，再调它） */
export function useFont(f: Font): void {
  font = f;
}

export function uiFont(): Font | null {
  return font;
}

/** 这种语言该用的字体：有专用字体（韩文）用专用的，否则用游戏字体 */
export async function fontFor(lang: string): Promise<Font> {
  return (await langFont(lang)) ?? (await loadBaseFont());
}

/** 已读好的图：'kit/dot_red'、'skin/j_btn_green'、'icon/coin'、'card/c01'；没读的返回 null（不报警，img() 会去读） */
export function peek(path: string): SpriteFrame | null {
  return frames.get(path) ?? null;
}

/** 已读好的图；没读的报警（启动时就该读好的部件用这个） */
export function frame(path: string): SpriteFrame | null {
  const f = frames.get(path);
  if (!f) console.warn(`没有这张图：${path}`);
  return f ?? null;
}

export function has(path: string): boolean {
  return frames.has(path);
}

/** 用到时再读的图（背景、收藏卡面），读到前返回 null；读不到（没网）也返回 null，下次再试 */
/** 资源包里有没有这张图（看资源清单，不下载） */
export function hasFrame(path: string): boolean {
  return resources.getInfoWithPath(assetPath(path), SpriteFrame) !== null;
}

export function frameAsync(path: string): Promise<SpriteFrame | null> {
  const hit = frames.get(path);
  if (hit) return Promise.resolve(hit);
  let p = pending.get(path);
  if (!p) {
    p = new Promise((resolve) => {
      resources.load(assetPath(path), SpriteFrame, (err: Error | null, sf: SpriteFrame) => {
        pending.delete(path);
        if (err) {
          console.warn(`读图失败 ${path}`, err);
          resolve(null);
        } else {
          frames.set(path, sf);
          resolve(sf);
        }
      });
    });
    pending.set(path, p);
  }
  return p;
}

export function loadJson<T>(path: string): Promise<T> {
  return new Promise((resolve, reject) => {
    resources.load(path, JsonAsset, (err: Error | null, a: JsonAsset) => {
      if (err) reject(err);
      else resolve(a.json as T);
    });
  });
}
