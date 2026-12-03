// 主页：全游戏的总入口，没有底栏（docs/09）。
// 顶栏下面左右各一列三个入口——左列签到、每日挑战、转盘，右列商店、收藏、任务；上面是游戏的标题 logo（主题表 images.logo，docs/ux/home.md）；
// 中间是玩法块拼的主视觉（GameplayModule.homeHero）；最下面是「设置 · 开始 · 选关」。
// 主页一直是活的：背景慢慢漂、logo 呼吸，光柱慢慢摆、彩色光点往上冒；「开始」呼吸；有红点的入口隔一会晃一下；进场依次弹出（≤ 0.8 秒）。
import { Color, Node, Sprite, Tween, UITransform, Vec3, tween } from 'cc';
import * as Album from '../core/meta/album';
import * as DailyChallenge from '../core/meta/dailyChallenge';
import * as Decor from '../core/meta/decor';
import * as Features from '../core/meta/features';
import * as Meta from '../core/meta/meta';
import * as SignIn from '../core/meta/signIn';
import * as Tasks from '../core/meta/tasks';
import * as Wheel from '../core/meta/wheel';
import { App } from '../services/app';
import { today } from '../services/clock';
import * as Flow from './flow';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { Btn, PLATE_TEXT_LIFT, at, box, button, fit, fxImg, hex, img, lazyImg, onTap, opacity, plate, recycleFx, redDot, text } from '../ui/kit';
import { openPopup, popupCount } from '../ui/popup';
import { agePopup, settingsPopup } from '../ui/popups';
import { Screen } from '../ui/screen';
import { Page, enterStagger, ui } from '../ui/shell';
import { signInPopup } from './signin';
import { kindTag, levelKind } from '../ui/levelKind';
import { gameplay } from '../ui/gameHost';
import { confettiInts, intCol } from '../ui/theme';

/**
 * 入口：左右各一列贴着屏幕边，每个入口是同样大的半透明白格子，图标放在格子里，格子下沿压一块蓝色标签牌。
 * 入口和展示区的大小定过：入口再多、展示的东西再多就挤
 */
const ENTRY_TILE = 112;
const ENTRY_ICON = 90;
const LABEL_W = 132; // 0.4.0 换粗体字后英、德文「Challenge」差 3 像素放不下，放宽 8
const LABEL_H = 40;
const LABEL_FONT = 24;
/** 一个入口占的高（格子 + 压出去的半块标签牌），两个入口之间再空 ENTRY_GAP */
const ENTRY_H = ENTRY_TILE + LABEL_H / 2;
const ENTRY_GAP = 36;
/** 入口的标签牌离屏幕边多远 */
const ENTRY_MARGIN = 22;
/** 标题 logo（主题表 images.logo，./run.sh theme 画的占位 900×520）的高宽比 */
const LOGO_ASPECT = 520 / 900;
/** 「开始」按钮：上面大字「开始」，下面小字「第 N 关」；按钮底边离屏幕底 START_BOTTOM。左边设置键、右边选关键，三个按钮一共 702 宽、居中对称 */
const START_W_WITH_SETTINGS = 390;
const START_H = 156;
const START_BOTTOM = 50;
const LEVELS_W = 140;
const START_GAP = 16;
/** 顶栏占掉的高 */
const TOP_H = 144;

/** 一个入口是什么：feature 是按关开放的功能（一开始就有的为 null），name 是标签的文案键，open 是点了以后做什么 */
interface EntryDef {
  id: string;
  feature: string | null;
  icon: string;
  name: string;
  open: () => void;
  /** 图标画得偏小的放大一点 */
  iconScale?: number;
}

interface Entry {
  def: EntryDef;
  /** 标签牌多宽（字太长时按它缩小） */
  labelW: number;
  /** 标签的字号（入口 24，选关键 26） */
  font: number;
  node: Node;
  icon: Node;
  lock: Node;
  dot: Node;
  label: ReturnType<typeof text>;
}

export class HomePage extends Page {
  override readonly topBar = true;
  /** 入口，按 id 找（按关开放的那几个，id 就是功能开放项的名字） */
  private entries = new Map<string, Entry>();
  private start!: Btn;
  private levelLabel!: ReturnType<typeof text>;
  private tag: Node | null = null;
  private startW = 0;
  /** 顶上的标题 logo */
  private logo!: Node;
  /** 每次进主页重新起一轮动画；上一轮还没到点的定时回调看到号变了就不再接着跑 */
  private animGen = 0;
  /** 动态光照：光柱、地面的光斑、空中的亮点（盖在背景上、展示区和入口下面） */
  private light!: Node;
  private particles!: Node;

  /** 背景（慢慢漂）、中间的主视觉 */
  private bg!: Node;
  private hero: Node | null = null;
  private heroBox = { x: 0, y: 0, w: 0, h: 0 };

  build(root: Node): void {
    // 背景：主题表的首页背景（images.homeBg），比屏幕大一圈，慢慢漂（show 里起动画）
    const bgH = Math.max(Screen.H, Screen.W * 1.5) * 1.08;
    this.bg = box('bgHolder', root, Screen.W, Screen.H);
    lazyImg(this.bg, App.config.theme.images.homeBg ?? 'bg/home', (bgH * 1024) / 1536, bgH);
    this.light = box('light', root, Screen.W, Screen.H);
    this.particles = box('particles', root, Screen.W, Screen.H);
    // 「开始」在最下面；顶栏和它之间是入口和光球
    const btnY = -Screen.H / 2 + Math.max(START_BOTTOM, Screen.safeBottom + 24) + START_H / 2;
    // 有胶囊时顶栏在胶囊那一行，内容跟着上移（Screen.headTop）
    const zoneTop = Screen.headTop - TOP_H;
    // 入口：左列是「每天来点一下」的活动，右列是常驻的系统；从顶栏下面往下排
    const left: EntryDef[] = [
      { id: 'signin', feature: 'signin', icon: 'icon/entry_signin', name: 'H_FEAT_SIGNIN', open: () => signInPopup(() => ui.refresh()) },
      { id: 'daily', feature: 'daily', icon: 'icon/entry_daily', name: 'UI_TAB_DAILY', open: () => ui.go('daily') },
      { id: 'wheel', feature: 'wheel', icon: 'icon/entry_wheel', name: 'H_FEAT_WHEEL', open: () => ui.go('wheel') },
    ];
    // 布置小空间（docs/01 4.21）：game.json 的 decor 开着、表里有空间才有入口
    if (App.hasDecor()) left.push({ id: 'decor', feature: 'decor', icon: 'icon/entry_decor', name: 'H_FEAT_DECOR', open: () => ui.go('decor') });
    const right: EntryDef[] = [
      { id: 'shop', feature: null, icon: 'icon/tab_shop', name: 'UI_TAB_SHOP', open: () => ui.go('shop') },
      { id: 'album', feature: 'album', icon: 'icon/tab_collect', name: 'H_FEAT_COLLECTION', open: () => ui.go('collect') },
      { id: 'tasks', feature: 'tasks', icon: 'icon/tab_tasks', name: 'UI_TAB_TASKS', open: () => ui.go('tasks') },
    ];
    const x0 = Screen.W / 2 - ENTRY_MARGIN - LABEL_W / 2;
    // 中间（docs/ux/home.md）：顶上游戏 logo（宽 420）；两列入口挪到 logo 下面；中间放玩法块的主视觉
    const logoW = Math.min(420, Screen.W - 2 * (ENTRY_MARGIN + LABEL_W) - 10);
    const logoH = logoW * LOGO_ASPECT;
    this.logo = img(root, App.config.theme.images.logo ?? 'bg/title', logoW, logoH, 'logo');
    at(this.logo, 0, zoneTop - 6 - logoH / 2);
    const below = zoneTop - 6 - logoH - 16;
    const row1 = below - ENTRY_TILE / 2;
    // 一列多于 3 个（开了布置）时，短屏上把行距收一点，最下面一个不压「开始」
    const rows = Math.max(left.length, right.length);
    const lowest = btnY + START_H / 2 + 24 + (ENTRY_TILE + LABEL_H) / 2;
    const step = rows > 1 ? Math.min(ENTRY_H + ENTRY_GAP * 0.6, (row1 - lowest) / (rows - 1)) : ENTRY_H;
    left.forEach((d, i) => this.entry(root, d, -x0, row1 - i * step));
    right.forEach((d, i) => this.entry(root, d, x0, row1 - i * step));
    // 主视觉：两列入口之间、logo 和「开始」之间
    const heroTop = below - 10;
    const heroBot = btnY + START_H / 2 + 30;
    const heroW = Screen.W - 2 * (ENTRY_MARGIN + LABEL_W) - 24;
    this.heroBox = { x: 0, y: (heroTop + heroBot) / 2, w: heroW, h: Math.max(160, heroTop - heroBot) };
    // 「开始」：全屏唯一的主按钮，平面绿色大按钮，两行字。
    // 「设置 · 开始 · 选关」三个对称排，开始窄一点（原来只有微信小游戏这样；2026-11-30 用户说主页底部不对称，App 也改成这样，顶栏不再放设置键）
    const startW = START_W_WITH_SETTINGS;
    this.start = button(root, { color: 'green', w: startW, h: START_H, onTap: () => Flow.startLevel(App.save.data.level) });
    const startX = 0;
    at(this.start.node, startX, btnY);
    this.levelsKey(root, startX + startW / 2 + START_GAP + LEVELS_W / 2, btnY);
    this.settingsKey(root, startX - startW / 2 - START_GAP - LEVELS_W / 2, btnY);
    const row = this.start.node.getChildByName('row') as Node;
    const play = text(row, tr('UI_PLAY'), 66);
    at(play.node, 0, 22);
    fit(play, startW - 80, 66, 40);
    this.levelLabel = text(row, '', 30, { color: hex('#E9FFE0') });
    at(this.levelLabel.node, 0, -38);
    // 难关、超难关的小牌子在 refresh 里按当前关挂上（宽度跟着字走，右边缘不动，不缩字）
    this.startW = startW;
  }

  private entry(root: Node, def: EntryDef, x: number, y: number): void {
    const n = box(def.id, root, LABEL_W, ENTRY_TILE + LABEL_H);
    at(n, x, y);
    img(n, 'skin/f_card_glass', ENTRY_TILE, ENTRY_TILE, 'tile');
    const size = ENTRY_ICON * (def.iconScale ?? 1);
    const ic = img(n, def.icon, size, size, 'icon');
    at(ic, 0, 7);
    // 标签牌骑在格子的下沿上
    const pl = plate(n, 'skin/f_plate_blue', LABEL_W, LABEL_H, 'plate');
    at(pl, 0, -ENTRY_TILE / 2 - 2);
    const label = text(pl, tr(def.name), LABEL_FONT);
    at(label.node, 0, LABEL_H * PLATE_TEXT_LIFT);
    const lock = img(n, 'kit/ic_lock', 40, 40, 'lock');
    at(lock, ENTRY_TILE / 2 - 20, -ENTRY_TILE / 2 + 40);
    const dot = redDot(n, ENTRY_TILE / 2 - 6, ENTRY_TILE / 2 - 6, 28);
    // 没有底栏了，切页的「嘟嘟」声放在入口上
    onTap(n, () => this.tapEntry(def), { sound: 'tab' });
    this.entries.set(def.id, { def, labelW: LABEL_W, font: LABEL_FONT, node: n, icon: ic, lock, dot, label });
  }

  /** 设置键（「开始」左边，和右边的选关键对称）：和选关键一样的蓝色高按钮，齿轮 + 小字 */
  private settingsKey(root: Node, x: number, y: number): void {
    const b = button(root, { color: 'blue', w: LEVELS_W, h: START_H, onTap: () => settingsPopup('home') });
    at(b.node, x, y);
    const row = b.node.getChildByName('row') as Node;
    at(img(row, 'kit/ic_gear', 76, 76, 'icon'), 0, 20);
    at(text(row, tr('UI_SETTINGS'), 26).node, 0, -44);
  }

  /** 选关键：和「开始」一样高的蓝色按钮，图标 + 小字；红点、锁、解锁引导和别的入口一样 */
  private levelsKey(root: Node, x: number, y: number): void {
    const def: EntryDef = { id: 'levelSelect', feature: 'levelSelect', icon: 'icon/entry_levels', name: 'H_FEAT_LEVELS', open: () => ui.go('map') };
    const b = button(root, { color: 'blue', w: LEVELS_W, h: START_H });
    at(b.node, x, y);
    const row = b.node.getChildByName('row') as Node;
    const ic = img(row, def.icon, 92, 92, 'icon');
    at(ic, 0, 20);
    const label = text(row, tr(def.name), 26);
    at(label.node, 0, -44);
    const lock = img(b.node, 'kit/ic_lock', 40, 40, 'lock');
    at(lock, LEVELS_W / 2 - 26, START_H / 2 - 30);
    const dot = redDot(b.node, LEVELS_W / 2 - 6, START_H / 2 - 6, 28);
    onTap(b.node, () => this.tapEntry(def), { press: 0.96, sound: 'tab' });
    this.entries.set(def.id, { def, labelW: LEVELS_W, font: 26, node: b.node, icon: ic, lock, dot, label });
  }

  private tapEntry(def: EntryDef): void {
    // 未开放：点进去是锁页（docs/01）
    if (def.feature && !App.featureOpen(def.feature)) ui.go('lock', { feature: def.feature });
    else def.open();
  }

  override show(): void {
    this.refresh();
    // 主视觉每次进主页重新拼一次（入场动画重播）
    this.hero?.destroy();
    const hb = this.heroBox;
    this.hero = gameplay().homeHero(this.node, hb.w, Math.min(hb.h, hb.w * 1.1));
    at(this.hero, hb.x, hb.y);
    this.hero.setSiblingIndex(this.particles.getSiblingIndex() + 1);
    // 背景慢慢漂（很慢、幅度很小：只是让画面不死）
    Tween.stopAllByTarget(this.bg);
    this.bg.setPosition(0, 0, 0);
    fx.bob(this.bg, 10, 9, 0);
    const nodes = Array.from(this.entries.values()).map((e) => e.node);
    enterStagger([...nodes.filter((n) => n !== this.entries.get('levelSelect')?.node), this.start.node, (this.entries.get('levelSelect') as Entry).node], 0.06);
    Tween.stopAllByTarget(this.start.node);
    fx.delay(this.node, 0.6, () => {
      this.start.node.setScale(1, 1, 1);
      fx.breathe(this.start.node, 0.03, 1.4);
    });
    // 标题轻轻呼吸
    Tween.stopAllByTarget(this.logo);
    this.logo.setScale(1, 1, 1);
    fx.breathe(this.logo, 0.025, 2.4);
    this.startLight();
    this.startParticles();
    // 有红点的入口隔一会晃一下图标，提醒「这里有东西可领」
    for (const e of this.entries.values()) {
      Tween.stopAllByTarget(e.icon);
      e.icon.angle = 0;
      if (e.dot.active) fx.wiggle(e.icon, 7, 2.6);
    }
    // 老存档（已经过了第 1 关）还没答过年龄题：先问（docs/06 第 4 节）
    if (App.save.data.level >= 2 && App.platform.needsAge() && popupCount() === 0) {
      agePopup(() => this.show());
      return;
    }
    // 上次 App 被关掉时有一局没打完：先问接着打吗（docs/01 4.2）
    if (Flow.offerResume()) return;
    // 过关新开放的功能（点「下一关」时攒着的也在里面）；技能这类主页上没有入口的不播
    const visible = Flow.takeUnlocks().filter((f) => this.entries.has(f));
    if (visible.length) fx.delay(this.node, App.config.ui.unlockGuide.delay, () => this.unlockGuide(visible));
  }

  override hide(): void {
    this.animGen++;
    Tween.stopAllByTarget(this.logo);
    this.light.destroyAllChildren();
    this.particles.destroyAllChildren();
    Tween.stopAllByTarget(this.particles);
  }

  /**
   * 动态光照：顶上一团呼吸的日光；五束光柱从顶上斜着照下来，各自慢慢摆、忽明忽暗，另有一束宽光慢慢左右扫；
   * 地面几块光斑左右漂、明暗交替；空中零星的亮点一闪一闪。换主题时改颜色（warm）或整段删掉
   */
  private startLight(): void {
    const L = this.light;
    L.destroyAllChildren();
    const warm = new Color(255, 252, 235, 255);
    const sun = img(L, 'kit/fx_glow', Screen.W * 1.3, 620, 'sun');
    (sun.getComponent(Sprite) as Sprite).color = warm;
    at(sun, 0, Screen.top - 60);
    const sop = opacity(sun);
    sop.opacity = 120;
    tween(sop).repeatForever(tween(sop).to(2.4, { opacity: 215 }, { easing: 'sineInOut' }).to(2.4, { opacity: 110 }, { easing: 'sineInOut' })).start();
    // 光柱：[横向位置, 宽, 基础亮度, 摆动周期, 明暗周期]。顶端固定，往两边散开
    const beams: [number, number, number, number, number][] = [
      [-290, 250, 170, 7.5, 4.2],
      [-140, 190, 205, 6.2, 3.4],
      [20, 300, 185, 8.4, 5.0],
      [170, 200, 210, 6.8, 3.8],
      [310, 260, 165, 7.9, 4.6],
    ];
    beams.forEach(([x, w, hi, sway, pulse], i) => {
      const b = img(L, 'kit/fx_beam', w, Screen.H * 0.86, 'beam');
      (b.getComponent(UITransform) as UITransform).setAnchorPoint(0.5, 1);
      (b.getComponent(Sprite) as Sprite).color = warm;
      at(b, x * 0.55, Screen.top + 30);
      const base = x * 0.045;
      b.angle = base - 4.5;
      tween(b)
        .delay(i * 0.4)
        .repeatForever(tween(b).to(sway / 2, { angle: base + 4.5 }, { easing: 'sineInOut' }).to(sway / 2, { angle: base - 4.5 }, { easing: 'sineInOut' }))
        .start();
      const op = opacity(b);
      op.opacity = Math.round(hi * 0.5);
      tween(op)
        .delay(i * 0.7)
        .repeatForever(tween(op).to(pulse / 2, { opacity: hi }, { easing: 'sineInOut' }).to(pulse / 2, { opacity: Math.round(hi * 0.25) }, { easing: 'sineInOut' }))
        .start();
    });
    // 一束更宽的光慢慢从左扫到右再扫回来（一眼能看出光在动）
    const sweep = img(L, 'kit/fx_beam', 460, Screen.H * 0.95, 'sweep');
    (sweep.getComponent(UITransform) as UITransform).setAnchorPoint(0.5, 1);
    (sweep.getComponent(Sprite) as Sprite).color = warm;
    at(sweep, 0, Screen.top + 30);
    opacity(sweep).opacity = 120;
    sweep.angle = -20;
    tween(sweep).repeatForever(tween(sweep).to(5.5, { angle: 20 }, { easing: 'sineInOut' }).to(5.5, { angle: -20 }, { easing: 'sineInOut' })).start();
    // 地面的光斑：扁的柔光，左右漂、明暗交替
    const floorTop = Screen.bottom + 280;
    for (let i = 0; i < 7; i++) {
      const w = 240 + Math.random() * 220;
      const c = img(L, 'kit/fx_glow', w, w * 0.28, 'caustic');
      (c.getComponent(Sprite) as Sprite).color = warm;
      const x = (Math.random() - 0.5) * (Screen.W - 80);
      const y = Screen.bottom + 20 + Math.random() * (floorTop - Screen.bottom - 20);
      at(c, x, y);
      const dx = 50 + Math.random() * 50;
      const dur = 3 + Math.random() * 2.5;
      tween(c)
        .repeatForever(tween(c).to(dur, { position: new Vec3(x + dx, y, 0) }, { easing: 'sineInOut' }).to(dur, { position: new Vec3(x - dx, y, 0) }, { easing: 'sineInOut' }))
        .start();
      const op = opacity(c);
      op.opacity = 0;
      const pd = 1.6 + Math.random() * 1.6;
      tween(op)
        .delay(Math.random() * 2)
        .repeatForever(tween(op).to(pd, { opacity: 185 }, { easing: 'sineInOut' }).to(pd, { opacity: 10 }, { easing: 'sineInOut' }))
        .start();
    }
    // 空中的亮点：随机位置闪一下
    const glint = () => {
      if (!this.node.active) return;
      const g = fxImg(L, 'kit/fx_spark', 26, 26, 'glint');
      at(g, (Math.random() - 0.5) * (Screen.W - 60), Screen.bottom + 80 + Math.random() * (Screen.H - 320));
      g.setScale(0.1, 0.1, 1);
      opacity(g).opacity = 200;
      const k = 0.6 + Math.random() * 0.8;
      tween(g)
        .to(0.35, { scale: new Vec3(k, k, 1), angle: 45 }, { easing: 'quadOut' })
        .to(0.45, { scale: new Vec3(0.05, 0.05, 1), angle: 90 }, { easing: 'quadIn' })
        .call(() => recycleFx(g))
        .start();
      fx.delay(L, 0.35 + Math.random() * 0.5, glint);
    };
    glint();
  }

  /** 彩色光点从下往上慢慢冒（主题表的彩纸色，半透明、左右摆）：换主题跟着换色 */
  private startParticles(): void {
    const cols = confettiInts();
    let k = 0;
    const spawn = (): void => {
      if (!this.node.active) return;
      const s = 18 + Math.random() * 22;
      const b = fxImg(this.particles, 'kit/fx_glow', s * 2.2, s * 2.2, 'bubble');
      (b.getComponent(Sprite) as Sprite).color = intCol(cols[k++ % cols.length]);
      const x = (Math.random() - 0.5) * (Screen.W - 60);
      const y0 = Screen.bottom + 40;
      const rise = Screen.H * (0.55 + Math.random() * 0.3);
      at(b, x, y0);
      const op = opacity(b);
      op.opacity = 0;
      const dur = 6 + Math.random() * 3;
      const sway = 20 + Math.random() * 30;
      tween(op).to(1, { opacity: 150 }).delay(dur - 2).to(1, { opacity: 0 }).start();
      tween(b)
        .to(dur / 2, { position: new Vec3(x + sway, y0 + rise / 2, 0) }, { easing: 'sineInOut' })
        .to(dur / 2, { position: new Vec3(x - sway, y0 + rise, 0) }, { easing: 'sineInOut' })
        .call(() => recycleFx(b))
        .start();
      fx.delay(this.particles, 0.5 + Math.random() * 0.7, spawn);
    };
    spawn();
  }

  override refresh(): void {
    const eco = App.config.eco;
    const lvl = App.save.data.level;
    const cleared = Meta.allCleared(lvl, App.config.levelCount);
    this.levelLabel.string = cleared ? tr('UI_ALL_CLEAR') : tr('UI_LEVEL', lvl);
    // 难关、超难关：开始键右上角压一块同色小牌子（火苗「困难」/ 闪电「超难」，docs/09）；全部通关不挂
    const kind = cleared ? 'normal' : levelKind(lvl);
    this.start.setColor('green');
    this.tag?.destroy();
    this.tag = null;
    if (kind !== 'normal') {
      const t = kindTag(this.start.node, kind, 44, 'tag');
      const tw = (t.getComponent(UITransform) as UITransform).width;
      at(t, this.startW / 2 - 22 - tw / 2, START_H / 2 - 6);
      this.tag = t;
    }
    for (const e of this.entries.values()) {
      const f = e.def.feature;
      const open = f === null || App.featureOpen(f);
      e.lock.active = !open;
      (e.icon.getComponent(Sprite) as Sprite).grayscale = !open;
      opacity(e.icon).opacity = open ? 255 : 120;
      // 没开放时标签写「等级 N」/「Level N」。字号各入口一样、不缩（文字多了别缩字，放不下就精简文字），
      // fit 只防新文案越界，正常情况下字号不缩
      e.label.string = f === null || open ? tr(e.def.name) : tr('H_ENTRY_LOCKED', Features.unlockLevel(eco, f));
      fit(e.label, e.labelW - 16, e.font, 16);
      e.dot.active = open && this.hasNews(e.def.id);
    }
  }

  /** 这个入口里有没有东西可领、可做（红点） */
  private hasNews(id: string): boolean {
    const s = App.save.data;
    const eco = App.config.eco;
    const day = today();
    switch (id) {
      case 'signin':
        return SignIn.canClaim(s, day);
      case 'wheel':
        return Wheel.spinsLeft(s, eco, day) > 0;
      case 'daily':
        return DailyChallenge.canStartFree(s, day);
      case 'album':
        return Album.claimable(s, eco) > 0;
      case 'tasks':
        return Tasks.claimable(s, eco, day) > 0;
      case 'decor':
        return Decor.hasAffordable(App.config.decor, s, App.unlockLevel());
      default:
        return false;
    }
  }

  /** 功能开放的当关过关后，主页播一次解锁动画并引导点进去（docs/01） */
  private unlockGuide(features: string[]): void {
    const [f, ...rest] = features;
    const e = this.entries.get(f) as Entry;
    const p = openPopup({ w: 600, h: 560, title: tr('H_UNLOCK_TITLE'), onClose: () => rest.length && this.unlockGuide(rest) });
    const icon = img(p.body, e.def.icon, 200, 200, 'icon');
    at(icon, 0, 90);
    fx.rays(p.body, 320).setSiblingIndex(1);
    fx.sparkle(p.body, 0, 90, App.config.ui.unlockGuide.sparks, 200);
    const l = text(p.body, tr('H_UNLOCK_LINE', tr(e.def.name)), 40);
    at(l.node, 0, -60);
    const go = button(p.body, {
      color: 'green',
      w: 360,
      h: 100,
      label: tr('H_GO_LOOK'),
      onTap: () => {
        p.close();
        e.def.open();
      },
    });
    at(go.node, 0, -180);
    fx.ring(e.node.parent as Node, e.node.position.x, e.node.position.y, 100, 320);
    fx.breathe(e.node, 0.08, 0.8);
  }
}

