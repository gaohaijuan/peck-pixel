// 一局游戏的全部规则。纯逻辑、固定步长、不碰界面:
//   真实游戏每帧调 step();机器人和出题工具调同一个 step(),只是不画出来。
// 规则说明见 docs/01 第 1–3 节，改规则时两边一起改。从 0.2.x 的 src/core/game.ts 搬来（legacy/），数值改读 rules.json。

import { Board } from './board';
import { rc } from './config';
import type { Compiled } from './level';
import { Rng } from './rng';
import type { Crate, Critter, CoreEvent, GameStatus } from './types';

export type PickCheck = 'ok' | 'none' | 'full' | 'chain';

/** 回放记录:[tick, 动作, 参数…]。同一关 + 同一份记录 = 一模一样的一局。 */
export type LogEntry = [number, string, ...number[]];

type Snapshot = {
  board: Board;
  tray: Crate[][];
  slots: Crate[];
  critters: Critter[];
  slotCap: number;
  adSlots: number;
  boosterSlot: boolean;
  tick: number;
  picks: number;
  nextId: number;
  rngState: number;
};

export class Game {
  readonly level: Compiled;
  board: Board;
  /** 托盘:每列下标 0 是最前排 */
  tray: Crate[][];
  /** 槽位里的盒子,按进来的先后排;空出来的位置后面的会补上 */
  slots: Crate[] = [];
  slotCap = rc().slots;
  /** 看广告解锁了几个窝(最多 AD_SLOTS 个) */
  adSlots = 0;
  /** 用过“加个窝”道具没有 */
  boosterSlot = false;
  critters: Critter[] = [];
  tick = 0;
  status: GameStatus = 'playing';
  picks = 0;
  boostersUsed = 0;
  /** 界面每帧取走并清空;机器人跑的时候把 emit 关掉 */
  events: CoreEvent[] = [];
  emit = true;
  log: LogEntry[] = [];
  private rng: Rng;
  private nextId = 1;
  private history: Snapshot[] = [];

  /** init=false 只给 clone() 用:跳过建画板,马上会被存档点覆盖 */
  constructor(level: Compiled, init = true) {
    this.level = level;
    this.rng = new Rng(level.def.seed * 7919 + 17);
    if (!init) {
      this.board = undefined as unknown as Board;
      this.tray = [];
      return;
    }
    this.board = Board.build(level.w, level.h, level.colors.length - 1, level.cells, level.ice);
    this.tray = (level.def.tray ?? []).map((col) =>
      col.map((d) => ({
        id: this.nextId++,
        c: level.keys.indexOf(d.c),
        n: d.n,
        total: d.n,
        hidden: !!d.hidden,
        chain: d.chain ?? 0,
        cd: 0,
      })),
    );
    this.revealFronts();
  }

  // ───────── 查询 ─────────

  private ev(e: CoreEvent): void {
    if (this.emit) this.events.push(e);
  }

  /** 连体盒的另一半在托盘哪里 */
  private findPartner(cr: Crate): { col: number; row: number } | null {
    for (let col = 0; col < this.tray.length; col++) {
      const row = this.tray[col].findIndex((o) => o !== cr && o.chain === cr.chain);
      if (row >= 0) return { col, row };
    }
    return null;
  }

  canPick(col: number, row = 0): PickCheck {
    const cr = this.tray[col]?.[row];
    if (!cr || this.status !== 'playing') return 'none';
    const free = this.slotCap - this.slots.length;
    if (cr.chain) {
      const p = this.findPartner(cr);
      if (row !== 0 || !p || p.row !== 0) return 'chain';
      return free >= 2 ? 'ok' : 'full';
    }
    return free >= 1 ? 'ok' : 'full';
  }

  /** 现在能拿哪几列(连体盒只报左边那一列) */
  legalPicks(): number[] {
    const out: number[] = [];
    for (let col = 0; col < this.tray.length; col++) {
      if (this.canPick(col) !== 'ok') continue;
      const cr = this.tray[col][0];
      if (cr.chain && this.findPartner(cr)!.col < col) continue;
      out.push(col);
    }
    return out;
  }

  /** 这种颜色现在有没有露在外面、能下嘴的格子 */
  canBite(c: number): boolean {
    return this.board.avail[c] > 0;
  }

  private outbound(): number {
    let n = 0;
    for (const k of this.critters) if (k.phase !== 'back') n++;
    return n;
  }

  private slotsCanWork(): boolean {
    for (const cr of this.slots) if (cr.n > 0 && this.board.avail[cr.c] > 0) return true;
    return false;
  }

  /** 不操作的话,画面上不会再发生任何变化(回程的蚂蚁不算) */
  isQuiet(): boolean {
    return this.status !== 'playing' || (this.outbound() === 0 && !this.slotsCanWork());
  }

  // ───────── 操作 ─────────

  /** 拿第 col 列最前排的盒子(连体盒会把另一半一起拿走) */
  pick(col: number): boolean {
    if (this.canPick(col) !== 'ok') return false;
    this.pushHistory();
    const cr = this.tray[col][0];
    const group: { cr: Crate; col: number }[] = [{ cr, col }];
    if (cr.chain) {
      const p = this.findPartner(cr)!;
      group.push({ cr: this.tray[p.col][0], col: p.col });
      group.sort((a, b) => a.col - b.col);
    }
    for (const g of group) {
      this.tray[g.col].shift();
      g.cr.cd = rc().pickDelayTicks;
      this.slots.push(g.cr);
      this.ev({ t: 'pick', crate: g.cr, col: g.col, row: 0 });
    }
    this.picks++;
    this.log.push([this.tick, 'pick', col]);
    this.revealFronts();
    return true;
  }

  /** 时光倒流:退回到 steps 手之前 */
  undo(steps = 1): boolean {
    let snap: Snapshot | undefined;
    for (let i = 0; i < steps && this.history.length; i++) snap = this.history.pop();
    if (!snap) return false;
    this.restore(snap);
    this.status = 'playing';
    this.log.push([this.tick, 'undo', steps]);
    this.ev({ t: 'undo' });
    return true;
  }

  canUndo(): number {
    return this.history.length;
  }

  // ───────── 道具(用了就清掉“时光倒流”的记录,避免倒回去白拿一个道具) ─────────

  /** 加槽位:多一个槽位,一关只能加一次 */
  addSlot(): boolean {
    if (this.boosterSlot || this.status === 'won') return false;
    this.boosterSlot = true;
    this.slotCap++;
    this.afterBooster('slot');
    this.ev({ t: 'slotAdded' });
    return true;
  }

  /**
   * 看广告解锁一个窝(一关最多 AD_SLOTS 个)。不算道具,不影响星星;
   * 但和道具一样清掉“时光倒流”的记录,免得倒回去把解锁的窝也倒没了。
   */
  unlockAdSlot(): boolean {
    if (this.adSlots >= rc().adSlots || this.status === 'won') return false;
    this.adSlots++;
    this.slotCap++;
    this.history.length = 0;
    this.log.push([this.tick, 'adSlot']);
    this.settle();
    if (this.status === 'stuck') this.status = 'playing';
    this.checkEnd();
    this.ev({ t: 'slotAdded' });
    return true;
  }

  /** 随手拿:拿第 2、3 排的盒子(连体盒不行) */
  grab(col: number, row: number): boolean {
    const cr = this.tray[col]?.[row];
    if (!cr || row < 1 || row > 2 || cr.chain || this.slots.length >= this.slotCap || this.status === 'won') return false;
    this.tray[col].splice(row, 1);
    cr.hidden = false;
    cr.cd = rc().pickDelayTicks;
    this.slots.push(cr);
    this.ev({ t: 'pick', crate: cr, col, row });
    this.afterBooster('grab', col, row);
    return true;
  }

  /** 弹弓连发:随机打掉 BARRAGE_SHOTS 格(只打没被认领的),同色盒子的数字照扣 */
  barrage(): boolean {
    if (this.status === 'won' || this.board.remaining === 0) return false;
    const b = this.board;
    for (let s = 0; s < rc().barrageShots; s++) {
      const cand: number[] = [];
      for (let i = 0; i < b.color.length; i++) if (b.color[i] && !b.claimed[i]) cand.push(i);
      if (!cand.length) break;
      const i = cand[this.rng.int(cand.length)];
      const c = b.color[i];
      this.deduct(c, b.zap(i));
      this.ev({ t: 'zap', cell: i, c, by: 'barrage' });
    }
    this.afterBooster('barrage');
    return true;
  }

  /** 吸尘飞碟:把第 slot 个槽位那种颜色从画里直接吸走,盒里剩几只就吸几口 */
  vacuum(slot: number): boolean {
    const cr = this.slots[slot];
    if (!cr || cr.n <= 0 || this.status === 'won') return false;
    const b = this.board;
    const depth = b.layers();
    const cand: number[] = [];
    for (let i = 0; i < b.color.length; i++) if (b.color[i] === cr.c && !b.claimed[i]) cand.push(i);
    cand.sort((x, y) => depth[x] - depth[y] || x - y);
    for (const i of cand) {
      if (cr.n <= 0) break;
      if (b.hp[i] > cr.n) continue;
      this.deduct(cr.c, b.zap(i), cr);
      this.ev({ t: 'zap', cell: i, c: cr.c, by: 'vacuum' });
    }
    this.afterBooster('vacuum', slot);
    return true;
  }

  private afterBooster(name: string, ...args: number[]): void {
    this.boostersUsed++;
    this.history.length = 0;
    this.log.push([this.tick, name, ...args]);
    this.settle();
    if (this.status === 'stuck') this.status = 'playing';
    this.checkEnd();
  }

  /** 道具打掉的块数从同色盒子上扣:先扣 prefer,再扣槽位里的,最后扣托盘里的(前排先) */
  private deduct(c: number, amount: number, prefer?: Crate): void {
    const order: Crate[] = [];
    if (prefer) order.push(prefer);
    for (const cr of this.slots) if (cr.c === c && cr !== prefer) order.push(cr);
    const depth = Math.max(0, ...this.tray.map((col) => col.length));
    for (let row = 0; row < depth; row++) {
      for (const col of this.tray) if (col[row]?.c === c) order.push(col[row]);
    }
    for (const cr of order) {
      if (amount <= 0) break;
      const d = Math.min(cr.n, amount);
      cr.n -= d;
      amount -= d;
    }
  }

  // ───────── 每 tick ─────────

  step(): void {
    const { gateWalk, biteTicks } = rc();
    const speed = rc().speed / rc().tickHz;
    if (this.status === 'playing') {
      for (let s = 0; s < this.slots.length; s++) {
        const cr = this.slots[s];
        if (cr.n <= 0) continue;
        if (cr.cd > 0) {
          cr.cd--;
          continue;
        }
        const target = this.board.pickTarget(cr.c);
        if (target < 0) continue;
        this.board.claim(target);
        const path = this.board.pathTo(target);
        const k: Critter = { id: this.nextId++, c: cr.c, crateId: cr.id, target, path, p: 0, len: rc().gateWalk + path.length - 2, phase: 'out', wait: 0, carry: 0 };
        this.critters.push(k);
        cr.n--;
        cr.cd = rc().dispatchTicks;
        this.ev({ t: 'dispatch', critter: k, slot: s });
      }
      this.settle();
    }

    let anyHome = false;
    for (const k of this.critters) {
      if (k.phase === 'out') {
        k.p += speed;
        // 提前出发的蚂蚁:前面那一格还没搬走(还不通)就停在它跟前排队
        const q = k.p - gateWalk;
        if (q > 0) {
          const enter = Math.min(Math.ceil(q), k.path.length - 2);
          if (!this.board.open[k.path[enter]]) k.p = gateWalk + enter - 1;
        }
        if (k.p >= k.len) {
          k.p = k.len;
          k.phase = 'bite';
          k.wait = biteTicks;
        }
      } else if (k.phase === 'bite') {
        if (--k.wait > 0) continue;
        const removed = this.board.bite(k.target);
        k.carry = removed ? 1 : 2;
        k.phase = 'back';
        this.ev({ t: 'bite', cell: k.target, c: k.c, removed });
      } else {
        k.p -= speed;
        if (k.p <= 0) {
          anyHome = true;
          this.ev({ t: 'home', critter: k });
        }
      }
    }
    if (anyHome) this.critters = this.critters.filter((k) => !(k.phase === 'back' && k.p <= 0));

    this.tick++;
    this.checkEnd();
  }

  /** 一直跑到“不操作就不会再变”为止。返回跑了几个 tick。给机器人和测试用。 */
  runUntilQuiet(maxTicks = 200000): number {
    let n = 0;
    while (!this.isQuiet() && n < maxTicks) {
      this.step();
      n++;
    }
    return n;
  }

  /** 把空盒子清走:槽位里的派完就走(连体盒等另一半);托盘里被道具扣到 0 的直接消失 */
  private settle(): void {
    for (let s = this.slots.length - 1; s >= 0; s--) {
      const cr = this.slots[s];
      if (cr.n > 0) continue;
      if (cr.chain) {
        const partner = this.slots.find((o) => o !== cr && o.chain === cr.chain);
        if (partner && partner.n > 0) continue;
      }
      this.slots.splice(s, 1);
      this.ev({ t: 'crateLeave', crate: cr, slot: s });
    }
    let trayChanged = false;
    for (const col of this.tray) {
      for (let r = col.length - 1; r >= 0; r--) {
        if (col[r].n > 0) continue;
        const dead = col[r];
        col.splice(r, 1);
        trayChanged = true;
        if (dead.chain) {
          // 另一半落单了,解开连线
          for (const c2 of this.tray) for (const o of c2) if (o.chain === dead.chain) o.chain = 0;
          for (const o of this.slots) if (o.chain === dead.chain) o.chain = 0;
        }
      }
    }
    if (trayChanged) this.revealFronts();
  }

  private revealFronts(): void {
    for (const col of this.tray) {
      const cr = col[0];
      if (cr?.hidden) {
        cr.hidden = false;
        this.ev({ t: 'reveal', crate: cr });
      }
    }
  }

  private checkEnd(): void {
    if (this.status !== 'playing') return;
    if (this.board.remaining === 0) {
      this.status = 'won';
      this.ev({ t: 'won' });
      return;
    }
    // 堵住:没有蚂蚁在去的路上、槽位里的颜色都下不了嘴、也没有能拿的盒子
    if (this.outbound() === 0 && !this.slotsCanWork() && this.legalPicks().length === 0) {
      this.status = 'stuck';
      this.ev({ t: 'stuck' });
    }
  }

  // ───────── 存档点 / 克隆 ─────────

  private snapshot(): Snapshot {
    return {
      board: this.board.clone(),
      tray: this.tray.map((col) => col.map((cr) => ({ ...cr }))),
      slots: this.slots.map((cr) => ({ ...cr })),
      critters: this.critters.map((k) => ({ ...k })),
      slotCap: this.slotCap,
      adSlots: this.adSlots,
      boosterSlot: this.boosterSlot,
      tick: this.tick,
      picks: this.picks,
      nextId: this.nextId,
      rngState: this.rng.s,
    };
  }

  private restore(s: Snapshot): void {
    this.board = s.board;
    this.tray = s.tray;
    this.slots = s.slots;
    this.critters = s.critters;
    this.slotCap = s.slotCap;
    this.adSlots = s.adSlots;
    this.boosterSlot = s.boosterSlot;
    this.tick = s.tick;
    this.picks = s.picks;
    this.nextId = s.nextId;
    this.rng.s = s.rngState;
  }

  private pushHistory(): void {
    if (!this.emit) return; // 机器人不需要倒流
    this.history.push(this.snapshot());
    if (this.history.length > rc().undoDepth) this.history.shift();
  }

  /** 复制一局(不带事件、不带倒流记录),给机器人往后推演用 */
  clone(): Game {
    const g = new Game(this.level, false);
    g.restore(this.snapshot());
    g.status = this.status;
    g.boostersUsed = this.boostersUsed;
    g.emit = false;
    g.events.length = 0;
    return g;
  }

  /** 自检:每种颜色“盒子里的蚂蚁 + 路上的蚂蚁”必须正好等于画上还要搬的块数 */
  checkInvariant(): string | null {
    const have = new Array<number>(this.level.colors.length).fill(0);
    for (const col of this.tray) for (const cr of col) have[cr.c] += cr.n;
    for (const cr of this.slots) have[cr.c] += cr.n;
    for (const k of this.critters) if (k.phase !== 'back') have[k.c]++;
    for (let c = 1; c < have.length; c++) {
      if (have[c] !== this.board.bites[c]) return `颜色 ${this.level.keys[c]}:蚂蚁 ${have[c]} 只,画上还要搬 ${this.board.bites[c]} 口`;
    }
    return null;
  }
}
