// 游戏页:排版、输入、动画、弹窗。规则全在 src/core,这里只负责“把一局画出来、把点击传进去”。
//
// 画面从上到下:标题栏 → 工具行(还剩几格 / 提示 / 倍速 / 声音)→ 画框 → 蚁穴门洞
//               → 窝(槽位)→ 托盘(4 列,看得见 3 排)→ 道具栏。
// 盒子的位置不做逐个动画:每个盒子记一个“现在画在哪”,每帧朝“应该在哪”靠过去,
// 所以拿盒子、托盘前移、窝里补位这些动作都自动有了过渡。

import { lookaheadPick } from '../core/bots.ts';
import { GATE_WALK, SLOT_COUNT, TICK_HZ, TRAY_COLS, TRAY_VISIBLE_ROWS } from '../core/config.ts';
import { Game } from '../core/game.ts';
import { compileLevel, type Compiled } from '../core/level.ts';
import { Rng } from '../core/rng.ts';
import type { BoosterKind, Crate, Critter, LevelDef } from '../core/types.ts';
import type { AdPlacement, Platform, PointerKind } from '../platform/types.ts';
import {
  type ButtonKind,
  type Ctx,
  drawBackground,
  drawBadgeBase,
  drawBed,
  drawButton,
  drawCell,
  drawChain,
  drawCrate,
  drawCounter,
  drawCritter,
  drawFrame,
  drawHole,
  drawIcon,
  drawNest,
  drawPanel,
  drawPictureFrame,
  drawPlate,
  drawStar,
  drawTrack,
  drawTrayBed,
  fillRR,
  type IconName,
  paragraph,
  type Rect,
  shade,
  text,
  THEME,
} from './draw.ts';
import { BOOSTER_UNLOCK, type Progress } from './progress.ts';
import { S } from './strings.ts';
import { Ui } from './ui.ts';
import { VERSION } from './version.ts';

type Layout = {
  w: number;
  h: number;
  pad: number;
  top: number;
  hudY: number;
  frame: Rect;
  /** 一格的边长 */
  cs: number;
  /** 画里 (0,0) 那一格的左上角 */
  ox: number;
  oy: number;
  hole: { x: number; y: number };
  panelY: number;
  slotY: number;
  slotH: number;
  trayY: number;
  colW: number;
  colGap: number;
  boosterY: number;
  boosterH: number;
};

type Vis = { x: number; y: number; w: number; h: number; a: number; dim: number; flash: number; idle: number };
type Particle = { x: number; y: number; vx: number; vy: number; age: number; life: number; color: string; size: number; grav: number };
type Pop = { cell: number; color: string; age: number; ice: boolean };
type Leaving = { r: Rect; color: string; age: number };
type Popup = 'none' | 'intro' | 'pause' | 'win' | 'stuck';
type Btn = { id: string; label: string; kind: ButtonKind; onTap: () => void; ad?: boolean };

const BOOSTERS: { kind: BoosterKind; icon: IconName }[] = [
  { kind: 'slot', icon: 'slot' },
  { kind: 'grab', icon: 'grab' },
  { kind: 'barrage', icon: 'barrage' },
  { kind: 'vacuum', icon: 'vacuum' },
];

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
  private fxRng = new Rng(1);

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
    this.vis.clear();
    this.spawn.clear();
    this.leaving = [];
    this.pops = [];
    this.parts = [];
    this.shake.clear();
    this.mode = 'play';
    this.hint = null;
    this.toast = null;
    this.endTimer = 0;
    this.acc = 0;
    this.layout();
    this.progress.enterLevel(def.id);
    this.p.track('level_start', { level: def.id, attempt: this.progress.data.attempts[def.id] });
    this.tutor = def.id === 1 && !this.progress.data.stars[1] ? 0 : -1;
    const introKey = def.intro ? `intro:${def.intro}` : '';
    if (def.intro && !this.progress.data.seen.includes(introKey)) {
      this.progress.data.seen.push(introKey);
      this.progress.save();
      this.open('intro');
    } else this.popup = 'none';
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
    const hudY = top + 46;
    const boardTop = hudY + 40;
    const boosterH = 58;
    const boosterY = h - sa.bottom - 10 - boosterH;
    const trayH = 46 + 6 + 36 + 5 + 34 + 16;
    const trayY = boosterY - 6 - trayH;
    const slotH = 50;
    const slotY = trayY - 12 - slotH;
    const panelY = slotY - 10;
    const holeH = 30;
    const border = 10;
    const bw = this.lv.w + 2; // 画外面一圈是跑道
    const bh = this.lv.h + 2;
    const availW = w - pad * 2 - border * 2 - 4;
    const availH = panelY - holeH - boardTop - border * 2 - 4;
    const cs = Math.max(4, Math.floor(Math.min(availW / bw, availH / bh)));
    const fw = cs * bw + border * 2 + 4;
    const fh = cs * bh + border * 2 + 4;
    const frame = { x: Math.round((w - fw) / 2), y: Math.round(boardTop + (panelY - holeH - boardTop - fh) / 2), w: fw, h: fh };
    const ox = frame.x + border + 2 + cs;
    const oy = frame.y + border + 2 + cs;
    const colGap = 10;
    this.L = {
      w,
      h,
      pad,
      top,
      hudY,
      frame,
      cs,
      ox,
      oy,
      hole: { x: ox + (Math.floor((this.lv.w + 4) / 2) - 2 + 0.5) * cs, y: frame.y + frame.h + 13 },
      panelY,
      slotY,
      slotH,
      trayY,
      colW: (w - pad * 2 - colGap * (TRAY_COLS - 1)) / TRAY_COLS,
      colGap,
      boosterY,
      boosterH,
    };
  }

  private slotRect(i: number): Rect {
    const L = this.L;
    const cap = this.game.slotCap;
    const gap = 6;
    const sw = (L.w - L.pad * 2 - gap * (cap - 1)) / cap;
    return { x: L.pad + i * (sw + gap), y: L.slotY, w: sw, h: L.slotH };
  }

  private trayRect(col: number, row: number): Rect {
    const L = this.L;
    const x = L.pad + col * (L.colW + L.colGap);
    if (row === 0) return { x, y: L.trayY, w: L.colW, h: 46 };
    if (row === 1) return { x: x + 6, y: L.trayY + 52, w: L.colW - 12, h: 36 };
    const r2 = { x: x + 11, y: L.trayY + 93, w: L.colW - 22, h: 34 };
    return row === 2 ? r2 : { ...r2, y: r2.y + 14 };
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
      this.p.vibrate();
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

  /** 看一段激励视频,看完才执行 fn */
  private withAd(placement: AdPlacement, fn: () => void): void {
    if (this.busy) return;
    this.busy = true;
    void this.p.showRewarded(placement).then((ok) => {
      this.busy = false;
      this.p.track('ad', { level: this.levelId, placement, ok });
      if (ok) fn();
      else this.say(S.toastNoAd);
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
    const frozen = this.popup === 'intro' || this.popup === 'pause';
    if (!frozen) {
      this.acc += dt * TICK_HZ * this.progress.data.speed;
      let n = 0;
      while (this.acc >= 1 && n++ < 16) {
        g.step();
        this.acc -= 1;
      }
      if (this.acc > 4) this.acc = 0;
    }
    this.handleEvents();

    // 结束:等回家的蚂蚁走完(最多等一会儿)再弹窗
    if (this.popup === 'none' && this.mode === 'play' && !this.busy) {
      if (g.status === 'won') {
        this.endTimer += dt;
        if (g.critters.length === 0 || this.endTimer > 3) this.finishWin();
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
    for (const q of this.parts) {
      q.age += dt;
      q.vy += q.grav * dt;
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

  private finishWin(): void {
    const g = this.game;
    const stars = g.boostersUsed === 0 ? 3 : g.boostersUsed === 1 ? 2 : 1;
    this.progress.win(this.levelId, stars);
    this.p.track('level_win', { level: this.levelId, picks: g.picks, boosters: g.boostersUsed, stars, tick: g.tick, attempt: this.progress.data.attempts[this.levelId] });
    this.open('win');
    this.p.audio.play('win');
    const colors = this.lv.colors.slice(1);
    for (let i = 0; i < 70; i++) {
      this.parts.push({
        x: this.fxRng.next() * this.L.w,
        y: -10 - this.fxRng.next() * 80,
        vx: (this.fxRng.next() - 0.5) * 60,
        vy: 80 + this.fxRng.next() * 120,
        age: 0,
        life: 2.6,
        color: colors[this.fxRng.int(colors.length)],
        size: 5 + this.fxRng.next() * 4,
        grav: 90,
      });
    }
  }

  private burst(x: number, y: number, color: string, n: number, speed: number): void {
    for (let i = 0; i < n; i++) {
      const a = this.fxRng.next() * Math.PI * 2;
      const v = speed * (0.4 + this.fxRng.next() * 0.6);
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3, age: 0, life: 0.35 + this.fxRng.next() * 0.2, color, size: Math.max(2, this.L.cs * 0.28), grav: 260 });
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
          const c = this.cellCenter(e.cell);
          const color = this.lv.colors[e.c];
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
          const c = this.cellCenter(e.cell);
          this.pops.push({ cell: e.cell, color: this.lv.colors[e.c], age: 0, ice: false });
          this.burst(c.x, c.y, this.lv.colors[e.c], 6, 130);
          this.p.audio.play('zap');
          break;
        }
        case 'home':
          this.spawn.delete(e.critter.id);
          break;
        case 'crateLeave': {
          const v = this.vis.get(e.crate.id);
          if (v) {
            this.leaving.push({ r: { x: v.x, y: v.y, w: v.w, h: v.h }, color: this.lv.colors[e.crate.c], age: 0 });
            this.burst(v.x + v.w / 2, v.y + v.h / 2, this.lv.colors[e.crate.c], 8, 120);
          }
          this.vis.delete(e.crate.id);
          this.p.audio.play('leave');
          break;
        }
        case 'slotAdded':
          this.p.audio.play('reveal');
          break;
        case 'undo':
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

    drawBackground(ctx, L.w, L.h, L.hudY + 36);
    this.drawHeader(ctx);
    this.drawBoard(ctx);
    drawHole(ctx, L.hole.x, L.hole.y, 66);

    // 木头台面:窝和托盘
    drawCounter(ctx, { x: 0, y: L.panelY, w: L.w, h: L.h - L.panelY + 20 });
    drawTrayBed(ctx, { x: 6, y: L.trayY - 6, w: L.w - 12, h: L.boosterY - L.trayY + 2 });
    for (let i = 0; i < g.slotCap; i++) {
      const r = this.slotRect(i);
      drawNest(ctx, r, i >= SLOT_COUNT);
      if (this.mode === 'vacuum') this.ui.hit(`slot${i}`, r, () => this.tapSlot(i));
    }
    this.drawTray(ctx);
    this.drawSlots(ctx);
    for (const q of this.leaving) {
      const s = 1 + q.age * 1.2;
      const r = { x: q.r.x - (q.r.w * (s - 1)) / 2, y: q.r.y - (q.r.h * (s - 1)) / 2 - q.age * 30, w: q.r.w * s, h: q.r.h * s };
      drawCrate(ctx, r, { color: q.color, label: '', alpha: 1 - q.age / 0.35 }, this.t);
    }
    this.drawCritters(ctx);
    for (const q of this.parts) {
      ctx.globalAlpha = clamp(1 - q.age / q.life, 0, 1);
      ctx.fillStyle = q.color;
      ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
    }
    ctx.globalAlpha = 1;
    this.drawBoosters(ctx);
    this.drawTutor(ctx);
    if (this.toast && this.t < this.toast.until) this.drawBubble(ctx, this.toast.msg, L.w / 2, L.slotY - 22, THEME.ink, THEME.white);

    if (this.popup === 'intro') this.drawIntro(ctx);
    else if (this.popup === 'pause') this.drawPause(ctx);
    else if (this.popup === 'win') this.drawWin(ctx);
    else if (this.popup === 'stuck') this.drawStuck(ctx);
    this.ui.end();
  }

  private button(ctx: Ctx, id: string, r: Rect, kind: ButtonKind, onTap: () => void, disabled = false): boolean {
    const down = this.ui.isDown(id);
    drawButton(ctx, r, kind, down, disabled);
    if (!disabled) this.ui.hit(id, r, onTap);
    return down;
  }

  private drawHeader(ctx: Ctx): void {
    const L = this.L;
    const def = this.lv.def;
    const g = this.game;
    const d = this.progress.data;
    const back = { x: L.pad, y: L.top, w: 40, h: 40 };
    const bd = this.button(ctx, 'back', back, 'back', () => {
      this.p.audio.play('tap');
      this.open('pause');
    });
    drawIcon(ctx, 'back', back.x + 20, back.y + 18 + (bd ? 3 : 0), 20, THEME.white);
    const capsule = this.p.safeArea().capsuleLeft;
    const tx = L.pad + 50;
    ctx.font = `800 20px ${THEME.font}`;
    drawPlate(ctx, { x: tx - 8, y: L.top - 1, w: Math.min(capsule - tx - 4, Math.max(96, ctx.measureText(def.name).width + 22)), h: 42 });
    text(ctx, S.level(def.id, def.tier), tx, L.top + 10, { size: 12, color: THEME.inkSoft, align: 'left', weight: 600 });
    text(ctx, def.name, tx, L.top + 28, { size: 20, color: THEME.ink, align: 'left', weight: 800, maxW: capsule - tx - 8 });

    // 工具行
    const y = L.hudY;
    drawPlate(ctx, { x: L.pad - 4, y: y + 1, w: 96, h: 32 });
    text(ctx, S.remaining, L.pad + 2, y + 17, { size: 12, color: THEME.inkSoft, align: 'left', weight: 600 });
    text(ctx, String(g.board.remaining), L.pad + 34, y + 17, { size: 20, color: THEME.ink, align: 'left', weight: 800 });

    const sound = { x: L.w - L.pad - 38, y, w: 38, h: 34 };
    const sd = this.button(ctx, 'sound', sound, 'ghost', () => {
      d.muted = !d.muted;
      this.p.audio.setMuted(d.muted);
      this.progress.save();
      this.p.audio.play('tap');
    });
    drawIcon(ctx, d.muted ? 'mute' : 'sound', sound.x + 19, sound.y + 15 + (sd ? 3 : 0), 18);

    const speed = { x: sound.x - 8 - 66, y, w: 66, h: 34 };
    const pd = this.button(ctx, 'speed', speed, d.speed > 1 ? 'primary' : 'ghost', () => {
      d.speed = d.speed >= 3 ? 1 : d.speed + 1;
      this.progress.save();
      this.p.audio.play('tap');
    });
    text(ctx, S.speed(d.speed), speed.x + 33, speed.y + 15 + (pd ? 3 : 0), { size: 14, weight: 700 });

    const hint = { x: speed.x - 8 - 82, y, w: 82, h: 34 };
    const hd = this.button(ctx, 'hint', hint, 'ghost', () => {
      this.p.audio.play('tap');
      this.askHint();
    });
    drawIcon(ctx, 'bulb', hint.x + 18, hint.y + 15 + (hd ? 3 : 0), 16, '#e0a92e');
    text(ctx, S.hint, hint.x + 46, hint.y + 15 + (hd ? 3 : 0), { size: 14, weight: 700 });
    this.badge(ctx, hint.x + hint.w - 4, hint.y + 2, d.hints);
  }

  /** 右上角的小圆点:有库存显示数量,没有就显示“看视频”的小三角 */
  private badge(ctx: Ctx, x: number, y: number, count: number): void {
    if (!(count > 0 && drawBadgeBase(ctx, x, y, 10))) {
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, Math.PI * 2);
      ctx.fillStyle = count > 0 ? THEME.ok : '#4aa3df';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = THEME.white;
      ctx.stroke();
    }
    if (count > 0) text(ctx, String(count), x, y + 0.5, { size: 12, color: THEME.white, weight: 800 });
    else drawIcon(ctx, 'ad', x + 0.5, y, 10, THEME.white);
  }

  private drawBoard(ctx: Ctx): void {
    const L = this.L;
    const b = this.game.board;
    const pic = { x: L.ox, y: L.oy, w: b.w * L.cs, h: b.h * L.cs };
    drawFrame(ctx, L.frame, 10);
    drawTrack(ctx, pic, L.cs);
    drawBed(ctx, { x: L.ox - 2, y: L.oy - 2, w: b.w * L.cs + 4, h: b.h * L.cs + 4 });
    const cs = L.cs;
    for (let y = 0; y < b.h; y++) {
      for (let x = 0; x < b.w; x++) {
        const i = b.index(x, y);
        const c = b.color[i];
        if (c) drawCell(ctx, L.ox + x * cs, L.oy + y * cs, cs, this.lv.colors[c], b.hp[i] > 1);
      }
    }
    for (const q of this.pops) {
      const x = L.ox + b.x(q.cell) * cs;
      const y = L.oy + b.y(q.cell) * cs;
      drawCell(ctx, x, y, cs, shade(q.color, 0.35), false, 1 - q.age / 0.18);
    }
    drawPictureFrame(ctx, pic, cs);
  }

  private crateLook(cr: Crate, v: Vis): { color: string; label: string; hidden: boolean; alpha: number; dim: number } {
    return { color: this.lv.colors[cr.c], label: String(cr.n), hidden: cr.hidden, alpha: v.a, dim: v.dim };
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
        drawCrate(
          ctx,
          { x: v.x + this.shakeX(cr.id), y: v.y, w: v.w, h: v.h },
          {
            ...look,
            dim: grabbable ? 0 : this.mode === 'grab' ? 0.5 : look.dim * (1 - v.flash),
            ready: row === 0 && this.mode === 'play' && g.canPick(col) === 'ok',
            peek: row === 0 && this.mode === 'play' && g.canPick(col) === 'ok',
            highlight: grabbable || hinted || tutored ? 0.55 + 0.45 * Math.sin(this.t * 7) : 0,
          },
          this.t,
        );
        if (row < TRAY_VISIBLE_ROWS) this.ui.hit(`tray${col}_${row}`, this.trayRect(col, row), () => this.tapTray(col, row));
      }
    }
    for (let col = 0; col < g.tray.length; col++) {
      const more = g.tray[col].length - TRAY_VISIBLE_ROWS;
      if (more > 0) text(ctx, S.more(more), L.pad + col * (L.colW + L.colGap) + L.colW / 2, L.trayY + 137, { size: 11, color: '#f6e3b4', weight: 600 });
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
          peek: cr.n > 0 && v.idle <= 0.6,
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
    const r = clamp(this.L.cs * 0.46, 4.5, 10);
    for (const k of this.game.critters) {
      const pos = this.critterPos(k);
      const carry = k.carry === 1 ? this.lv.colors[k.c] : k.carry === 2 ? '#dff3ff' : null;
      drawCritter(ctx, pos.x, pos.y, r, this.lv.colors[k.c], pos.dir, this.t * 22 + k.id, carry, pos.scale);
    }
  }

  private drawBoosters(ctx: Ctx): void {
    const L = this.L;
    const gap = 8;
    const bw = (L.w - L.pad * 2 - gap * 3) / 4;
    BOOSTERS.forEach(({ kind, icon }, i) => {
      const r = { x: L.pad + i * (bw + gap), y: L.boosterY, w: bw, h: L.boosterH };
      const locked = this.levelId < BOOSTER_UNLOCK[kind];
      const active = (kind === 'grab' && this.mode === 'grab') || (kind === 'vacuum' && this.mode === 'vacuum');
      const used = kind === 'slot' && this.game.slotCap > SLOT_COUNT;
      const down = this.button(ctx, `boost_${kind}`, r, active ? 'primary' : 'tile', () => {
        this.p.audio.play('tap');
        this.useBooster(kind);
      }, locked || used);
      const dy = down ? 3 : 0;
      if (locked) {
        drawIcon(ctx, 'lock', r.x + r.w / 2, r.y + 19, 18, THEME.inkSoft);
        text(ctx, S.unlockAt(BOOSTER_UNLOCK[kind]), r.x + r.w / 2, r.y + 41, { size: 11, color: THEME.inkSoft, weight: 600 });
        return;
      }
      drawIcon(ctx, icon, r.x + r.w / 2, r.y + 19 + dy, 24, THEME.ink);
      text(ctx, active ? S.cancel : S.booster[kind].name, r.x + r.w / 2, r.y + 41 + dy, { size: 12, weight: 700, maxW: r.w - 8 });
      if (!used) this.badge(ctx, r.x + r.w - 6, r.y + 4, this.progress.data.boosters[kind]);
    });
  }

  private tutorCache = { picks: -1, col: -1 };
  private tutorCol(): number {
    if (this.tutorCache.picks !== this.game.picks) {
      this.tutorCache = { picks: this.game.picks, col: lookaheadPick(this.game, new Rng(1)) };
    }
    return this.tutorCache.col;
  }

  private drawBubble(ctx: Ctx, msg: string, x: number, y: number, bg: string, fg: string): void {
    ctx.font = `700 14px ${THEME.font}`;
    const w = Math.min(this.L.w - 24, ctx.measureText(msg).width + 28);
    fillRR(ctx, { x: x - w / 2, y: y - 16, w, h: 32 }, 16, bg);
    text(ctx, msg, x, y, { size: 14, color: fg, maxW: w - 20 });
  }

  private drawTutor(ctx: Ctx): void {
    if (this.tutor < 0 || this.popup !== 'none') return;
    const L = this.L;
    if (this.tutor === 0) {
      const col = this.tutorCol();
      if (col < 0) return;
      const r = this.trayRect(col, 0);
      const bob = Math.sin(this.t * 6) * 4;
      this.drawBubble(ctx, S.tutor1, L.w / 2, L.slotY - 22, THEME.ink, THEME.white);
      // 指着盒子的小箭头
      ctx.fillStyle = THEME.button;
      ctx.strokeStyle = THEME.ink;
      ctx.lineWidth = 2;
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
      this.drawBubble(ctx, this.tutor === 1 ? S.tutor2 : S.tutor3, L.w / 2, L.frame.y + 4, THEME.ink, THEME.white);
    }
  }

  // ───────── 弹窗 ─────────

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
      const dy = down ? 3 : 0;
      const color = b.kind === 'danger' ? THEME.white : THEME.ink;
      if (b.ad) {
        // 带小三角的按钮 = 要看一段视频
        ctx.font = `700 15px ${THEME.font}`;
        const tw = Math.min(ctx.measureText(b.label).width, bw - 40);
        drawIcon(ctx, 'ad', br.x + bw / 2 - tw / 2 - 8, br.y + 21 + dy, 12, color);
        text(ctx, b.label, br.x + bw / 2 + 8, br.y + 21 + dy, { size: 15, color, maxW: bw - 40 });
      } else text(ctx, b.label, br.x + bw / 2, br.y + 21 + dy, { size: 15, color, maxW: bw - 16 });
    });
    return 46 + gap;
  }

  private drawIntro(ctx: Ctx): void {
    const kind = this.lv.def.intro!;
    const info = S.intro[kind];
    const lines = info.body.split('\n').length;
    const r = this.panel(ctx, 30 + 40 + 70 + lines * 24 + 14 + 46);
    const cx = r.x + r.w / 2;
    let y = r.y + 34;
    text(ctx, S.newMechanic, cx, y, { size: 13, color: THEME.inkSoft, weight: 600 });
    y += 32;
    text(ctx, info.title, cx, y, { size: 26, color: '#e0891a', weight: 800 });
    y += 30;
    this.drawIntroPicture(ctx, kind, cx, y + 26);
    y += 70;
    y += paragraph(ctx, info.body, cx, y + 10, 24, { size: 14, color: THEME.ink, weight: 500, maxW: r.w - 44 });
    this.btnRow(ctx, { ...r, x: r.x + 60, w: r.w - 120 }, y + 14, [{ id: 'gotit', label: S.gotIt, kind: 'primary', onTap: () => (this.popup = 'none') }]);
    ctx.restore();
  }

  /** 说明卡上的小图:用游戏里真实的盒子和格子来画,玩家一眼认得出 */
  private drawIntroPicture(ctx: Ctx, kind: 'mystery' | 'chain' | 'ice', cx: number, cy: number): void {
    const colors = this.lv.colors;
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
    const r = this.panel(ctx, 40 + 4 * 56 + 24);
    const cx = r.x + r.w / 2;
    text(ctx, S.paused, cx, r.y + 40, { size: 22, weight: 800 });
    let y = r.y + 72;
    const d = this.progress.data;
    y += this.btnRow(ctx, r, y, [{ id: 'resume', label: S.resume, kind: 'primary', onTap: () => (this.popup = 'none') }]);
    y += this.btnRow(ctx, r, y, [{ id: 'restart', label: S.restart, kind: 'ghost', onTap: () => this.load(this.levelId) }]);
    const nav: Btn[] = [];
    const prev = this.levels[this.idx - 1];
    const next = this.levels[this.idx + 1];
    if (prev) nav.push({ id: 'prev', label: S.prevLevel, kind: 'ghost', onTap: () => this.load(prev.id) });
    if (next && this.progress.canPlay(next.id)) nav.push({ id: 'next', label: S.nextLevel, kind: 'ghost', onTap: () => this.load(next.id) });
    if (nav.length) y += this.btnRow(ctx, r, y, nav);
    y += this.btnRow(ctx, r, y, [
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
    ]);
    text(ctx, S.version(VERSION), cx, y + 10, { size: 13, color: THEME.inkSoft, weight: 600 });
    ctx.restore();
  }

  private drawWin(ctx: Ctx): void {
    const g = this.game;
    const next = this.levels[this.idx + 1];
    const stars = g.boostersUsed === 0 ? 3 : g.boostersUsed === 1 ? 2 : 1;
    const r = this.panel(ctx, 210);
    const cx = r.x + r.w / 2;
    text(ctx, S.winTitle, cx, r.y + 42, { size: 28, color: '#e0891a', weight: 800 });
    for (let i = 0; i < 3; i++) {
      const pop = easeOut(clamp((this.popupAge - 0.15 - i * 0.18) / 0.2, 0, 1));
      drawStar(ctx, cx + (i - 1) * 56, r.y + 96 - (i === 1 ? 8 : 0), 22 * (i < stars ? 0.6 + 0.4 * pop : 1), i < stars && pop > 0);
    }
    text(ctx, `${S.winPicks(g.picks)} · ${g.boostersUsed ? S.winBooster(g.boostersUsed) : S.winNoBooster}`, cx, r.y + 142, { size: 13, color: THEME.inkSoft, weight: 600, maxW: r.w - 40 });
    const btns: Btn[] = [{ id: 'again', label: S.again, kind: 'ghost', onTap: () => this.load(this.levelId) }];
    if (next) btns.push({ id: 'next', label: S.nextLevel, kind: 'primary', onTap: () => this.load(next.id) });
    else text(ctx, S.allDone, cx, r.y + 164, { size: 12, color: THEME.inkSoft, weight: 600 });
    this.btnRow(ctx, r, r.y + 182, btns);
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
    if (g.slotCap === SLOT_COUNT) rows.push([{ id: 'sslot', label: S.stuckSlot, kind: 'primary', ad: inv.slot <= 0, onTap: () => this.useBooster('slot') }]);
    rows.push([{ id: 'svac', label: S.stuckVacuum, kind: 'primary', ad: inv.vacuum <= 0, onTap: () => this.useBooster('vacuum') }]);
    rows.push([{ id: 'sbar', label: S.stuckBarrage, kind: 'primary', ad: inv.barrage <= 0, onTap: () => this.useBooster('barrage') }]);

    const r = this.panel(ctx, 118 + rows.length * 56);
    const cx = r.x + r.w / 2;
    text(ctx, S.stuckKicker, cx, r.y + 32, { size: 13, color: THEME.inkSoft, weight: 600 });
    text(ctx, S.stuckTitle, cx, r.y + 64, { size: 26, color: THEME.danger, weight: 800 });
    text(ctx, S.stuckBody, cx, r.y + 100, { size: 13, color: THEME.ink, weight: 500, maxW: r.w - 40 });
    let y = r.y + 128;
    for (const row of rows) y += this.btnRow(ctx, r, y, row);
    ctx.restore();
  }
}
