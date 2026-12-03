// 游戏页:排版、输入、动画、弹窗。规则全在 src/core,这里只负责“把一局画出来、把点击传进去”。
//
// 画面从上到下:顶栏(暂停 / 关卡号和进度条 / 加速)→ 画板
//               → 门洞这一排(两边各一个看广告解锁的窝)→ 窝(槽位)→ 托盘(4 列,看得见 3 排)
//               → 最底下的深蓝道具台(提示 + 四种道具,圆形按钮)。
// 盒子的位置不做逐个动画:每个盒子记一个“现在画在哪”,每帧朝“应该在哪”靠过去,
// 所以拿盒子、托盘前移、窝里补位这些动作都自动有了过渡。

import { lookaheadPick } from '../core/bots.ts';
import { AD_SLOTS, GATE_WALK, SLOT_COUNT, TICK_HZ, TRAY_COLS, TRAY_VISIBLE_ROWS, WIN_FX } from '../core/config.ts';
import { Game } from '../core/game.ts';
import { compileLevel, type Compiled } from '../core/level.ts';
import { Rng } from '../core/rng.ts';
import type { BoosterKind, Crate, Critter, LevelDef } from '../core/types.ts';
import type { AdPlacement, AgeBand, Haptic, Platform, PointerKind } from '../platform/types.ts';
import legal from '../data/legal.json';
import {
  BoardPainter,
  type ButtonKind,
  BUTTON_LIP,
  buttonInk,
  type Ctx,
  displayPalette,
  drawArt,
  drawBackground,
  drawBand,
  drawButton,
  drawCard,
  drawCell,
  drawChain,
  drawCrate,
  drawCritter,
  drawFrame,
  drawHole,
  drawIcon,
  drawLockedNest,
  drawNest,
  drawPanel,
  drawPill,
  drawProgress,
  drawRibbon,
  drawRoundButton,
  drawShelf,
  drawSparkle,
  drawStar,
  drawToolIcon,
  fillRR,
  type IconName,
  paragraph,
  type Rect,
  setFont,
  shade,
  stickerText,
  text,
  THEME,
  INK_WOOD,
  drawDeco,
  drawPill2,
  drawTag,
} from './draw.ts';
import { BOOSTER_UNLOCK, type Progress } from './progress.ts';
import { hasKit } from './kit.ts';
import { levelName, S, tierName } from './strings.ts';
import { Ui } from './ui.ts';
import { VERSION } from './version.ts';

type Layout = {
  w: number;
  h: number;
  pad: number;
  top: number;
  frame: Rect;
  /** 一格的边长 */
  cs: number;
  /** 画里 (0,0) 那一格的左上角 */
  ox: number;
  oy: number;
  hole: { x: number; y: number };
  /** 门洞这一排:两边是看广告解锁的窝 */
  flankY: number;
  flankH: number;
  slotY: number;
  slotH: number;
  trayY: number;
  trayH: number;
  colW: number;
  colGap: number;
  /** 道具台的上沿;道具按钮圆心的高度和半径 */
  bandY: number;
  boosterY: number;
  boosterR: number;
  /** 下半截的压缩比例(1 = 不压) */
  vs: number;
};

type Vis = { x: number; y: number; w: number; h: number; a: number; dim: number; flash: number; idle: number };
/** cube = 一颗小糖块碎屑,spark = 四角闪光,confetti = 通关时的彩纸 */
type Particle = { x: number; y: number; vx: number; vy: number; age: number; life: number; color: string; size: number; grav: number; kind: 'cube' | 'spark' | 'confetti'; spin: number; drag?: number };
/** 过关庆祝的整屏效果:闪光、旋转光芒、扩散光环、烟花的光团 */
type Fx = { kind: 'flash' | 'rays' | 'ring' | 'glow'; x: number; y: number; at: number; dur: number; r0: number; r1: number; color: string; alpha: number; width?: number };
type Pop = { cell: number; color: string; age: number; ice: boolean };
type Leaving = { r: Rect; color: string; age: number };
type Popup = 'none' | 'age' | 'intro' | 'pause' | 'settings' | 'win' | 'stuck' | 'gift' | 'album';
type Btn = { id: string; label: string; kind: ButtonKind; onTap: () => void; ad?: boolean };

const BOOSTERS: { kind: BoosterKind; icon: IconName }[] = [
  { kind: 'slot', icon: 'slot' },
  { kind: 'grab', icon: 'grab' },
  { kind: 'barrage', icon: 'barrage' },
  { kind: 'vacuum', icon: 'vacuum' },
];

/** 顶栏档位小标签的颜色:越难越红 */
const TIER_COLOR: Record<string, string> = { 入门: '#43c167', 普通: '#2f95ee', 进阶: '#9b6be8', 困难: '#ff8a1f', 超难: '#ff4d5e' };

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);

export class GameScreen {
  private p: Platform;
  private progress: Progress;
  private levels: LevelDef[];
  private ui = new Ui();
  private idx = 0;
  private lv!: Compiled;
  game!: Game;
  private L!: Layout;
  private t = 0;
  private acc = 0;

  private vis = new Map<number, Vis>();
  private spawn = new Map<number, { x: number; y: number }>();
  private leaving: Leaving[] = [];
  private pops: Pop[] = [];
  private parts: Particle[] = [];
  /** 过关庆祝:开始的时刻(-1 = 没在庆祝)、整屏效果、还没炸的烟花、震屏强度 */
  private celebrateAt = -1;
  private fx: Fx[] = [];
  private booms: { at: number; x: number; y: number; color: string }[] = [];
  private trauma = 0;
  private shakeT = 0;
  private fxRng = new Rng(1);
  /** 画板缓存:画上的格子变了(搬走、敲冰、悔棋)就加一,下一帧重画 */
  private boardArt = new BoardPainter();
  private boardVer = 0;
  /** 开局时一共几格(进度条用) */
  private totalCells = 1;
  /** 这一关显示用的颜色(整套换成糖果色,见 draw.ts 的 displayPalette) */
  private colors: string[] = [];

  popup: Popup = 'none';
  private popupAge = 0;
  private mode: 'play' | 'grab' | 'vacuum' = 'play';
  private toast: { msg: string; until: number } | null = null;
  private hint: { col: number; until: number } | null = null;
  private tutor = -1;
  private tutorAt = 0;
  private endTimer = 0;
  private busy = false;
  private shake = new Map<number, number>();
  /** 这一关开了 2 倍速没有;fastPaid = 这一关已经看过加速的广告(之后可以随意开关) */
  private fast = false;
  private fastPaid = false;
  /** 收藏册翻到第几页、关掉以后回到哪个弹窗 */
  private albumPage = 0;
  private albumBack: Popup = 'none';
  /** 每日礼包这次打开游戏已经弹过了 */
  private giftShown = false;

  constructor(platform: Platform, progress: Progress, levels: LevelDef[]) {
    this.p = platform;
    this.progress = progress;
    this.levels = levels;
    platform.audio.setMuted(progress.data.muted);
  }

  // ───────── 开一关 ─────────

  get levelId(): number {
    return this.levels[this.idx].id;
  }

  load(id: number): void {
    const i = this.levels.findIndex((l) => l.id === id);
    this.idx = i >= 0 ? i : 0;
    const def = this.levels[this.idx];
    this.lv = compileLevel(def);
    this.game = new Game(this.lv);
    this.totalCells = Math.max(1, this.game.board.remaining);
    // 手画的关卡颜色是挑好的,原样显示;Twemoji 转来的关卡要重新配色(见 displayPalette)
    this.colors = def.handmade ? this.lv.colors.slice() : displayPalette(this.lv.colors);
    this.vis.clear();
    this.spawn.clear();
    this.leaving = [];
    this.pops = [];
    this.parts = [];
    this.fx = [];
    this.booms = [];
    this.trauma = 0;
    this.celebrateAt = -1;
    this.shake.clear();
    this.mode = 'play';
    this.hint = null;
    this.toast = null;
    this.endTimer = 0;
    this.acc = 0;
    this.fast = false;
    this.fastPaid = false;
    this.boardVer++;
    this.layout();
    this.progress.enterLevel(def.id);
    this.p.track('level_start', { level: def.id, attempt: this.progress.data.attempts[def.id] });
    this.tutor = def.id === 1 && !this.progress.data.stars[1] ? 0 : -1;
    const introKey = def.intro ? `intro:${def.intro}` : '';
    if (!this.progress.data.age && this.progress.data.unlocked > 1) {
      // 年龄题:第一次可能出广告之前问一次(新玩家过了第 1 关、离开通关窗时;老存档一进游戏就问),不在点广告的那一刻问
      this.open('age');
    } else if (def.intro && !this.progress.data.seen.includes(introKey)) {
      this.progress.data.seen.push(introKey);
      this.progress.save();
      this.open('intro');
    } else {
      this.popup = 'none';
      this.maybeGift();
    }
  }

  // ───────── 每日礼包 ─────────

  private static today(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /** 礼包里的两个道具:已经解锁的道具里按日期轮换 */
  private giftKinds(): BoosterKind[] {
    const open = BOOSTERS.map((b) => b.kind).filter((k) => this.progress.data.unlocked >= BOOSTER_UNLOCK[k]);
    if (open.length < 2) return [];
    const day = Math.floor(Date.now() / 86400000);
    return [open[day % open.length], open[(day + 1) % open.length]];
  }

  /** 每天第一次打开(并且已经解锁了至少两种道具)弹一次;关掉了这次就不再弹,领了今天就不再弹 */
  private maybeGift(): void {
    // 12 岁及以下不自动弹礼包(家庭政策:不对儿童做限时促销式的弹窗);年龄没答过也不弹
    if (!this.adsOk || this.progress.data.age === 'child') return;
    if (this.giftShown || this.progress.data.giftDay === GameScreen.today() || this.giftKinds().length < 2) return;
    this.giftShown = true;
    this.open('gift');
  }

  private claimGift(): void {
    const kinds = this.giftKinds();
    this.withAd('daily_gift', () => {
      for (const k of kinds) this.progress.data.boosters[k]++;
      this.progress.data.giftDay = GameScreen.today();
      this.progress.save();
      this.popup = 'none';
      this.say(S.giftGot);
      this.p.track('daily_gift', { level: this.levelId });
    });
  }

  /** 看广告解锁门洞边上的一个窝 */
  private unlockAdSlot(): void {
    if (this.game.adSlots >= AD_SLOTS) return;
    this.withAd('ad_slot', () => {
      if (!this.game.unlockAdSlot()) return;
      this.popup = 'none';
      this.endTimer = 0;
      this.say(S.toastSlotOpen);
      this.p.audio.play('reveal');
    });
  }

  private openAlbum(): void {
    this.albumBack = this.popup;
    const firstNew = this.levels.findIndex((l) => !this.progress.collected(l.id));
    this.albumPage = Math.max(0, Math.floor((firstNew < 0 ? this.levels.length - 1 : Math.max(0, firstNew - 1)) / 9));
    this.open('album');
  }

  /** 震动(设置里关了就不震) */
  private buzz(kind: Haptic): void {
    if (!this.progress.data.noVibrate) this.p.vibrate(kind);
  }

  private open(popup: Popup): void {
    this.popup = popup;
    this.popupAge = 0;
  }

  // ───────── 排版 ─────────

  layout(): void {
    const { w, h } = this.p.size();
    const sa = this.p.safeArea();
    const pad = 12;
    const top = sa.top + 8;
    const boardTop = top + 52;
    // 矮屏幕(比如 667 高)下半截整体压扁一点,把地方让给画
    const vs = clamp((h - sa.top - sa.bottom) / 860, 0.76, 1);
    // 道具台:圆形按钮 + 下面一行小字
    const boosterR = Math.round(29 * vs);
    const bandY = h - sa.bottom - (boosterR * 2 + 44);
    const boosterY = bandY + 12 + boosterR;
    const trayH = Math.round(166 * vs);
    const trayY = bandY - 12 * vs - trayH;
    const slotH = Math.round(52 * vs);
    const slotY = trayY - 14 * vs - slotH;
    const flankH = Math.round(46 * vs);
    const flankY = slotY - 8 * vs - flankH;
    const border = 10;
    const bw = this.lv.w + 2; // 画外面一圈是跑道
    const bh = this.lv.h + 2;
    const availW = w - pad * 2 - border * 2 - 4;
    const availH = flankY - 14 - boardTop - border * 2 - 4;
    const cs = Math.max(4, Math.floor(Math.min(availW / bw, availH / bh)));
    const fw = cs * bw + border * 2 + 4;
    const fh = cs * bh + border * 2 + 4;
    const frame = { x: Math.round((w - fw) / 2), y: Math.round(boardTop + (flankY - 14 - boardTop - fh) / 2), w: fw, h: fh };
    const ox = frame.x + border + 2 + cs;
    const oy = frame.y + border + 2 + cs;
    const colGap = 8;
    this.L = {
      w,
      h,
      pad,
      top,
      frame,
      cs,
      ox,
      oy,
      hole: { x: ox + (Math.floor((this.lv.w + 4) / 2) - 2 + 0.5) * cs, y: flankY + flankH / 2 },
      flankY,
      flankH,
      slotY,
      slotH,
      trayY,
      trayH,
      colW: (w - pad * 2 - colGap * (TRAY_COLS - 1)) / TRAY_COLS,
      colGap,
      bandY,
      boosterY,
      boosterR,
      vs,
    };
    this.boardVer++;
  }

  /** 第 i 个窝在哪:先排下面一排(5 个,用了“加个窝”是 6 个),再排门洞两边(看广告解锁的) */
  private slotRect(i: number): Rect {
    const L = this.L;
    const row = SLOT_COUNT + (this.game.boosterSlot ? 1 : 0);
    if (i >= row) return this.flankRect(i - row);
    const gap = 6;
    const sw = (L.w - L.pad * 2 - gap * (row - 1)) / row;
    return { x: L.pad + i * (sw + gap), y: L.slotY, w: sw, h: L.slotH };
  }

  /** 门洞两边的窝:j = 0 左边,1 右边。和下面一排 5 个窝一样宽 */
  private flankRect(j: number): Rect {
    const L = this.L;
    const gap = 6;
    const sw = (L.w - L.pad * 2 - gap * (SLOT_COUNT - 1)) / SLOT_COUNT;
    return { x: j === 0 ? L.pad : L.w - L.pad - sw, y: L.flankY, w: sw, h: L.flankH };
  }

  /** 托盘第 col 列的跑道 */
  private laneRect(col: number): Rect {
    const L = this.L;
    return { x: L.pad + col * (L.colW + L.colGap), y: L.trayY + 2, w: L.colW, h: L.trayH - 4 };
  }

  /** 托盘里的盒子:最前排最大,往后一排比一排小、一排比一排淡,像排着队往后退 */
  private trayRect(col: number, row: number): Rect {
    const L = this.L;
    const lane = this.laneRect(col);
    const cx = lane.x + lane.w / 2;
    const w0 = Math.min(lane.w - 10, 80);
    const v = L.vs;
    const box = (y: number, k: number, h: number): Rect => ({ x: cx - (w0 * k) / 2, y: L.trayY + y * v, w: w0 * k, h: h * v });
    if (row === 0) return box(9, 1, 54);
    if (row === 1) return box(69, 0.82, 40);
    const r2 = box(114, 0.68, 31);
    return row === 2 ? r2 : { ...r2, y: r2.y + 12 };
  }

  /** 棋盘下标 → 那一格中心的屏幕坐标 */
  private cellCenter(i: number): { x: number; y: number } {
    const b = this.game.board;
    return { x: this.L.ox + (b.x(i) + 0.5) * this.L.cs, y: this.L.oy + (b.y(i) + 0.5) * this.L.cs };
  }

  // ───────── 输入 ─────────

  pointer(kind: PointerKind, x: number, y: number): void {
    this.ui.pointer(kind, x, y);
  }

  private say(msg: string): void {
    this.toast = { msg, until: this.t + 1.8 };
  }

  private tapTray(col: number, row: number): void {
    const g = this.game;
    if (this.mode === 'grab') {
      if (row >= 1 && row <= 2 && g.grab(col, row)) {
        this.progress.data.boosters.grab--;
        this.progress.save();
        this.trackBooster('grab');
        this.mode = 'play';
      } else {
        this.p.audio.play('deny');
        this.say(g.slots.length >= g.slotCap ? S.toastFull : S.toastPickBack);
      }
      return;
    }
    if (this.mode !== 'play' || row !== 0) return;
    const res = g.canPick(col);
    if (res === 'ok') {
      g.pick(col);
      this.hint = null;
      this.buzz('light');
      this.p.track('pick', { level: this.levelId, col, n: g.picks, tick: g.tick });
      return;
    }
    if (res === 'none') return;
    const cr = g.tray[col][0];
    this.shake.set(cr.id, this.t);
    this.p.audio.play('deny');
    this.say(res === 'chain' ? S.toastChain : cr.chain ? S.toastChainFull : S.toastFull);
  }

  private tapSlot(i: number): void {
    if (this.mode !== 'vacuum') return;
    if (this.game.vacuum(i)) {
      this.progress.data.boosters.vacuum--;
      this.progress.save();
      this.trackBooster('vacuum');
      this.mode = 'play';
    } else this.p.audio.play('deny');
  }

  private trackBooster(kind: BoosterKind): void {
    this.p.track('booster', { level: this.levelId, kind, n: this.game.picks });
  }

  /** 年龄题答过了才有广告入口(没答之前看广告的按钮都不显示) */
  private get adsOk(): boolean {
    return this.progress.data.age !== '';
  }

  /** 看一段激励视频,看完才执行 fn */
  private withAd(placement: AdPlacement, fn: () => void): void {
    if (this.busy || !this.adsOk) return;
    this.busy = true;
    void this.p.showRewarded(placement).then((r) => {
      this.busy = false;
      this.p.track('ad', { level: this.levelId, placement, ok: r === 'earned', result: r });
      if (r === 'earned') fn();
      else this.say(r === 'none' ? S.toastAdNone : S.toastNoAd);
    });
  }

  private useBooster(kind: BoosterKind): void {
    const inv = this.progress.data.boosters;
    if (inv[kind] <= 0) {
      this.withAd(`booster_${kind}`, () => {
        inv[kind]++;
        this.progress.save();
        this.useBooster(kind);
      });
      return;
    }
    const g = this.game;
    if (kind === 'slot') {
      if (!g.addSlot()) return void this.p.audio.play('deny');
      inv.slot--;
      this.trackBooster(kind);
    } else if (kind === 'barrage') {
      if (!g.barrage()) return void this.p.audio.play('deny');
      inv.barrage--;
      this.trackBooster(kind);
    } else if (kind === 'grab') {
      this.mode = this.mode === 'grab' ? 'play' : 'grab';
      if (this.mode === 'grab') this.say(S.toastPickBack);
    } else {
      this.mode = this.mode === 'vacuum' ? 'play' : 'vacuum';
      if (this.mode === 'vacuum') this.say(S.toastPickSlot);
    }
    this.progress.save();
    this.popup = 'none';
  }

  private askHint(): void {
    const d = this.progress.data;
    if (d.hints <= 0) {
      this.withAd('hint', () => {
        d.hints++;
        this.askHint();
      });
      return;
    }
    const col = lookaheadPick(this.game, new Rng(this.game.tick));
    if (col < 0) return this.say(S.toastHintNone);
    d.hints--;
    this.progress.save();
    this.hint = { col, until: this.t + 5 };
    this.p.track('hint', { level: this.levelId, n: this.game.picks });
  }

  private undo(): void {
    this.withAd('undo', () => {
      this.game.undo(Math.min(3, this.game.canUndo()));
      this.popup = 'none';
      this.endTimer = 0;
    });
  }

  // ───────── 每帧:推进 ─────────

  update(dt: number): void {
    this.t += dt;
    const g = this.game;
    const frozen = this.popup === 'age' || this.popup === 'intro' || this.popup === 'pause' || this.popup === 'settings' || this.popup === 'gift' || this.popup === 'album';
    if (!frozen) {
      this.acc += dt * TICK_HZ * (this.fast ? 2 : 1);
      let n = 0;
      while (this.acc >= 1 && n++ < 16) {
        g.step();
        this.acc -= 1;
      }
      if (this.acc > 4) this.acc = 0;
    }
    this.handleEvents();

    // 结束:过关先庆祝再弹窗;堵住稍等一下再弹窗
    if (this.popup === 'none' && this.mode === 'play' && !this.busy) {
      if (g.status === 'won') {
        this.endTimer += dt;
        // 画一搬空马上庆祝(蚂蚁边庆祝边回家),庆祝完再弹窗
        if (this.celebrateAt < 0 && this.endTimer > 0.15) this.celebrate();
        if (this.celebrateAt >= 0 && this.t - this.celebrateAt >= WIN_FX.popupDelay) this.finishWin();
      } else if (g.status === 'stuck') {
        this.endTimer += dt;
        if (this.endTimer > 0.7) {
          this.open('stuck');
          this.p.audio.play('fail');
          this.p.track('level_stuck', { level: this.levelId, picks: g.picks, remaining: g.board.remaining, tick: g.tick });
        }
      } else this.endTimer = 0;
    }

    // 新手引导的节拍
    if (this.tutor === 0 && g.picks > 0) {
      this.tutor = 1;
      this.tutorAt = this.t;
    } else if (this.tutor >= 1 && this.t - this.tutorAt > 4.5) {
      this.tutor = this.tutor === 1 ? 2 : -1;
      this.tutorAt = this.t;
    }

    this.popupAge += dt;
    for (const b of this.booms) if (this.t >= b.at) this.boom(b.x, b.y, b.color);
    this.booms = this.booms.filter((b) => this.t < b.at);
    this.fx = this.fx.filter((f) => this.t - f.at < f.dur);
    this.trauma = Math.max(0, this.trauma - WIN_FX.trauma.decay * dt);
    this.shakeT += dt * 34;
    for (const q of this.parts) {
      q.age += dt;
      q.vy += q.grav * dt;
      if (q.drag) {
        const k = Math.exp(-q.drag * dt);
        q.vx *= k;
        q.vy *= k;
      }
      q.x += q.vx * dt;
      q.y += q.vy * dt;
    }
    this.parts = this.parts.filter((q) => q.age < q.life);
    for (const q of this.pops) q.age += dt;
    this.pops = this.pops.filter((q) => q.age < 0.18);
    for (const q of this.leaving) q.age += dt;
    this.leaving = this.leaving.filter((q) => q.age < 0.35);
    this.updateVis(dt);
  }

  /**
   * 过关庆祝(照果园集市的做法):闪光 + 光芒 + 光环 + 震屏 + 重震动,两侧彩纸炮,随后 4 朵烟花一朵一朵炸开。
   * 进度在这一刻就存好(庆祝中途退出也算过关),通关窗等 WIN_FX.popupDelay 秒后再弹。
   */
  private celebrate(): void {
    const g = this.game;
    const L = this.L;
    const k = L.w / 720;
    const stars = g.boostersUsed === 0 ? 3 : g.boostersUsed === 1 ? 2 : 1;
    this.progress.win(this.levelId, stars);
    this.p.track('level_win', { level: this.levelId, picks: g.picks, boosters: g.boostersUsed, stars, tick: g.tick, attempt: this.progress.data.attempts[this.levelId] });
    this.celebrateAt = this.t;
    this.p.audio.play('win');
    this.buzz('heavy');
    const f = L.frame;
    const cx = f.x + f.w / 2;
    const cy = f.y + f.h / 2;
    const W = WIN_FX;
    this.fx.push({ kind: 'flash', x: 0, y: 0, at: this.t, dur: W.flash.dur, r0: 0, r1: 0, color: '#ffffff', alpha: W.flash.alpha });
    this.fx.push({ kind: 'rays', x: cx, y: cy, at: this.t, dur: W.rays.dur, r0: 0, r1: Math.hypot(L.w, L.h) * 1.2, color: '#ffe066', alpha: W.rays.alpha });
    this.fx.push({ kind: 'ring', x: cx, y: cy, at: this.t, dur: W.ring.dur, r0: W.ring.from * k, r1: L.h * 1.2, color: '#ffffff', alpha: 0.9, width: 14 * k });
    this.trauma = Math.min(1, this.trauma + W.trauma.start);
    // 两侧彩纸炮:从左下、右下往斜上方喷,扇形散开,升到顶后飘落
    const colors = W.confetti;
    const c = W.cannon;
    for (const side of [-1, 1]) {
      for (let i = 0; i < c.pieces; i++) {
        const deg = (side < 0 ? c.angle : 180 - c.angle) + (this.fxRng.next() - 0.5) * c.fan;
        const a = (deg * Math.PI) / 180;
        const v = c.power * k * c.drag * (0.45 + this.fxRng.next() * 0.55) * 1.25;
        this.parts.push({
          x: side < 0 ? -10 : L.w + 10,
          y: L.bandY - 20,
          vx: Math.cos(a) * v,
          vy: -Math.sin(a) * v,
          age: 0,
          life: c.life[0] + this.fxRng.next() * (c.life[1] - c.life[0]),
          color: colors[this.fxRng.int(colors.length)],
          size: 11 + this.fxRng.next() * 6,
          grav: c.grav * k * 1.5,
          kind: 'confetti',
          spin: (this.fxRng.next() - 0.5) * 16,
          drag: c.drag,
        });
      }
    }
    W.booms.forEach(([ox, oy], i) => {
      this.booms.push({ at: this.t + W.boomFirst + i * W.boomGap, x: L.w / 2 + ox * k, y: L.h / 2 - oy * k, color: W.boomColors[i % W.boomColors.length] });
    });
  }

  /** 一朵烟花:光团 + 彩色光环 + 白色光环 + 往外迸的星星,轻震一下 */
  private boom(x: number, y: number, color: string): void {
    const k = this.L.w / 720;
    const b = WIN_FX.boom;
    this.fx.push({ kind: 'glow', x, y, at: this.t, dur: b.glowDur, r0: b.glow * k * 0.3, r1: b.glow * k, color, alpha: 0.85 });
    this.fx.push({ kind: 'ring', x, y, at: this.t, dur: b.ringDur, r0: b.ring[0] * k, r1: b.ring[1] * k, color, alpha: 1, width: 10 * k });
    this.fx.push({ kind: 'ring', x, y, at: this.t, dur: b.ringDur * 0.8, r0: b.ringWhite[0] * k, r1: b.ringWhite[1] * k, color: '#ffffff', alpha: 1, width: 7 * k });
    const spray = (n: number, r: number, size: number, col: string) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + this.fxRng.next() * 0.4;
        const v = r * k * (0.6 + this.fxRng.next() * 0.5) * b.drag;
        this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: 0.7, color: col, size: size * k * (0.7 + this.fxRng.next() * 0.6), grav: 0, kind: 'spark', spin: 0, drag: b.drag });
      }
    };
    spray(b.sparks, b.sparkR, b.sparkSize, color);
    spray(b.whites, b.whiteR, b.whiteSize, '#ffffff');
    this.trauma = Math.min(1, this.trauma + WIN_FX.trauma.boom);
    this.p.audio.play('boom');
    this.buzz('light');
  }

  private finishWin(): void {
    this.open('win');
    const colors = WIN_FX.confetti;
    for (let i = 0; i < 70; i++) {
      this.parts.push({
        x: this.fxRng.next() * this.L.w,
        y: -10 - this.fxRng.next() * 80,
        vx: (this.fxRng.next() - 0.5) * 60,
        vy: 80 + this.fxRng.next() * 120,
        age: 0,
        life: 2.6,
        color: colors[this.fxRng.int(colors.length)],
        size: 6 + this.fxRng.next() * 5,
        grav: 90,
        kind: 'confetti',
        spin: (this.fxRng.next() - 0.5) * 14,
      });
    }
  }

  private burst(x: number, y: number, color: string, n: number, speed: number, kind: Particle['kind'] = 'cube'): void {
    for (let i = 0; i < n; i++) {
      const a = this.fxRng.next() * Math.PI * 2;
      const v = speed * (0.4 + this.fxRng.next() * 0.6);
      const size = kind === 'spark' ? 5 + this.fxRng.next() * 5 : Math.max(2.5, this.L.cs * 0.34);
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3, age: 0, life: 0.35 + this.fxRng.next() * 0.25, color, size, grav: kind === 'spark' ? 60 : 260, kind, spin: 0 });
    }
  }

  private handleEvents(): void {
    const g = this.game;
    for (const e of g.events) {
      switch (e.t) {
        case 'pick':
          this.p.audio.play('pick');
          break;
        case 'reveal': {
          this.p.audio.play('reveal');
          const v = this.vis.get(e.crate.id);
          if (v) v.flash = 1;
          break;
        }
        case 'dispatch': {
          const v = this.vis.get(e.critter.crateId);
          if (v) this.spawn.set(e.critter.id, { x: v.x + v.w / 2, y: v.y + 4 });
          break;
        }
        case 'bite': {
          this.boardVer++;
          const c = this.cellCenter(e.cell);
          const color = this.colors[e.c];
          if (e.removed) {
            this.pops.push({ cell: e.cell, color, age: 0, ice: false });
            this.burst(c.x, c.y, color, 3, 70);
            this.p.audio.play('peck');
          } else {
            this.burst(c.x, c.y, '#e8f6ff', 5, 90);
            this.p.audio.play('ice');
          }
          break;
        }
        case 'zap': {
          this.boardVer++;
          const c = this.cellCenter(e.cell);
          this.pops.push({ cell: e.cell, color: this.colors[e.c], age: 0, ice: false });
          this.burst(c.x, c.y, this.colors[e.c], 6, 130);
          this.p.audio.play('zap');
          break;
        }
        case 'home':
          this.spawn.delete(e.critter.id);
          break;
        case 'crateLeave': {
          const v = this.vis.get(e.crate.id);
          if (v) {
            this.leaving.push({ r: { x: v.x, y: v.y, w: v.w, h: v.h }, color: this.colors[e.crate.c], age: 0 });
            this.burst(v.x + v.w / 2, v.y + v.h / 2, this.colors[e.crate.c], 6, 120);
            this.burst(v.x + v.w / 2, v.y + v.h / 2, '#fff6b0', 6, 150, 'spark');
          }
          this.vis.delete(e.crate.id);
          this.p.audio.play('leave');
          break;
        }
        case 'slotAdded':
          this.p.audio.play('reveal');
          break;
        case 'undo':
          this.boardVer++;
          this.vis.clear();
          this.spawn.clear();
          this.leaving = [];
          break;
        case 'won':
        case 'stuck':
          this.endTimer = 0;
          break;
      }
    }
    g.events.length = 0;
  }

  /** 每个盒子朝它该在的位置靠过去 */
  private updateVis(dt: number): void {
    const g = this.game;
    const k = 1 - Math.exp(-dt * 16);
    const seen = new Set<number>();
    const place = (cr: Crate, r: Rect, a: number, dim: number): void => {
      seen.add(cr.id);
      let v = this.vis.get(cr.id);
      if (!v) {
        v = { x: r.x, y: r.y, w: r.w, h: r.h, a, dim, flash: 0, idle: 0 };
        this.vis.set(cr.id, v);
      }
      v.x = lerp(v.x, r.x, k);
      v.y = lerp(v.y, r.y, k);
      v.w = lerp(v.w, r.w, k);
      v.h = lerp(v.h, r.h, k);
      v.a = lerp(v.a, a, k);
      v.dim = lerp(v.dim, dim, k);
      v.flash = Math.max(0, v.flash - dt * 2);
    };
    g.tray.forEach((col, ci) =>
      col.forEach((cr, row) => {
        const shown = row < TRAY_VISIBLE_ROWS;
        place(cr, this.trayRect(ci, row), shown ? 1 : 0, row === 0 ? 0 : row === 1 ? 0.26 : 0.42);
      }),
    );
    g.slots.forEach((cr, i) => {
      const r = this.slotRect(i);
      place(cr, { x: r.x + 3, y: r.y + 3, w: r.w - 6, h: r.h - 6 }, 1, 0);
      // 记一下这个盒子已经干等了多久(刚进窝或者只是一时没格子可搬,不算等)
      const v = this.vis.get(cr.id)!;
      v.idle = cr.n > 0 && !g.canBite(cr.c) ? v.idle + dt : 0;
    });
    for (const id of this.vis.keys()) if (!seen.has(id)) this.vis.delete(id);
  }

  // ───────── 每帧:画 ─────────

  draw(ctx: Ctx): void {
    const L = this.L;
    const g = this.game;
    this.ui.begin();

    // 震屏:整个场景跟着晃,弹窗不晃
    const shaking = this.trauma > 0;
    if (shaking) {
      const amp = this.trauma * this.trauma * WIN_FX.trauma.max * (L.w / 720);
      const t = this.shakeT;
      ctx.save();
      ctx.translate(L.w / 2 + amp * Math.sin(t * 1.7), L.h / 2 + amp * 0.8 * Math.sin(t * 2.3 + 1.3));
      ctx.rotate(((amp * 0.03 * Math.sin(t * 1.1)) * Math.PI) / 180);
      ctx.translate(-L.w / 2, -L.h / 2);
    }
    drawBackground(ctx, L.w, L.h);
    this.drawHeader(ctx);
    this.drawBoard(ctx);
    drawHole(ctx, L.hole.x, L.hole.y, 64);

    // 托盘台子(4 条跑道)和最底下的道具台
    drawShelf(ctx, { x: 6, y: L.trayY - 6, w: L.w - 12, h: L.trayH + 6 }, Array.from({ length: TRAY_COLS }, (_, c) => this.laneRect(c)));
    drawBand(ctx, { x: 0, y: L.bandY, w: L.w, h: L.h - L.bandY + 30 });
    if (hasKit()) {
      // 面板角上的小白花(一屏不超过 4 处,见 docs/art/style.md)
      const f = L.frame;
      drawDeco(ctx, 'deco_flower_l', f.x - 14, f.y - 14, 40);
      drawDeco(ctx, 'deco_flower_r', f.x + f.w - 26, f.y - 14, 40);
      drawDeco(ctx, 'deco_flower_l', 0, L.trayY - 18, 36);
      drawDeco(ctx, 'deco_flower_r', L.w - 36, L.trayY - 18, 36);
    }
    for (let i = 0; i < g.slotCap; i++) {
      const r = this.slotRect(i);
      drawNest(ctx, r, i >= SLOT_COUNT);
      if (this.mode === 'vacuum') this.ui.hit(`slot${i}`, r, () => this.tapSlot(i));
    }
    for (let j = g.adSlots; j < AD_SLOTS && this.adsOk; j++) {
      const r = this.flankRect(j);
      drawLockedNest(ctx, r, S.unlockSlot, this.ui.isDown(`adslot${j}`));
      if (g.status !== 'won') this.ui.hit(`adslot${j}`, r, () => {
        this.p.audio.play('tap');
        this.unlockAdSlot();
      });
    }
    this.drawTray(ctx);
    this.drawSlots(ctx);
    for (const q of this.leaving) {
      const f = q.age / 0.35;
      const s = 1 + easeOut(f) * 0.35;
      const r = { x: q.r.x - (q.r.w * (s - 1)) / 2, y: q.r.y - (q.r.h * (s - 1)) / 2 - f * 18, w: q.r.w * s, h: q.r.h * s };
      drawCrate(ctx, r, { color: q.color, label: '', alpha: 1 - f }, this.t);
    }
    this.drawCritters(ctx);
    this.drawParticles(ctx);
    this.drawBoosters(ctx);
    this.drawTutor(ctx);
    if (this.toast && this.t < this.toast.until) this.drawBubble(ctx, this.toast.msg, L.w / 2, L.slotY - 20);
    this.drawFx(ctx);
    if (shaking) ctx.restore();

    if (this.popup === 'intro') this.drawIntro(ctx);
    else if (this.popup === 'age') this.drawAge(ctx);
    else if (this.popup === 'pause') this.drawPause(ctx);
    else if (this.popup === 'settings') this.drawSettings(ctx);
    else if (this.popup === 'win') this.drawWin(ctx);
    else if (this.popup === 'stuck') this.drawStuck(ctx);
    else if (this.popup === 'gift') this.drawGift(ctx);
    else if (this.popup === 'album') this.drawAlbum(ctx);
    this.ui.end();
  }

  /** 过关庆祝的整屏效果(闪光、光芒、光环、光团) */
  private drawFx(ctx: Ctx): void {
    const L = this.L;
    for (const f of this.fx) {
      const p = clamp((this.t - f.at) / f.dur, 0, 1);
      ctx.save();
      if (f.kind === 'flash') {
        ctx.globalAlpha = f.alpha * (1 - p);
        ctx.fillStyle = f.color;
        ctx.fillRect(-40, -40, L.w + 80, L.h + 80);
      } else if (f.kind === 'rays') {
        // 光芒:从小放大到盖住全屏,边转边淡出(过了 35% 开始淡)
        const sc = 0.15 + 0.85 * easeOut(Math.min(1, p * 1.6));
        const fade = p < 0.35 ? 1 : 1 - (p - 0.35) / 0.65;
        ctx.globalAlpha = f.alpha * fade;
        ctx.translate(f.x, f.y);
        ctx.rotate(((WIN_FX.rays.turn * p) * Math.PI) / 180);
        const R = f.r1 * sc;
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
        g.addColorStop(0, f.color);
        g.addColorStop(1, 'rgba(255,224,102,0)');
        ctx.fillStyle = g;
        const n = 14;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const w = Math.PI / n / 1.6;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, R, a - w, a + w);
          ctx.closePath();
          ctx.fill();
        }
      } else if (f.kind === 'ring') {
        const r = f.r0 + (f.r1 - f.r0) * easeOut(p);
        ctx.globalAlpha = f.alpha * (p < 0.25 ? 1 : 1 - (p - 0.25) / 0.75);
        ctx.strokeStyle = f.color;
        ctx.lineWidth = (f.width ?? 6) * (1 - p * 0.6);
        ctx.beginPath();
        ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // 光团:放大,按 quadIn 淡出
        const r = f.r0 + (f.r1 - f.r0) * easeOut(p);
        ctx.globalAlpha = f.alpha * (1 - p * p);
        const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.35, f.color);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawParticles(ctx: Ctx): void {
    for (const q of this.parts) {
      const life = clamp(1 - q.age / q.life, 0, 1);
      ctx.globalAlpha = q.kind === 'confetti' ? Math.min(1, life * 3) : life;
      if (q.kind === 'spark') drawSparkle(ctx, q.x, q.y, q.size * (0.5 + life * 0.5), q.color);
      else if (q.kind === 'confetti') {
        // 彩纸:一边飘一边翻,宽度跟着翻转变窄
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(q.age * q.spin);
        const k = Math.abs(Math.cos(q.age * q.spin * 1.3));
        ctx.fillStyle = q.color;
        ctx.fillRect((-q.size / 2) * k, -q.size * 0.3, q.size * k, q.size * 0.6);
        ctx.restore();
      } else drawCell(ctx, q.x - q.size / 2, q.y - q.size / 2, q.size, q.color, false);
    }
    ctx.globalAlpha = 1;
  }

  private button(ctx: Ctx, id: string, r: Rect, kind: ButtonKind, onTap: () => void, disabled = false): boolean {
    const down = this.ui.isDown(id);
    drawButton(ctx, r, kind, down, disabled);
    if (!disabled) this.ui.hit(id, r, onTap);
    return down;
  }

  /** 顶栏:左边暂停,中间关卡号 + 进度条,右边加速 */
  private drawHeader(ctx: Ctx): void {
    const L = this.L;
    const def = this.lv.def;
    const g = this.game;
    const pause = { x: L.pad, y: L.top, w: 44, h: 46 };
    if (hasKit()) {
      // 新风格:和右边加速一样的木头圆按钮
      const R = 22;
      const px = L.pad + R;
      const py = L.top + R;
      const d = drawRoundButton(ctx, px, py, R, THEME.cream, THEME.creamDark, this.ui.isDown('back'));
      drawToolIcon(ctx, 'pause', px, py + d - 1, 24);
      this.ui.hit('back', { x: px - R, y: py - R, w: R * 2, h: R * 2 + 4 }, () => {
        this.p.audio.play('tap');
        this.open('pause');
      });
    } else {
      const pd = this.button(ctx, 'back', pause, 'back', () => {
        this.p.audio.play('tap');
        this.open('pause');
      });
      drawIcon(ctx, 'pause', pause.x + 22, pause.y + 21 + (pd ? 4 : 0), 22, shade(THEME.pinkDark, -0.35));
      drawIcon(ctx, 'pause', pause.x + 22, pause.y + 19 + (pd ? 4 : 0), 22, THEME.white);
    }

    // 关卡号:半透明深蓝胶囊,右边一枚档位小标签;下面一条进度条(画搬空了多少)
    const capsule = this.p.safeArea().capsuleLeft;
    const cx = L.w / 2;
    setFont(ctx, 20, 900);
    const title = S.levelNo(def.id);
    const tw = ctx.measureText(title).width;
    setFont(ctx, 13, 800);
    const tierText = tierName(def.tier);
    const chipW = ctx.measureText(tierText).width + 14;
    // 新风格的木牌两头各有一颗木钉,字要往里让
    const studPad = hasKit() ? 14 : 0;
    const pillW = Math.min((capsule - cx - 4) * 2, tw + chipW + 34 + studPad * 2);
    const pill = { x: cx - pillW / 2, y: L.top + 2, w: pillW, h: 30 };
    drawPill(ctx, pill);
    if (hasKit()) text(ctx, title, pill.x + 14 + studPad + tw / 2, pill.y + 15.5, { size: 19, color: INK_WOOD, weight: 900 });
    else stickerText(ctx, title, pill.x + 14 + tw / 2, pill.y + 15, 18, { outline: 'rgba(10,40,80,0.9)' });
    const chip = { x: pill.x + pill.w - 8 - studPad - chipW, y: pill.y + 6, w: chipW, h: 18 };
    fillRR(ctx, chip, 9, TIER_COLOR[def.tier] ?? THEME.go);
    text(ctx, tierText, chip.x + chip.w / 2, chip.y + 9.5, { size: 12, color: THEME.white, weight: 800 });
    drawProgress(ctx, { x: cx - 64, y: L.top + 37, w: 128, h: 9 }, 1 - g.board.remaining / this.totalCells);

    // 加速:第一次开要看一段视频,这一关之后随意开关(年龄题答过才有)
    if (!this.adsOk) return;
    const R = 22;
    const sx = Math.min(capsule, L.w) - L.pad - R;
    const sy = L.top + R;
    const down = this.ui.isDown('speed');
    const d = drawRoundButton(ctx, sx, sy, R, this.fast ? THEME.orange : THEME.cream, this.fast ? THEME.orangeDark : THEME.creamDark, down);
    drawToolIcon(ctx, 'speed', sx + 1, sy + d, 24);
    this.ui.hit('speed', { x: sx - R, y: sy - R, w: R * 2, h: R * 2 + 4 }, () => {
      this.p.audio.play('tap');
      if (this.fastPaid) this.fast = !this.fast;
      else
        this.withAd('speed', () => {
          this.fastPaid = true;
          this.fast = true;
        });
    });
    if (!this.fastPaid) this.badge(ctx, sx + R * 0.75, sy - R * 0.7, 0);
    else if (this.fast) {
      fillRR(ctx, { x: sx - 15, y: sy + R - 6, w: 30, h: 15 }, 7.5, THEME.orangeDark);
      text(ctx, S.speedBadge, sx, sy + R + 1.5, { size: 11, color: THEME.white, weight: 900 });
    }
  }

  /** 右上角的小圆点:有库存显示数量(绿),没有就显示“看视频”的小三角(蓝) */
  private badge(ctx: Ctx, x: number, y: number, count: number): void {
    if (hasKit()) {
      // 木头小牌:有数就写数,没有就是一个小摄像机(看视频拿)
      const r = { x: x - 13, y: y - 10, w: 26, h: 21 };
      drawTag(ctx, r);
      if (count > 0) text(ctx, String(count), x, y + 0.5, { size: 13, color: INK_WOOD, weight: 900, font: THEME.numFont });
      else drawToolIcon(ctx, 'ad', x, y, 13);
      return;
    }
    ctx.beginPath();
    ctx.arc(x, y + 1.5, 10, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10,40,80,0.3)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.fillStyle = count > 0 ? THEME.ok : THEME.adBlue;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = THEME.white;
    ctx.stroke();
    if (count > 0) text(ctx, String(count), x, y + 0.5, { size: 12, color: THEME.white, weight: 900, font: THEME.numFont });
    else drawIcon(ctx, 'ad', x + 1, y, 10, THEME.white);
  }

  private drawBoard(ctx: Ctx): void {
    const L = this.L;
    const b = this.game.board;
    drawFrame(ctx, L.frame, 10);
    const cs = L.cs;
    this.boardArt.draw(ctx, L.ox, L.oy, cs, b, this.colors, this.boardVer);
    // 刚搬走的格子:变亮、缩小、往上飘一点
    for (const q of this.pops) {
      const f = q.age / 0.18;
      const x = L.ox + b.x(q.cell) * cs;
      const y = L.oy + b.y(q.cell) * cs - f * cs * 0.5;
      drawCell(ctx, x, y, cs, q.color, false, 1 - f * 0.6);
    }
  }

  private crateLook(cr: Crate, v: Vis): { color: string; label: string; hidden: boolean; alpha: number; dim: number } {
    return { color: this.colors[cr.c], label: String(cr.n), hidden: cr.hidden, alpha: v.a, dim: v.dim };
  }

  private shakeX(id: number): number {
    const at = this.shake.get(id);
    if (at === undefined) return 0;
    const age = this.t - at;
    if (age > 0.3) {
      this.shake.delete(id);
      return 0;
    }
    return Math.sin(age * 60) * 4 * (1 - age / 0.3);
  }

  private drawTray(ctx: Ctx): void {
    const g = this.game;
    const L = this.L;
    // 绳子画在盒子下面
    const chained = new Map<number, Vis[]>();
    for (const col of g.tray) {
      for (const cr of col) {
        const v = this.vis.get(cr.id);
        if (cr.chain && v) chained.set(cr.chain, [...(chained.get(cr.chain) ?? []), v]);
      }
    }
    for (const pair of chained.values()) {
      if (pair.length === 2) drawChain(ctx, pair[0], pair[1], Math.min(pair[0].a, pair[1].a));
    }
    // 后排先画,前排盖在上面
    for (let row = TRAY_VISIBLE_ROWS; row >= 0; row--) {
      for (let col = 0; col < g.tray.length; col++) {
        const cr = g.tray[col][row];
        const v = cr && this.vis.get(cr.id);
        if (!cr || !v || v.a < 0.02) continue;
        const look = this.crateLook(cr, v);
        const grabbable = this.mode === 'grab' && (row === 1 || row === 2) && !cr.chain;
        const hinted = this.hint && this.hint.col === col && row === 0 && this.t < this.hint.until;
        const tutored = this.tutor === 0 && row === 0 && this.tutorCol() === col;
        const down = row === 0 && this.ui.isDown(`tray${col}_0`);
        drawCrate(
          ctx,
          { x: v.x + this.shakeX(cr.id), y: v.y + (down ? 3 : 0), w: v.w, h: v.h },
          {
            ...look,
            dim: grabbable ? 0 : this.mode === 'grab' ? 0.6 : look.dim * (1 - v.flash),
            highlight: grabbable || hinted || tutored ? 0.55 + 0.45 * Math.sin(this.t * 7) : 0,
          },
          this.t,
        );
        if (row < TRAY_VISIBLE_ROWS) {
          const lane = this.laneRect(col);
          const hit = row === 0 ? { x: lane.x, y: L.trayY, w: lane.w, h: 62 * L.vs } : this.trayRect(col, row);
          this.ui.hit(`tray${col}_${row}`, hit, () => this.tapTray(col, row));
        }
      }
    }
    for (let col = 0; col < g.tray.length; col++) {
      const more = g.tray[col].length - TRAY_VISIBLE_ROWS;
      if (more > 0) {
        const lane = this.laneRect(col);
        const ly = L.trayY + L.trayH - 10 * L.vs;
        if (hasKit()) {
          const pw = Math.min(lane.w - 6, 78);
          drawPill2(ctx, { x: lane.x + (lane.w - pw) / 2, y: ly - 9, w: pw, h: 19 });
          text(ctx, S.more(more), lane.x + lane.w / 2, ly + 0.5, { size: 11.5, color: INK_WOOD, weight: 800 });
        } else text(ctx, S.more(more), lane.x + lane.w / 2, ly, { size: 12, color: THEME.navy, weight: 800 });
      }
    }
  }

  private drawSlots(ctx: Ctx): void {
    const g = this.game;
    const pair = new Map<number, Vis[]>();
    g.slots.forEach((cr) => {
      const v = this.vis.get(cr.id);
      if (cr.chain && v) pair.set(cr.chain, [...(pair.get(cr.chain) ?? []), v]);
    });
    for (const vs of pair.values()) if (vs.length === 2) drawChain(ctx, vs[0], vs[1], 1);
    g.slots.forEach((cr) => {
      const v = this.vis.get(cr.id);
      if (!v) return;
      drawCrate(
        ctx,
        v,
        {
          ...this.crateLook(cr, v),
          hidden: false,
          dim: 0,
          waiting: v.idle > 0.6 && g.status !== 'won',
          done: cr.n === 0,
          highlight: this.mode === 'vacuum' && cr.n > 0 ? 0.55 + 0.45 * Math.sin(this.t * 7) : 0,
        },
        this.t,
      );
    });
  }

  private critterPos(k: Critter): { x: number; y: number; dir: number; scale: number } {
    const L = this.L;
    const gate = this.cellCenter(k.path[0]);
    const back = k.phase === 'back';
    if (k.p < GATE_WALK) {
      // 门口这一段:出发是“从盒子走到门口”,回家是“从门口钻进洞里”
      const u = easeOut(clamp(k.p / GATE_WALK, 0, 1));
      const from = back ? L.hole : (this.spawn.get(k.id) ?? L.hole);
      const dir = Math.atan2(gate.y - from.y, gate.x - from.x) + (back ? Math.PI : 0);
      return { x: lerp(from.x, gate.x, u), y: lerp(from.y, gate.y, u), dir, scale: back ? 0.35 + 0.65 * u : 1 };
    }
    const q = k.p - GATE_WALK;
    const last = k.path.length - 2; // 站着搬的那一格
    const i = clamp(Math.floor(q), 0, Math.max(0, last - 1));
    const a = this.cellCenter(k.path[i]);
    const b = this.cellCenter(k.path[Math.min(i + 1, last)]);
    const f = clamp(q - i, 0, 1);
    let x = lerp(a.x, b.x, f);
    let y = lerp(a.y, b.y, f);
    const tgt = this.cellCenter(k.target);
    let dir = last === 0 || q >= last ? Math.atan2(tgt.y - y, tgt.x - x) : Math.atan2(b.y - a.y, b.x - a.x);
    if (k.phase === 'bite') {
      // 搬:朝目标探一下头
      x += Math.cos(dir) * L.cs * 0.3;
      y += Math.sin(dir) * L.cs * 0.3;
    } else if (back) dir += Math.PI;
    // 去和回各走一边,不会叠在一起
    const side = back ? 1 : -1;
    x += -Math.sin(dir) * L.cs * 0.17 * side;
    y += Math.cos(dir) * L.cs * 0.17 * side;
    return { x, y, dir, scale: 1 };
  }

  private drawCritters(ctx: Ctx): void {
    const r = clamp(this.L.cs * 0.9, 7, 15);
    for (const k of this.game.critters) {
      const pos = this.critterPos(k);
      drawCritter(ctx, pos.x, pos.y, r, this.colors[k.c], pos.dir, this.t * 22 + k.id, k.carry, pos.scale);
    }
  }

  /** 道具台:提示 + 四种道具,圆形糖果按钮,右上角是库存(没有库存就是看视频),下面一行名字 */
  private drawBoosters(ctx: Ctx): void {
    const L = this.L;
    const items: { id: string; icon: IconName; name: string; count: number; locked: number; active: boolean; used: boolean; onTap: () => void }[] = [
      { id: 'hint', icon: 'bulb', name: S.hint, count: this.progress.data.hints, locked: 0, active: false, used: false, onTap: () => this.askHint() },
      ...BOOSTERS.map(({ kind, icon }) => ({
        id: `boost_${kind}`,
        icon,
        name: S.booster[kind].name,
        count: this.progress.data.boosters[kind],
        locked: this.levelId < BOOSTER_UNLOCK[kind] ? BOOSTER_UNLOCK[kind] : 0,
        active: (kind === 'grab' && this.mode === 'grab') || (kind === 'vacuum' && this.mode === 'vacuum'),
        used: kind === 'slot' && this.game.boosterSlot,
        onTap: () => this.useBooster(kind),
      })),
    ];
    const step = (L.w - L.pad * 2) / items.length;
    const R = L.boosterR;
    items.forEach((it, i) => {
      const cx = L.pad + step * (i + 0.5);
      const cy = L.boosterY;
      const disabled = !!it.locked || it.used;
      const down = this.ui.isDown(it.id);
      if (it.active) {
        ctx.beginPath();
        ctx.arc(cx, cy + 2, R + 6 + Math.sin(this.t * 7) * 1.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,214,70,0.85)';
        ctx.fill();
      }
      const d = drawRoundButton(ctx, cx, cy, R, it.locked ? '#c9d3dd' : THEME.cream, it.locked ? '#98a6b4' : THEME.creamDark, down, it.used);
      if (it.locked && hasKit()) {
        ctx.save();
        ctx.globalAlpha = 0.55;
        drawToolIcon(ctx, 'lock', cx, cy + d - 1, R * 0.95);
        ctx.restore();
      } else if (it.locked) drawIcon(ctx, 'lock', cx, cy + d, R * 0.8, '#7d8b99');
      else drawToolIcon(ctx, it.icon, cx, cy + d, R * 1.28);
      if (!disabled) {
        this.ui.hit(it.id, { x: cx - step / 2 + 2, y: cy - R - 4, w: step - 4, h: R * 2 + 30 }, () => {
          this.p.audio.play('tap');
          it.onTap();
        });
        this.badge(ctx, cx + R * 0.78, cy - R * 0.72, it.count);
      }
      const label = it.locked ? S.unlockAt(it.locked) : it.active ? S.cancel : it.name;
      text(ctx, label, cx, cy + R + 17, { size: 14, color: THEME.white, weight: 800, stroke: hasKit() ? '#6b3a0e' : THEME.navy, strokeW: 4, maxW: step - 6 });
    });
  }

  private tutorCache = { picks: -1, col: -1 };
  private tutorCol(): number {
    if (this.tutorCache.picks !== this.game.picks) {
      const g = this.game;
      let col = lookaheadPick(g, new Rng(1));
      // 新手引导只指“点下去马上有蚂蚁去搬”的颜色:推演机器人有时会先把里面的颜色放进窝里等着(策略上没错),
      // 新玩家点了却看不到动静(12-01 第 1 关加木框后真机发现:箭头指着木框里面的天蓝盒)
      const now = g.legalPicks().filter((c) => !g.tray[c][0].hidden && g.board.avail[g.tray[c][0].c] > 0);
      if (now.length && !now.includes(col)) col = now[0];
      this.tutorCache = { picks: g.picks, col };
    }
    return this.tutorCache.col;
  }

  /** 提示气泡:奶油色的胶囊 + 深蓝描边,下沿一道厚度 */
  private drawBubble(ctx: Ctx, msg: string, x: number, y: number): void {
    setFont(ctx, 17, 800);
    const w = Math.min(this.L.w - 24, ctx.measureText(msg).width + 40);
    const h = 40;
    fillRR(ctx, { x: x - w / 2, y: y - h / 2 + 6, w, h }, h / 2, 'rgba(8,36,90,0.28)');
    fillRR(ctx, { x: x - w / 2 - 2, y: y - h / 2 - 2, w: w + 4, h: h + 7 }, h / 2 + 2, THEME.navy);
    fillRR(ctx, { x: x - w / 2, y: y - h / 2 + 3, w, h }, h / 2, '#e7c58f');
    fillRR(ctx, { x: x - w / 2, y: y - h / 2, w, h }, h / 2, THEME.cream);
    text(ctx, msg, x, y, { size: 17, color: THEME.ink, weight: 800, maxW: w - 26 });
  }

  private drawTutor(ctx: Ctx): void {
    if (this.tutor < 0 || this.popup !== 'none') return;
    const L = this.L;
    if (this.tutor === 0) {
      const col = this.tutorCol();
      if (col < 0) return;
      const r = this.trayRect(col, 0);
      const bob = Math.sin(this.t * 6) * 4;
      this.drawBubble(ctx, S.tutor1, L.w / 2, L.slotY + L.slotH / 2);
      // 指着盒子的小箭头
      ctx.fillStyle = THEME.button;
      ctx.strokeStyle = THEME.outline;
      ctx.lineWidth = 2.5;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      const ax = r.x + r.w / 2;
      const ay = r.y - 8 + bob;
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax - 11, ay - 14);
      ctx.lineTo(ax + 11, ay - 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      this.drawBubble(ctx, this.tutor === 1 ? S.tutor2 : S.tutor3, L.w / 2, L.frame.y + 4);
    }
  }

  // ───────── 弹窗 ─────────

  /** 弹窗的标题:一块压在面板上沿的丝带牌(白色贴纸字),跟着面板一起弹出来 */
  private ribbon(ctx: Ctx, r: Rect, s: string, color = THEME.orange, edge = THEME.orangeDark): void {
    const size = 27;
    setFont(ctx, size, 900);
    const w = Math.min(r.w - 36, Math.max(190, ctx.measureText(s).width + 84));
    drawRibbon(ctx, { x: r.x + r.w / 2 - w / 2, y: r.y - 24, w, h: 52 }, color, edge);
    stickerText(ctx, s, r.x + r.w / 2, r.y - 1, size, { outline: shade(edge, -0.5), maxW: w - 40 });
  }

  /** 画弹窗的底和面板,返回面板区域。高度由内容决定,出现时有一个弹出的小动画。 */
  private panel(ctx: Ctx, contentH: number): Rect {
    const L = this.L;
    this.ui.pushModal();
    this.ui.hit('modal', { x: 0, y: 0, w: L.w, h: L.h }, () => {});
    ctx.fillStyle = THEME.dim;
    ctx.fillRect(0, 0, L.w, L.h);
    const w = Math.min(L.w - 32, 340);
    const h = contentH + 44;
    const s = 0.9 + 0.1 * easeOut(clamp(this.popupAge / 0.16, 0, 1));
    const r = { x: (L.w - w) / 2, y: (L.h - h) / 2 - 10, w, h };
    ctx.save();
    ctx.translate(L.w / 2, r.y + h / 2);
    ctx.scale(s, s);
    ctx.translate(-L.w / 2, -(r.y + h / 2));
    drawPanel(ctx, r);
    return r;
  }

  /** 一行按钮(等宽)。返回这一行的高度。 */
  private btnRow(ctx: Ctx, r: Rect, y: number, btns: Btn[]): number {
    const gap = 10;
    const x0 = r.x + 22;
    const bw = (r.w - 44 - gap * (btns.length - 1)) / btns.length;
    btns.forEach((b, i) => {
      const br = { x: x0 + i * (bw + gap), y, w: bw, h: 46 };
      const down = this.button(ctx, b.id, br, b.kind, () => {
        this.p.audio.play('tap');
        b.onTap();
      });
      const dy = down ? BUTTON_LIP - 2 : 0;
      const ink = buttonInk(b.kind);
      const opt = { size: 21, color: ink.color, weight: 900, stroke: ink.outline, strokeW: ink.outline ? 5 : undefined, drop: ink.outline ? 1.5 : undefined };
      if (b.ad) {
        // 带小三角的按钮 = 要看一段视频
        setFont(ctx, 19, 900);
        const tw = Math.min(ctx.measureText(b.label).width, bw - 48);
        const ix = br.x + bw / 2 - tw / 2 - 11;
        ctx.beginPath();
        ctx.arc(ix, br.y + 20 + dy, 11, 0, Math.PI * 2);
        ctx.fillStyle = THEME.adBlue;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = THEME.white;
        ctx.stroke();
        drawIcon(ctx, 'ad', ix + 1, br.y + 20 + dy, 11, THEME.white);
        text(ctx, b.label, br.x + bw / 2 + 13, br.y + 20 + dy, { ...opt, maxW: bw - 48 });
      } else text(ctx, b.label, br.x + bw / 2, br.y + 20 + dy, { ...opt, maxW: bw - 16 });
    });
    return 46 + gap;
  }

  private drawIntro(ctx: Ctx): void {
    const kind = this.lv.def.intro!;
    const info = S.intro[kind];
    const lines = info.body.split('\n').length;
    const r = this.panel(ctx, 34 + 26 + 70 + lines * 26 + 14 + 46);
    const cx = r.x + r.w / 2;
    this.ribbon(ctx, r, info.title);
    let y = r.y + 50;
    text(ctx, S.newMechanic, cx, y, { size: 15, color: THEME.inkSoft, weight: 600 });
    y += 18;
    this.drawIntroPicture(ctx, kind, cx, y + 26);
    y += 70;
    y += paragraph(ctx, info.body, cx, y + 10, 26, { size: 16, color: THEME.ink, weight: 500, maxW: r.w - 44 });
    this.btnRow(ctx, { ...r, x: r.x + 60, w: r.w - 120 }, y + 14, [{ id: 'gotit', label: S.gotIt, kind: 'primary', onTap: () => (this.popup = 'none') }]);
    ctx.restore();
  }

  /** 说明卡上的小图:用游戏里真实的盒子和格子来画,玩家一眼认得出 */
  private drawIntroPicture(ctx: Ctx, kind: 'mystery' | 'chain' | 'ice', cx: number, cy: number): void {
    const colors = this.colors;
    const c1 = colors[1];
    const c2 = colors[Math.min(2, colors.length - 1)];
    const box = (x: number, look: Parameters<typeof drawCrate>[2]): Rect => {
      const r = { x: x - 32, y: cy - 20, w: 64, h: 40 };
      drawCrate(ctx, r, look, this.t);
      return r;
    };
    const arrow = (): void => {
      ctx.strokeStyle = THEME.inkSoft;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy);
      ctx.lineTo(cx + 12, cy);
      ctx.moveTo(cx + 5, cy - 7);
      ctx.lineTo(cx + 12, cy);
      ctx.lineTo(cx + 5, cy + 7);
      ctx.stroke();
    };
    if (kind === 'mystery') {
      box(cx - 62, { color: c1, label: '', hidden: true });
      arrow();
      box(cx + 62, { color: c2, label: '12', ready: true });
    } else if (kind === 'chain') {
      const a = { x: cx - 76, y: cy - 20, w: 64, h: 40 };
      const b = { x: cx + 12, y: cy - 20, w: 64, h: 40 };
      drawChain(ctx, a, b, 1);
      drawCrate(ctx, a, { color: c1, label: '8', ready: true }, this.t);
      drawCrate(ctx, b, { color: c2, label: '15', ready: true }, this.t);
    } else {
      drawCell(ctx, cx - 62, cy - 18, 36, c1, true);
      arrow();
      drawCell(ctx, cx + 26, cy - 18, 36, c1, false);
    }
  }

  private drawPause(ctx: Ctx): void {
    const r = this.panel(ctx, 14 + 5 * 56 + 44);
    const cx = r.x + r.w / 2;
    this.ribbon(ctx, r, S.paused, THEME.adBlue, '#1763c4');
    let y = r.y + 46;
    y += this.btnRow(ctx, r, y, [{ id: 'resume', label: S.resume, kind: 'primary', onTap: () => (this.popup = 'none') }]);
    y += this.btnRow(ctx, r, y, [{ id: 'restart', label: S.restart, kind: 'ghost', onTap: () => this.load(this.levelId) }]);
    const nav: Btn[] = [];
    const prev = this.levels[this.idx - 1];
    const next = this.levels[this.idx + 1];
    if (prev) nav.push({ id: 'prev', label: S.prevLevel, kind: 'ghost', onTap: () => this.load(prev.id) });
    if (next && this.progress.canPlay(next.id)) nav.push({ id: 'next', label: S.nextLevel, kind: 'ghost', onTap: () => this.load(next.id) });
    if (nav.length) y += this.btnRow(ctx, r, y, nav);
    y += this.btnRow(ctx, r, y, [{ id: 'album', label: S.album, kind: 'ghost', onTap: () => this.openAlbum() }]);
    y += this.btnRow(ctx, r, y, [{ id: 'settings', label: S.settings, kind: 'ghost', onTap: () => this.open('settings') }]);
    text(ctx, S.version(VERSION), cx, y + 10, { size: 14, color: THEME.inkSoft, weight: 600 });
    text(ctx, S.credits, cx, y + 32, { size: 11, color: THEME.inkSoft, weight: 500, maxW: r.w - 36 });
    ctx.restore();
  }

  /** 年龄题:三档同大同色、没有默认、不能跳过、不暗示选大有好处(技能 11 第 4 节) */
  private drawAge(ctx: Ctx): void {
    const pick = (age: AgeBand): void => {
      this.progress.data.age = age;
      this.progress.save();
      this.p.setAudience(age);
      this.popup = 'none';
      const def = this.lv.def;
      const introKey = def.intro ? `intro:${def.intro}` : '';
      if (def.intro && !this.progress.data.seen.includes(introKey)) {
        this.progress.data.seen.push(introKey);
        this.progress.save();
        this.open('intro');
      }
    };
    const rows: Btn[][] = [
      [{ id: 'age1', label: S.ageChild, kind: 'ghost', onTap: () => pick('child') }],
      [{ id: 'age2', label: S.ageTeen, kind: 'ghost', onTap: () => pick('teen') }],
      [{ id: 'age3', label: S.ageAdult, kind: 'ghost', onTap: () => pick('adult') }],
    ];
    const r = this.panel(ctx, 14 + 34 + rows.length * 56);
    const cx = r.x + r.w / 2;
    this.ribbon(ctx, r, S.ageTitle, THEME.adBlue, '#1763c4');
    let y = r.y + 50;
    text(ctx, S.ageBody, cx, y, { size: 15, color: THEME.inkSoft, weight: 600, maxW: r.w - 40 });
    y += 26;
    for (const row of rows) y += this.btnRow(ctx, r, y, row);
    ctx.restore();
  }

  /** 设置:声音、震动、隐私选项(只在 UMP 要求的地区出现)、隐私政策、用户协议、联系我们;链接由 src/data/legal.json 给,空的就不显示 */
  private drawSettings(ctx: Ctx): void {
    const d = this.progress.data;
    const rows: Btn[][] = [
      [
        {
          id: 'mute',
          label: d.muted ? S.soundOff : S.soundOn,
          kind: 'ghost',
          onTap: () => {
            d.muted = !d.muted;
            this.p.audio.setMuted(d.muted);
            this.progress.save();
          },
        },
      ],
      [
        {
          id: 'vibrate',
          label: d.noVibrate ? S.vibrateOff : S.vibrateOn,
          kind: 'ghost',
          onTap: () => {
            d.noVibrate = !d.noVibrate;
            this.progress.save();
            this.buzz('light');
          },
        },
      ],
    ];
    if (this.p.privacy.available()) rows.push([{ id: 'privacyopts', label: S.privacyOptions, kind: 'ghost', onTap: () => void this.p.privacy.show() }]);
    if (legal.privacy) rows.push([{ id: 'privacy', label: S.privacyPolicy, kind: 'ghost', onTap: () => this.p.openUrl(legal.privacy) }]);
    if (legal.terms) rows.push([{ id: 'terms', label: S.terms, kind: 'ghost', onTap: () => this.p.openUrl(legal.terms) }]);
    if (legal.contact) rows.push([{ id: 'contact', label: S.contact, kind: 'ghost', onTap: () => this.p.openUrl(`mailto:${legal.contact}`) }]);
    rows.push([{ id: 'setback', label: S.back, kind: 'primary', onTap: () => this.open('pause') }]);
    const r = this.panel(ctx, 14 + rows.length * 56 + 44);
    const cx = r.x + r.w / 2;
    this.ribbon(ctx, r, S.settings, THEME.adBlue, '#1763c4');
    let y = r.y + 46;
    for (const row of rows) y += this.btnRow(ctx, r, y, row);
    text(ctx, S.version(VERSION), cx, y + 10, { size: 14, color: THEME.inkSoft, weight: 600 });
    text(ctx, S.credits, cx, y + 32, { size: 11, color: THEME.inkSoft, weight: 500, maxW: r.w - 36 });
    ctx.restore();
  }

  /** 通关:完成的画做成一张收藏卡,配一句俏皮话;下面“下一关”,再下面“再玩一次 / 收藏册” */
  private drawWin(ctx: Ctx): void {
    const g = this.game;
    const def = this.lv.def;
    const next = this.levels[this.idx + 1];
    const stars = g.boostersUsed === 0 ? 3 : g.boostersUsed === 1 ? 2 : 1;
    const L = this.L;
    const card = Math.min(210, L.w - 120, L.h - 470);
    const r = this.panel(ctx, 30 + 44 + card + 16 + 26 + 22 + 16 + 56 + 46);
    const cx = r.x + r.w / 2;
    this.ribbon(ctx, r, S.winTitle);
    let y = r.y + 64;
    for (let i = 0; i < 3; i++) {
      // 星星一颗一颗弹出来:先冲到 1.25 倍再落回
      const f = clamp((this.popupAge - 0.25 - i * 0.2) / 0.3, 0, 1);
      const pop = f <= 0 ? 0 : 1 + 0.25 * Math.sin(f * Math.PI) * (1 - f);
      const R = i === 1 ? 23 : 19;
      drawStar(ctx, cx + (i - 1) * 52, y - (i === 1 ? 7 : 0), i < stars ? R * (f > 0 ? pop : 0.85) : R * 0.85, i < stars && f > 0);
    }
    y += 34;
    // 卡片从小弹到正常大小
    const k = 0.85 + 0.15 * easeOut(clamp((this.popupAge - 0.1) / 0.25, 0, 1));
    const cw = card * k;
    const cr = { x: cx - cw / 2, y: y + (card - cw) / 2, w: cw, h: cw };
    drawCard(ctx, cr, true);
    drawArt(ctx, { x: cr.x + 14, y: cr.y + 14, w: cr.w - 28, h: cr.h - 28 }, def.art, def.palette);
    y += card + 16;
    text(ctx, levelName(def.name), cx, y + 4, { size: 21, color: THEME.ink, weight: 800 });
    y += 26;
    text(ctx, S.winLines[(def.id - 1) % S.winLines.length], cx, y, { size: 15, color: THEME.inkSoft, weight: 600, maxW: r.w - 40 });
    y += 22;
    const nav: Btn = next
      ? { id: 'next', label: S.nextLevel, kind: 'primary', onTap: () => this.load(next.id) }
      : { id: 'again', label: S.again, kind: 'primary', onTap: () => this.load(this.levelId) };
    y += this.btnRow(ctx, r, y, [nav]);
    const row: Btn[] = [];
    if (next) row.push({ id: 'again', label: S.again, kind: 'ghost', onTap: () => this.load(this.levelId) });
    row.push({ id: 'album', label: S.album, kind: 'ghost', onTap: () => this.openAlbum() });
    this.btnRow(ctx, r, y, row);
    if (!next) text(ctx, S.allDone, cx, r.y + r.h - 18, { size: 13, color: THEME.inkSoft, weight: 600 });
    ctx.restore();
  }

  /** 每日礼包:两个道具,看一段视频领取;右上角可以关掉 */
  private drawGift(ctx: Ctx): void {
    const kinds = this.giftKinds();
    const r = this.panel(ctx, 14 + 36 + 120 + 30 + 46 + 10);
    const cx = r.x + r.w / 2;
    let y = r.y + 16;
    this.ribbon(ctx, r, S.giftTitle);
    // 关闭
    const close = { x: r.x + r.w - 22, y: r.y - 14, w: 34, h: 34 };
    const cd = this.ui.isDown('giftclose');
    ctx.beginPath();
    const cdy = drawRoundButton(ctx, close.x + 17, close.y + 17, 16, THEME.danger, THEME.dangerDark, cd);
    drawIcon(ctx, 'close', close.x + 17, close.y + 17 + cdy, 15, THEME.white);
    this.ui.hit('giftclose', close, () => {
      this.p.audio.play('tap');
      this.popup = 'none';
    });
    y += 30;
    // 两个道具放在一块淡紫色的底上
    const box = { x: r.x + 22, y, w: r.w - 44, h: 120 };
    fillRR(ctx, box, 18, '#d8ecff');
    const tw = 88;
    kinds.forEach((kind, i) => {
      const tx = cx + (i === 0 ? -1 : 1) * (tw / 2 + 12) - tw / 2;
      const tile = { x: tx, y: box.y + 14, w: tw, h: 70 };
      drawButton(ctx, tile, 'ghost', false);
      const icon = BOOSTERS.find((b) => b.kind === kind)!.icon;
      drawToolIcon(ctx, icon, tile.x + tw / 2, tile.y + 31, 42);
      text(ctx, S.giftItem(S.booster[kind].name), tile.x + tw / 2, tile.y + 89, { size: 15, color: THEME.ink, weight: 700 });
    });
    y += box.h + 22;
    text(ctx, S.giftNote, cx, y, { size: 15, color: THEME.inkSoft, weight: 700 });
    y += 18;
    this.btnRow(ctx, { ...r, x: r.x + 40, w: r.w - 80 }, y, [{ id: 'giftclaim', label: S.giftClaim, kind: 'primary', ad: true, onTap: () => this.claimGift() }]);
    ctx.restore();
  }

  /** 收藏册:一页 9 张卡,收集到的显示画和名字,没收集到的是灰色剪影和关卡号 */
  private drawAlbum(ctx: Ctx): void {
    const L = this.L;
    const per = 9;
    const pages = Math.ceil(this.levels.length / per);
    this.albumPage = clamp(this.albumPage, 0, pages - 1);
    const got = this.levels.filter((l) => this.progress.collected(l.id)).length;
    const panelW = Math.min(L.w - 32, 340);
    const gap = 10;
    const cell = Math.min((panelW - 44 - gap * 2) / 3, (L.h - 300) / 3 - 22);
    const gridH = 3 * (cell + 22) + 2 * gap;
    const r = this.panel(ctx, 14 + 30 + gridH + 16 + 56 + 46);
    const cx = r.x + r.w / 2;
    this.ribbon(ctx, r, S.albumTitle, THEME.pink, THEME.pinkDark);
    let y = r.y + 46;
    text(ctx, S.albumCount(got, this.levels.length), cx, y, { size: 15, color: THEME.inkSoft, weight: 700 });
    y += 18;
    const gx = cx - (cell * 3 + gap * 2) / 2;
    for (let i = 0; i < per; i++) {
      const def = this.levels[this.albumPage * per + i];
      if (!def) break;
      const has = this.progress.collected(def.id);
      const cr = { x: gx + (i % 3) * (cell + gap), y: y + Math.floor(i / 3) * (cell + 22 + gap), w: cell, h: cell };
      drawCard(ctx, cr);
      drawArt(ctx, { x: cr.x + 8, y: cr.y + 8, w: cr.w - 16, h: cr.h - 16 }, def.art, def.palette, !has);
      text(ctx, has ? levelName(def.name) : S.albumLocked(def.id), cr.x + cr.w / 2, cr.y + cr.h + 12, { size: 13, color: has ? THEME.ink : THEME.inkSoft, weight: 700, maxW: cell });
      // 点收集到的卡片(或者能玩的关)直接去玩那一关
      if (has || this.progress.canPlay(def.id)) this.ui.hit(`album${def.id}`, cr, () => this.load(def.id));
    }
    y += gridH + 16;
    const pager: Btn[] = [
      { id: 'albumprev', label: S.prevPage, kind: 'ghost', onTap: () => (this.albumPage = Math.max(0, this.albumPage - 1)) },
      { id: 'albumnext', label: S.nextPage, kind: 'ghost', onTap: () => (this.albumPage = Math.min(pages - 1, this.albumPage + 1)) },
    ];
    y += this.btnRow(ctx, r, y, pager);
    this.btnRow(ctx, { ...r, x: r.x + 60, w: r.w - 120 }, y, [{ id: 'albumclose', label: S.close, kind: 'primary', onTap: () => this.open(this.albumBack === 'album' ? 'none' : this.albumBack) }]);
    ctx.restore();
  }

  private drawStuck(ctx: Ctx): void {
    const g = this.game;
    const inv = this.progress.data.boosters;
    // 只列真正帮得上忙的办法
    const rows: Btn[][] = [];
    const first: Btn[] = [{ id: 'restart', label: S.restart, kind: 'ghost', onTap: () => this.load(this.levelId) }];
    if (g.canUndo() > 0) first.push({ id: 'undo', label: S.stuckUndo, kind: 'primary', ad: true, onTap: () => this.undo() });
    rows.push(first);
    // “多一个窝”只给一个按钮(玩家分不清“解锁窝”和“加个窝”):
    // 手里有“加个窝”道具就直接用(不用看广告);没有就先解锁门洞边上的窝(看广告,不算道具、不扣星),那两个都用完了再看广告用道具
    if (!g.boosterSlot && inv.slot > 0) rows.push([{ id: 'sslot', label: S.stuckSlot, kind: 'primary', onTap: () => this.useBooster('slot') }]);
    else if (g.adSlots < AD_SLOTS) rows.push([{ id: 'sadslot', label: S.stuckSlot, kind: 'primary', ad: true, onTap: () => this.unlockAdSlot() }]);
    else if (!g.boosterSlot) rows.push([{ id: 'sslot', label: S.stuckSlot, kind: 'primary', ad: true, onTap: () => this.useBooster('slot') }]);
    rows.push([{ id: 'svac', label: S.stuckVacuum, kind: 'primary', ad: inv.vacuum <= 0, onTap: () => this.useBooster('vacuum') }]);
    rows.push([{ id: 'sbar', label: S.stuckBarrage, kind: 'primary', ad: inv.barrage <= 0, onTap: () => this.useBooster('barrage') }]);
    // 年龄题没答过:看广告的办法都不列
    if (!this.adsOk) for (const row of rows) row.splice(0, row.length, ...row.filter((b) => !b.ad));
    for (let i = rows.length - 1; i >= 0; i--) if (!rows[i].length) rows.splice(i, 1);
    // 一屏只留一个主按钮(最上面那个办法),其余降成次要按钮(工作室基线 51:界面质感验收第 4 条)
    let primarySeen = false;
    for (const row of rows)
      for (const btn of row) {
        if (btn.kind !== 'primary') continue;
        if (primarySeen) btn.kind = 'wood';
        primarySeen = true;
      }

    const r = this.panel(ctx, 78 + rows.length * 56);
    const cx = r.x + r.w / 2;
    this.ribbon(ctx, r, S.stuckTitle, THEME.danger, THEME.dangerDark);
    text(ctx, S.stuckKicker, cx, r.y + 50, { size: 15, color: THEME.inkSoft, weight: 600 });
    text(ctx, S.stuckBody, cx, r.y + 74, { size: 15, color: THEME.ink, weight: 500, maxW: r.w - 40 });
    let y = r.y + 96;
    for (const row of rows) y += this.btnRow(ctx, r, y, row);
    ctx.restore();
  }
}
