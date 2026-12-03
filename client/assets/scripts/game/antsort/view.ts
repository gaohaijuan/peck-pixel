// 蚂蚁搬糖的场地（玩法块界面，docs/gameplay-block.md 2.2）：画框里的方糖画、门洞、窝、托盘、蚂蚁。
// 规则在 rules/（纯逻辑、固定步长）；这里每帧按真实时间推进同一个 Game，只播它吐出来的事件。
// 性能（0.2.7 在红米上卡顿发烫的教训，legacy/PAUSED.md）：
//   - 不操作、没有蚂蚁在路上时一个 tick 都不算，每帧只做一次判断；
//   - 方糖、盒子、窝都是静态节点，只在事件发生时增删、挪动；每帧只更新路上的蚂蚁；
//   - 所有图都在 ui/game 一个目录里（同一张动态图集，合批），不用阴影模糊、不用滤镜。
import { Color, Label, Node, Sprite, Vec3, tween } from 'cc';
import type { BotSkill, RoundResult } from '../../core/gameplay';
import { feedback } from '../../ui/feedback';
import * as fx from '../../ui/fx';
import type { GameHost, GameView, GoalView } from '../../ui/gameHost';
import { at, box, img, slice, text } from '../../ui/kit';
import { jiggle } from '../../ui/motion';
import { pieceColor } from '../../ui/theme';
import { cautiousPick, lookaheadPick, randomPick } from './rules/bots';
import { rc } from './rules/config';
import { Game } from './rules/game';
import { compileLevel } from './rules/level';
import { result as roundResult, revive as reviveRules, toShellEvents } from './rules/index';
import { Rng } from './rules/rng';
import type { AntLevel, CoreEvent, Crate, Critter } from './rules/types';

interface Tuning {
  cellMax: number;
  frameK: number;
  picShare: number;
  nestS: number;
  boxW: number;
  boxH: number;
  boxGap: number;
  rowGap: number;
  antK: number;
  pickFly: number;
  popOut: number;
  maxTicksPerFrame: number;
}

const WHITE = new Color(255, 255, 255, 255);
const RED = new Color(255, 150, 150, 255);

interface CrateNode {
  node: Node;
  label: Label;
  shown: number;
  hidden: boolean;
}

interface AntNode {
  node: Node;
  crumb: Node;
  from: { x: number; y: number };
}

/** 颜色编号（1 起）→ 方糖图 */
const cubeOf = (c: number): string => `game/a_cube_${c - 1}`;

export class AntField implements GameView {
  readonly node: Node;
  private g: Game;
  private readonly T: Tuning;
  private readonly hz: number;
  private cell = 30;
  /** 画板下标（含两圈跑道/墙）→ 场地坐标的换算 */
  private ox = 0;
  private oy = 0;
  private cells = new Map<number, Node>();
  private crates = new Map<number, CrateNode>();
  private ants = new Map<number, AntNode>();
  private nests: Node[] = [];
  private nestPos: { x: number; y: number }[] = [];
  private gatePos = { x: 0, y: 0 };
  private trayTop = 0;
  private layerCells: Node;
  private layerNests: Node;
  private layerCrates: Node;
  private layerAnts: Node;
  private acc = 0;
  /** 刚操作过：哪怕看上去安静，也要再算一拍（堵住的判定在 step 里） */
  private dirty = true;
  private clock = 0;
  private animEnd = 0;
  private removed = 0;
  private readonly botRng: Rng;

  constructor(private readonly host: GameHost, private readonly level: AntLevel) {
    this.T = host.tuning as unknown as Tuning;
    this.hz = rc().tickHz;
    this.g = new Game(compileLevel(level));
    this.botRng = new Rng((level.seed ^ 0x2545f491) >>> 0);
    this.node = box('antField', host.stage, host.area.w, host.area.h);
    at(this.node, host.area.x, host.area.y);
    this.layout();
    this.buildFrame();
    this.layerNests = box('nests', this.node);
    this.layerCrates = box('crates', this.node);
    this.layerCells = box('cells', this.node);
    this.layerAnts = box('ants', this.node);
    this.buildCells();
    this.buildNests();
    this.syncCrates(false);
  }

  // ---------------------------------------------------------------- 布局

  private get b() {
    return this.g.board;
  }

  /** 从下往上：托盘（固定高）、窝，剩下的给画框（含一圈跑道）；地方不够时盒子和窝一起按比例缩 */
  private layout(): void {
    const a = this.host.area;
    const T = this.T;
    const vis = rc().trayVisibleRows;
    const trayH0 = vis * T.boxH + (vis - 1) * T.rowGap + T.boxH * 0.35;
    const nestH0 = T.nestS * 1.2;
    this.ui = Math.min(1, (a.h * (1 - T.picShare)) / (trayH0 + nestH0), a.w / (rc().trayCols * (T.boxW + T.boxGap)));
    const trayH = trayH0 * this.ui;
    const nestH = nestH0 * this.ui;
    const bottom = -a.h / 2;
    this.trayTop = bottom + trayH;
    this.nestY = this.trayTop + nestH / 2;
    const picTop = a.h / 2;
    const picBottom = this.trayTop + nestH;
    const picH = picTop - picBottom;
    const cols = this.b.w + 2;
    const rows = this.b.h + 2;
    const border = T.frameK;
    this.cell = Math.max(8, Math.floor(Math.min(T.cellMax, a.w / (cols + border * 2), picH / (rows + border * 2 + 0.8))));
    const k = this.cell;
    const frameH = (rows + border * 2) * k;
    // 画框在剩下的地方里靠下放（门洞挨着窝），上面空出来的给顶栏留呼吸
    const frameTop = picBottom + k * 0.8 + frameH;
    // 跑道格 (x=-1, y=-1) 的中心
    this.ox = -((cols - 1) / 2) * k;
    this.oy = frameTop - border * k - k / 2;
    const g = this.cellPos(this.b.gate);
    this.gatePos = { x: g.x, y: g.y - k * (border + 0.6) };
  }

  /** 盒子、窝的缩放（地方不够时 < 1） */
  private ui = 1;
  private nestY = 0;

  /** 画板下标 → 场地坐标（跑道格也能算） */
  private cellPos(i: number): { x: number; y: number } {
    const x = this.b.x(i);
    const y = this.b.y(i);
    return { x: this.ox + (x + 1) * this.cell, y: this.oy - (y + 1) * this.cell };
  }

  private buildFrame(): void {
    const k = this.cell;
    const cols = this.b.w + 2;
    const rows = this.b.h + 2;
    const fw = (cols + this.T.frameK * 2) * k;
    const fh = (rows + this.T.frameK * 2) * k;
    const cx = this.ox + k * ((cols - 1) / 2);
    const cy = this.oy - k * ((rows - 1) / 2);
    const f = slice(this.node, 'game/a_frame', fw, fh, 'frame');
    at(f, cx, cy);
    const gate = img(this.node, 'game/a_gate', k * 3.2, k * 2.5, 'gate');
    at(gate, this.gatePos.x, this.oy - (rows - 1) * k - k * (this.T.frameK - 0.2));
  }

  private buildCells(): void {
    for (const n of this.cells.values()) n.destroy();
    this.cells.clear();
    const s = this.cell * 1.02;
    const { color } = this.b;
    for (let i = 0; i < color.length; i++) {
      if (!color[i]) continue;
      const n = img(this.layerCells, cubeOf(color[i]), s, s, 'c');
      const p = this.cellPos(i);
      at(n, p.x, p.y);
      this.cells.set(i, n);
    }
  }

  /** 窝：常驻的 + 解锁 / 加出来的；还锁着的广告窝排两头 */
  private buildNests(): void {
    for (const n of this.nests) n.destroy();
    this.nests = [];
    this.nestPos = [];
    const locked = rc().adSlots - this.g.adSlots;
    const total = this.g.slotCap + locked;
    const s = this.T.nestS * this.ui;
    const gap = Math.min(s * 1.08, (this.host.area.w - s) / Math.max(1, total - 1));
    const left = Math.ceil(locked / 2);
    for (let i = 0; i < total; i++) {
      const x = (i - (total - 1) / 2) * gap;
      const isLock = i < left || i >= left + this.g.slotCap;
      const n = img(this.layerNests, isLock ? 'game/a_nest_lock' : 'game/a_nest', s, s, 'nest');
      at(n, x, this.nestY);
      this.nests.push(n);
      if (!isLock) this.nestPos.push({ x, y: this.nestY });
    }
  }

  private trayPos(col: number, row: number): { x: number; y: number } {
    const T = this.T;
    const n = rc().trayCols;
    const u = this.ui;
    return { x: (col - (n - 1) / 2) * (T.boxW + T.boxGap) * u, y: this.trayTop - (T.boxH / 2 + row * (T.boxH + T.rowGap)) * u };
  }

  // ---------------------------------------------------------------- 盒子

  private makeCrate(cr: Crate): CrateNode {
    const T = this.T;
    const node = img(this.layerCrates, cr.hidden ? 'game/a_box_hidden' : `game/a_box_${cr.c - 1}`, T.boxW, T.boxH, 'crate');
    const label = text(node, cr.hidden ? '?' : String(cr.n), Math.round(T.boxH * 0.36), { color: new Color(74, 38, 20, 255), outline: null });
    at(label.node, 0, T.boxH * 0.02);
    node.on(Node.EventType.TOUCH_END, () => this.tapCrate(cr.id));
    return { node, label, shown: cr.n, hidden: cr.hidden };
  }

  /** 托盘、窝里的盒子按局面摆好：新的弹出来，挪了的滑过去，没了的缩没 */
  private syncCrates(animate: boolean): void {
    const want = new Map<number, { cr: Crate; x: number; y: number; scale: number }>();
    const vis = rc().trayVisibleRows;
    this.g.tray.forEach((col, ci) =>
      col.forEach((cr, r) => {
        if (r >= vis) return;
        const p = this.trayPos(ci, r);
        want.set(cr.id, { cr, x: p.x, y: p.y, scale: this.ui });
      }),
    );
    this.g.slots.forEach((cr, si) => {
      const p = this.nestPos[si] ?? this.nestPos[this.nestPos.length - 1];
      want.set(cr.id, { cr, x: p.x, y: p.y + this.T.nestS * this.ui * 0.08, scale: (this.T.nestS * this.ui * 0.92) / this.T.boxW });
    });
    for (const [id, cn] of this.crates) {
      if (want.has(id)) continue;
      this.crates.delete(id);
      fx.popOut(cn.node, this.T.popOut, () => cn.node.destroy());
    }
    for (const [id, w] of want) {
      let cn = this.crates.get(id);
      if (!cn) {
        cn = this.makeCrate(w.cr);
        this.crates.set(id, cn);
        at(cn.node, w.x, w.y);
        cn.node.setScale(w.scale, w.scale, 1);
        if (animate) fx.popIn(cn.node, 0, 0.25, w.scale);
        continue;
      }
      const p = cn.node.position;
      if (Math.abs(p.x - w.x) > 0.5 || Math.abs(p.y - w.y) > 0.5 || Math.abs(cn.node.scale.x - w.scale) > 0.01) {
        tween(cn.node).stop();
        if (animate) {
          tween(cn.node).to(this.T.pickFly, { position: new Vec3(w.x, w.y, 0), scale: new Vec3(w.scale, w.scale, 1) }, { easing: 'quadOut' }).start();
          this.mark(this.T.pickFly);
        } else {
          at(cn.node, w.x, w.y);
          cn.node.setScale(w.scale, w.scale, 1);
        }
      }
      this.refreshCrate(cn, w.cr);
    }
    this.refreshMore();
  }

  private refreshCrate(cn: CrateNode, cr: Crate): void {
    if (cn.hidden !== cr.hidden) {
      cn.hidden = cr.hidden;
      const pos = cn.node.position.clone();
      const sc = cn.node.scale.clone();
      tween(cn.node).stop();
      cn.node.destroy();
      const fresh = this.makeCrate(cr);
      fresh.node.setPosition(pos);
      fresh.node.setScale(sc);
      fx.punch(fresh.node, 1.15, 0.2);
      cn.node = fresh.node;
      cn.label = fresh.label;
    }
    if (cn.shown !== cr.n && !cr.hidden) {
      cn.shown = cr.n;
      cn.label.string = String(cr.n);
    }
  }

  /** 每列看不见的还有几个（“+N”） */
  private moreLabels: Label[] = [];
  private refreshMore(): void {
    const vis = rc().trayVisibleRows;
    this.g.tray.forEach((col, ci) => {
      let l = this.moreLabels[ci];
      const extra = col.length - vis;
      if (!l) {
        l = text(this.layerCrates, '', 28);
        this.moreLabels[ci] = l;
        const p = this.trayPos(ci, vis);
        at(l.node, p.x, p.y + this.T.boxH * this.ui * 0.3);
      }
      l.string = extra > 0 ? `+${extra}` : '';
    });
  }

  // ---------------------------------------------------------------- 输入

  private tapCrate(id: number): void {
    if (this.host.isPaused() || this.g.status !== 'playing') return;
    const col = this.g.tray.findIndex((c) => c[0]?.id === id);
    const cn = this.crates.get(id);
    if (col < 0 || this.g.canPick(col) !== 'ok') {
      if (cn) this.reject(cn.node);
      return;
    }
    this.pick(col);
  }

  private pick(col: number): boolean {
    if (!this.g.pick(col)) return false;
    feedback('tap');
    this.dirty = true;
    this.flush(true);
    return true;
  }

  private reject(n: Node): void {
    feedback('reject');
    fx.shake(n, 6);
    const sp = n.getComponent(Sprite);
    if (!sp) return;
    sp.color = RED;
    fx.delay(n, 0.16, () => (sp.color = WHITE));
  }

  // ---------------------------------------------------------------- 每帧

  tick(dt: number): void {
    this.clock += dt;
    const g = this.g;
    if (!this.dirty && g.isQuiet() && g.critters.length === 0) return;
    this.acc += dt;
    const step = 1 / this.hz;
    let n = 0;
    while (this.acc >= step && n < this.T.maxTicksPerFrame) {
      g.step();
      this.acc -= step;
      n++;
      if (g.isQuiet() && g.critters.length === 0) {
        this.acc = 0;
        break;
      }
    }
    if (n > 0) this.dirty = false;
    if (this.acc > step * 4) this.acc = step * 4;
    this.flush(false);
    this.moveAnts();
  }

  /** 取走规则吐出的事件：播动画、告诉外壳 */
  private flush(move: boolean): void {
    const ev = this.g.events.splice(0, this.g.events.length);
    if (!ev.length) return;
    let crates = false;
    for (const e of ev) if (this.playEvent(e)) crates = true;
    if (crates) this.syncCrates(true);
    const shell = toShellEvents(ev);
    if (shell.length) this.host.onEvents(shell, move);
  }

  /** 播一个事件；返回 true = 盒子要重新摆 */
  private playEvent(e: CoreEvent): boolean {
    switch (e.t) {
      case 'pick':
      case 'reveal':
      case 'crateLeave':
        return true;
      case 'dispatch': {
        this.spawnAnt(e.critter, e.slot);
        const cn = this.crates.get(e.critter.crateId);
        const cr = this.g.slots[e.slot];
        if (cn && cr) this.refreshCrate(cn, cr);
        return false;
      }
      case 'bite': {
        if (e.removed) this.popCell(e.cell, e.c);
        return false;
      }
      case 'home': {
        const a = this.ants.get(e.critter.id);
        if (a) {
          this.ants.delete(e.critter.id);
          a.node.destroy();
        }
        return false;
      }
      default:
        return false;
    }
  }

  private popCell(i: number, c: number): void {
    const n = this.cells.get(i);
    if (!n) return;
    this.cells.delete(i);
    this.removed++;
    fx.popOut(n, this.T.popOut, () => n.destroy());
    if (this.removed % 6 === 0) {
      const p = this.cellPos(i);
      fx.sparkle(this.node, p.x, p.y, 3, this.cell * 0.8, pieceColor(c - 1), this.cell * 0.3);
    }
  }

  private spawnAnt(k: Critter, slot: number): void {
    const s = this.cell * this.T.antK;
    const node = box('ant', this.layerAnts, s, s);
    img(node, 'game/a_ant', s, s, 'body');
    const hatNode = img(node, 'game/a_hat', s * 0.34, s * 0.34, 'hat');
    at(hatNode, 0, s * 0.23);
    (hatNode.getComponent(Sprite) as Sprite).color = pieceColor(k.c - 1);
    const crumb = img(node, 'game/a_crumb', s * 0.42, s * 0.42, 'crumb');
    at(crumb, 0, s * 0.5);
    (crumb.getComponent(Sprite) as Sprite).color = pieceColor(k.c - 1);
    crumb.active = false;
    const from = this.nestPos[slot] ?? this.gatePos;
    this.ants.set(k.id, { node, crumb, from: { x: from.x, y: from.y } });
  }

  /** 蚂蚁的位置：窝 → 门口（gateWalk 格路程）→ 沿路径的格子；回程原路返回 */
  private moveAnts(): void {
    if (!this.ants.size) return;
    const gw = rc().gateWalk;
    for (const k of this.g.critters) {
      const a = this.ants.get(k.id);
      if (!a) continue;
      let x: number;
      let y: number;
      let nx: number;
      let ny: number;
      if (k.p <= gw) {
        const t = k.p / gw;
        const gate = this.cellPos(k.path[0]);
        x = a.from.x + (gate.x - a.from.x) * t;
        y = a.from.y + (gate.y - a.from.y) * t;
        nx = gate.x;
        ny = gate.y;
        if (k.phase === 'back') {
          nx = a.from.x;
          ny = a.from.y;
        }
      } else {
        const q = Math.min(k.p - gw, k.path.length - 1);
        const i0 = Math.floor(q);
        const i1 = Math.min(i0 + 1, k.path.length - 1);
        const p0 = this.cellPos(k.path[i0]);
        const p1 = this.cellPos(k.path[i1]);
        const t = q - i0;
        x = p0.x + (p1.x - p0.x) * t;
        y = p0.y + (p1.y - p0.y) * t;
        if (k.phase === 'back') {
          const pb = this.cellPos(k.path[Math.max(0, i0)]);
          nx = pb.x;
          ny = pb.y;
          if (Math.abs(nx - x) + Math.abs(ny - y) < 0.5) {
            const pp = this.cellPos(k.path[Math.max(0, i0 - 1)]);
            nx = pp.x;
            ny = pp.y;
          }
        } else {
          nx = k.phase === 'bite' ? this.cellPos(k.target).x : p1.x;
          ny = k.phase === 'bite' ? this.cellPos(k.target).y : p1.y;
        }
      }
      a.node.setPosition(x, y, 0);
      const dx = nx - x;
      const dy = ny - y;
      if (Math.abs(dx) + Math.abs(dy) > 0.01) a.node.angle = (Math.atan2(dy, dx) * 180) / Math.PI - 90;
      a.crumb.active = k.carry === 1;
    }
  }

  private mark(t: number): void {
    this.animEnd = Math.max(this.animEnd, this.clock + t);
  }

  // ---------------------------------------------------------------- GameView

  start(intro: boolean): void {
    if (!intro) return;
    let k = 0;
    for (const n of this.cells.values()) fx.popIn(n, 0.05 + (k++ % 40) * 0.01, 0.25);
    this.mark(0.6);
  }

  status(): 'playing' | 'won' | 'lost' {
    return this.g.status === 'stuck' ? 'lost' : this.g.status;
  }

  counter(): number {
    return 0;
  }

  goals(): GoalView[] {
    return [];
  }

  result(): RoundResult {
    return roundResult(this.g);
  }

  revive(): void {
    const ev = reviveRules(this.g);
    this.buildNests();
    this.syncCrates(true);
    this.dirty = true;
    this.host.onEvents(ev, false);
  }

  useSkill(id: string, pay: () => boolean): string | null {
    if (this.g.status !== 'playing' && id !== 'undo') return 'UI_SKILL_NO_EFFECT';
    if (id === 'undo') {
      if (this.g.canUndo() === 0) return 'UI_SKILL_NO_EFFECT';
      if (!pay()) return null;
      this.g.undo(1);
      this.g.events.length = 0;
      this.rebuild();
      this.host.onEvents([{ type: 'undo' }], false);
      return null;
    }
    if (id === 'hint') {
      if (!this.g.legalPicks().length) return 'UI_SKILL_NO_EFFECT';
      if (!pay()) return null;
      this.hint();
      return null;
    }
    return 'UI_SKILL_NO_EFFECT';
  }

  skillOff(id: string): boolean {
    return id === 'undo' ? this.g.canUndo() === 0 : false;
  }

  cancelSkill(): void {}

  hint(): void {
    if (this.g.status !== 'playing') return;
    const col = lookaheadPick(this.g, this.botRng, 2);
    const cr = col >= 0 ? this.g.tray[col][0] : null;
    const cn = cr ? this.crates.get(cr.id) : null;
    if (cn) {
      jiggle(cn.node, 8);
      fx.delay(cn.node, 0.5, () => jiggle(cn.node, 6));
    }
  }

  botStep(skill: BotSkill): boolean {
    if (this.g.status !== 'playing') return false;
    const pick = skill === 'expert' ? (g: Game) => lookaheadPick(g, this.botRng, 2) : skill === 'random' ? (g: Game) => randomPick(g, this.botRng) : (g: Game) => cautiousPick(g, this.botRng);
    const col = pick(this.g);
    return col >= 0 && this.pick(col);
  }

  busy(): boolean {
    return this.clock < this.animEnd || this.g.critters.length > 0 || this.dirty || !this.g.isQuiet();
  }

  /** 续局：记下操作记录（tick + 动作），还原时从头重放到同一拍 */
  snapshot(): unknown {
    return { log: this.g.log.map((e) => e.slice()), tick: this.g.tick };
  }

  restore(snap: unknown): void {
    const o = snap as { log?: unknown; tick?: unknown } | null;
    if (!o || !Array.isArray(o.log)) return;
    const g = new Game(compileLevel(this.level));
    for (const e of o.log as [number, string, ...number[]][]) {
      while (g.tick < e[0] && g.status === 'playing') g.step();
      if (e[1] === 'pick') g.pick(e[2]);
      else if (e[1] === 'undo') g.undo(e[2]);
      else if (e[1] === 'adSlot') g.unlockAdSlot();
      else if (e[1] === 'slot') g.addSlot();
    }
    const end = Number(o.tick) || 0;
    while (g.tick < end && g.status === 'playing') g.step();
    g.runUntilQuiet();
    g.events.length = 0;
    if (g.status === 'stuck') g.status = 'playing';
    this.g = g;
    this.rebuild();
  }

  /** 局面整个换了（撤销、续局、复活）：方糖、窝、盒子、蚂蚁照局面重摆 */
  private rebuild(): void {
    for (const a of this.ants.values()) a.node.destroy();
    this.ants.clear();
    this.buildCells();
    this.buildNests();
    for (const cn of this.crates.values()) cn.node.destroy();
    this.crates.clear();
    this.syncCrates(false);
    for (const k of this.g.critters) this.spawnAnt(k, 0);
    this.dirty = true;
  }

  steps(): number {
    return this.g.picks;
  }

  cleared(): number {
    return this.removed;
  }

  canRevive(): boolean {
    return true;
  }

  destroy(): void {
    this.node.destroy();
  }
}
