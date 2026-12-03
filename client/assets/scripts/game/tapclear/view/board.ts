// 示例玩法的场地（玩法块，换玩法时整块替换）：立体方块 + 单独一层软影子 + 全套反馈链（docs/polish.md）。
//   点下：方块立刻压扁、轻震、轻“嗒”；点不了：只摇那一块 + 红闪，不惩罚
//   消除：命中停顿（大组）→ 从点的那格往外一圈圈波浪（每格 30 毫秒）先鼓一下再缩没 → 碎屑 + 闪光 → 目标飞向顶栏、到了计数器跳一下
//   落下：加速下落、按列错峰、落地以底边为轴压扁回弹；顶上补的块从棋盘外落进来（遮罩裁掉）
//   炸弹：大组合成（其余块吸向中心）、点了 3×3 爆开：光环 + 柔光 + 震屏 + 碎屑
// 逻辑在 game/rules（瞬间完成），这里只播事件；格子→节点的对应关系当场更新，动画追着走，所以连点不丢输入。
import { Color, EventTouch, Mask, Node, Sprite, UITransform, Vec3, tween } from 'cc';
import type { BotSkill, GameEvent, RoundResult } from '../../../core/gameplay';
import * as E from '../../../core/fx/easing';
import { fallDuration, waveDelay } from '../../../core/fx/path';
import { feedback } from '../../../ui/feedback';
import * as fx from '../../../ui/fx';
import type { GameHost, GameView, GoalView } from '../../../ui/gameHost';
import { box, img, slice } from '../../../ui/kit';
import { jiggle, land, onTick, opacityOf, press, release, stopSpring, toLocal } from '../../../ui/motion';
import { pieceInt } from '../../../ui/theme';
import { chooseMove } from '../rules/bot';
import { groupAt, hintScore, isColor, legalMoves, newState, result, revive, rngStep, tap, useHammer, useMoves, useShuffle } from '../rules/rules';
import { BOMB, CRATE, VOID, type DemoLevel, type DemoState, type GoalState } from '../rules/types';

interface Piece {
  node: Node;
  shadow: Node;
  c: number;
}

const WHITE = new Color(255, 255, 255, 255);
const FLASH_RED = new Color(255, 150, 150, 255);
const CRATE_COLOR = 0xc98a4b;

function frameOf(c: number): string {
  if (c === CRATE) return 'game/p_crate';
  if (c === BOMB) return 'game/p_bomb';
  return `game/p_${c}`;
}

/** 0xRRGGBB → Color（特效颜色） */
function col(i: number): Color {
  return new Color((i >> 16) & 255, (i >> 8) & 255, i & 255, 255);
}

export class DemoBoard implements GameView {
  readonly node: Node;
  private s: DemoState;
  private cell = 80;
  private pieces: (Piece | null)[] = [];
  private shadows: Node;
  private layer: Node;
  private animEnd = 0;
  private clock = 0;
  private downAt = -1;
  private pendingSkill: { id: string; done: () => void } | null = null;
  private botRng = 0x51ed27;
  private readonly T: Record<string, number>;
  /** 这一局消掉了几块（每日任务「消除」） */
  private clearedCount = 0;

  constructor(private readonly host: GameHost, private readonly level: DemoLevel) {
    this.T = host.tuning as Record<string, number>;
    this.s = newState(level);
    const a = host.area;
    const pad = this.T.boardPad ?? 16;
    this.cell = Math.floor(Math.min(this.T.cellMax ?? 92, (a.w - pad * 2) / level.w, (a.h - pad * 2) / level.h));
    const bw = level.w * this.cell + pad * 2;
    const bh = level.h * this.cell + pad * 2;
    this.node = box('board', host.stage, bw, bh);
    this.node.setPosition(a.x, a.y, 0);
    slice(this.node, 'game/board', bw, bh, 'bg');
    const cells = box('cells', this.node);
    for (let i = 0; i < this.s.cells.length; i++) {
      if (this.s.cells[i] === VOID) continue;
      const p = this.pos(i);
      const c = slice(cells, 'game/cell', this.cell - 4, this.cell - 4, 'cell');
      c.setPosition(p.x, p.y, 0);
    }
    // 遮罩：顶上补的块从棋盘外落进来时裁掉（底下和两边多留一点给软影子）
    const clip = box('clip', this.node, level.w * this.cell + 8, level.h * this.cell + 4);
    clip.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
    this.shadows = box('shadows', clip);
    // 影子整层统一透明度：重叠处不会越叠越黑（docs/polish.md 第 1 节）
    opacityOf(this.shadows).opacity = 110;
    this.layer = box('pieces', clip);
    for (let i = 0; i < this.s.cells.length; i++) this.pieces.push(this.isPiece(this.s.cells[i]) ? this.makePiece(i, this.s.cells[i]) : null);
    this.node.on(Node.EventType.TOUCH_START, (e: EventTouch) => this.onDown(e));
    this.node.on(Node.EventType.TOUCH_END, (e: EventTouch) => this.onUp(e));
    this.node.on(Node.EventType.TOUCH_CANCEL, () => this.onCancel());
    // 影子跟着方块走（单独一层、画在所有方块下面）
    onTick((dt) => {
      if (!this.node.isValid) return false;
      this.clock += dt;
      const k = this.cell;
      for (const p of this.allPieces()) {
        const n = p.node;
        p.shadow.active = n.active;
        p.shadow.setPosition(n.position.x + k * 0.05, n.position.y - k * 0.09, 0);
        p.shadow.setScale(n.scale.x, n.scale.y, 1);
      }
      return true;
    });
  }

  // ---------------------------------------------------------------- 布局

  private pos(i: number): { x: number; y: number } {
    const x = i % this.s.w;
    const y = (i - x) / this.s.w;
    return { x: (x - (this.s.w - 1) / 2) * this.cell, y: ((this.s.h - 1) / 2 - y) * this.cell };
  }

  private isPiece(c: number): boolean {
    return isColor(c) || c === CRATE || c === BOMB;
  }

  private makePiece(i: number, c: number, y?: number): Piece {
    const sz = this.cell * 0.98;
    const shadow = img(this.shadows, 'game/p_shadow', this.cell * 1.18, this.cell * 1.18, 'sh');
    const node = img(this.layer, frameOf(c), sz, sz, 'p');
    const p = this.pos(i);
    node.setPosition(p.x, y ?? p.y, 0);
    shadow.setPosition(p.x, (y ?? p.y) - this.cell * 0.09, 0);
    return { node, shadow, c };
  }

  private allPieces(): Piece[] {
    const out: Piece[] = [];
    for (const p of this.pieces) if (p) out.push(p);
    for (const p of this.leaving) out.push(p);
    return out;
  }

  /** 正在消失的方块（影子也要跟着） */
  private leaving: Piece[] = [];

  private kill(p: Piece): void {
    this.leaving.push(p);
  }

  private remove(p: Piece): void {
    const i = this.leaving.indexOf(p);
    if (i >= 0) this.leaving.splice(i, 1);
    p.node.destroy();
    p.shadow.destroy();
  }

  private cellAt(e: EventTouch): number {
    const t = this.node.getComponent(UITransform) as UITransform;
    const ui = e.getUILocation();
    const v = t.convertToNodeSpaceAR(new Vec3(ui.x, ui.y, 0));
    const x = Math.floor(v.x / this.cell + this.s.w / 2);
    const y = Math.floor(this.s.h / 2 - v.y / this.cell);
    if (x < 0 || y < 0 || x >= this.s.w || y >= this.s.h) return -1;
    return y * this.s.w + x;
  }

  /** stage 坐标（粒子层用） */
  private stagePos(i: number): { x: number; y: number } {
    const p = this.pos(i);
    return { x: this.node.position.x + p.x, y: this.node.position.y + p.y };
  }

  private mark(t: number): void {
    this.animEnd = Math.max(this.animEnd, this.clock + t);
  }

  // ---------------------------------------------------------------- 输入

  private onDown(e: EventTouch): void {
    if (this.host.isPaused() || this.s.status !== 'playing') return;
    const i = this.cellAt(e);
    this.downAt = i;
    const p = i >= 0 ? this.pieces[i] : null;
    if (!p) return;
    // 0.05 秒内的按下反馈：压扁 + 轻嗒 + 轻震
    press(p.node, (this.T.pressScale ?? 0.9) > 0 ? 0.12 : 0);
    feedback('tap');
  }

  private onUp(e: EventTouch): void {
    const i = this.downAt;
    this.downAt = -1;
    const p = i >= 0 ? this.pieces[i] : null;
    if (p) release(p.node, -3);
    if (i < 0 || this.host.isPaused() || this.s.status !== 'playing') return;
    if (this.cellAt(e) !== i) return;
    this.act(i);
  }

  private onCancel(): void {
    const p = this.downAt >= 0 ? this.pieces[this.downAt] : null;
    if (p) release(p.node, 0);
    this.downAt = -1;
  }

  private act(i: number): void {
    if (this.pendingSkill?.id === 'hammer') return this.hammerAt(i);
    const ev = tap(this.s, i);
    if (ev.length === 0) return this.reject(i);
    this.play(ev, i);
    this.host.onEvents(ev, true);
  }

  /** 点不了：只摇那一块 + 红闪 0.3 秒（不震整屏、不弹窗） */
  private reject(i: number): void {
    const p = this.pieces[i];
    feedback('reject');
    if (!p) return;
    fx.shake(p.node, 7);
    const sp = p.node.getComponent(Sprite) as Sprite;
    sp.color = FLASH_RED;
    fx.delay(p.node, 0.16, () => (sp.color = WHITE));
  }

  // ---------------------------------------------------------------- 播事件

  private play(ev: GameEvent[], origin: number): void {
    let t = 0;
    let clearEnd = 0;
    for (const e of ev) {
      switch (e.type) {
        case 'clear': {
          const cells = e.cells as { i: number; c: number }[];
          this.clearedCount += cells.length;
          const size = e.size as number;
          const big = this.level.special > 0 && size >= this.level.special;
          const spec = feedback(big ? 'big' : 'success', Math.min(1, size / 12), this.host.stage);
          t = spec.hitStop;
          const end = this.popCells(cells, e.origin as number, t, e.hammer === true ? 0 : 1);
          clearEnd = Math.max(clearEnd, end);
          if (size >= (this.T.comboAt ?? 5)) this.host.hit(this.worldOf(e.origin as number), Math.min(1, size / 12));
          break;
        }
        case 'blast': {
          const i = e.i as number;
          const p = this.pieces[i];
          const sp = this.stagePos(i);
          const at = Math.max(t, clearEnd - 0.05);
          fx.delay(this.node, at, () => {
            feedback('big', 0.8, this.host.stage);
            fx.ring(this.host.fly, sp.x, sp.y, this.cell * 0.5, this.cell * 2.2, col(0xfff3b0), 0.42);
            fx.glowPop(this.host.fly, sp.x, sp.y, this.cell * 1.6, col(0xfff6d0), 0.3);
            fx.sparkle(this.host.fly, sp.x, sp.y, 6, this.cell, undefined, this.cell * 0.4);
          });
          if (p) {
            this.pieces[i] = null;
            this.kill(p);
            fx.delay(this.node, at, () => this.popOutPiece(p, 0));
          }
          const end = this.popCells(e.cells as { i: number; c: number }[], i, at + 0.04, 1);
          clearEnd = Math.max(clearEnd, end);
          this.host.hit(this.worldOf(i), 0.8);
          break;
        }
        case 'break': {
          const i = e.i as number;
          const p = this.pieces[i];
          if (!p) break;
          this.pieces[i] = null;
          this.kill(p);
          const at = Math.max(t + 0.05, clearEnd - 0.12);
          const sp = this.stagePos(i);
          fx.delay(this.node, at, () => {
            this.popOutPiece(p, 0);
            fx.sparkle(this.host.fly, sp.x, sp.y, 6, this.cell * 0.9, col(CRATE_COLOR), this.cell * 0.24);
            fx.ripple(this.host.fly, sp.x, sp.y - this.cell * 0.3, this.cell * 0.8);
          });
          this.flyToGoal(-1, i, at, 1);
          clearEnd = Math.max(clearEnd, at + 0.2);
          break;
        }
        case 'special': {
          const i = e.i as number;
          const at = Math.max(t, clearEnd - 0.06);
          const p = this.makePiece(i, BOMB);
          p.node.active = false;
          this.pieces[i] = p;
          fx.delay(this.node, at, () => {
            p.node.active = true;
            fx.popIn(p.node, 0, 0.32);
            const sp = this.stagePos(i);
            fx.ring(this.host.fly, sp.x, sp.y, this.cell * 0.3, this.cell * 1.3, undefined, 0.35);
            fx.sparkle(this.host.fly, sp.x, sp.y, 4, this.cell * 0.5, undefined, this.cell * 0.35);
          });
          clearEnd = Math.max(clearEnd, at + 0.1);
          break;
        }
        case 'fall':
          clearEnd = this.fall(e.falls as { from: number; to: number }[], e.spawns as { i: number; c: number; drop: number }[], Math.max(t, clearEnd));
          break;
        case 'shuffle':
          this.shuffleAnim(e.moves as { from: number; to: number }[], Math.max(t, clearEnd));
          clearEnd = Math.max(t, clearEnd) + 0.55;
          break;
      }
    }
    this.mark(clearEnd + 0.05);
    void origin;
  }

  /** 一组方块按离 origin 的距离波浪式消失：先鼓一下（变亮）再缩没；碎屑 + 闪光；收集的飞向目标 */
  private popCells(cells: { i: number; c: number }[], origin: number, t0: number, flyK: number): number {
    const o = this.pos(origin);
    const step = this.T.waveStep ?? 0.03;
    let end = t0;
    const goal = this.goalIndexOf(cells[0]?.c ?? -1);
    const flyMax = this.T.flyMax ?? 8;
    const flyers = goal >= 0 && flyK > 0 ? Math.min(flyMax, cells.length) : 0;
    let given = 0;
    cells.forEach((cc, n) => {
      const p = this.pieces[cc.i];
      const d = t0 + waveDelay(this.pos(cc.i), o, step, this.cell);
      end = Math.max(end, d + (this.T.popIn ?? 0.07) + (this.T.popOut ?? 0.16));
      if (p) {
        this.pieces[cc.i] = null;
        this.kill(p);
        fx.delay(this.node, d, () => this.popOutPiece(p, cc.c));
      }
      if (n < flyers) {
        // 目标飞向顶栏：数量分给前几个飞的，最后一个到时正好对上
        const amount = n === flyers - 1 ? cells.length - given : Math.floor(cells.length / flyers);
        given += amount;
        this.flyToGoal(goal, cc.i, d + 0.06, amount);
      }
    });
    return end;
  }

  private popOutPiece(p: Piece, c: number): void {
    if (!p.node.isValid) return;
    const sp = { x: this.node.position.x + p.node.position.x, y: this.node.position.y + p.node.position.y };
    stopSpring(p.node);
    const grow = this.T.popGrow ?? 1.12;
    const s = p.node.scale.x || 1;
    (p.node.getComponent(Sprite) as Sprite).color = new Color(255, 255, 240, 255);
    tween(p.node)
      .to(this.T.popIn ?? 0.07, { scale: new Vec3(s * grow, s * grow, 1) }, { easing: E.outQuad })
      .call(() => {
        if (isColor(c)) {
          fx.sparkle(this.host.fly, sp.x, sp.y, 4, this.cell * 0.7, col(pieceInt(c)), this.cell * 0.22);
        }
      })
      .to(this.T.popOut ?? 0.16, { scale: new Vec3(0.05, 0.05, 1) }, { easing: E.inBack(1.6) })
      .call(() => this.remove(p))
      .start();
  }

  private goalIndexOf(c: number): number {
    return this.s.goals.findIndex((g) => g.kind === 'color' && g.color === c);
  }

  private worldOf(i: number): Vec3 {
    const p = this.pos(i);
    const t = this.node.getComponent(UITransform) as UITransform;
    return t.convertToWorldSpaceAR(new Vec3(p.x, p.y, 0));
  }

  /** 一个收集物从格子飞向顶栏的目标（goal = -1：找木箱目标） */
  private flyToGoal(goal: number, i: number, delay: number, amount: number): void {
    const gi = goal >= 0 ? goal : this.s.goals.findIndex((g) => g.kind === 'crate');
    if (gi < 0) return;
    const anchor = this.host.goalAnchor(gi);
    if (!anchor) return;
    const g = this.s.goals[gi];
    const icon = g.kind === 'crate' ? 'game/p_crate' : `game/p_${g.color}`;
    const fly = this.host.fly;
    fx.delay(this.node, delay, () => {
      const n = img(fly, icon, this.cell * 0.78, this.cell * 0.78, 'fly');
      const from = toLocal(fly, this.worldOf(i));
      n.setPosition(from.x, from.y, 0);
      const to = toLocal(fly, anchor);
      // 飞向目标：果园 fx.flyArc（弧线 + 边飞边缩小），和排序玩法收盆飞花廊同一套
      fx.flyArc(n, to.x, to.y, this.T.flySeconds ?? 0.55, 90 + (i % 3) * 20, 'quadInOut', () => {
        n.destroy();
        this.host.goalHit(gi, amount);
      }, 0.7);
    });
  }

  /** 落下：加速下落（inQuad），按列错峰，落地以底边为轴压扁回弹；新块从棋盘上面落进来 */
  private fall(falls: { from: number; to: number }[], spawns: { i: number; c: number; drop: number }[], t0: number): number {
    let end = t0;
    const per = this.T.fallPerCell ?? 0.065;
    const min = this.T.fallMin ?? 0.16;
    const moved = new Map<number, Piece>();
    for (const f of falls) {
      const p = this.pieces[f.from];
      if (p) moved.set(f.from, p);
    }
    for (const f of falls) this.pieces[f.from] = null;
    for (const f of falls) {
      const p = moved.get(f.from);
      if (!p) continue;
      this.pieces[f.to] = p;
      const cells = Math.round((this.pos(f.from).y - this.pos(f.to).y) / this.cell);
      const col = f.to % this.s.w;
      const d = t0 + col * 0.012;
      const dur = fallDuration(cells, per, min);
      end = Math.max(end, d + dur + 0.1);
      this.dropTo(p, f.to, d, dur, cells);
    }
    const topY = this.pos(0).y;
    for (const sp of spawns) {
      const p = this.makePiece(sp.i, sp.c, topY + sp.drop * this.cell + this.cell * 0.2);
      this.pieces[sp.i] = p;
      const target = this.pos(sp.i);
      const cells = Math.round((p.node.position.y - target.y) / this.cell);
      const col = sp.i % this.s.w;
      const d = t0 + col * 0.012 + (this.T.spawnGap ?? 0.035);
      const dur = fallDuration(cells, per, min);
      end = Math.max(end, d + dur + 0.1);
      this.dropTo(p, sp.i, d, dur, cells);
    }
    return end;
  }

  private dropTo(p: Piece, to: number, delay: number, dur: number, cells: number): void {
    const t = this.pos(to);
    tween(p.node)
      .delay(delay)
      .call(() => stopSpring(p.node))
      .to(dur, { position: new Vec3(t.x, t.y, 0) }, { easing: E.inQuad })
      .call(() => {
        if (!p.node.isValid) return;
        // 落得越远压得越扁（最多 landSquash）
        land(p.node, t.y, Math.min(this.T.landSquash ?? 0.22, 0.08 + cells * 0.04));
      })
      .start();
  }

  private shuffleAnim(moves: { from: number; to: number }[], t0: number): void {
    const old = this.pieces.slice();
    const next = this.pieces.slice();
    for (const m of moves) next[m.to] = old[m.from];
    this.pieces = next;
    moves.forEach((m, n) => {
      const p = this.pieces[m.to];
      if (!p) return;
      const t = this.pos(m.to);
      tween(p.node)
        .delay(t0 + (n % 8) * 0.02)
        .to(0.18, { scale: new Vec3(0.75, 0.75, 1) }, { easing: E.outQuad })
        .to(0.32, { position: new Vec3(t.x, t.y, 0), scale: new Vec3(1, 1, 1) }, { easing: E.outBack(1.4) })
        .start();
    });
    feedback('success', 0.3);
  }

  // ---------------------------------------------------------------- GameView

  start(intro: boolean): void {
    if (!intro) return;
    // 入场：从下往上一排排落进来，按列错峰，落地压扁回弹
    fx.popIn(this.node.getChildByName('bg') as Node, 0, 0.35);
    const stagger = this.T.introStagger ?? 0.018;
    for (let i = 0; i < this.pieces.length; i++) {
      const p = this.pieces[i];
      if (!p) continue;
      const x = i % this.s.w;
      const y = (i - x) / this.s.w;
      const t = this.pos(i);
      p.node.setPosition(t.x, t.y + this.cell * (this.s.h + 1), 0);
      const d = 0.15 + (this.s.h - 1 - y) * stagger * 3 + x * stagger;
      this.dropTo(p, i, d, 0.42, 4);
    }
    this.mark(0.15 + this.s.h * stagger * 3 + this.s.w * stagger + 0.6);
  }

  status(): 'playing' | 'won' | 'lost' {
    return this.s.status;
  }

  counter(): number {
    return this.s.movesLeft;
  }

  goals(): GoalView[] {
    return goalViews(this.s.goals);
  }

  result(): RoundResult {
    return result(this.s);
  }

  cleared(): number {
    return this.clearedCount;
  }

  revive(): void {
    const ev = revive(this.s);
    this.host.onEvents(ev, false);
  }

  useSkill(id: string, onUsed: () => void): string | null {
    if (this.s.status !== 'playing') return 'UI_SKILL_NO_EFFECT';
    if (id === 'hammer') {
      this.pendingSkill = { id, done: onUsed };
      this.host.targetHint('SKILL_TARGET_HAMMER');
      return 'target';
    }
    if (id === 'shuffle') {
      const ev = useShuffle(this.s);
      if (ev.length === 0) return 'UI_SKILL_NO_EFFECT';
      onUsed();
      this.play(ev, -1);
      this.host.onEvents(ev, false);
      return null;
    }
    if (id === 'moves') {
      const ev = useMoves(this.s, this.T.skillMoves ?? 5);
      if (ev.length === 0) return 'UI_SKILL_NO_EFFECT';
      onUsed();
      feedback('success', 0.5);
      this.host.onEvents(ev, false);
      return null;
    }
    return 'UI_SKILL_NO_EFFECT';
  }

  cancelSkill(): void {
    this.pendingSkill = null;
    this.host.targetHint(null);
  }

  /** 锤子：从上面砸下来（先举起、再砸），砸中那一下震屏 + 碎屑 */
  private hammerAt(i: number): void {
    const skill = this.pendingSkill;
    if (!skill) return;
    const ev = useHammer(this.s, i);
    if (ev.length === 0) return this.reject(i);
    this.pendingSkill = null;
    this.host.targetHint(null);
    skill.done();
    const t = this.pos(i);
    const h = img(this.layer.parent?.parent ?? this.node, 'icon/skill_hammer', this.cell * 1.3, this.cell * 1.3, 'hammer');
    h.setPosition(t.x + this.cell * 0.8, t.y + this.cell * 1.4, 0);
    h.angle = -30;
    tween(h)
      .to(0.16, { angle: -55, position: new Vec3(t.x + this.cell * 0.9, t.y + this.cell * 1.6, 0) }, { easing: E.outQuad })
      .to(0.1, { angle: 20, position: new Vec3(t.x + this.cell * 0.3, t.y + this.cell * 0.4, 0) }, { easing: E.inQuad })
      .call(() => {
        feedback('big', 0.4, this.host.stage);
        this.play(ev, i);
        this.host.onEvents(ev, false);
      })
      .to(0.18, { scale: new Vec3(0.6, 0.6, 1) })
      .call(() => h.destroy())
      .start();
  }

  hint(): void {
    if (this.s.status !== 'playing') return;
    let best = -1;
    let bv = -Infinity;
    for (const m of legalMoves(this.s)) {
      const v = hintScore(this.s, m);
      if (v > bv) {
        bv = v;
        best = m;
      }
    }
    if (best < 0) return;
    const cells = this.s.cells[best] === BOMB ? [best] : groupAt(this.s, best);
    cells.forEach((k, n) => {
      const p = this.pieces[k];
      if (p) fx.delay(p.node, n * 0.04, () => jiggle(p.node, 5));
    });
  }

  botStep(skill: BotSkill): boolean {
    if (this.s.status !== 'playing') return false;
    const r = (): number => {
      const [a, v] = rngStep(this.botRng);
      this.botRng = a;
      return v;
    };
    const m = chooseMove(this.s, skill, r);
    if (m < 0) return false;
    const p = this.pieces[m];
    if (p) {
      press(p.node, 0.12);
      fx.delay(p.node, 0.08, () => release(p.node, -3));
    }
    this.act(m);
    return true;
  }

  busy(): boolean {
    return this.clock < this.animEnd;
  }

  snapshot(): unknown {
    const s = this.s;
    return { cells: s.cells.slice(), movesLeft: s.movesLeft, goals: s.goals.map((g) => ({ ...g })), rng: s.rng, steps: s.steps, revived: s.revived, status: s.status };
  }

  restore(snap: unknown): void {
    const o = snap as Partial<DemoState>;
    if (!o || !Array.isArray(o.cells) || o.cells.length !== this.s.cells.length) return;
    this.s.cells = o.cells.slice();
    this.s.movesLeft = o.movesLeft ?? this.s.movesLeft;
    if (Array.isArray(o.goals) && o.goals.length === this.s.goals.length) this.s.goals = o.goals.map((g) => ({ ...g }));
    this.s.rng = o.rng ?? this.s.rng;
    this.s.steps = o.steps ?? 0;
    this.s.revived = o.revived ?? 0;
    this.s.status = 'playing';
    for (const p of this.pieces) if (p) {
      p.node.destroy();
      p.shadow.destroy();
    }
    this.pieces = this.s.cells.map((c, i) => (this.isPiece(c) ? this.makePiece(i, c) : null));
  }

  steps(): number {
    return this.s.steps;
  }

  destroy(): void {
    this.node.destroy();
  }
}

/** 目标 → 顶栏的样子（图标、要多少、拿了多少） */
export function goalViews(goals: GoalState[]): GoalView[] {
  return goals.map((g) => ({ icon: g.kind === 'crate' ? 'game/p_crate' : `game/p_${g.color}`, tint: null, need: g.need, got: g.got }));
}

/** 给首页、说明配图用：一颗方块 */
export function pieceImg(parent: Node, c: number, s: number): Node {
  return img(parent, frameOf(c), s, s, 'piece');
}
