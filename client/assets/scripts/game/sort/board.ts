// 果园 Flower Sort 的 game/board.ts 原样搬来（docs/gameplay-block.md）：只改了 import 路径、类型名（GameUiConfig → SortUiConfig）和图的键名（ui/flower、ui/pot、ui/board → ui/game/s_*，出图前是程序画的占位，换图照键名放 PNG）。
// 花串串的场地（docs/01 第 3 节）：横梁、盆、绳、花，拖动 / 点选，按规则事件播动画。
// 只管画和手势，不管规则：手势决定「从哪根绳第几朵拿到哪根绳」，交给 onMove；能不能拿、能不能放问 core/flower/rules.ts，
// 走完由 GamePage 拿事件回来调 animate()。花、盆、花架都是程序画的占位（game/draw.ts；docs/01：出图前用程序画）。版式和演出见 docs/ux/game.md。
import { Color, EventTouch, Node, Sprite, Tween, UITransform, Vec3, tween } from 'cc';
import type { SortUiConfig } from '../../core/sort/config';
import * as Rules from '../../core/sort/rules';
import type { GameEvent, GameState } from '../../core/sort/rules';
import { Move, NO_LOCK, PARK, Rope, tied } from '../../core/sort/types';
import * as fx from '../../ui/fx';
import { at, box, hex, img, opacity, slice, TAP_SLOP } from '../../ui/kit';
import { drawBeam, drawFlower, drawFrost, drawIce, drawKnot, drawOutline, TWINE, drawPot, drawRope, drawSpot, drawSunGlow, COIN_ROPE, isCoin, lighten, POT_ASPECT, RAIL_K, RAIL_SEAT, railDrop } from './draw';
import { drawFullPot, fullPotLift, propVine } from './props';

type BoardCfg = SortUiConfig['board'];
type FlowerCfg = SortUiConfig['flowers'];

interface RopeView {
  root: Node;
  /** 整列的底光（拿起时：能放的亮绿，出发的那根浅灰） */
  glow: Node;
  pot: Node;
  line: Node;
  flowers: Node[];
  lock: Node | null;
}

/** 动画中按下的手指（docs/01 第 3 节「动画中的触摸」）：按当时画面上的绳记下，动画一结束接着执行 */
interface PendingTouch {
  id: number | null;
  /** 按下时画面上按在哪根绳（按绳当时的位置判断，动画里绳可能正在滑），按下的点 */
  rope: number;
  start: Vec3;
  /** 手指现在（或松开时）的位置 */
  cur: Vec3;
  /** 已经松手；松手时画面上在哪根绳上 */
  ended: boolean;
  endRope: number;
}

interface Grab {
  from: number;
  first: number;
  nodes: Node[];
  /** 拿起时每朵花在 lift 层里的位置 */
  base: Vec3[];
  /** 按下的点（board 坐标） */
  start: Vec3;
  dragging: boolean;
  /** 点一下拿起、等着点目标（点选模式） */
  picked: boolean;
  /** 拖动：手指离按下的点多远（花串一朵跟着一朵，后面的慢半拍） */
  dx: number;
  dy: number;
  /** 拿起这段花的那根手指（多点触控：别的手指移动、抬起不算） */
  touch: number | null;
}

export interface BoardHooks {
  /** 玩家要走这一步（能不能走由调用方问规则）；走不了返回 false，花弹回去 */
  onMove: (from: number, first: number, to: number) => boolean;
  /** 收了一盆：盆口冒出的那束花在 board 里的位置和大小、颜色、这是第几盆（GamePage 让花束飞进收花篮、夸一句、算连击） */
  onCollect: (x: number, y: number, color: number, count: number, size: number) => void;
  /** 玩家拿起了一段花（收掉正在演示的提示） */
  onGrab: () => void;
  /** 能不能操作（暂停、结束、演示时不能） */
  canTouch: () => boolean;
  /** 这一段能不能拿（第 1 关分步教学只让拿指定的那段）；不给 = 都能拿 */
  canGrab?: (rope: number, first: number) => boolean;
  sound: (name: string) => void;
}

function setColor(n: Node, c: Color): void {
  const sp = n.getComponent(Sprite) ?? n.getChildByName('skin')?.getComponent(Sprite);
  if (sp) sp.color = c;
}

export class Board {
  readonly node: Node;
  views: (RopeView | null)[] = [];
  /** 布局：列宽、花的直径、格高、盆的尺寸、横梁 y、第一格 y */
  colW = 120;
  flower = 90;
  cellH = 92;
  potW = 96;
  potH = 64;
  beamY = 0;
  topCellY = 0;
  /** 几排、一排多高（双排，docs/01 1.2） */
  private rows = 1;
  private bandH = 0;
  /** 绳尾比最后一格长出多少 */
  tail = 0;
  private lift: Node;
  /** 每排一根竹竿，下标是排号（只重建变了的绳时，竹竿要重画、压在最上面） */
  private beams: Node[] = [];
  private layer: Node;
  /** 收盆时摘下来、正在淡出或收起的绳线 */
  private lines: Node;
  /** 落点圈那一层：在绳上面、手里的花下面 */
  private marks: Node;
  private spots: { rope: number; node: Node }[] = [];
  private grab: Grab | null = null;
  private pending: PendingTouch | null = null;
  /** 正在播动画：先不收手势 */
  private busyUntil = 0;
  /** 有绳退场、剩下的绳滑到新位置：滑完的时刻。到点时把每根绳、竹竿摆正（滑动被别的动画打断也不会停在旧位置）；0 = 没有 */
  private settleAt = 0;
  private now = 0;
  private s: GameState;

  constructor(
    parent: Node,
    private w: number,
    private h: number,
    s: GameState,
    private cfg: BoardCfg,
    private fc: FlowerCfg,
    private hooks: BoardHooks,
  ) {
    this.s = s;
    this.node = box('board', parent, w, h);
    // 收盆时摘下来的绳线：压在绳、横架下面（原来放在最上层，绳线盖住了正往盆里飞的花和横架）
    this.lines = box('lines', this.node, w, h);
    this.layer = box('ropes', this.node, w, h);
    this.marks = box('marks', this.node, w, h);
    this.lift = box('lift', this.node, w, h);
    this.node.on(Node.EventType.TOUCH_START, (e: EventTouch) => this.touchStart(e));
    this.node.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => this.touchMove(e));
    this.node.on(Node.EventType.TOUCH_END, (e: EventTouch) => this.touchEnd(e));
    this.node.on(Node.EventType.TOUCH_CANCEL, (e: EventTouch) => {
      // 拖着时只认拿起的那根手指；点选模式（悬着等点目标）任何取消都放回去
      if (this.pending && e.getID() === this.pending.id) this.pending = null;
      if (this.grab && !this.grab.picked && e.getID() !== this.grab.touch) return;
      this.cancelGrab();
    });
  }

  /** 每帧推进（busy 计时） */
  tick(dt: number): void {
    this.now += dt;
    this.follow(Math.min(1, dt * 14));
    if (this.settleAt > 0 && this.now >= this.settleAt && !this.grab) {
      this.settleAt = 0;
      this.settle();
    }
    if (this.pending && !this.busy) this.replayPending();
  }

  /** 动画播完：把动画里按下的那次触摸接着做完（手指还按着 = 拿起跟手；拖完松手了 = 放到松手的绳；点了一下 = 拿起悬着） */
  private replayPending(): void {
    const t = this.pending as PendingTouch;
    this.pending = null;
    if (!this.hooks.canTouch()) return;
    this.startAt(t.rope, t.start.y, t.cur, t.id);
    const g = this.grab;
    if (!g || g.picked || !t.ended) return;
    if (Math.hypot(t.cur.x - t.start.x, t.cur.y - t.start.y) > TAP_SLOP) {
      if (t.endRope >= 0 && t.endRope !== g.from) this.tryDrop(t.endRope);
      else this.cancelGrab();
    } else this.holdPicked(g);
  }

  /** 画面上 (x, y) 落在哪根绳：按绳节点现在的位置（动画里绳在滑，和 ropeAt 的最终位置不一样） */
  private ropeShownAt(x: number, y: number): number {
    const row = this.rows === 2 && y < this.h / 2 - this.bandH ? 1 : 0;
    for (let i = 0; i < this.s.ropes.length; i++) {
      const v = this.views[i];
      if (this.s.ropes[i] && v && v.root.isValid && this.rowOf(i) === row && Math.abs(x - v.root.position.x) <= this.colW / 2) return i;
    }
    return -1;
  }

  /** 每根绳摆回它该在的位置、竹竿恢复原宽（退场滑动的收尾；玩家点了收盆后马上又点别处、动画被打断时，绳会停在旧位置，提示圈就对不上了） */
  private settle(): void {
    this.views.forEach((v, i) => {
      if (!v || !v.root.isValid) return;
      const x = this.ropeX(i);
      const y = this.ropeY(i);
      if (Math.abs(v.root.position.x - x) < 0.5 && Math.abs(v.root.position.y - y) < 0.5) return;
      Tween.stopAllByTarget(v.root);
      v.root.setPosition(x, y, 0);
    });
    for (const b of this.beams) {
      if (!b || !b.isValid || Math.abs(b.scale.x - 1) < 0.001) continue;
      Tween.stopAllByTarget(b);
      b.setScale(1, 1, 1);
    }
  }

  /** 拖动时花串后面的几朵追着各自的位置走：越靠后越慢，像一串花被拎着甩过去 */
  private follow(k: number): void {
    const g = this.grab;
    if (!g || !g.dragging) return;
    for (let i = 1; i < g.nodes.length; i++) {
      const n = g.nodes[i];
      const tx = g.base[i].x + g.dx;
      const ty = g.base[i].y + g.dy + this.cfg.dragLift;
      const f = Math.min(1, k / (1 + i * 0.35));
      n.setPosition(n.position.x + (tx - n.position.x) * f, n.position.y + (ty - n.position.y) * f, 0);
    }
  }

  get busy(): boolean {
    return this.now < this.busyUntil;
  }

  /** 玩家手里正拿着一段花（拖着，或点选后悬着） */
  get holding(): boolean {
    return this.grab !== null;
  }

  // ---------------------------------------------------------------- 布局

  private measure(s: GameState): void {
    const c = this.cfg;
    // 双排（docs/01 1.2）：列宽按一排最多几根算，每排只用一半高度
    this.rows = s.rows === 2 ? 2 : 1;
    const perRow = this.rows === 2 ? Math.max(s.split, s.ropes.length - s.split) : s.ropes.length;
    const n = Math.max(1, perRow);
    const bandH = this.h / this.rows;
    this.bandH = bandH;
    const maxCap = Math.max(1, Rules.maxCap(s));
    this.colW = Math.min(c.maxColW, (this.w - 16) / n);
    const want = Math.min(c.maxFlower, this.colW * c.flowerOfCol);
    // 绳尾比最后一格再长出一截（tailOfCell 格），流苏结还要 24
    const cellFor = (potW: number) => Math.min(want * c.cellOfFlower, (bandH - potW * POT_ASPECT - c.beamH - c.ropeTop - 24 - 16) / (maxCap + c.tailOfCell));
    // 盆按列宽画；双排时一排只有半个场地高，盆按列宽画会把花挤得只有一半大，
    // 所以盆不超过花的 1.3 倍，按缩小的盆再算一次花（单排不变）
    let potW = this.colW * 0.88;
    if (this.rows === 2) potW = Math.min(potW, (cellFor(potW) / c.cellOfFlower) * 1.3, (cellFor(potW * 0.6) / c.cellOfFlower) * 1.3);
    this.potW = potW;
    this.potH = this.potW * POT_ASPECT;
    const fixed = this.potH + c.beamH + c.ropeTop + 24;
    this.cellH = cellFor(potW);
    this.flower = Math.min(want, this.cellH / c.cellOfFlower);
    this.tail = this.cellH * c.tailOfCell;
    const total = fixed + this.cellH * maxCap + this.tail;
    // 场地贴在收成花廊下面，中间留一段空（最多 topGap；放不下就少留）
    const margin = Math.max(8, Math.min(this.rows === 2 ? 12 : c.topGap, (bandH - total) * 0.4));
    const top = this.h / 2 - margin;
    this.beamY = top - this.potH - c.beamH / 2;
    this.topCellY = this.beamY - c.beamH / 2 - c.ropeTop - this.cellH / 2;
  }

  /** 第 i 根绳在第几排（0 上排，1 下排） */
  private rowOf(i: number): number {
    return this.rows === 2 && i >= this.s.split ? 1 : 0;
  }

  /** 第 i 根绳整根往下挪多少（双排时下排挪一排的高度；单排都是 0） */
  ropeY(i: number): number {
    return -this.rowOf(i) * this.bandH;
  }

  /**
   * 第 i 根绳的 x。退场的绳位不留空：还在的绳按先后挨着排、整排居中（列宽仍按整关的绳数算，花的大小一关里不变）。
   * 双排时只和同一排的绳一起排。退场的绳（null）返回它原来那一格的位置（动画里用不到）
   */
  ropeX(i: number): number {
    const rs = this.s.ropes;
    const row = this.rowOf(i);
    let slot = 0;
    let n = 0;
    for (let k = 0; k < rs.length; k++) {
      if (!rs[k] || this.rowOf(k) !== row) continue;
      if (k < i) slot++;
      n++;
    }
    return (slot - (Math.max(1, n) - 1) / 2) * this.colW;
  }

  /** 第 row 排横架多长：比两头的绳各宽出半格多一点，但不超出场地（两头圆润的收口要露出来） */
  private beamW(row = 0): number {
    return Math.min(this.w - 12, this.colW * this.liveCount(row) + 44);
  }

  /** 还在的绳有几根（双排时按排数：row 不给 = 上排） */
  private liveCount(row = 0): number {
    return Math.max(1, this.s.ropes.filter((r, i) => r && this.rowOf(i) === row).length);
  }

  /** 第 k 格花的 y。rope 不给 = 绳里的坐标（绳的根节点里用）；给了 = 场地坐标（双排时加上那一排的偏移） */
  cellY(k: number, rope = -1): number {
    return this.topCellY - k * this.cellH + (rope >= 0 ? this.ropeY(rope) : 0);
  }

  /** 盆的 y，rope 同 cellY */
  potY(rope = -1): number {
    // 篮底落在横板上表面（draw.ts 的 RAIL_SEAT），篮子画在横板前面
    const h = this.cfg.beamH;
    return this.beamY + h / 2 - h * RAIL_K * RAIL_SEAT + this.potH / 2 + (rope >= 0 ? this.ropeY(rope) : 0);
  }

  private colorOf(c: number): Color {
    if (isCoin(c)) return hex(COIN_ROPE);
    return c === PARK ? hex(this.fc.park) : hex(this.fc.kinds[c % this.fc.kinds.length].petal);
  }

  /** 整个重画（开局、撤销、加绳、复活）。intro = 开局的进场：花架先出，盆和花从左到右落下 */
  build(s: GameState, intro = false): void {
    // 重画（新开局、撤销）：动画里记下的那次触摸作废（绳号可能已经对不上）
    this.pending = null;
    this.cancelGrab(false);
    this.lift.destroyAllChildren();
    this.lines.destroyAllChildren();
    const beam = this.redraw(s);
    if (intro) {
      const n = s.ropes.length;
      fx.fadeIn(beam, 0.2);
      this.views.forEach((v, i) => {
        if (!v) return;
        const d = 0.15 + i * this.cfg.introStagger;
        this.dropIn(v.root, d);
        fx.delay(this.node, d + 0.26, () => this.hooks.sound('land'));
      });
      this.busyUntil = this.now + 0.3 + n * this.cfg.introStagger;
    }
  }

  /**
   * 照局面把花架、盆、绳、花重画（lift 层里正在飞的不动）。返回花架节点。
   * 给了 before（走之前的局面）、而且场地尺寸没变时只重建变了的绳（走的两根、收盆换绳、翻花、解锁），
   * 别的绳只挪位置：一步不再把整块场地几十个节点全拆了重建
   */
  private redraw(s: GameState, before?: GameState, touched: ReadonlySet<number> = new Set()): Node {
    const sig = (st: GameState) => `${st.ropes.length}/${st.rows}/${st.split}/${Rules.maxCap(st)}/${hasIce(st)}`;
    const partial = !!before && this.views.length === s.ropes.length && sig(before) === sig(s);
    this.s = s;
    this.clearSpots();
    if (partial && before) {
      this.views = s.ropes.map((r, i) => {
        const v = this.views[i];
        const b = before.ropes[i];
        if (r && v && b && v.root.isValid && !touched.has(i) && sameRope(b, r)) {
          v.root.setPosition(this.ropeX(i), this.ropeY(i), 0);
          return v;
        }
        if (v && v.root.isValid) v.root.destroy();
        return r ? this.buildRope(i, r) : null;
      });
      for (const n of this.beams) n.isValid && n.destroy();
    } else {
      this.layer.destroyAllChildren();
      this.measure(s);
      this.views = s.ropes.map((r, i) => (r ? this.buildRope(i, r) : null));
    }
    this.beams = [];
    // 竹竿压在绳头上面，长度跟着还在的绳数；每根绳挂的地方缠一圈麻绳。双排时每排一根，返回上排那根
    let first: Node | null = null;
    for (let row = this.rows - 1; row >= 0; row--) {
      const xs: number[] = [];
      s.ropes.forEach((r, i) => r && this.rowOf(i) === row && xs.push(this.ropeX(i)));
      const beam = drawBeam(this.layer, this.beamW(row), this.cfg.beamH, this.fc, xs, []);
      at(beam, 0, this.beamY - row * this.bandH);
      // 横板压在最后面：篮子坐在它上面（画在前面），绳从横板下沿垂下来
      beam.setSiblingIndex(0);
      this.beams[row] = beam;
      if (row === 0) first = beam;
    }
    // 阳光盆那根绳压在横板之上、别的绳之下（光圈大，见 buildRope）
    for (const v of this.views) if (v && v.root.isValid && v.root.getChildByName('sun')) v.root.setSiblingIndex(this.beams.length);
    return first as Node;
  }

  private buildRope(i: number, r: Rope): RopeView {
    const root = box(`rope${i}`, this.layer, this.colW, this.h);
    at(root, this.ropeX(i), this.ropeY(i));
    const len = this.cellH * r.cap + this.cfg.ropeTop;
    const glow = slice(root, 'kit/round_white', this.colW - 8, len + 14, 'glow');
    at(glow, 0, this.beamY - this.cfg.beamH / 2 - len / 2 - 4);
    opacity(glow).opacity = 0;
    // 绳头藏在横板下沿后面 3 像素（横板在最后面，绳从下沿垂下来，不压在板子正面上）
    const ropeTop = this.beamY - this.cfg.beamH / 2 - railDrop(this.cfg.beamH) + 3;
    const line = drawRope(root, ropeTop - (this.beamY - this.cfg.beamH / 2 - len - this.tail), r.pot, this.fc);
    at(line, 0, ropeTop);
    // 阳光盆（收了它全场解冻，docs/01 1.6）：这一关有冰时，盆后面一圈光。
    // 光比相邻绳的间距大，这根绳在 redraw 里排到别的绳后面，光只从缝里透出来、不盖住邻居的篮子和果子
    if (this.s.sun >= 0 && r.pot === this.s.sun && this.hasIce()) {
      const sun = drawSunGlow(root, this.potW * this.cfg.sunGlow);
      at(sun, 0, this.potY());
      sun.setSiblingIndex(line.getSiblingIndex()); // 压在绳线后面
      tween(sun).by(8, { angle: -360 }).repeatForever().start();
    }
    const pot = this.buildPot(root, r.pot);
    at(pot, 0, this.potY());
    if (r.frozen) at(drawFrost(pot, this.potW * 0.92, this.potH * 0.8), 0, 0);
    const flowers = r.f.map((c, k) => this.buildFlower(root, r.hid[k] ? -1 : c, k));
    r.ice.forEach((frozen, k) => frozen && flowers[k] && drawIce(flowers[k], this.flower * 1.04));
    // 绑在一起的果子（docs/01 1.10）：绳结挂在上面那颗下面，拖的时候跟着走
    r.tie?.forEach((t, k) => t && flowers[k] && at(drawKnot(flowers[k], this.flower, this.cellH), 0, -this.cellH / 2));
    let lock: Node | null = null;
    if (r.lock !== NO_LOCK) lock = this.buildLock(root, r, len);
    return { root, glow, pot, line, flowers, lock };
  }

  /** 场上还有冰冻花或冰冻盆吗（有才画阳光盆的光） */
  private hasIce(): boolean {
    return hasIce(this.s);
  }

  /** 圆肚花盆，肚子上的小白牌画着要收的花（不靠颜色也认得出是哪种）；白盆是暂存绳 */
  private buildPot(parent: Node, c: number): Node {
    return drawPot(parent, this.potW, c === PARK ? -1 : c, this.fc);
  }

  private buildFlower(parent: Node, c: number, k: number): Node {
    const n = drawFlower(parent, c, this.flower, this.fc, `f${k}`);
    at(n, 0, this.cellY(k));
    return n;
  }

  /** 藤蔓锁（docs/01）：藤蔓叶丛缠住整根绳，木牌上画着要收的花或写着要收几盆（game/props.ts 的 propVine） */
  private buildLock(parent: Node, r: Rope, _len: number): Node {
    // 藤蔓锁：叶丛叠满整根绳，中间挂一块木牌——指定颜色的锁画那种花，不限颜色的锁（累计收够几盆）写盆数
    const ys = Array.from({ length: r.cap }, (_, k) => this.cellY(k));
    const top = this.beamY - this.cfg.beamH / 2 - railDrop(this.cfg.beamH);
    const plaqueY = this.cellY(Math.floor((r.cap - 1) / 2));
    return propVine(parent, ys, top, this.colW, this.flower, plaqueY, r.lock, r.need, this.fc);
  }


  /**
   * 从上面落到原位。原位是绳根的正常位置（y 一直是 0），不是节点当前的位置：同一根绳一步里被调两次
   * （换上来的新绳一落下就满了、又收走）也不会越抬越高、停在花廊上面
   */
  private dropIn(n: Node, delay: number): void {
    Tween.stopAllByTarget(n);
    const op = opacity(n);
    Tween.stopAllByTarget(op);
    // 落到原来的位置（双排时下排的绳 y 不是 0）
    const p = new Vec3(n.position.x, n.position.y, 0);
    n.setPosition(p.x, p.y + 140, 0);
    op.opacity = 0;
    tween(n).delay(delay).to(0.32, { position: p }, { easing: 'backOut' }).start();
    tween(op).delay(delay).to(0.15, { opacity: 255 }).start();
  }

  // ---------------------------------------------------------------- 手势

  private local(e: EventTouch): Vec3 {
    const p = e.getUILocation();
    const out = new Vec3();
    (this.node.getComponent(UITransform) as UITransform).convertToNodeSpaceAR(new Vec3(p.x, p.y, 0), out);
    return out;
  }

  /** (x, y) 落在哪根绳的列里（双排时先按 y 分上下排）；没有返回 -1 */
  ropeAt(x: number, y = this.h / 2): number {
    const row = this.rows === 2 && y < this.h / 2 - this.bandH ? 1 : 0;
    for (let i = 0; i < this.s.ropes.length; i++) {
      if (this.s.ropes[i] && this.rowOf(i) === row && Math.abs(x - this.ropeX(i)) <= this.colW / 2) return i;
    }
    return -1;
  }

  /** 按在第几朵：按在花上就是那朵；按在绳尾下面的空绳上算绳尾；按在盆上、横梁上返回 -1 */
  private cellAt(rope: number, y: number): number {
    const r = this.s.ropes[rope];
    if (!r || r.f.length === 0) return -1;
    const k = Math.floor((this.topCellY + this.ropeY(rope) + this.cellH / 2 - y) / this.cellH);
    if (k < 0 || k >= r.cap + 1) return -1;
    return Math.min(k, r.f.length - 1);
  }

  private touchStart(e: EventTouch): void {
    if (!this.hooks.canTouch()) return;
    const p = this.local(e);
    // 动画里按下：先记下来，动画一结束接着做（原来直接作废，手快的玩家觉得点了没反应）
    if (this.busy) {
      if (!this.pending && !(this.grab && !this.grab.picked)) {
        this.pending = { id: e.getID(), rope: this.ropeShownAt(p.x, p.y), start: p.clone(), cur: p.clone(), ended: false, endRope: -1 };
      }
      return;
    }
    // 拖着的时候第二根手指按下：不管
    if (this.grab && !this.grab.picked) return;
    this.startAt(this.ropeAt(p.x, p.y), p.y, p, e.getID());
  }

  /** 在第 rope 根绳上按下（y 决定按在第几朵，p 是手指现在的位置）：点选模式下是放到这根绳，否则拿起这一段 */
  private startAt(rope: number, y: number, p: Vec3, touch: number | null): void {
    // 点选模式：已经拿着一段，点了另一根绳 = 放到那根绳
    if (this.grab && this.grab.picked) {
      const g = this.grab;
      if (rope >= 0 && rope !== g.from) {
        this.tryDrop(rope);
        return;
      }
      this.cancelGrab();
      if (rope === g.from) return;
    }
    if (rope < 0) return;
    const first = this.cellAt(rope, y);
    if (first < 0) return;
    if (!Rules.canGrab(this.s, rope, first)) {
      const v = this.views[rope];
      if (v) fx.shake(v.lock ?? v.flowers[first] ?? v.root, 6);
      // 按到绑着的一对里下面那颗：上面那颗一起震（docs/01 1.10）
      const r = this.s.ropes[rope];
      if (v && !v.lock && r && tied(r, first - 1) && v.flowers[first - 1]) fx.shake(v.flowers[first - 1], 6);
      this.hooks.sound('error');
      return;
    }
    // 教学只让拿指定的那段：别的花轻轻晃一下，不响错误音
    if (this.hooks.canGrab && !this.hooks.canGrab(rope, first)) {
      const f = this.views[rope]?.flowers[first];
      if (f) fx.shake(f, 4);
      return;
    }
    this.pick(rope, first, p, touch);
  }

  private pick(from: number, first: number, start: Vec3, touch: number | null): void {
    const v = this.views[from] as RopeView;
    const nodes = v.flowers.slice(first);
    const base: Vec3[] = [];
    for (const n of nodes) {
      const wp = n.worldPosition.clone();
      n.parent = this.lift;
      const lp = new Vec3();
      (this.lift.getComponent(UITransform) as UITransform).convertToNodeSpaceAR(wp, lp);
      n.setPosition(lp);
      base.push(lp.clone());
      Tween.stopAllByTarget(n);
      tween(n).to(0.08, { scale: new Vec3(this.cfg.liftScale, this.cfg.liftScale, 1) }).start();
    }
    this.grab = { from, first, nodes, base, start, dragging: false, picked: false, dx: 0, dy: 0, touch };
    this.showTargets(from, first);
    this.hooks.onGrab();
    this.hooks.sound('bo');
  }

  private touchMove(e: EventTouch): void {
    if (this.pending && e.getID() === this.pending.id) {
      this.pending.cur = this.local(e);
      return;
    }
    const g = this.grab;
    if (!g || g.picked || e.getID() !== g.touch) return;
    const p = this.local(e);
    const dx = p.x - g.start.x;
    const dy = p.y - g.start.y;
    if (!g.dragging && Math.hypot(dx, dy) > TAP_SLOP) g.dragging = true;
    if (!g.dragging) return;
    // 按住的那朵跟着手指（往上提一点，不被手指挡住），下面的几朵慢半拍追上来
    g.dx = dx;
    g.dy = dy;
    g.nodes[0].setPosition(g.base[0].x + dx, g.base[0].y + dy + this.cfg.dragLift, 0);
    this.follow(0.5);
    this.hover(this.ropeAt(p.x, p.y));
  }

  /**
   * 机器人代打（直播录屏用）像真人点选一样先拿起这一段：花抬起、悬着、能放的绳上出落点圈，
   * 过一会儿再由调用方走这一步（animate 会接着用拿起的这几朵飞过去）。拿不了返回 false
   */
  autoPick(from: number, first: number): boolean {
    if (this.grab || this.busy || !Rules.canGrab(this.s, from, first) || !this.views[from]) return false;
    this.pick(from, first, new Vec3(), null);
    const g = this.heldGrab();
    if (!g) return false;
    g.picked = true;
    this.views.forEach((_v, i) => {
      if (i !== g.from && Rules.canDrop(this.s, g.from, g.first, i)) this.addSpots(i, g.nodes.length);
    });
    g.nodes.forEach((n, k) => {
      Tween.stopAllByTarget(n);
      tween(n)
        .to(0.1, { position: new Vec3(g.base[k].x, g.base[k].y + this.cfg.pickLift, 0), scale: new Vec3(this.cfg.liftScale, this.cfg.liftScale, 1) })
        .start();
    });
    return true;
  }

  /** 点了一下：拿起来悬着，等着点目标绳（每根能放的绳上出落点圈） */
  private holdPicked(g: Grab): void {
    g.picked = true;
    this.views.forEach((_v, i) => {
      if (i !== g.from && Rules.canDrop(this.s, g.from, g.first, i)) this.addSpots(i, g.nodes.length);
    });
    g.nodes.forEach((n, k) => {
      Tween.stopAllByTarget(n);
      tween(n)
        .to(0.1, { position: new Vec3(g.base[k].x, g.base[k].y + this.cfg.pickLift, 0), scale: new Vec3(this.cfg.liftScale, this.cfg.liftScale, 1) })
        .start();
    });
  }

  /** 手里拿着的那一段（pick 之后读；直接读 this.grab 会被前面的判空收窄成 null） */
  private heldGrab(): Grab | null {
    return this.grab;
  }

  private touchEnd(e: EventTouch): void {
    if (this.pending && e.getID() === this.pending.id && !this.pending.ended) {
      const p = this.local(e);
      this.pending.cur = p;
      this.pending.ended = true;
      this.pending.endRope = this.ropeShownAt(p.x, p.y);
      return;
    }
    const g = this.grab;
    // 只认拿起这段花的那根手指：第二根手指抬起不算落子
    if (!g || g.picked || e.getID() !== g.touch) return;
    if (!g.dragging) {
      this.holdPicked(g);
      return;
    }
    const lp = this.local(e);
    const to = this.ropeAt(lp.x, lp.y);
    if (to < 0 || to === g.from) {
      this.cancelGrab();
      return;
    }
    this.tryDrop(to);
  }

  private tryDrop(to: number): void {
    const g = this.grab as Grab;
    if (!Rules.canDrop(this.s, g.from, g.first, to) || !this.hooks.onMove(g.from, g.first, to)) {
      const v = this.views[to];
      if (v) fx.shake(v.root, 6);
      this.hooks.sound('error');
      this.cancelGrab();
    }
  }

  /** 放下手里的一段：花弹回原位 */
  cancelGrab(animate = true): void {
    const g = this.grab;
    this.grab = null;
    this.clearTargets();
    if (!g) return;
    const v = this.views[g.from];
    g.nodes.forEach((n, k) => {
      if (!n.isValid) return;
      const wp = n.worldPosition.clone();
      if (v) {
        n.parent = v.root;
        const lp = new Vec3();
        (v.root.getComponent(UITransform) as UITransform).convertToNodeSpaceAR(wp, lp);
        n.setPosition(lp);
      }
      Tween.stopAllByTarget(n);
      const home = new Vec3(0, this.cellY(g.first + k), 0);
      if (animate) tween(n).to(0.14, { position: home, scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' }).start();
      else {
        n.setPosition(home);
        n.setScale(1, 1, 1);
      }
    });
  }

  private showTargets(from: number, first: number): void {
    this.views.forEach((v, i) => {
      if (!v) return;
      const op = opacity(v.glow);
      Tween.stopAllByTarget(op);
      if (i === from) {
        setColor(v.glow, hex(this.fc.glowFrom));
        op.opacity = 70;
      } else if (Rules.canDrop(this.s, from, first, i)) {
        setColor(v.glow, hex(this.fc.glowOk));
        op.opacity = 80;
      } else op.opacity = 0;
    });
  }

  /** 拖到哪根绳上面：能放的那根更亮，下一个空位上出落点圈（docs/ux/game.md） */
  private hover(rope: number): void {
    const g = this.grab;
    if (!g) return;
    let target = -1;
    this.views.forEach((v, i) => {
      if (!v || i === g.from) return;
      const ok = Rules.canDrop(this.s, g.from, g.first, i);
      opacity(v.glow).opacity = ok ? (i === rope ? 150 : 80) : 0;
      if (ok && i === rope) target = i;
    });
    if (this.spots.length > 0 && this.spots[0].rope === target) return;
    this.clearSpots();
    if (target >= 0) this.addSpots(target, g.nodes.length);
  }

  /** 在第 rope 根绳接下来的 count 个空位上各画一个落点圈 */
  private addSpots(rope: number, count: number): void {
    const r = this.s.ropes[rope];
    if (!r) return;
    for (let k = 0; k < count; k++) {
      const n = drawSpot(this.marks, this.flower * 0.94, hex(this.fc.glowOk));
      at(n, this.ropeX(rope), this.cellY(r.f.length + k, rope));
      fx.popIn(n, k * 0.03, 0.16);
      tween(n).repeatForever(tween(n).by(6, { angle: -360 })).start();
      this.spots.push({ rope, node: n });
    }
  }

  private clearSpots(): void {
    for (const sp of this.spots) {
      Tween.stopAllByTarget(sp.node);
      sp.node.destroy();
    }
    this.spots = [];
  }

  private clearTargets(): void {
    this.clearSpots();
    for (const v of this.views) {
      if (!v) continue;
      Tween.stopAllByTarget(opacity(v.glow));
      opacity(v.glow).opacity = 0;
    }
  }

  // ---------------------------------------------------------------- 动画

  /**
   * 走完一步以后按事件播：一段花落到目标绳；收盆的绳花一朵朵缩进盆里、盆弹一下（hooks.onCollect），
   * 换上的新绳从上面落下来；问号花翻开；藤蔓散开。s 是走完以后的局面（场地最后照它画）；
   * before 是走之前的局面：规则在原对象上原地改，this.s 和 s 是同一个，起飞点、绳位、落点要按 before 算
   */
  animate(events: GameEvent[], s: GameState, before?: GameState): number {
    const c = this.cfg;
    // 下面算「走之前」的坐标（ropeX、liveCount 都读 this.s），到第 4 步 redraw(s) 再换成新局面
    if (before) this.s = before;
    // 直接收盆（道具）当成一次「挪花」播：从各根绳抽出来的花飞到那一盆的绳上，再照常收盆
    const fill = events.find((e): e is Extract<GameEvent, { type: 'fill' }> => e.type === 'fill');
    const mv: Extract<GameEvent, { type: 'move' }> | undefined =
      events.find((e): e is Extract<GameEvent, { type: 'move' }> => e.type === 'move') ??
      (fill ? { type: 'move', from: -1, first: 0, to: fill.rope, count: fill.cells.length } : undefined);
    const collects = events.filter((e): e is Extract<GameEvent, { type: 'collect' }> => e.type === 'collect');
    const collected = new Set(collects.map((e) => e.rope));
    // 整串互换（docs/01 1.3）：源绳那一串落到目标绳的第 0 格起，目标绳原来那一串（back）飞回源绳的第 0 格起
    const swap = !!mv && events.some((e) => e.type === 'swap');
    let back: Node[] = [];
    if (swap && mv) {
      const tv = this.views[mv.to];
      back = tv ? tv.flowers.filter((n) => n.parent === tv.root) : [];
      for (const n of back) this.toLift(n);
    }
    // 1. 正在动的花：手里拿着的（拖动、点选），没有（代打、提示、演示）就从源绳上取
    let movers: Node[] = [];
    if (fill) {
      movers = fill.cells.map(([k, j]) => this.views[k]?.flowers[j]).filter((n): n is Node => !!n);
      for (const n of movers) this.toLift(n);
      this.clearTargets();
    } else if (mv) {
      if (this.grab && this.grab.from === mv.from && this.grab.first === mv.first) movers = this.grab.nodes;
      else {
        const v = this.views[mv.from];
        movers = v ? v.flowers.slice(mv.first) : [];
        for (const n of movers) this.toLift(n);
      }
      this.grab = null;
      this.clearTargets();
    }
    // 2. 收盆的绳整根摘下来当「残影」：花和盆留在 lift 层里播完再删
    const ghosts = new Map<number, { pot: Node; flowers: Node[] }>();
    for (const i of collected) {
      const v = this.views[i];
      if (!v) continue;
      // 互换时两根绳上原来的花都已经摘下来（movers、back），不算进残影
      const fl = v.flowers.filter((n) => n.parent === v.root);
      for (const n of fl) this.toLift(n);
      this.toLift(v.pot);
      ghosts.set(i, { pot: v.pot, flowers: fl });
    }
    // 走之前每根绳的 x、竹竿的宽：有绳退场时，剩下的绳从旧位置滑到新位置、竹竿收窄
    const oldX = this.s.ropes.map((_r, i) => this.ropeX(i));
    // 每排的竹竿原来多宽（双排时两排各自收窄）
    const oldBeamW = Array.from({ length: this.rows }, (_, row) => this.beamW(row));
    // 收盆的绳：绳线也摘下来，退场的话慢慢收上去
    const lines = new Map<number, Node>();
    for (const i of collected) {
      const v = this.views[i];
      if (!v) continue;
      this.toLayer(v.line, this.lines);
      lines.set(i, v.line);
    }
    // 3. 走之前的目标绳有几朵（动画的落点）
    const destLen = !mv || swap ? 0 : before ? (before.ropes[mv.to]?.f.length ?? 0) : (s.ropes[mv.to]?.f.length ?? 0) - mv.count;
    const srcX = mv && mv.from >= 0 ? this.ropeX(mv.from) : 0;
    const destX = mv ? this.ropeX(mv.to) : 0;
    // 4. 照新局面重画（收盆的绳、刚落下的花先藏着）；只重建变了的绳
    const touched = new Set<number>(collected);
    if (mv) {
      touched.add(mv.from);
      touched.add(mv.to);
    }
    if (fill) for (const [k] of fill.cells) touched.add(k);
    this.redraw(s, before, touched);
    let t = 0;
    // 5. 落花：一朵接一朵落到空位上，落地压一下、响一声
    if (mv) {
      const dv = this.views[mv.to];
      const landing = !collected.has(mv.to) && dv ? dv.flowers.slice(destLen) : [];
      for (const ln of landing) ln.active = false;
      movers.forEach((m, k) => {
        Tween.stopAllByTarget(m);
        const to = new Vec3(destX, this.cellY(destLen + k, mv.to), 0);
        tween(m)
          .delay(k * 0.03)
          .to(c.flySec, { position: to, scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' })
          .call(() => {
            if (k === 0) this.hooks.sound('bowl');
            const real = landing[k];
            if (real && real.isValid) {
              real.active = true;
              fx.squash(real, 0.82);
              m.destroy();
            } else if (!collected.has(mv.to)) m.destroy();
            else fx.squash(m, 0.82);
          })
          .start();
      });
      // 互换：目标绳原来那一串飞回源绳
      if (swap) {
        const sv = this.views[mv.from];
        const homes = !collected.has(mv.from) && sv ? sv.flowers.slice(0, back.length) : [];
        for (const h of homes) h.active = false;
        back.forEach((m, k) => {
          Tween.stopAllByTarget(m);
          tween(m)
            .delay(k * 0.03)
            .to(c.flySec, { position: new Vec3(srcX, this.cellY(k, mv.from), 0), scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' })
            .call(() => {
              const real = homes[k];
              if (real && real.isValid) {
                real.active = true;
                fx.squash(real, 0.82);
                m.destroy();
              } else if (!collected.has(mv.from)) m.destroy();
              else fx.squash(m, 0.82);
            })
            .start();
        });
      }
      t = c.flySec + Math.max(movers.length, back.length) * 0.03 + (collects.length > 0 ? 0.2 : 0);
    }
    // 6. 收盆（docs/ux/game.md）：花从离盆最近的那朵起一朵朵顺着绳飞进盆里 → 盆一颤换成满盆的花 → 连盆带花离开竹竿，
    // 交给 onCollect 飞到顶上收成花廊的那一格 → 换上的新绳从上面落下；退场的话绳线收上去，剩下的绳滑开、重新排匀
    let free = t;
    let slideAt = -1;
    // 同一根绳一步里收了几盆：最后一次收完才落新绳；后面几盆接在前一盆后面播
    const lastOf = new Map<number, number>();
    collects.forEach((e, ci) => lastOf.set(e.rope, ci));
    const doneAt = new Map<number, number>();
    collects.forEach((e, ci) => {
      const prev = doneAt.get(e.rope);
      if (prev !== undefined) {
        // 接着收的一盆：没有花可飞了（换上来就是满的），盆位上直接冒出满盆、起飞
        const x = oldX[e.rope];
        const fy = this.potY(e.rope) - this.potH / 2 + fullPotLift(this.potW);
        const tp = prev + 0.15;
        fx.delay(this.node, tp, () => {
          this.hooks.sound('bowlDone');
          const full = drawFullPot(this.lift, e.color, this.potW);
          at(full, x, fy);
          full.setScale(0.2, 0.2, 1);
          tween(full)
            .to(0.18, { scale: new Vec3(1.12, 1.12, 1) }, { easing: 'backOut' })
            .to(0.1, { scale: new Vec3(1, 1, 1) })
            .delay(0.1)
            .call(() => {
              this.hooks.onCollect(x, fy, e.color, e.count, this.potW);
              full.destroy();
            })
            .start();
          fx.sparkle(this.lift, x, fy, 10, this.potW, this.colorOf(e.color), 28);
        });
        doneAt.set(e.rope, tp + 0.4);
        const nv = this.views[e.rope];
        if (lastOf.get(e.rope) === ci) {
          if (nv) {
            this.dropIn(nv.root, tp + 0.45);
            fx.delay(this.node, tp + 0.45 + 0.26, () => this.hooks.sound('land'));
          } else slideAt = Math.max(slideAt, tp + 0.4);
        }
        free = Math.max(free, tp + 0.55);
        t = Math.max(t, tp + 0.75);
        return;
      }
      const g = ghosts.get(e.rope);
      if (!g) return;
      const t0 = t + ci * 0.2;
      const x = oldX[e.rope];
      const py = this.potY(e.rope);
      // 离盆最近的先进（从上往下）
      const own = g.flowers.slice().sort((a, b) => b.position.y - a.position.y);
      const fl = mv && mv.to === e.rope ? own.concat(movers) : swap && mv && mv.from === e.rope ? own.concat(back) : own;
      const step = 0.06;
      fl.forEach((f, k) => {
        // 刚落下的那一段不停：先让它落到绳上（落花在 t 之前播完），再接着飞进盆里。
        // 原来这里把落花的动画也停了，长串花落到一半卡住、没对齐就被收走（用户 2026-11-23 反馈）
        if (!movers.includes(f) && !back.includes(f)) Tween.stopAllByTarget(f);
        tween(f)
          .delay(t0 + k * step)
          .to(0.16, { position: new Vec3(x, py + this.potH * 0.15, 0), scale: new Vec3(0.3, 0.3, 1) }, { easing: 'quadIn' })
          .call(() => {
            this.hooks.sound('pop');
            if (g.pot?.isValid) fx.squash(g.pot, 0.88);
            f.destroy();
          })
          .start();
      });
      const tp = t0 + fl.length * step + 0.16;
      // 盆一颤，换成满盆的花（同一个盆，盆底对齐）
      fx.delay(this.node, tp, () => {
        this.hooks.sound('bowlDone');
        const col = this.colorOf(e.color);
        g.pot?.isValid && g.pot.destroy();
        const full = drawFullPot(this.lift, e.color, this.potW);
        const fy = py - this.potH / 2 + fullPotLift(this.potW);
        at(full, x, fy);
        full.setScale(0.8, 1.2, 1);
        tween(full)
          .to(0.12, { scale: new Vec3(1.18, 0.86, 1) }, { easing: 'quadOut' })
          .to(0.16, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
          .delay(0.12)
          .call(() => {
            // 交给 GamePage：从这里起飞，飞进顶上那一格（它画一个一样的满盆接着飞）
            this.hooks.onCollect(x, fy, e.color, e.count, this.potW);
            full.destroy();
          })
          .start();
        fx.ring(this.lift, x, fy, this.potW * 0.5, this.potW * 1.8, lighten(col, 0.3), 0.4);
        fx.sparkle(this.lift, x, fy + this.potW * 0.3, 10, this.potW, col, 28);
      });
      doneAt.set(e.rope, tp + 0.4);
      const last = lastOf.get(e.rope) === ci;
      const nv = last ? this.views[e.rope] : null;
      const line = lines.get(e.rope);
      if (!last) {
        // 后面还要接着收：旧绳线先淡掉，新绳等最后一盆收完再落
        if (line) tween(opacity(line)).delay(tp).to(0.15, { opacity: 0 }).call(() => line.destroy()).start();
        // 新绳先藏起来（不然它在原位露一下）
        const v = this.views[e.rope];
        if (v) opacity(v.root).opacity = 0;
      } else if (nv) {
        // 换上新绳：旧绳线淡掉，新绳带着盆和花从上面落下
        if (line) tween(opacity(line)).delay(tp).to(0.15, { opacity: 0 }).call(() => line.destroy()).start();
        this.dropIn(nv.root, tp + 0.45);
        fx.delay(this.node, tp + 0.45 + 0.26, () => this.hooks.sound('land'));
      } else if (line) {
        // 退场：绳线往上收进竹竿，然后剩下的绳滑开
        const p = line.position.clone();
        tween(line)
          .delay(tp + 0.1)
          .to(0.3, { scale: new Vec3(1, 0.02, 1) }, { easing: 'quadIn' })
          .call(() => line.destroy())
          .start();
        line.setPosition(p);
        slideAt = Math.max(slideAt, tp + 0.4);
      }
      free = Math.max(free, tp + (nv ? 0.55 : 0.45));
      t = Math.max(t, tp + (nv ? 0.75 : 0.7));
    });
    // 有绳退场：剩下的绳从旧位置滑到新位置，竹竿跟着收窄
    if (slideAt >= 0) {
      this.views.forEach((v, i) => {
        if (!v) return;
        const nx = v.root.position.x;
        if (Math.abs(oldX[i] - nx) < 0.5) return;
        v.root.setPosition(oldX[i], v.root.position.y, 0);
        tween(v.root).delay(slideAt).to(0.32, { position: new Vec3(nx, v.root.position.y, 0) }, { easing: 'quadInOut' }).start();
      });
      this.settleAt = Math.max(this.settleAt, this.now + slideAt + 0.6);
      // 每排的竹竿跟着自己那排收窄（原来只有上排有过渡，下排的竹竿一下变短）
      this.beams.forEach((b, row) => {
        const from = oldBeamW[row];
        if (!b || !b.isValid || from === undefined) return;
        const k = from / (this.beamW(row));
        if (Math.abs(k - 1) < 0.001) return;
        b.setScale(k, 1, 1);
        tween(b).delay(slideAt).to(0.32, { scale: new Vec3(1, 1, 1) }, { easing: 'quadInOut' }).start();
      });
    }
    // 7. 翻花、解锁、解冻
    for (const e of events) {
      if (e.type === 'thaw') {
        // 收了阳光盆：每根绳上冒一圈淡蓝冰晶（冰在重画时已经没了）
        fx.delay(this.node, free, () => {
          this.hooks.sound('card');
          this.s.ropes.forEach((r, i) => {
            if (r) fx.sparkle(this.lift, this.ropeX(i), this.cellY(Math.max(0, Math.floor((r.f.length - 1) / 2)), i), 10, this.flower * 1.2, new Color(170, 225, 255, 255), 26);
          });
        });
      } else if (e.type === 'reveal') {
        const f = this.views[e.rope]?.flowers[e.cell];
        if (f) {
          f.setScale(0, 1, 1);
          tween(f).delay(free).to(0.18, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
          fx.delay(this.node, free, () => {
            this.hooks.sound('card');
            fx.sparkle(this.lift, this.ropeX(e.rope), this.cellY(e.cell, e.rope), 6, this.flower * 0.8, lighten(this.colorOf(e.color), 0.3), 24);
          });
        }
      } else if (e.type === 'untie') {
        // 绳结断开：结在重画时已经没了，原处崩出几点麻色碎屑
        fx.delay(this.node, free, () => {
          this.hooks.sound('card');
          for (const k of e.cells) fx.sparkle(this.lift, this.ropeX(e.rope), this.cellY(k, e.rope) - this.cellH / 2, 7, this.flower * 0.9, TWINE, 22);
        });
      } else if (e.type === 'unlock') {
        const x = this.ropeX(e.rope);
        fx.delay(this.node, free, () => {
          this.hooks.sound('unlock');
          for (let k = 0; k < 3; k++) fx.sparkle(this.lift, x, this.cellY(k * 2, e.rope), 10, 130, lighten(hex(this.fc.vine), 0.35), 30);
        });
      }
    }
    this.busyUntil = this.now + free;
    return t;
  }

  private toLift(n: Node): void {
    this.toLayer(n, this.lift);
  }

  /** 挪到另一层，位置不变 */
  private toLayer(n: Node, layer: Node): void {
    const wp = n.worldPosition.clone();
    n.parent = layer;
    const lp = new Vec3();
    (layer.getComponent(UITransform) as UITransform).convertToNodeSpaceAR(wp, lp);
    n.setPosition(lp);
  }

  /** 加了一根绳（技能、复活）：整个重画，新绳从上面落下 */
  added(s: GameState, rope: number): void {
    this.build(s);
    const v = this.views[rope];
    if (v) this.dropIn(v.root, 0.05);
    fx.delay(this.node, 0.3, () => this.hooks.sound('land'));
    this.busyUntil = this.now + 0.4;
  }

  // ---------------------------------------------------------------- 提示

  /**
   * 提示一步（闲着不点、提示技能、第一关的引导）：描边框圈出要拿的那一段，目标绳的空位上出落点圈，
   * 一只手按住这一段拖到目标绳、松开，反复演示。返回提示节点（调用方负责销毁）
   */
  hint(m: Move): Node | null {
    const [from, first, to] = m;
    const r = this.s.ropes[from];
    const dest = this.s.ropes[to];
    if (!r || !dest || !this.views[to]) return null;
    const n = box('hint', this.marks, this.w, this.h);
    const count = r.f.length - first;
    const x = this.ropeX(from);
    const tx = this.ropeX(to);
    const y0 = this.cellY(first, from);
    const y1 = this.cellY(r.f.length - 1, from);
    const pad = this.flower * 1.08;
    const frame = drawOutline(n, pad, y0 - y1 + pad, hex(this.fc.hint));
    at(frame, x, (y0 + y1) / 2);
    fx.breathe(frame, 0.04, 0.9);
    // 整串互换：这一串从目标绳第 0 格起放（目标绳原来那串换过来）；普通接绳接在目标绳尾后面
    const base = Rules.canSwap(this.s, from, first, to) ? 0 : dest.f.length;
    for (let k = 0; k < count; k++) {
      const sp = drawSpot(n, this.flower * 0.94, hex(this.fc.hint));
      at(sp, tx, this.cellY(base + k, to));
      tween(sp).repeatForever(tween(sp).by(6, { angle: -360 })).start();
    }
    // 手：指尖在图的左上（按在这一段最上面那朵上），按下 → 拖过去 → 松开淡出 → 回到起点
    const hand = img(n, 'skin/j_finger', 84, 120, 'finger');
    const op = opacity(hand);
    const p0 = new Vec3(x + 17, y0 - 60, 0);
    const p1 = new Vec3(tx + 17, this.cellY(base, to) - 60, 0);
    const loop = (): void => {
      if (!hand.isValid) return;
      hand.setPosition(p0);
      hand.setScale(1.12, 1.12, 1);
      op.opacity = 0;
      tween(op).to(0.15, { opacity: 255 }).delay(1.05).to(0.2, { opacity: 0 }).start();
      tween(hand)
        .to(0.2, { scale: new Vec3(0.94, 0.94, 1) }, { easing: 'quadOut' })
        .delay(0.12)
        .to(0.7, { position: p1 }, { easing: 'quadInOut' })
        .delay(0.12)
        .to(0.2, { scale: new Vec3(1.12, 1.12, 1) })
        .delay(0.3)
        .call(loop)
        .start();
    };
    loop();
    return n;
  }
}

function hasIce(s: GameState): boolean {
  return s.ropes.some((r) => r && (r.frozen || r.ice.some((x) => x)));
}

/** 两根绳画出来一样吗（盆、容量、锁、每朵花和它盖没盖、冻没冻） */
function sameRope(a: Rope, b: Rope): boolean {
  if (a.pot !== b.pot || a.cap !== b.cap || a.lock !== b.lock || a.need !== b.need || a.frozen !== b.frozen || a.f.length !== b.f.length) return false;
  for (let i = 0; i < a.f.length; i++) if (a.f[i] !== b.f[i] || a.hid[i] !== b.hid[i] || a.ice[i] !== b.ice[i]) return false;
  return true;
}
