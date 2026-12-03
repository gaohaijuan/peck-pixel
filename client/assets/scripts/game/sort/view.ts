// 排序玩法的局内场地（GameView，docs/gameplay-block.md）：果园 game/gameView.ts 里和场地有关的部分原样搬来——
// 走一步、撤销栈（卡住时一次退到还能过的局面）、直接收盆、提示和死局检查的分帧求解、收尾自动走、第 1 关分步教学、收成花廊。
// 外壳那一半（顶栏、道具栏、连击满屏、夸奖、庆祝、卡住/复活/失败弹窗、续局存档）在 pages/play.ts、pages/flow.ts。
// 改动只有：App.config.levels → sortGen()、App.config.ui → sortUi()、Flow.* → host.*（GameHost 的接口），GamePage 的状态字段换成本类的。
import { Node, tween, UITransform, Vec3 } from 'cc';
import type { BotSkill, GameEvent, RoundResult, RoundStatus } from '../../core/gameplay';
import { stepWindowFor } from '../../core/meta/combo';
import * as PlayerData from '../../core/meta/playerData';
import * as Rules from '../../core/sort/rules';
import { GameState, LoseReason, Status } from '../../core/sort/rules';
import * as Solver from '../../core/sort/solver';
import type { Move } from '../../core/sort/types';
import { App } from '../../services/app';
import { buzz, sfx } from '../../services/audio';
import * as fx from '../../ui/fx';
import type { GameHost, GameView, GoalView } from '../../ui/gameHost';
import { tr } from '../../ui/i18n';
import { at, box, COLOR, fit, hex, opacity, text } from '../../ui/kit';
import { slideIn } from '../../ui/motion';
import { Screen } from '../../ui/screen';
import { ui } from '../../ui/shell';
import { Board } from './board';
import { setCoinColor, setTheme } from './draw';
import { sortGen, sortUi } from './cfg';
import { drawFullPot, fullPotLift, propShelf, propSlot, propTab, TAB_ASPECT } from './props';
import { rules, type SortGameLevel } from './rules';

/** 分帧求解的一项：it 跑完把结果交给 done */
type Job = { ver: number; it: Solver.Steps<unknown>; done: (v: unknown) => void };
function solveJob<T>(ver: number, it: Solver.Steps<T>, done: (v: T) => void): Job {
  return { ver, it, done: (v) => done(v as T) };
}
/** 分帧求解每帧最多跑几毫秒（死局检查、提示，见 pumpSolver） */
const SOLVE_MS = 5;
/** 续局现场最多存几步撤销 */
const RUN_UNDO = 30;

interface Snapshot {
  state: Rules.SavedState;
  undo: Rules.SavedState[];
  steps: number;
}

export class SortView implements GameView {
  readonly node: Node;
  s: GameState;
  private board!: Board;
  private field!: Node;
  private shelf!: Node;
  private progress!: ReturnType<typeof text>;
  /** 收成花廊一排（每盆一个篮子，收一盆就有一束飞进去；位置是 fly 层 = 整页的坐标） */
  private baskets: { node: Node; x: number; y: number; s: number; got: boolean }[] = [];
  private total = 0;
  /** 顶栏进度显示到第几盆（盆飞到花廊才加，比规则晚半拍） */
  private shownDone = 0;
  private fieldTop = 0;
  private fieldBottom = 0;
  private captionNode: Node | null = null;
  /** 正在飞向花廊的满盆（过关要等它们落定） */
  private flying = 0;
  private moved = false;
  private stepCount = 0;
  /** 第 1 关分步教学：还要带着走的几步（参考解里到收第一盆为止）；空 = 自由操作 */
  private guide: Move[] = [];
  /** 撤销栈：每走一步前存一份局面（可以连续退，每退一步用一次撤销） */
  private undoStack: GameState[] = [];
  /** 求解器证明这一局已经过不了（封闭循环也在里面）：弹「卡住了」、不亮拖动提示（docs/01 1.5） */
  private dead = false;
  /** 局面的版本：走一步、撤销、复活、开局都加 1；分帧跑的求解只认开始时的版本 */
  private ver = 0;
  private job: Job | null = null;
  private deadPending = false;
  private hintWant: 'skill' | 'idle' | null = null;
  private hintPay: (() => boolean) | null = null;
  private hintFromSkill = false;
  private fillWant: (() => boolean) | null = null;
  private undoWant: (() => boolean) | null = null;
  private deadCache = new Map<string, boolean>();
  private hintCache = new Map<string, Move | null>();
  private hintNode: Node | null = null;
  /** 收尾自动走（docs/01 1.9） */
  private finishCheck = false;
  private finishMove: Move | null = null;
  private finishT = 0;
  private finishLifted = false;
  /** 代打：拿起来了、等着放下的那一步 */
  private autoMove: Move | null = null;

  constructor(
    private readonly host: GameHost,
    private readonly lv: SortGameLevel,
  ) {
    this.node = box('sortView', host.stage, Screen.W, Screen.H);
    // 存钱罐、主题轮换默认关（economy.json 的 piggy、themes）：这一局按原样画
    setCoinColor(-1);
    setTheme('');
    this.s = GameState.fromLevel(lv, 0);
    if (sortGen().undoKeepsReveal) Rules.trackIds(this.s);
    this.total = lv.target;
  }

  // ---------------------------------------------------------------- GameView

  start(intro: boolean): void {
    this.guide = this.guideSteps();
    if (this.guide.length > 0) App.platform.track('tutorial_begin', { tutorial: 'guide_1' });
    this.deadPending = true;
    this.layout(intro);
  }

  status(): RoundStatus {
    return rules.status(this.s);
  }

  counter(): number {
    return 0;
  }

  goals(): GoalView[] {
    return [];
  }

  result(): RoundResult {
    return rules.result(this.s);
  }

  cleared(): number {
    return this.s.done;
  }

  steps(): number {
    return this.stepCount;
  }

  /** 撤销栈里还有吗 */
  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  /** 复活（外壳已经扣过广告/金币）：卡住送一根空白绳，时间到加 30 秒 */
  revive(): void {
    const ev = Rules.revive(this.s);
    this.undoStack = [];
    this.dead = false;
    this.changed();
    this.deadPending = true;
    const added = ev.find((e) => e.type === 'addRope');
    if (added && added.type === 'addRope') {
      this.board.added(this.s, added.rope);
      sfx('rope');
    } else this.layout(false);
    this.host.skillsChanged(null);
  }

  /** 这个技能用了有没有效果（果园 Flow.hasEffect） */
  private hasEffect(id: string): string | null {
    if (id === 'undo') return this.canUndo ? null : 'UI_UNDO_EMPTY';
    if (id === 'hint') return !Rules.hasMove(this.s) ? 'UI_HINT_EMPTY' : this.dead ? 'UI_DEAD_END' : null;
    if (id === 'fill') return Rules.fillTargets(this.s).length === 0 ? 'UI_FILL_EMPTY' : null;
    if (id === 'rope') return this.s.ropeAdded ? 'UI_ROPE_EMPTY' : null;
    return null;
  }

  useSkill(id: string, pay: () => boolean): string | null {
    const none = this.hasEffect(id);
    if (none) return none;
    // 直接收盆、卡住时的撤销正在分帧算：再点什么技能都先不理；提示正在算、已经亮着：再点不算
    if (this.skillBusy()) return 'busy';
    if (id === 'hint' && this.hintBusy()) return 'busy';
    if (id === 'fill') {
      this.fillWant = pay;
      return null;
    }
    if (id === 'hint') {
      this.hintWant = 'skill';
      this.hintPay = pay;
      return null;
    }
    if (id === 'undo') {
      const ok = this.undo(pay);
      this.host.skillsChanged();
      return ok ? null : 'busy';
    }
    if (id === 'rope') {
      if (!pay()) return 'busy';
      this.act(() => Rules.addRope(this.s));
      return null;
    }
    return 'UI_SKILL_NO_EFFECT';
  }

  skillOff(id: string): boolean {
    return id === 'undo' && this.undoStack.length === 0;
  }

  cancelSkill(): void {
    this.hintWant = null;
    this.hintPay = null;
  }

  rescueSkills(): string[] {
    const out: string[] = [];
    if (this.canUndo) out.push('undo');
    if (!this.s.ropeAdded) out.push('rope');
    return out;
  }

  resume(): boolean {
    return Rules.resume(this.s);
  }

  restuck(): void {
    this.s.status = Status.LOST;
    this.s.loseReason = LoseReason.STUCK;
  }

  /** 闲着不点（外壳按 shell_ui.hint 的秒数调）：自动亮一个提示。死局不亮：能走的只有来回挪的那几步 */
  hint(): void {
    if (this.guide.length > 0 || App.flags.autoplay || this.dead || this.deadPending || this.hintNode || this.hintWant) return;
    if (this.board.busy || this.board.holding || this.s.status !== Status.PLAYING) return;
    this.hintWant = 'idle';
  }

  /** 代打（./run.sh auto、录屏）：像点选一样先拿起那一段、悬一下（下一次调用）再放下 */
  botStep(_skill: BotSkill): boolean {
    if (this.s.status !== Status.PLAYING) return false;
    if (this.board.busy) return true;
    if (this.autoMove) {
      const m = this.autoMove;
      this.autoMove = null;
      if (!this.doMove(m[0], m[1], m[2])) this.board.cancelGrab();
      return true;
    }
    const m = Solver.hint(this.s, sortGen().hintBudget, sortGen().hintBeam);
    if (!m) return false;
    if (this.board.autoPick(m[0], m[1])) this.autoMove = m;
    else this.doMove(m[0], m[1], m[2]);
    return true;
  }

  busy(): boolean {
    return this.board.busy || this.flying > 0;
  }

  snapshot(): unknown {
    const snap: Snapshot = { state: Rules.saveState(this.s), undo: this.undoStack.slice(-RUN_UNDO).map((u) => Rules.saveState(u)), steps: this.stepCount };
    return snap;
  }

  restore(raw: unknown): void {
    if (typeof raw !== 'object' || raw === null) return;
    const snap = raw as Snapshot;
    const st = Rules.loadState(this.lv, snap.state);
    if (!st) return;
    // 没步可走的卡住（还能用道具救）也要续：外壳看到卡住会重新弹「卡住了」
    const stuck = st.status === Status.LOST && st.loseReason === LoseReason.STUCK;
    if (st.status !== Status.PLAYING && !stuck) return;
    this.s = st;
    this.undoStack = (snap.undo ?? []).map((u) => Rules.loadState(this.lv, u)).filter((u): u is GameState => u !== null);
    this.stepCount = snap.steps ?? 0;
    this.moved = true;
    this.guide = [];
    this.changedQuiet();
    this.deadPending = !stuck;
    this.layout(false);
  }

  comboSteps(): number {
    return stepWindowFor(App.config.eco.combo, Rules.maxCap(this.s), this.lv.kind);
  }

  tick(dt: number): void {
    if (!this.board) return;
    this.board.tick(dt);
    // 限时关：走第一步才开始走（主线不限时，计时无尽默认关）
    if (this.s.status === Status.PLAYING && this.moved && this.s.clock !== Infinity) {
      const ev = Rules.tick(this.s, dt);
      if (ev.length) this.play(ev);
    }
    // 分步教学：一直圈着这一步（走完、拿起时撤掉，闲下来马上再圈下一步）
    if (this.guide.length > 0 && !this.hintNode && !this.board.busy && !this.board.holding && this.s.status === Status.PLAYING) this.hintNode = this.board.hint(this.guide[0]);
    this.pumpSolver();
    this.autoFinish(dt);
  }

  destroy(): void {
    this.job = null;
    if (this.node.isValid) this.node.destroy();
  }

  // ---------------------------------------------------------------- 版式（果园 GamePage.layout 的花廊和场地部分）

  private layout(intro: boolean): void {
    this.node.destroyAllChildren();
    this.hintNode = null;
    const a = this.host.area;
    const top = a.y + a.h / 2;
    // ---- 收成花廊（docs/ux/game.md）：一条格子花架，上方居中的页签写「收了几盆 / 要收几盆」，一排小篮子横向铺满
    const rowH = 118;
    const rowW = Screen.W - 32;
    const tabW = 190;
    const tabH = tabW * TAB_ASPECT;
    const rowY = top - tabH + 10 - rowH / 2;
    this.shelf = box('shelf', this.node, Screen.W, Screen.H);
    at(propTab(this.shelf, tabW), 0, rowY + rowH / 2 + tabH / 2 - 12);
    at(propShelf(this.shelf, rowW, rowH), 0, rowY);
    this.progress = text(this.shelf, `${this.total}/${this.total}`, 38, { color: hex('#7A4A1E'), outline: null });
    at(this.progress.node, 0, rowY + rowH / 2 + tabH / 2 - 8);
    fit(this.progress, tabW - 50, 38, 24);
    const span = rowW - 56;
    const step = Math.min(110, span / this.total);
    const bx0 = -(step * this.total) / 2;
    const bs = Math.min(60, step * 0.7);
    const baseY = rowY - rowH / 2 + 22;
    this.baskets = [];
    for (let i = 0; i < this.total; i++) {
      const x = bx0 + step * (i + 0.5);
      const got = i < this.s.done;
      const node = propSlot(this.shelf, bs, got ? this.s.collected[i] : -1);
      at(node, x, baseY);
      this.baskets.push({ node, x, y: baseY, s: bs, got });
    }
    if (intro) slideIn(this.shelf, 60, 0.05, 0.38);

    // ---- 场地：花廊下面的全部高度
    this.fieldTop = rowY - rowH / 2 - 12;
    this.fieldBottom = a.y - a.h / 2;
    const fh = this.fieldTop - this.fieldBottom;
    this.field = box('fieldHolder', this.node, Screen.W, fh);
    at(this.field, 0, (this.fieldTop + this.fieldBottom) / 2);
    const cfg = sortUi();
    this.board = new Board(this.field, Screen.W - 16, fh, this.s, cfg.board, cfg.flowers, {
      onMove: (from, first, to) => this.guideAllows(from, first, to) && this.doMove(from, first, to),
      canGrab: (rope, first) => this.guide.length === 0 || (this.guide[0][0] === rope && this.guide[0][1] === first),
      onGrab: () => this.clearHint(),
      onCollect: (x, y, color, count, size) => this.collected(x, y + (this.fieldTop + this.fieldBottom) / 2, color, count, size),
      canTouch: () => !this.host.isPaused() && this.s.status === Status.PLAYING && !this.skillBusy() && !this.finishMove,
      // 拿起、落下轻震一下，收满一盆震得重一点
      sound: (n) => {
        sfx(n);
        if (n === 'bo' || n === 'bowl') buzz('light');
        else if (n === 'bowlDone') buzz('medium');
      },
    });
    this.board.build(this.s, intro);
    // 开局说明（tuning.json 的 captions：关卡号 → 文案键）：场地下面一行字，不弹窗；收了第一盆就收掉
    this.captionNode = null;
    const cap = cfg.captions[String(this.host.levelId())];
    if (cap && this.s.done === 0) {
      const l = text(this.node, tr(cap), 34, { color: COLOR.white, outline: COLOR.navy, outlineWidth: 3, width: Math.min(700, Screen.W - 40), lineHeight: 44 });
      at(l.node, 0, this.fieldBottom + 40);
      this.captionNode = l.node;
      if (intro) fx.fadeIn(l.node, 0.3, 0.5);
    }
    this.shownDone = this.s.done;
    this.progress.string = `${this.shownDone}/${this.total}`;
  }

  // ---------------------------------------------------------------- 输入

  /** 走一步（手势、代打、收尾自动走都走这里）：走不了返回 false */
  doMove(from: number, first: number, to: number): boolean {
    if (this.host.isPaused() || this.s.status !== Status.PLAYING) return false;
    const snap = this.s.clone();
    const ev = Rules.move(this.s, from, first, to);
    if (ev.length === 0) return false;
    this.undoStack.push(snap);
    this.stepCount++;
    if (this.guide.length > 0) {
      this.guide.shift();
      if (this.guide.length === 0) {
        PlayerData.markTip(App.save.data, 'guide_1');
        App.save.write();
        App.platform.track('tutorial_complete', { tutorial: 'guide_1' });
      }
    }
    this.clearHint();
    this.moved = true;
    this.dead = false;
    this.play(ev, snap, true);
    this.host.skillsChanged(null);
    return true;
  }

  /**
   * 收尾自动走（docs/01 1.9）：玩家走完一步、动画停下以后，如果走一步就能过关，替玩家拿起那一段、悬一下再放下，不用再点。
   * 连打、分步教学不管；玩家手里拿着花时不抢
   */
  private autoFinish(dt: number): void {
    const c = sortUi().finish;
    if (App.flags.autoplay || this.guide.length > 0 || this.s.status !== Status.PLAYING) {
      this.finishCheck = false;
      this.finishMove = null;
      return;
    }
    if (this.board.busy) return;
    if (!this.finishMove) {
      if (!this.finishCheck || this.board.holding || this.host.isPaused()) return;
      this.finishCheck = false;
      const m = Rules.finishingMove(this.s, c.maxLeft);
      if (!m) return;
      this.finishMove = m;
      this.finishT = 0;
      this.finishLifted = false;
      this.clearHint();
      return;
    }
    this.finishT += dt;
    const m = this.finishMove;
    if (!this.finishLifted) {
      if (this.finishT < c.after) return;
      if (!this.board.autoPick(m[0], m[1])) {
        this.finishMove = null;
        return;
      }
      this.finishLifted = true;
      this.finishT = 0;
    } else if (this.finishT >= c.lift) {
      this.finishMove = null;
      if (!this.doMove(m[0], m[1], m[2])) this.board.cancelGrab();
    }
  }

  /**
   * 第 1 关分步教学（docs/ux/game.md）：第一次打第 1 关时，按参考解带着走到收第一盆为止，每一步只让拿指定的那段、只能放到指定的绳，
   * 之后自由操作。教完记 seenTips.guide_1，重玩、续局不再教
   */
  private guideSteps(): Move[] {
    if (this.host.levelId() !== 1 || this.moved || App.flags.autoplay) return [];
    if (PlayerData.tipSeen(App.save.data, 'guide_1')) return [];
    const st = this.s.clone();
    const out: Move[] = [];
    for (const m of this.lv.ref) {
      out.push(m);
      const ev = Rules.move(st, m[0], m[1], m[2]);
      if (ev.length === 0) return [];
      if (ev.some((e) => e.type === 'collect')) return out;
    }
    return out;
  }

  /** 教学中只能走指定的那一步（拿对了、放错了绳：花弹回去） */
  private guideAllows(from: number, first: number, to: number): boolean {
    const g = this.guide[0];
    return !g || (g[0] === from && g[1] === first && g[2] === to);
  }

  /** 局面变了（走一步、用道具、撤销、复活）：在算的旧求解作废；还没圈上的提示技能请求一起取消，不扣次数；亮着的提示也撤掉 */
  private changedQuiet(): void {
    this.ver++;
    if (this.hintNode) this.clearHint();
    if (this.hintWant === 'skill') {
      this.hintWant = null;
      this.hintPay = null;
    }
  }

  private changed(): void {
    this.changedQuiet();
  }

  /** 用道具等改了局面的操作：算出事件并播（道具不能撤销） */
  act(step: () => Rules.GameEvent[]): void {
    const before = this.s.clone();
    const ev = step();
    this.undoStack = [];
    this.dead = false;
    this.play(ev, before, false);
    this.host.skillsChanged(null);
  }

  /** 按事件播表现；before：走这一步之前的局面（规则在 this.s 上原地改，动画的起点要按走之前的绳位算） */
  play(events: Rules.GameEvent[], before?: GameState, move = false): void {
    this.changed();
    const added = events.find((e) => e.type === 'addRope');
    if (added && added.type === 'addRope') {
      this.board.added(this.s, added.rope);
      sfx('rope');
    } else if (events.some((e) => e.type === 'move' || e.type === 'fill')) this.board.animate(events, this.s, before);
    this.host.onEvents(events as unknown as GameEvent[], move);
    this.finishCheck = this.s.status === Status.PLAYING;
    // 死局提醒：分帧算（pumpSolver），预算见 gen.json 的 deadBudget
    this.deadPending = this.s.status === Status.PLAYING;
  }

  /** 第 i 个篮子插上一束：原地重画成装满的篮子，弹一下、冒星光 */
  private fillBasket(i: number, color: number): void {
    const b = this.baskets[i];
    if (!b || b.got) return;
    b.got = true;
    propSlot(null, b.s, color, b.node);
    fx.squash(b.node, 0.8);
    const cy = b.y + fullPotLift(b.s);
    fx.sparkle(this.host.fly, b.x, cy, 10, b.s * 1.5, COLOR.yellow, 26);
    fx.ring(this.host.fly, b.x, cy, b.s * 0.6, b.s * 2.4, COLOR.yellow, 0.35);
  }

  /**
   * 收了一盆（场地播到盆口冒出那一束时调）：上方飘一句夸奖，满盆沿弧线飞进下一个空篮子，篮子弹一下、花廊进度 +1；算一次连击（外壳）
   */
  private collected(x: number, y: number, color: number, count: number, size: number): void {
    const fly = this.host.fly;
    const n = Math.min(count, this.total);
    const b = this.baskets[n - 1];
    if (this.captionNode?.isValid) {
      const cn = this.captionNode;
      this.captionNode = null;
      tween(opacity(cn)).to(0.3, { opacity: 0 }).call(() => cn.destroy()).start();
    }
    // 满盆：从绳上那个盆的位置起飞（场地已经把它换成满盆、同样大小），先往上一提，再沿弧线飞进那一格
    const bq = drawFullPot(fly, color, size);
    at(bq, x, y);
    const word = text(null, tr(`UI_PRAISE_${((count - 1) % 4) + 1}`), 48, { color: COLOR.yellow, outline: COLOR.navy, outlineWidth: 5 });
    const half = Screen.W / 2 - 110;
    fx.floatUp(fly, word.node, Math.max(-half, Math.min(half, x)), y + size * 0.9 + 30, 56, 0.85);
    this.flying++;
    const land = (): void => {
      this.flying = Math.max(0, this.flying - 1);
      bq.destroy();
      this.shownDone = Math.max(this.shownDone, n);
      if (this.progress.node.isValid) {
        this.progress.string = `${this.shownDone}/${this.total}`;
        fx.squash(this.progress.node, 1.2);
      }
      this.fillBasket(n - 1, color);
      sfx('coin');
      buzz('light');
    };
    if (b) {
      tween(bq)
        .to(0.12, { position: new Vec3(x, y + 26, 0), scale: new Vec3(1.06, 1.06, 1) }, { easing: 'quadOut' })
        .call(() => fx.flyArc(bq, b.x, b.y + fullPotLift(b.s), 0.48, 80, 'quadInOut', land, b.s / size))
        .start();
    } else land();
    const ut = fly.getComponent(UITransform) as UITransform;
    this.host.hit(ut.convertToWorldSpaceAR(new Vec3(x, y, 0)), Math.min(1, size / 120));
  }

  /**
   * 撤销：退回上一步之前的局面，整个重画（连击当场断）。卡住（没步可走）或死局时一次退到最近一个还能过的局面（docs/01 1.7），只算用一次。
   * pay 在真的退的那一刻调（扣次数），返回 false 就不退。退了（或排上了）返回 true
   */
  undo(pay: () => boolean): boolean {
    if (this.undoStack.length === 0) return false;
    if (this.dead || !Rules.hasMove(this.s)) {
      this.undoWant = pay;
      return true;
    }
    if (!pay()) return false;
    this.undoBack(1);
    return true;
  }

  /** 退 back 步（快照出栈），整个重画 */
  private undoBack(back: number): void {
    let snap: GameState | undefined;
    for (let i = 0; i < back; i++) snap = this.undoStack.pop() ?? snap;
    if (!snap) return;
    // 倒计时不倒回去；退掉的那几步收盆加的秒数减掉
    const cur = this.s.clock;
    snap.clock = cur === Infinity ? Infinity : Math.max(Math.min(cur, 1), cur - (this.s.bonus - snap.bonus));
    if (sortGen().undoKeepsReveal) Rules.keepRevealed(this.s, snap);
    this.s = snap;
    this.changed();
    this.dead = false;
    this.deadPending = true;
    this.layout(false);
    fx.flash(this.host.fly, Screen.W, Screen.H, 60);
    // 撤销就断连击（外壳收到 undo 事件断），存续局现场
    this.host.onEvents([{ type: 'undo' }], false);
  }

  /** 正在算直接收盆、卡住时的撤销 */
  skillBusy(): boolean {
    return this.fillWant !== null || this.undoWant !== null;
  }

  /** 提示正在算，或者技能提示已经亮着：再点提示键不扣、不重算 */
  hintBusy(): boolean {
    return this.hintWant === 'skill' || (this.hintNode !== null && this.hintFromSkill);
  }

  /** 这个局面是不是死局：算过的直接用，没算过当场算 */
  isDead(st: GameState): boolean {
    const k = Rules.key(st);
    let v = this.deadCache.get(k);
    if (v === undefined) {
      v = Solver.deadEnd(st, sortGen().deadBudget);
      this.deadCache.set(k, v);
    }
    return v;
  }

  /** 每帧：接着跑没跑完的求解；没有就按需要开一个（先查死局，再算提示）。局面变了的旧求解丢掉 */
  private pumpSolver(): void {
    if (this.s.status !== Status.PLAYING) {
      this.job = null;
      return;
    }
    if (this.job && this.job.ver !== this.ver) this.job = null;
    if (!this.job) this.job = this.nextJob();
    const end = Date.now() + SOLVE_MS;
    while (this.job) {
      const j = this.job;
      const r = j.it.next();
      if (r.done) {
        this.job = null;
        j.done(r.value);
        this.job = Date.now() < end ? this.nextJob() : null;
        continue;
      }
      if (Date.now() >= end) break;
    }
  }

  private nextJob(): Job | null {
    const cfg = sortGen();
    const ver = this.ver;
    // 卡住时的撤销：算退几步（快照列表拷一份，算的时候不会变）
    if (this.undoWant) {
      return solveJob(ver, Solver.safeReturnSteps(this.undoStack.slice(), cfg.deadBudget, cfg.deadUndoMax, this.deadCache), (back: number) => {
        const pay = this.undoWant;
        this.undoWant = null;
        if (!pay || !pay()) {
          this.deadPending = true;
          return;
        }
        this.undoBack(Math.max(1, back));
        this.host.skillsChanged(null);
      });
    }
    // 直接收盆：挑一盆，挑好扣次数再补；补哪盆都会卡死就不补、不扣
    if (this.fillWant) {
      return solveJob(ver, Solver.bestFillSteps(this.s.clone(), cfg.deadBudget, this.deadCache), (i: number) => {
        const pay = this.fillWant;
        this.fillWant = null;
        if (i < 0) {
          ui.toast(tr('UI_FILL_UNSAFE'));
          return;
        }
        if (!pay || !pay()) return;
        this.act(() => Rules.fillPot(this.s, i));
      });
    }
    if (this.deadPending) {
      this.deadPending = false;
      const k = Rules.key(this.s);
      const apply = (dead: boolean): void => {
        this.deadCache.set(k, dead);
        this.dead = dead;
        const nudge = this.s.status === Status.PLAYING && this.moved && dead;
        this.host.skillsChanged(nudge ? sortUi().tray.rescueSkills : null);
        if (dead) this.host.deadEnd();
      };
      const hit = this.deadCache.get(k);
      if (hit !== undefined) {
        apply(hit);
        return this.nextJob();
      }
      return solveJob(ver, Solver.deadEndSteps(this.s.clone(), cfg.deadBudget), apply);
    }
    if (this.hintWant) {
      const want = this.hintWant;
      const k = Rules.key(this.s);
      const apply = (m: Move | null): void => {
        this.hintCache.set(k, m);
        if (this.hintWant !== want) return;
        this.hintWant = null;
        const pay = this.hintPay;
        this.hintPay = null;
        if (!m) {
          if (want === 'skill') ui.toast(tr('UI_HINT_EMPTY'));
          return;
        }
        if (want === 'idle' && (this.hintNode || this.board.busy || this.board.holding || this.dead)) return;
        if (want === 'skill' && pay && !pay()) return;
        this.clearHint();
        this.hintNode = this.board.hint(m);
        this.hintFromSkill = want === 'skill';
      };
      const hit = this.hintCache.get(k);
      if (hit !== undefined) {
        apply(hit);
        return null;
      }
      return solveJob(ver, Solver.hintSteps(this.s.clone(), cfg.hintBudget, cfg.hintBeam), apply);
    }
    return null;
  }

  private clearHint(): void {
    if (this.hintWant === 'idle') this.hintWant = null;
    this.hintNode?.destroy();
    this.hintNode = null;
    this.hintFromSkill = false;
  }
}
