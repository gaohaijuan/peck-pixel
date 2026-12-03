// 局内页（外壳，换玩法照用，docs/gameplay-block.md）：版式和反馈全是外壳的，场地交给玩法块（GameplayModule.createView）。
// 版式（docs/09 第 8 节）：顶栏（金币 · 关卡号 + 难度牌 · 设置）→ 目标与步数面板（玩法要的话）→ 场地（尽量大）→ 连击计 → 道具栏。
// 连击、满屏、升档夸奖、过关庆祝是果园 game/gameView.ts 的原样（ui/fx.ts，参数不动）；规则在玩法块里立即结算，这里按事件更新顶栏。
// 过关等场地动画落定 → 庆祝 → 结算页；失败停一下看清怎么输的 → 震屏 → 卡住 / 复活 / 失败（pages/flow.ts）。
import { Color, Label, Node, Sprite, Tween, UITransform, Vec3, tween } from 'cc';
import type { GameEvent, LevelBase } from '../core/gameplay';
import { Combo, type HitResult } from '../core/meta/combo';
import * as Bonus from '../core/meta/bonus';
import * as Meta from '../core/meta/meta';
import * as Skills from '../core/meta/skills';
import { Rng } from '../core/rng/rng';
import { App } from '../services/app';
import { buzz, sfx } from '../services/audio';
import { pendingRun, readRun, clearRun, writeRun, type RunSave } from '../services/run';
import { now } from '../services/clock';
import * as fx from '../ui/fx';
import { gameplay, type GameHost, type GameView } from '../ui/gameHost';
import { language, tr } from '../ui/i18n';
import { artNumber, at, blockInput, box, capsule, COLOR, fit, fmtCoins, fxImg, img, lazyImg, measure, onTap, opacity, plate, recycleFx, resizePlate, text, textWidth, tint, keyButton, COINS_SHOWN_MAX, type Capsule } from '../ui/kit';
import { KIND_STYLE, kindBanner, kindTag, levelKind, potsOf } from '../ui/levelKind';
import { onTick, slideIn, toLocal, worldOf } from '../ui/motion';
import { popupCount } from '../ui/popup';
import { skillName } from '../ui/popups';
import { boardFrames, gameFrames, loadFrames, missingFrames } from '../ui/res';
import { Screen } from '../ui/screen';
import { Page, ui } from '../ui/shell';
import { pal } from '../ui/theme';
import * as Flow from './flow';

export interface PlayArg {
  level: number;
  daily?: boolean;
  /** 每日挑战：这局算哪一天的（进场时定，过了零点结算也算进场那天） */
  day?: number;
  /** 每日挑战的重试怎么付（看过广告 / 金币）；不给 = 当天的免费次 */
  pay?: 'ad' | 'coins';
  /** 接着打 App 被关掉前那一局（services/run.ts 的现场，docs/01 4.2） */
  resume?: boolean;
}

const SKILL_S = 112;
const SKILL_GAP = 30;
const BADGE_H = 38;

// ---- 以下常量照果园 game/gameView.ts（连击、满屏的参数不动）
/** 连击四档的颜色（蓝、金、红、紫） */
const COMBO_COLORS = [new Color(110, 215, 255), new Color(255, 214, 64), new Color(255, 110, 80), new Color(214, 130, 255)];
/** 升档夸奖词的字色 */
const PRAISE_FILL = [new Color(150, 240, 255), new Color(255, 222, 70), new Color(255, 150, 120), new Color(235, 170, 255)];
/** 连击「满屏」的强度，按档位：四边光框亮度、放射光亮度和转一圈的秒数、每秒冒几个光点 */
const FEVER = [
  { frame: 150, rays: 60, turn: 16, rise: 6 },
  { frame: 180, rays: 85, turn: 11, rise: 10 },
  { frame: 210, rays: 110, turn: 8, rise: 14 },
  { frame: 240, rays: 135, turn: 5.5, rise: 18 },
];
const PRAISE_TAG = 9202;

interface GoalChip {
  node: Node;
  icon: Node;
  label: Label;
  check: Node;
  need: number;
  /** 顶栏显示到几个（飞到了才加，比规则晚半拍） */
  shown: number;
}

interface SkillKey {
  node: Node;
  icon: Node;
  count: Label;
  badge: Node;
  plus: Node;
  lock: Node;
  name: Node;
  /** 还有免费次时的绿色小牌（库存数照样写在角标上） */
  freeTag: Node;
}

export class PlayPage extends Page implements GameHost {
  // ---- 一局的状态（flow.ts 读写）
  arg!: PlayArg;
  lv!: LevelBase;
  view: GameView | null = null;
  combo = new Combo();
  /** 局内时钟（秒）：连击窗口、单局时长 */
  clock = 0;
  moved = false;
  /** 这一局的每日任务进度记过了没有（Flow.endRun） */
  tallied = false;
  /** 这一局彻底结束了（结算或放弃） */
  ended = false;
  /** 胜负已分、正在走结束流程（失败后复活、卡住后接着玩会回到 false） */
  ending = false;
  paused = false;
  /** 本关各技能用了几次 */
  used: Record<string, number> = {};
  /** 强制教学用掉的那几次（不算进星级的道具数） */
  freebies = 0;
  /** 复活了几次（算「用了道具」） */
  revives = 0;
  /** 这一局看广告复活过没有（金币复活的价格从第几档算） */
  adRevived = false;
  /** 这一关要强制教的新技能；"" = 没有 */
  tutor = '';
  /** 正在等玩家点目标的道具（锤子） */
  targeting = '';

  // ---- GameHost
  area = { x: 0, y: 0, w: 0, h: 0 };
  stage!: Node;
  under!: Node;
  fly!: Node;
  tuning: Record<string, unknown> = {};

  // ---- 画面
  private bg!: Node;
  private hud!: Node;
  private coinsCap: Capsule | null = null;
  private counter: Label | null = null;
  private counterPlate: Node | null = null;
  private counterWarn = false;
  private shownCounter = 0;
  private goals: GoalChip[] = [];
  private skills = new Map<string, SkillKey>();
  private nudged = new Set<string>();
  private pointedNode: Node | null = null;
  private comboRow!: Node;
  private comboBadge!: Node;
  private comboNum!: Node;
  private comboWord!: Node;
  private comboWordW = 0;
  private comboY = 0;
  private comboAt = 0;
  private comboBreaking = false;
  private comboTier = -1;
  private comboColor = COLOR.white;
  private riseT = 0;
  private frame!: Node;
  private frameHi = 0;
  private feverRays!: Node;
  private praiseNode: Node | null = null;
  private hintBar: Node | null = null;
  private tutorNode: Node | null = null;
  private bannerNode: Node | null = null;
  private kindTagNode: Node | null = null;
  private fieldTop = 0;
  private fieldBottom = 0;
  private idle = 0;
  private endWait = 0;
  private autoT = 0;
  private autoWait = 1.2;
  private rng = new Rng(Date.now() >>> 0);
  private run: RunSave | null = null;
  private ticking = false;

  /** 星级按它算：这一关用了几样道具（技能 + 复活，强制教学那几次不算） */
  get items(): number {
    return Math.max(0, this.usedAll - this.freebies) + this.revives;
  }

  get usedAll(): number {
    return Object.values(this.used).reduce((a, b) => a + b, 0);
  }

  /** 这一关的关卡号，每日挑战是 0（「前几关技能免费」不算每日挑战） */
  get freeLevelId(): number {
    return this.arg.daily ? 0 : this.arg.level;
  }

  get steps(): number {
    return this.view?.steps() ?? 0;
  }

  /** 这一局完成了几个（每日任务「消除 / 收成」） */
  get cleared(): number {
    return this.view?.cleared() ?? 0;
  }

  skillFree(id: string): boolean {
    const eco = App.config.eco;
    return Skills.levelFree(eco, this.freeLevelId, this.usedAll) || Skills.freeAvailable(App.save.data, id, eco);
  }

  build(root: Node): void {
    this.bg = box('bg', root, Screen.W, Screen.H);
    this.under = box('under', root, Screen.W, Screen.H);
    this.stage = box('stage', root, Screen.W, Screen.H);
    this.hud = box('hud', root, Screen.W, Screen.H);
    this.fly = box('fly', root, Screen.W, Screen.H);
  }

  override show(arg?: unknown): void {
    this.arg = arg as PlayArg;
    if (!this.ticking) {
      this.ticking = true;
      onTick((dt) => {
        if (!this.node?.isValid) return false;
        this.update(Math.min(dt, 0.25));
        return true;
      });
    }
    void this.start();
  }

  override hide(): void {
    App.platform.hideBanner();
  }

  override back(): boolean {
    Flow.pause(this);
    return false;
  }

  override relayout(): boolean {
    return false;
  }

  // ---------------------------------------------------------------- 开局

  private async start(): Promise<void> {
    ui.busy(true);
    this.ended = true;
    this.view?.destroy();
    this.view = null;
    const { config, save } = App;
    const id = this.arg.level;
    try {
      // 不是续局却还挂着一局没打完（例如直接跳关）：那一局按中途离开结算（docs/01 4.2）
      if (!this.arg.resume && save.data.playing && pendingRun()) {
        Meta.settleAbandoned(save.data, config.eco, now());
        clearRun();
        save.write();
      }
      if (!this.arg.resume && !this.arg.daily && !save.data.playing && readRun()) clearRun();
      this.run = this.arg.resume && !this.arg.daily ? pendingRun() : null;
      if (this.run && this.run.game !== App.rules.id) this.run = null;
      if (this.arg.resume && !this.run) this.arg.resume = false;
      this.lv = await config.loadLevel(Meta.levelFile(id, config.levelCount));
      // 同一关连输易化（docs/01 2.4）：续局按现场还原、每日挑战不易化
      const easeMod = gameplay();
      const ease = this.arg.daily || this.arg.resume ? 0 : Meta.easeFor(save.data, config.eco, id);
      if (ease > 0 && easeMod.ease) this.lv = easeMod.ease(this.lv, ease);
      // 局内图：先等整批，再查漏；场地必需的（game/）漏了单独再读，两次还没有就回主页（不开一个缺图的场地）
      const need = gameFrames(language());
      await loadFrames(need).catch(() => undefined);
      const core = boardFrames(need);
      let lost = missingFrames(core);
      for (let i = 0; i < 2 && lost.length > 0; i++) {
        await loadFrames(lost).catch(() => undefined);
        lost = missingFrames(core);
      }
      if (lost.length > 0) throw new Error(`局内图没读下来：${lost.slice(0, 5).join('、')}`);
    } catch (e) {
      console.warn('关卡读不出来', e);
      ui.toast(tr('BOOT_FAIL'));
      ui.go('home');
      return;
    } finally {
      ui.busy(false);
    }
    if (!Flow.payDaily(this)) return;
    this.tuning = config.tuning;
    this.combo = new Combo();
    this.comboTier = -1;
    this.comboBreaking = false;
    this.clock = 0;
    this.moved = false;
    this.tallied = false;
    this.ended = false;
    this.ending = false;
    this.paused = false;
    this.used = {};
    this.freebies = 0;
    this.revives = 0;
    this.adRevived = false;
    this.targeting = '';
    this.idle = 0;
    this.endWait = 0;
    this.autoT = 0;
    this.autoWait = 1.4;
    const run = this.run;
    this.run = null;
    this.layout(!run);
    // 续局：局面、道具次数、连击按现场还原；已经走过步，再离开照样算中途离开（docs/01 4.2）
    const view = this.currentView();
    if (run && view) {
      view.restore(run.state);
      this.used = { ...run.used };
      this.freebies = run.freebies;
      this.revives = run.revives ?? 0;
      this.combo = Combo.load(run.combo);
      this.clock = typeof run.clock === 'number' && run.clock > 0 ? run.clock : 0;
      this.moved = run.fresh !== true;
      this.syncHud(true);
      this.refreshSkills();
    }
    Flow.onLevelStart(this);
  }

  // ---------------------------------------------------------------- 版式

  private layout(intro: boolean): void {
    for (const n of [this.bg, this.under, this.stage, this.hud, this.fly]) n.destroyAllChildren();
    this.skills.clear();
    this.nudged.clear();
    this.pointedNode = null;
    this.goals = [];
    this.hintBar = null;
    this.tutorNode = null;
    this.bannerNode = null;
    this.praiseNode = null;
    this.counter = null;
    this.counterPlate = null;
    const mod = gameplay();
    // 背景：主题表的首页背景铺满 + 主题的压暗色薄薄一层，场地跳出来
    const bgH = Math.max(Screen.H, Screen.W * 1.5);
    const bgPath = App.config.theme.images.homeBg ?? 'bg/home';
    lazyImg(this.bg, bgPath, (bgH * 1024) / 1536, bgH);
    const veil = tint(this.bg, Screen.W, Screen.H, pal('dim'), 'veil');
    opacity(veil).opacity = 70;

    // ---- 顶栏：金币 · 关卡号 + 难度牌 · 设置键（微信有胶囊时挪到胶囊那一行，设置键在最左）
    const hudY = Screen.cap ? Screen.headY : Screen.top - (Screen.notchTop > 0 ? 33 + 8 : 52);
    const key = Screen.cap ? Screen.headH + 4 : 74;
    const gearX = Screen.cap ? -Screen.W / 2 + 24 + key / 2 : Screen.W / 2 - 24 - key / 2;
    at(keyButton(this.hud, 'blue', 'kit/ic_gear', key, () => Flow.pause(this)), gearX, hudY);
    const capH = Screen.cap ? Screen.headH : 66;
    const coinsX0 = Screen.cap ? gearX + key / 2 + 10 : -Screen.W / 2 + 24;
    this.coinsCap = capsule(this.hud, Math.round((196 * capH) / 66), capH, 'icon/coin', fmtCoins(App.save.data.coins), Math.round((34 * capH) / 66), 'skin/f_hud', String(COINS_SHOWN_MAX));
    const cw0 = (this.coinsCap.node.getComponent(UITransform) as UITransform).width;
    at(this.coinsCap.node, coinsX0 + cw0 / 2, hudY);
    this.levelTitle(hudY, coinsX0 + cw0);

    // ---- 目标与步数面板（玩法要的话）：左边目标（图标 + 还差几个），右边步数圆牌
    const gs = mod.goalsOf(this.lv);
    let below = hudY - key / 2 - 14;
    let panel: Node | null = null;
    if (gs.length > 0 || mod.counter !== 'none') {
      const panelW = Math.min(700, Screen.W - 28);
      const panelH = 150;
      const panelY = below - 4 - panelH / 2;
      panel = plate(this.hud, 'skin/f_card', panelW, panelH, 'panel');
      at(panel, 0, panelY);
      const discW = mod.counter === 'none' ? 0 : 176;
      if (mod.counter !== 'none') {
        const disc = plate(panel, 'skin/f_plate_blue', discW, panelH - 26, 'moves');
        at(disc, panelW / 2 - 14 - discW / 2, 4);
        this.counterPlate = disc;
        const cap = text(disc, tr(mod.counter === 'moves' ? 'HUD_MOVES' : 'HUD_TIME'), 24);
        at(cap.node, 0, 30);
        fit(cap, discW - 24, 24, 16);
        this.counter = text(disc, '0', 60, { sharp: 2 });
        at(this.counter.node, 0, -14);
      }
      const room = panelW - discW - 44;
      const cw = Math.min(150, room / Math.max(1, gs.length));
      const gx0 = -panelW / 2 + 22 + (room - cw * gs.length) / 2;
      gs.forEach((g, i) => {
        const cell = box(`goal${i}`, panel as Node, cw, panelH);
        at(cell, gx0 + cw * (i + 0.5), 0);
        const slot = plate(cell, 'skin/f_inset', cw - 14, panelH - 30, 'slot');
        at(slot, 0, 2);
        const icon = img(cell, g.icon, 68, 68, 'icon');
        if (g.tint) (icon.getComponent(Sprite) as Sprite).color = g.tint;
        at(icon, 0, 18);
        const label = text(cell, String(g.need), 36);
        at(label.node, 0, -34);
        const check = img(cell, 'skin/f_check', 46, 46, 'check');
        at(check, cw / 2 - 30, -30);
        check.active = false;
        this.goals.push({ node: cell, icon, label, check, need: g.need, shown: g.got });
      });
      below = panelY - panelH / 2 - 14;
    }

    // ---- 道具栏：贴着底部安全区，深色托盘
    const skillY = Screen.bottom + (Screen.safeBottom > 0 ? 12 : 28) + SKILL_S / 2;
    const ids = mod.skills.map((s) => s.id).filter((sid) => Skills.ids(App.config.eco).includes(sid));
    let tray: Node | null = null;
    if (ids.length > 0) {
      const trayW = ids.length * SKILL_S + (ids.length - 1) * SKILL_GAP + 48;
      tray = plate(this.hud, 'skin/f_dock', trayW, SKILL_S + 28, 'tray');
      at(tray, 0, skillY);
      opacity(tray).opacity = 200;
      ids.forEach((sid, i) => this.buildSkill(sid, (i - (ids.length - 1) / 2) * (SKILL_S + SKILL_GAP), skillY));
    }

    // ---- 连击计：道具栏上面一行（放在特效层，不挡点击）
    this.comboY = skillY + SKILL_S / 2 + 50;
    this.comboRow = box('combo', this.fly, 420, 120);
    at(this.comboRow, 0, this.comboY);
    this.comboBadge = box('badge', this.comboRow, 420, 120);
    const word = text(this.comboBadge, tr('UI_COMBO_WORD'), 44, { align: 'left', color: COLOR.yellow, outline: COLOR.navy, outlineWidth: 4 });
    measure(word);
    this.comboWord = word.node;
    this.comboWordW = (word.node.getComponent(UITransform) as UITransform).width;
    this.comboNum = box('num', this.comboBadge);
    this.comboRow.active = false;
    // 连击光框（四边柔光）和放射光（垫在玩法后面）
    this.frame = box('frame', this.under, Screen.W, Screen.H);
    for (const sx of [-1, 1]) at(img(this.frame, 'kit/fx_glow', 300, Screen.H * 1.2, 'side'), (sx * Screen.W) / 2, 0);
    for (const sy of [-1, 1]) at(img(this.frame, 'kit/fx_glow', Screen.W * 1.2, 280, 'cap'), 0, (sy * Screen.H) / 2);
    opacity(this.frame).opacity = 0;
    const raysS = Math.hypot(Screen.W, Screen.H) * 1.15;
    this.feverRays = img(this.under, 'kit/fx_rays', raysS, raysS, 'rays');
    opacity(this.feverRays).opacity = 0;

    // ---- 场地：面板和连击计之间的全部高度
    this.fieldTop = below;
    this.fieldBottom = this.comboY + 40;
    at(this.feverRays, 0, (this.fieldTop + this.fieldBottom) / 2);
    this.area = { x: 0, y: (this.fieldTop + this.fieldBottom) / 2, w: Screen.W - 20, h: this.fieldTop - this.fieldBottom };
    this.view = mod.createView(this, this.lv);
    this.view.start(intro);
    this.syncHud(true);
    this.refreshSkills();
    if (intro) {
      if (panel) slideIn(panel, 60, 0.05, 0.38);
      if (tray) fx.popIn(tray, 0.2, 0.34);
    }
  }

  private levelTitle(hudY: number, leftEdge: number): void {
    const name = this.arg.daily ? tr('UI_TAB_DAILY') : tr('UI_LEVEL', this.arg.level);
    const kind = this.arg.daily ? 'normal' : levelKind(this.arg.level);
    const lv = text(this.hud, name, 34, kind === 'normal' ? {} : { outline: KIND_STYLE[kind].outline });
    const tw = textWidth(lv);
    this.kindTagNode = null;
    // 居中；和左边的金币撞了就往右挪
    const mid = (w: number): number => Math.max(0, leftEdge + 14 + w / 2);
    if (kind === 'normal') {
      at(lv.node, mid(tw), hudY);
      return;
    }
    const tag = kindTag(this.hud, kind, 42);
    const tagW = (tag.getComponent(UITransform) as UITransform).width;
    const total = tw + 10 + tagW;
    const x0 = mid(total) - total / 2;
    at(lv.node, x0 + tw / 2, hudY);
    at(tag, x0 + tw + 10 + tagW / 2, hudY);
    this.kindTagNode = tag;
  }

  private buildSkill(id: string, x: number, y: number): void {
    const S = SKILL_S;
    const node = plate(this.hud, 'skin/f_skill', S, S, id);
    at(node, x, y);
    const icon = img(node, `icon/skill_${id}`, 78, 78, 'icon');
    at(icon, 0, 12);
    const name = text(node, skillName(id), 22);
    at(name.node, 0, -38);
    fit(name, S - 10, 22, 15);
    const badge = plate(node, 'skin/f_tag_hard', BADGE_H * 1.2, BADGE_H, 'badge');
    at(badge, S / 2 - 12, S / 2 - 8);
    const count = text(badge, '', 24, { outline: null });
    at(count.node, 0, 2);
    const plus = keyButton(node, 'green', 'kit/ic_plus', 42, null, 0.56);
    at(plus, S / 2 - 12, S / 2 - 10);
    // 还有免费次：左上角另挂一块绿色小牌，角标照样写库存数（喷喷小龙 2026-12-03：免费盖住库存，买了的道具局内看不到数量）
    const freeTag = plate(node, 'skin/f_bar_green', BADGE_H * 1.8, BADGE_H, 'free');
    const freeLabel = text(freeTag, tr('UI_SKILL_FREE'), 18, { outline: null });
    at(freeLabel.node, 0, 1);
    fit(freeLabel, BADGE_H * 1.8 - 12, 18, 12);
    at(freeTag, -S / 2 + 20, S / 2 - 8);
    const lock = box('lock', node, S, S);
    at(img(lock, 'kit/ic_lock', 40, 40, 'icon'), 0, 12);
    const lockLabel = text(lock, tr('H_ENTRY_LOCKED', Skills.unlockLevel(App.config.eco, id)), 20);
    at(lockLabel.node, 0, -38);
    fit(lockLabel, S - 8, 22, 14);
    onTap(node, () => Flow.useSkill(this, id), { press: 0.9 });
    this.skills.set(id, { node, icon, count, badge, plus, lock, name: name.node, freeTag });
  }

  /** 技能键：没解锁灰 + 锁；角标一直写库存数，没有了换绿色加号（点了去买）；还有免费次时左上角挂「免费」；正在瞄准的那个呼吸；现在没效果的变灰 */
  refreshSkills(): void {
    const save = App.save.data;
    const eco = App.config.eco;
    const lvl = this.arg.daily ? save.level : Math.max(save.level, this.arg.level);
    for (const [id, v] of this.skills) {
      const unlocked = Skills.isUnlocked(eco, id, App.unlockLevel(lvl));
      const off = unlocked && (this.view?.skillOff?.(id) ?? false);
      v.lock.active = !unlocked;
      (v.icon.getComponent(Sprite) as Sprite).grayscale = !unlocked || off;
      opacity(v.icon).opacity = !unlocked ? 110 : off ? 120 : 255;
      v.name.active = unlocked;
      const n = Skills.count(save, id);
      const free = this.skillFree(id);
      v.badge.active = unlocked && n > 0;
      v.plus.active = unlocked && n <= 0 && !free;
      v.freeTag.active = unlocked && free;
      v.count.string = String(Math.min(n, App.config.ui.badgeCap));
      fit(v.count, SKILL_S - 26, 24, 16);
      const bw = Math.max(BADGE_H * 1.15, Math.round(textWidth(v.count) + 22));
      resizePlate(v.badge, bw, BADGE_H);
      at(v.badge, SKILL_S / 2 - bw / 2 + 10, SKILL_S / 2 - 8);
      const glow = this.targeting === id || this.nudged.has(id);
      Tween.stopAllByTarget(v.icon);
      v.icon.setScale(1, 1, 1);
      if (glow) fx.breathe(v.icon, 0.12, 0.6);
    }
    this.coinsCap?.set(fmtCoins(App.save.data.coins));
  }

  /** 顶栏数字对上局面：步数（当场）、目标（snap = 直接对上，不等飞行） */
  private syncHud(snap: boolean): void {
    const v = this.view;
    if (!v) return;
    this.coinsCap?.set(fmtCoins(App.save.data.coins));
    const counter = this.counter;
    const plateN = this.counterPlate;
    if (counter && plateN) {
      const c = Math.max(0, v.counter());
      if (snap || c < this.shownCounter) {
        counter.string = String(c);
        if (!snap) fx.punch(plateN, 1.12, 0.16);
      } else if (c > this.shownCounter) {
        // 加步数（复活、道具）：数字滚上去 + 跳一下 + 闪光
        fx.countUp(counter, this.shownCounter, c, 0.45);
        const p = toLocal(this.fly, worldOf(plateN));
        fx.ring(this.fly, p.x, p.y, 40, 160, COLOR.white, 0.4);
        fx.sparkle(this.fly, p.x, p.y, 6, 80, COLOR.white, 30);
      }
      this.shownCounter = c;
      const warn = c <= Number(this.tuning.lastMovesWarn ?? 5) && v.status() === 'playing';
      if (warn !== this.counterWarn) {
        this.counterWarn = warn;
        const sp = plateN.getComponent(Sprite);
        if (sp) sp.color = warn ? new Color(255, 150, 150, 255) : COLOR.white;
        Tween.stopAllByTarget(plateN);
        plateN.setScale(1, 1, 1);
        if (warn) {
          fx.breathe(plateN, 0.06, 0.8);
          sfx('warn');
        }
      }
    }
    if (snap) {
      const gs = v.goals();
      this.goals.forEach((g, i) => {
        g.shown = gs[i]?.got ?? g.shown;
        this.paintGoal(g, false);
      });
    }
  }

  private paintGoal(g: GoalChip, pop: boolean): void {
    const left = Math.max(0, g.need - g.shown);
    g.label.string = String(left);
    g.label.node.active = left > 0;
    if (left <= 0 && !g.check.active) {
      g.check.active = true;
      if (pop) {
        fx.popIn(g.check, 0, 0.36);
        const p = toLocal(this.fly, worldOf(g.icon));
        fx.ring(this.fly, p.x, p.y, 30, 120, new Color(184, 255, 176, 255), 0.4);
        fx.sparkle(this.fly, p.x, p.y, 7, 90, COLOR.yellow, 30);
        sfx('success');
        buzz('light');
      }
    }
  }

  // ---------------------------------------------------------------- GameHost

  goalAnchor(i: number): Vec3 | null {
    const g = this.goals[i];
    return g ? worldOf(g.icon) : null;
  }

  goalHit(i: number, amount: number): void {
    const g = this.goals[i];
    if (!g || !this.node?.isValid) return;
    g.shown = Math.min(g.need, g.shown + amount);
    fx.punch(g.icon, 1.28, 0.2);
    sfx('pop1', Math.min(6, Math.floor(g.shown / 3)), 0.6);
    this.paintGoal(g, true);
  }

  onEvents(ev: GameEvent[], move: boolean): void {
    if (!this.view) return;
    this.idle = 0;
    if (move && !this.moved) {
      this.moved = true;
      Flow.onFirstMove(this);
    }
    // 撤销：连击当场断（果园 undoBack）
    if (ev.some((e) => e.type === 'undo')) this.missCombo();
    this.dismissBanner();
    this.syncHud(false);
    if (this.targeting && !ev.some((e) => e.type === 'moves' || e.type === 'revive')) {
      this.targeting = '';
      this.refreshSkills();
    }
    if (this.view.status() !== 'playing') this.endWait = 0;
    this.saveRun();
  }

  hit(world: Vec3, _size: number): void {
    const r = this.combo.hit(this.clock, App.config.eco.combo, this.rng, App.featureOpen('album') && !this.arg.daily, this.steps, this.view?.comboSteps?.() ?? -1);
    if (r.card) Flow.comboCard(this);
    const p = toLocal(this.fly, world);
    this.comboAt = this.clock;
    this.showCombo(r, p.x, p.y);
  }

  isPaused(): boolean {
    return this.paused || this.ended || this.ending || popupCount() > 0 || ui.currentName !== 'game' || this.tutorNode !== null;
  }

  targetHint(key: string | null): void {
    this.hintBar?.destroy();
    this.hintBar = null;
    if (!key) {
      this.targeting = '';
      this.refreshSkills();
      return;
    }
    const bar = plate(this.fly, 'skin/f_hud', Math.min(640, Screen.W - 40), 84, 'targetHint');
    at(bar, 0, this.fieldBottom + 6);
    const l = text(bar, tr(key), 30);
    at(l.node, -24, 0);
    fit(l, Math.min(640, Screen.W - 40) - 120, 30, 20);
    const x = keyButton(bar, 'red', 'skin/f_g_x', 56, () => {
      this.view?.cancelSkill();
      this.targetHint(null);
    });
    at(x, Math.min(640, Screen.W - 40) / 2 - 44, 0);
    fx.popIn(bar, 0, 0.28);
    this.hintBar = bar;
  }

  deadEnd(): void {
    Flow.deadEnd(this);
  }

  skillsChanged(nudge?: string[] | null): void {
    if (nudge !== undefined) {
      const was = Array.from(this.nudged).join(',');
      this.nudged = new Set(nudge && this.moved ? nudge.filter((id) => this.skills.get(id) && !this.skills.get(id)?.lock.active) : []);
      if (Array.from(this.nudged).join(',') !== was) this.pointSkill(nudge?.find((id) => this.nudged.has(id) && !(this.view?.skillOff?.(id) ?? false)) ?? null);
    }
    this.refreshSkills();
  }

  levelId(): number {
    return this.arg.daily ? 0 : this.arg.level;
  }

  /** 救场道具上放一只小手（死局时，果园 refreshHud） */
  private pointSkill(id: string | null): void {
    const node = id === null ? null : (this.skills.get(id)?.node ?? null);
    if (this.pointedNode === node) return;
    this.pointedNode?.getChildByName('finger')?.destroy();
    this.pointedNode = node;
    if (node) addFinger(node);
  }

  // ---------------------------------------------------------------- 连击（果园 gameView.ts 原样：showCombo / setFever / praise / boom / fadeCombo / missCombo）

  /** 连击的效果（场地播到「命中」那一刻） */
  private showCombo(r: HitResult, x = 0, y = this.comboY): void {
    const eco = App.config.eco;
    if (this.ended) return;
    if (r.tier >= 0) sfx('hit', r.count - eco.combo.startAt);
    if (r.count >= 2) buzz('light');
    if (r.tier < 0) {
      this.comboRow.active = false;
      if (r.count >= 2) this.hitPop(`×${r.count}`, 30 + r.count * 4);
      return;
    }
    const col = COMBO_COLORS[r.tier] ?? COLOR.white;
    const was = this.comboRow.active && !this.comboBreaking;
    this.comboBreaking = false;
    this.comboRow.active = true;
    const dw = artNumber(this.comboNum, `×${r.count}`, 88, 'left');
    const groupW = this.comboWordW + 16 + dw;
    at(this.comboWord, -groupW / 2, 0);
    at(this.comboNum, -groupW / 2 + this.comboWordW + 16, 0);
    if (r.coins > 0) {
      const cl = text(null, `+${r.coins}`, 28, { color: COLOR.yellow });
      at(img(cl.node, 'icon/coin', 28, 28, 'coin'), -34, 0);
      fx.floatUp(this.fly, cl.node, groupW / 2 + 50, this.comboY - 10, 26, 0.6);
    }
    if (!was) {
      Tween.stopAllByTarget(this.comboRow);
      Tween.stopAllByTarget(opacity(this.comboRow));
      at(this.comboRow, 0, this.comboY);
      opacity(this.comboRow).opacity = 255;
      fx.popIn(this.comboRow, 0, 0.25);
    }
    // 数字砸下来：放大 2 倍、略歪，回弹到正
    const ln = this.comboNum;
    Tween.stopAllByTarget(ln);
    ln.setScale(2, 2, 1);
    ln.angle = (Math.random() - 0.5) * 8;
    tween(ln).to(0.26, { scale: new Vec3(1, 1, 1), angle: 0 }, { easing: 'backOut' }).start();
    const bd = this.comboBadge;
    Tween.stopAllByTarget(bd);
    bd.setScale(1.14, 1.14, 1);
    tween(bd).to(0.16, { scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' }).start();
    fx.sparkle(this.fly, 0, this.comboY, 6 + Math.min(r.count, 10), 110, col, 28);
    fx.glowPop(this.under, x, y, 300 + r.tier * 40, col, 0.3, 240);
    fx.ring(this.under, x, y, 80, 280 + r.tier * 40, col);
    fx.punch(this.stage, 1.008 + r.tier * 0.004);
    this.setFever(r.tier, col);
    this.pulseFrame();
    if (r.tier_up) this.praise(tr(eco.combo.tiers[r.tier].key), r.tier, col);
  }

  private hitPop(s: string, size0: number): void {
    const n = box('pop', null);
    artNumber(n, s, size0);
    n.angle = (Math.random() - 0.5) * 14;
    fx.floatUp(this.fly, n, 0, this.comboY - 6, 24, 0.5);
  }

  /** 连击满屏的常驻部分：四边光框、放射光、光点，随档位换色；tier < 0 全部收掉 */
  private setFever(tier: number, col: Color): void {
    if (tier === this.comboTier) return;
    this.comboTier = tier;
    this.comboColor = col;
    const fop = opacity(this.frame);
    const rop = opacity(this.feverRays);
    Tween.stopAllByTarget(fop);
    Tween.stopAllByTarget(rop);
    if (tier < 0) {
      this.frameHi = 0;
      tween(fop).to(0.3, { opacity: 0 }).start();
      tween(rop).to(0.4, { opacity: 0 }).start();
      return;
    }
    const f = FEVER[Math.min(tier, FEVER.length - 1)];
    for (const g of this.frame.children) (g.getComponent(Sprite) as Sprite).color = col;
    (this.feverRays.getComponent(Sprite) as Sprite).color = col;
    this.frameHi = f.frame;
    this.breatheFrame();
    tween(rop).to(0.4, { opacity: f.rays }).start();
    Tween.stopAllByTarget(this.feverRays);
    tween(this.feverRays).repeatForever(tween(this.feverRays).by(f.turn, { angle: -360 })).start();
  }

  private breatheFrame(): void {
    const op = opacity(this.frame);
    const hi = this.frameHi;
    const period = 1.1 - Math.max(0, this.comboTier) * 0.18;
    tween(op)
      .to(0.2, { opacity: hi })
      .call(() => {
        tween(op)
          .repeatForever(tween(op).to(period / 2, { opacity: Math.round(hi * 0.6) }).to(period / 2, { opacity: hi }))
          .start();
      })
      .start();
  }

  private pulseFrame(): void {
    if (this.frameHi <= 0) return;
    const op = opacity(this.frame);
    Tween.stopAllByTarget(op);
    op.opacity = 255;
    this.breatheFrame();
  }

  private spawnRise(): void {
    const tier = Math.max(0, this.comboTier);
    const s0 = 22 + Math.random() * 30;
    const n = fxImg(this.under, 'kit/fx_spark', s0, s0, 'rise');
    (n.getComponent(Sprite) as Sprite).color = this.comboColor;
    const x = (Math.random() - 0.5) * Screen.W;
    const y0 = Screen.bottom - 30;
    const y1 = Screen.bottom + Screen.H * (0.55 + Math.random() * 0.5);
    const dur = (1.5 + Math.random() * 0.9) * (1 - tier * 0.1);
    at(n, x, y0);
    const op = opacity(n);
    op.opacity = 235;
    tween(n)
      .to(dur, { position: new Vec3(x + (Math.random() - 0.5) * 90, y1, 0), angle: 200 }, { easing: 'quadOut' })
      .call(() => recycleFx(n))
      .start();
    tween(op).delay(dur * 0.55).to(dur * 0.45, { opacity: 0 }).start();
  }

  private boom(x: number, y: number, col: Color, loud = true, layer: Node = this.fly): void {
    fx.glowPop(layer, x, y, 380, col, 0.3);
    fx.ring(layer, x, y, 60, 420, col);
    fx.ring(layer, x, y, 30, 240, COLOR.white);
    fx.sparkle(layer, x, y, 26, 280, col, 52);
    fx.sparkle(layer, x, y, 12, 140, COLOR.white, 30);
    if (loud) sfx('firework');
  }

  /** 连击升档：夸奖词砸下来，整屏闪、放射光、冲击波、屏幕震、彩纸；高档再放烟花（果园用艺术字图的地方换成主题描边字） */
  private praise(word: string, tier: number, col: Color): void {
    const y = (this.fieldTop + this.fieldBottom) / 2;
    if (this.praiseNode?.isValid) this.praiseNode.destroy();
    const meter = opacity(this.comboBadge);
    Tween.stopAllByTag(PRAISE_TAG, meter);
    tween(meter).tag(PRAISE_TAG).to(0.08, { opacity: 0 }).delay(1.05).to(0.2, { opacity: 255 }).start();
    const holder = box('praise', this.fly, 420, 200);
    this.praiseNode = holder;
    at(holder, 0, y);
    const glow = img(holder, 'kit/fx_glow', 380, 200, 'glow');
    (glow.getComponent(Sprite) as Sprite).color = col;
    glow.setScale(0.3, 0.3, 1);
    tween(glow).to(0.22, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    const star = img(holder, 'kit/fx_star', 190, 204, 'burst');
    (star.getComponent(Sprite) as Sprite).color = col;
    star.setScale(0.2, 0.2, 1);
    tween(star).to(0.2, { scale: new Vec3(1.1, 1.1, 1) }, { easing: 'quadOut' }).to(0.12, { scale: new Vec3(1, 1, 1) }).start();
    tween(star).by(1.4, { angle: -50 }).start();
    const node = text(holder, word, 68, { color: PRAISE_FILL[tier] ?? COLOR.white, outline: COLOR.navy, outlineWidth: 6 }).node;
    at(node, 0, 6);
    node.setScale(2.4, 2.4, 1);
    node.angle = -8;
    const lop = opacity(node);
    lop.opacity = 0;
    tween(lop).to(0.08, { opacity: 255 }).start();
    tween(node)
      .to(0.15, { scale: new Vec3(0.9, 0.9, 1), angle: 0 }, { easing: 'quadIn' })
      .call(() => this.praiseImpact(y, tier, col))
      .to(0.14, { scale: new Vec3(1.06, 1.06, 1) }, { easing: 'quadOut' })
      .to(0.1, { scale: new Vec3(1, 1, 1) })
      .start();
    // 停一下，缩小飞进连击计
    fx.delay(this.fly, 0.9, () => {
      if (!holder.isValid) return;
      fx.flyArc(
        holder,
        0,
        this.comboY,
        0.3,
        40,
        'quadIn',
        () => {
          if (holder.isValid) holder.destroy();
          if (!this.comboRow.active) return;
          const bd = this.comboBadge;
          Tween.stopAllByTarget(bd);
          bd.setScale(1.3, 1.3, 1);
          tween(bd).to(0.22, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
          fx.sparkle(this.fly, 0, this.comboY, 12, 140, col, 32);
        },
        0.15,
      );
      tween(opacity(holder)).delay(0.14).to(0.16, { opacity: 0 }).start();
    });
    sfx('tier', tier + 1);
  }

  private praiseImpact(y: number, tier: number, col: Color): void {
    const half = Screen.W / 2;
    const reach = Math.hypot(Screen.W, Screen.H);
    buzz(tier >= 2 ? 'heavy' : 'medium');
    fx.trauma(this.stage, 0.5 + tier * 0.12, 20);
    fx.flash(this.under, Screen.W, Screen.H, 90 + tier * 25, col);
    fx.rayBurst(this.under, 0, y, reach * 1.2, col, 0.6, 190);
    fx.ring(this.under, 0, y, 140, reach * 1.1, col, 0.55);
    fx.ring(this.under, 0, y, 100, 620, COLOR.white, 0.4);
    fx.sparkle(this.under, 0, y, 18 + tier * 4, 340, col, 44);
    const n = 16 + tier * 10;
    fx.cannon(this.under, -half - 10, this.fieldBottom - 20, 66, n, 900 + tier * 110);
    fx.cannon(this.under, half + 10, this.fieldBottom - 20, 114, n, 900 + tier * 110);
    const mid = (this.fieldTop + this.fieldBottom) / 2;
    const span = (this.fieldTop - this.fieldBottom) / 2;
    for (let i = 0; i < (tier >= 3 ? 5 : tier >= 2 ? 3 : 0); i++) {
      fx.delay(this.under, 0.12 + i * 0.14, () => {
        this.boom((Math.random() - 0.5) * (Screen.W - 160), mid + (Math.random() - 0.5) * span * 1.4, COMBO_COLORS[(tier + i) % COMBO_COLORS.length], i % 2 === 0, this.under);
      });
    }
  }

  /** 好一会儿没命中：连击条和背景特效悄悄淡出（连击本身还在，下一次在步数窗口内命中接着数） */
  private fadeCombo(): void {
    this.comboBreaking = true;
    this.setFever(-1, COLOR.white);
    const row = this.comboRow;
    const op = opacity(row);
    Tween.stopAllByTarget(op);
    tween(op)
      .to(0.4, { opacity: 0 })
      .call(() => {
        this.comboBreaking = false;
        row.active = false;
        op.opacity = 255;
      })
      .start();
  }

  /** 断连：数字变灰，整块抖一下往下掉、淡出 */
  private missCombo(): void {
    const had = this.comboRow.active && !this.comboBreaking;
    this.combo.miss();
    this.setFever(-1, COLOR.white);
    if (!had) return;
    this.comboBreaking = true;
    for (const g of this.comboNum.children) {
      const sp = g.getComponent(Sprite);
      if (sp) sp.grayscale = true;
    }
    const row = this.comboRow;
    Tween.stopAllByTarget(row);
    const y = this.comboY;
    tween(row)
      .to(0.05, { position: new Vec3(-6, y, 0) })
      .to(0.05, { position: new Vec3(6, y, 0) })
      .to(0.05, { position: new Vec3(0, y, 0) })
      .to(0.25, { position: new Vec3(0, y - 24, 0) }, { easing: 'quadIn' })
      .call(() => {
        this.comboBreaking = false;
        row.active = false;
        at(row, 0, y);
        opacity(row).opacity = 255;
      })
      .start();
    const op = opacity(row);
    Tween.stopAllByTarget(op);
    tween(op).delay(0.15).to(0.25, { opacity: 0 }).start();
  }

  // ---------------------------------------------------------------- 开局横幅、教学

  /** 开局说明看完后：难关、超难关出横幅（从左滑进，停一下缩成顶栏的小牌子飞过去） */
  showIntro(): void {
    const kind = this.arg.daily ? 'normal' : levelKind(this.arg.level);
    if (kind === 'normal' || this.ended) return;
    const b = kindBanner(this.fly, kind, this.lv.reward?.coins, Bonus.canDouble(App.save.data, App.config.eco, this.arg.level, kind), potsOf(this.lv));
    this.bannerNode = b;
    const y = this.area.y + this.area.h * 0.1;
    at(b, -Screen.W, y);
    sfx('warn');
    const cfg = App.config.ui.kindBanner;
    tween(b)
      .to(cfg.slideIn, { position: new Vec3(0, y, 0) }, { easing: 'backOut' })
      .delay(cfg.hold)
      .call(() => this.dismissBanner())
      .start();
  }

  private dismissBanner(): void {
    const b = this.bannerNode;
    if (!b || !b.isValid) return;
    this.bannerNode = null;
    Tween.stopAllByTarget(b);
    const tag = this.kindTagNode;
    const to = tag && tag.isValid ? toLocal(this.fly, worldOf(tag)) : { x: Screen.W, y: b.position.y };
    tween(b)
      .to(App.config.ui.kindBanner.fly, { position: new Vec3(to.x, to.y, 0), scale: new Vec3(0.2, 0.2, 1) }, { easing: 'quadIn' })
      .call(() => {
        b.destroy();
        if (tag && tag.isValid) fx.squash(tag, 1.2);
      })
      .start();
  }

  /** 新技能教学：压暗全屏，只留这个技能键能点，上方一句「试试新技能」+ 手指 */
  startTutorial(id: string, onUse: () => void): void {
    const v = this.skills.get(id);
    if (!v || this.tutorNode) return;
    const layer = box('tutor', this.fly, Screen.W * 2, Screen.H * 2);
    this.tutorNode = layer;
    const shade = tint(layer, Screen.W * 2, Screen.H * 2, new Color(10, 16, 40, 170), 'shade');
    blockInput(shade);
    opacity(shade).opacity = 0;
    tween(opacity(shade)).to(0.2, { opacity: 255 }).start();
    const p = v.node.position;
    const ring = img(layer, 'kit/fx_ring', 200, 200, 'ring');
    (ring.getComponent(Sprite) as Sprite).color = new Color(255, 243, 107, 255);
    at(ring, p.x, p.y);
    fx.breathe(ring, 0.1, 0.8);
    const copy = plate(layer, 'skin/f_skill', SKILL_S, SKILL_S, 'copy');
    at(copy, p.x, p.y);
    at(img(copy, `icon/skill_${id}`, 78, 78, 'icon'), 0, 12);
    onTap(copy, () => {
      this.endTutorial();
      onUse();
    });
    const tip = text(layer, tr('UI_SKILL_TRY', skillName(id)), 40, { color: COLOR.yellow });
    at(tip.node, 0, p.y + 190);
    fx.popIn(tip.node, 0.1, 0.25);
    addFinger(copy);
    sfx('unlock');
  }

  endTutorial(): void {
    this.tutor = '';
    this.tutorNode?.destroy();
    this.tutorNode = null;
  }

  // ---------------------------------------------------------------- 续局现场

  /** 写续局现场（主线、走过步或用过道具；每日挑战不续）；卡住的（还能用道具救）也存 */
  saveRun(): void {
    const v = this.view;
    if (!v || this.arg.daily || this.ended) return;
    const st = v.status();
    if (st === 'won' || (st === 'lost' && v.result().reason !== 'stuck')) return;
    if (!this.moved && this.usedAll === 0) return;
    writeRun({
      v: 2,
      game: App.rules.id,
      level: this.arg.level,
      state: v.snapshot(),
      used: { ...this.used },
      freebies: this.freebies,
      steps: v.steps(),
      combo: this.combo.save(),
      fresh: !this.moved,
      clock: this.clock,
      revives: this.revives,
    });
  }

  // ---------------------------------------------------------------- 庆祝

  /** 过关庆祝（果园 celebrate 原样）：闪白、放射光、震屏、两角喷彩纸、四发烟花；连击计和满屏收掉。返回庆祝要多久（之后出结算页） */
  celebrate(): number {
    this.comboRow.active = false;
    this.setFever(-1, COLOR.white);
    const mid = (this.fieldTop + this.fieldBottom) / 2;
    const half = Screen.W / 2;
    fx.flash(this.fly, Screen.W, Screen.H, 170);
    fx.rayBurst(this.fly, 0, mid, Math.hypot(Screen.W, Screen.H) * 1.2, COLOR.yellow, 0.8, 170);
    fx.ring(this.fly, 0, mid, 140, Screen.H * 1.2, COLOR.white, 0.6);
    fx.trauma(this.stage, 0.6, 20);
    fx.cannon(this.fly, -half - 10, this.fieldBottom - 20, 68, 60, 1250);
    fx.cannon(this.fly, half + 10, this.fieldBottom - 20, 112, 60, 1250);
    const cols = [new Color(255, 214, 64), new Color(110, 215, 255), new Color(255, 120, 200), new Color(140, 255, 120)];
    [
      [-160, mid + 200],
      [180, mid + 90],
      [-40, mid - 60],
      [150, mid - 220],
    ].forEach(([x, y], i) => {
      fx.delay(this.fly, 0.1 + i * 0.2, () => {
        this.boom(x, y, cols[i]);
        buzz('light');
      });
    });
    buzz('heavy');
    sfx('win');
    return 1.2;
  }

  /** 失败那一刻：震屏 + 失败音 */
  loseImpact(): void {
    sfx('lose');
    buzz('medium');
    fx.trauma(this.stage, App.config.ui.lose.trauma, 18);
  }

  // ---------------------------------------------------------------- 每帧

  private update(dt: number): void {
    const v = this.view;
    if (!v || !this.node.active || this.ended) return;
    if (this.paused || ui.currentName !== 'game' || popupCount() > 0) return;
    this.clock += dt;
    v.tick?.(dt);
    // 连击到点就断；连击条和背景特效每次命中亮 showSeconds 秒就淡出（连击本身还在，docs/01 4.10）
    const cc = App.config.eco.combo;
    if (this.comboRow.active && !this.comboBreaking && this.combo.broken(this.clock, cc, this.steps, v.comboSteps?.() ?? -1)) this.missCombo();
    else if (this.comboRow.active && !this.comboBreaking && this.clock - this.comboAt > (cc.showSeconds ?? cc.windowSeconds)) this.fadeCombo();
    if (this.comboTier >= 0) {
      this.riseT += dt * FEVER[Math.min(this.comboTier, FEVER.length - 1)].rise;
      while (this.riseT >= 1) {
        this.riseT -= 1;
        this.spawnRise();
      }
    }
    const st = v.status();
    if (st !== 'playing') {
      if (this.ending || v.busy()) return;
      this.endWait += dt;
      if (this.endWait < (st === 'won' ? 0.6 : App.config.ui.lose.pause)) return;
      this.ending = true;
      if (st === 'won') Flow.won(this);
      else Flow.lose(this);
      return;
    }
    if (this.tutorNode) return;
    if (this.tutor) Flow.checkTutorial(this);
    // 闲着不点：亮提示（前几关等得短）；亮完隔一会儿再亮
    const hint = App.config.ui.hint;
    const early = this.arg.level <= hint.tutorialLevels;
    const wait = early ? (this.moved || this.arg.level > 1 ? hint.tutorialSeconds : hint.firstSeconds) : hint.seconds;
    if (!App.flags.autoplay && !v.busy() && !this.targeting) {
      this.idle += dt;
      if (this.idle > wait) {
        v.hint();
        this.idle = wait - 3;
      }
    }
    // 机器人代打（./run.sh auto、录屏）：像真人一样想一下再点
    if (App.flags.autoplay && !v.busy()) {
      this.autoT += dt;
      if (this.autoT >= this.autoWait) {
        this.autoT = 0;
        const a = App.config.ui.auto ?? { pause: [0.45, 1.05], think: 0.12, thinkPause: [1.6, 2.8], fastPause: [0.22, 0.38] };
        const span = App.flags.fast ? a.fastPause : Math.random() < a.think ? a.thinkPause : a.pause;
        this.autoWait = span[0] + Math.random() * (span[1] - span[0]);
        if (!v.botStep('expert')) this.autoWait = 1;
      }
    }
  }

  /** 当前的场地（start 里 layout 之后 TS 收窄不到，用函数取） */
  private currentView(): GameView | null {
    return this.view;
  }

  /** 特效层（流程里飘字用） */
  fxLayer(): Node {
    return this.fly;
  }
}

/** 引导手指：指着目标上下点（果园 addFinger） */
function addFinger(target: Node): void {
  const f = img(target, 'skin/j_finger', 84, 120, 'finger');
  const x = 42 - 0.3 * 84;
  const y = -60 - 20;
  at(f, x + 6, y);
  f.angle = 18;
  tween(f)
    .repeatForever(
      tween(f)
        .to(0.35, { position: new Vec3(x + 6, y + 18, 0), scale: new Vec3(0.92, 0.92, 1) }, { easing: 'quadOut' })
        .to(0.35, { position: new Vec3(x + 6, y, 0), scale: new Vec3(1, 1, 1) }, { easing: 'quadIn' }),
    )
    .start();
}
