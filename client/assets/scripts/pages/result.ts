// 过关结算页「收成花环」（果园 game/result.ts 的演出原样搬来，时间点在 shell_ui.json 的 win，参数不动；docs/polish.md 第 5 节）。
// 花环转着出现 → 吉祥物从花环里弹起来 → 这一关收的每一样（玩法块的 resultItems，没有就是金币）从下面沿弧线飞上花环 → 收齐一鼓、光芒转起来 →
// 丝带标题落下 → 星星依次点亮 → 奖励条滑上来、金币滚动 → 按钮升起。点任意处跳到最终状态；常驻彩屑雨。
// 换成通用的部分：花 → 玩法块给的图（WinData.items）；木牌 → 主题的丝带（skin/f_ribbon）；花环图 → icon/wreath（./run.sh theme 程序画）。
// 三颗星按成绩亮（docs/01）：一个道具都没用三颗；没拿到的星位留着、是灰的。第一次三星在奖励条里多一格。
import { Color, Label, Node, Sprite, Tween, UITransform, Vec3, tween } from 'cc';
import * as Chapters from '../core/meta/chapters';
import * as Meta from '../core/meta/meta';
import * as Settle from '../core/meta/settle';
import * as Skills from '../core/meta/skills';
import { Rng } from '../core/rng/rng';
import { App } from '../services/app';
import * as Store from '../services/store';
import { buzz, sfx } from '../services/audio';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { at, box, Btn, button, COLOR, fit, hex, img, lazyImg, onTap, opacity, plate, size, slice, text, textWidth, tint } from '../ui/kit';
import { cardItem, offerAd, prizeCell, rewardGranted, skillName, watchAd } from '../ui/popups';
import { Screen } from '../ui/screen';
import { Page, ui } from '../ui/shell';
import { kindTag, levelKind } from '../ui/levelKind';
import * as Flow from './flow';

/** 底部 Banner 广告的高度（设计单位） */
const BANNER_H = 120;
/** 花环图（ui/icon/wreath.png，720 见方）的几何：圆心在图高 0.46 处，叶带中线半径是图宽的 0.383 */
const WREATH = { cy: 0.46, r: 0.383 };
/** 花沿叶带从左下经过顶上排到右下（角度，逆时针、0 = 右），避开底下的蝴蝶结 */
const ARC_FROM = 215;
const ARC_SPAN = 250;
/** 奖励条、评语的字色（主题 palette.panelInk；糖果屋的棕） */
const BROWN = COLOR.ink;

/** 吉祥物（card/m_cheer）：宽高 s，中心在节点原点 */
function propMascot(parent: Node, s: number): Node {
  const n = img(parent, 'card/m_cheer', s, s, 'mascot');
  (n.getComponent(Sprite) as Sprite).sizeMode = Sprite.SizeMode.CUSTOM;
  return n;
}

export class ResultPage extends Page {
  private d!: Flow.WinData;
  private bg!: Node;
  private veil!: Node;
  private content!: Node;
  /** 画这一页时的屏幕尺寸（改窗口大小时按它等比缩放，见 relayout） */
  private shownW = 0;
  private shownH = 0;
  private skipTo: (() => void) | null = null;

  /** 演出播完：连击送的卡、宝箱开出的卡依次翻面；机器人代打时翻完自己进下一关 */
  private reveal(): void {
    const d = this.d;
    Flow.revealPending(d.cards.splice(0), () => {
      Flow.askReview(d);
      Flow.autoNext(d);
    });
  }

  build(root: Node): void {
    // 这一章的花园背景 + 一层浅奶白（整页是亮的，不压暗）；背景图在 show 里按关卡换
    this.bg = box('bg', root, Screen.W, Screen.H);
    this.veil = tint(root, Screen.W, Screen.H, hex('#FFF6E0'), 'veil');
    opacity(this.veil).opacity = 120;
    this.content = box('content', root, Screen.W, Screen.H);
    onTap(root, () => this.skipTo?.(), { press: 0, sound: null });
  }

  override back(): boolean {
    void Flow.afterResult(this.d, false);
    return false;
  }

  override hide(): void {
    App.platform.hideBanner();
  }

  /**
   * 屏幕尺寸变了（网页改窗口、折叠屏展开）而结算页正开着：不重播结算（开箱、翻卡会重来），
   * 整页、浅奶白改成新尺寸，背景铺满、内容等比缩放到放得下（按钮一定在屏幕里、点得到）
   */
  override relayout(): boolean {
    if (!this.shownW || !this.shownH) return false;
    const kx = Screen.W / this.shownW;
    const ky = Screen.H / this.shownH;
    size(this.node, Screen.W, Screen.H);
    size(this.veil, Screen.W, Screen.H);
    const cover = Math.max(kx, ky);
    this.bg.setScale(cover, cover, 1);
    const k = Math.min(kx, ky);
    this.content.setScale(k, k, 1);
    return true;
  }

  override show(arg?: unknown): void {
    const d = (this.d = arg as Flow.WinData);
    // 按这一刻的屏幕画（上一次改窗口留下的缩放清掉）
    this.shownW = Screen.W;
    this.shownH = Screen.H;
    size(this.node, Screen.W, Screen.H);
    size(this.veil, Screen.W, Screen.H);
    size(this.bg, Screen.W, Screen.H);
    size(this.content, Screen.W, Screen.H);
    this.bg.setScale(1, 1, 1);
    this.content.setScale(1, 1, 1);
    // 前几关不主动出广告（ads.json 的 quietUntilLevel，前 10 关关闭）
    const quiet = Meta.adsQuiet(App.config.ads, d.level);
    if (quiet || Store.adsRemoved()) App.platform.hideBanner();
    else App.platform.showBanner('bn_result');
    const eco = App.config.eco;
    const s = App.save.data;
    const r = d.result;
    const cfg = App.config.ui.win;
    const T = (k: string) => Number(cfg[k] ?? 0);
    const harvest = (d.items.length ? d.items : ['icon/coin', 'icon/coin', 'icon/coin']).slice(0, 16);

    // 背景：这一关所在章节的花园
    this.bg.destroyAllChildren();
    const chs = Chapters.list(eco);
    const bgPath = chs.length ? `bg/chapter_${chs[Chapters.forLevel(eco, Meta.levelFile(d.level, App.config.levelCount))].id}` : 'bg/home';
    const bgH = Math.max(Screen.H, Screen.W * 1.5);
    lazyImg(this.bg, bgPath, (bgH * 1024) / 1536, bgH);

    const c = this.content;
    c.destroyAllChildren();
    const petals = box('petals', c, Screen.W, Screen.H);

    // 结算广告：配了 finishAd只在难关有，看广告前先抽好奖励写在按钮上；没配就是底座的每关「领双倍」
    // 先抽（这一关有没有结算广告，难关才有），有了再问广告拉没拉到：offerAd 只在入口本该出现时记 ad_offer（docs/05 第 7 节）
    const draw = eco.finishAd && r.rewarded ? Settle.drawFinishAd(eco, levelKind(d.level), Skills.unlockedIds(eco, s.level), new Rng(Date.now() >>> 0)) : null;
    const prize = draw && offerAd('rv_finish') ? draw : null;
    // 结算的看广告领奖从第 1 关就有（喷喷小龙用户 2026-12-03：第 1 关就给翻倍，点广告的比例更高）；quiet 只管横幅
    const hasAd = eco.finishAd ? prize !== null : r.rewarded && r.coins > 0 && offerAd('rv_double_coin');
    const extraCoins = prize ? (prize.kind === 'coins' ? prize.amount : 0) : hasAd ? r.coins : 0;

    // ---- 版式（从下往上量）：按钮一排 → 下一关 → 奖励条；从上往下：木牌 → 星星 → 一行小字；中间剩下的都给花环
    // 横幅的位置：这一版配了横幅（banner 能力，和这一刻有没有填充无关，加载失败主按钮也不会突然挪）才留；没有横幅不留空
    const bottom = Screen.bottom + (quiet || !App.platform.hasCapability('banner') ? 0 : BANNER_H);
    const rowY = bottom + 70;
    const nextY = rowY + 128;
    const pillY = nextY + 150;
    const plaqueW = 600;
    const plaqueH = (plaqueW * 288) / 900;
    const plaqueY = Screen.top - 40 - plaqueH / 2;
    const starY = plaqueY - plaqueH / 2 - 26;
    const noteY = starY - 86;
    const roomTop = noteY - 30;
    const roomBot = pillY + 80;
    const ws = Math.max(320, Math.min(600, Screen.W - 80, roomTop - roomBot));
    const wreathY = (roomTop + roomBot) / 2;
    const ringY = (0.5 - WREATH.cy) * ws; // 叶带圆心相对花环节点
    const ringR = WREATH.r * ws;

    // 光芒（花环后面）
    const rays = fx.rays(c, ws * 1.55);
    at(rays, 0, wreathY + ringY);
    opacity(rays).opacity = 0;
    Tween.stopAllByTarget(rays);

    // 花环 + 吉祥物 + 花
    const garland = box('garland', c, ws, ws);
    at(garland, 0, wreathY);
    const mascot = propMascot(garland, ws * 0.6);
    at(mascot, 0, ringY - ws * 0.02);
    const wreath = img(garland, 'icon/wreath', ws, ws, 'wreath');
    const n = harvest.length;
    const fs = Math.min(ws * 0.17, n > 1 ? ((2 * Math.PI * ringR * (ARC_SPAN / 360)) / (n - 1)) * 1.05 : ws * 0.17);
    const slots = harvest.map((_, i) => {
      const deg = n > 1 ? ARC_FROM - (i * ARC_SPAN) / (n - 1) : 90;
      const a = (deg * Math.PI) / 180;
      return new Vec3(Math.cos(a) * ringR, ringY + Math.sin(a) * ringR, 0);
    });
    const flowers = harvest.map((col, i) => {
      const f = img(garland, col, fs, fs, `f${i}`);
      f.setPosition(slots[i]);
      f.active = false;
      return f;
    });

    // 木牌标题
    const plaque = plate(c, 'skin/f_ribbon', plaqueW, plaqueH * 0.62, 'plaque');
    at(plaque, 0, plaqueY);
    const title = text(plaque, tr('WIN_TITLE'), 56, { color: COLOR.cream, outline: COLOR.navy, outlineWidth: 6 });
    at(title.node, 0, 6);
    fit(title, plaqueW * 0.66, 56, 34);
    const lv = text(plaque, tr('UI_LEVEL', d.level), 26, { color: COLOR.white, outline: COLOR.navy, outlineWidth: 4 });
    at(lv.node, 0, plaqueH * 0.31 + 16);

    // 星星挂在木牌下沿：灰色星位先在，金星依次点亮
    const got = d.stars ? d.stars.stars : 3;
    const starPos: [number, number][] = [0, 1, 2].map((i) => [(i - 1) * 118, starY - (i === 1 ? 10 : 0)]);
    const starSize = (i: number) => (i === 1 ? 116 : 94);
    const stars = starPos.map(([x, y], i) => {
      const slot = img(c, 'icon/star', starSize(i), starSize(i), 'slot');
      at(slot, x, y);
      (slot.getComponent(Sprite) as Sprite).grayscale = true;
      opacity(slot).opacity = 120;
      const st = img(c, 'icon/star', starSize(i), starSize(i), 'star');
      at(st, x, y);
      opacity(st).opacity = 0;
      return st;
    });
    // 评语后面接 IQ 分（docs/01 4.15）：「完美！ · IQ 128 新纪录！」
    const iqText = '';
    const note = text(c, tr(got >= 3 ? 'RESULT_PERFECT' : 'RESULT_TRY_3STAR') + iqText, 28, { color: COLOR.white, outline: BROWN, outlineWidth: 4 });
    at(note.node, 0, noteY);
    fit(note, 640, 28, 18);
    opacity(note.node).opacity = 0;

    // 奖励条：金币、宝箱开出的、首次三星、卡（图标 + 数字）
    const pill = slice(c, 'kit/round_white', 640, 140, 'rewards');
    for (const sp of pill.getComponentsInChildren(Sprite)) sp.color = hex('#FFF8E8');
    at(pill, 0, pillY);
    const coinCell = box('coins', pill, 260, 130);
    const coinLabel = text(coinCell, `+${r.coins + extraCoins}`, 48, { align: 'left', color: BROWN, outline: null });
    const coinW = 84 + 12 + Math.max(60, textWidth(coinLabel)) + 12;
    coinLabel.string = '+0';
    (coinCell.getComponent(UITransform) as UITransform).setContentSize(coinW, 130);
    const coinIcon = img(coinCell, 'icon/coin', 84, 84, 'icon');
    at(coinIcon, -coinW / 2 + 42, 0);
    at(coinLabel.node, -coinW / 2 + 84 + 12, 0);
    const kind = levelKind(d.level);
    if (kind !== 'normal' && r.rewarded) {
      const t = kindTag(coinCell, kind, 30);
      const tw = (t.getComponent(UITransform) as UITransform).width;
      at(t, -coinW / 2 + tw / 2 - 4, 58);
    }
    // 双倍金币（docs/01 4.14）：金币右上角贴一枚「×2」
    if (r.doubled) {
      const x2 = slice(coinCell, 'kit/tag_red', 64, 38, 'x2');
      at(text(x2, '×2', 26).node, 0, 2);
      at(x2, coinW / 2 - 20, 50);
    }
    const extras: Node[] = [];
    // 存钱罐奖励关收满了：一格存钱罐 + 奖励金币
    if (r.coins_piggy > 0) extras.push(prizeCell(pill, { icon: 'icon/coin', amount: `+${r.coins_piggy}` }, 88));
    const chest = d.chest;
    if (chest && chest.kind === 'skill' && chest.skill) extras.push(prizeCell(pill, { icon: `icon/skill_${chest.skill}`, amount: '×1' }, 88));
    if (chest && chest.kind === 'coins') extras.push(prizeCell(pill, { icon: 'icon/gift', amount: `+${chest.coins}` }, 88));
    const f3 = d.stars?.first3;
    if (f3) {
      const cell = prizeCell(pill, { icon: 'icon/first3', amount: `+${f3.coins}` }, 88);
      const cap = text(cell, tr('RESULT_FIRST_3STAR'), 18, { color: COLOR.yellow, outline: BROWN, outlineWidth: 4 });
      at(cap.node, 0, 64);
      fit(cap, 120, 18, 13);
      extras.push(cell);
      for (const id of f3.skills) extras.push(prizeCell(pill, { icon: `icon/skill_${id}`, amount: '×1' }, 88));
    }
    for (const card of d.cards) extras.push(prizeCell(pill, cardItem(card), 88));
    // 今天重玩的奖励领完了：金币那一格换成一句话
    let first: Node = coinCell;
    let firstW = coinW + 16;
    if (!r.rewarded) {
      coinCell.active = false;
      const noReward = box('note', pill, 10, 130);
      const maxW = extras.length > 0 ? 600 - extras.length * 116 : 580;
      const l = text(noReward, tr('UI_REPLAY_NO_REWARD'), 30, { color: BROWN, outline: null });
      fit(l, maxW, 30, 20);
      firstW = Math.min(maxW, textWidth(l)) + 20;
      first = noReward;
    }
    // 奖励格里的数字：奶白底上用深棕字（prizeCell 默认是白字描边，看不清）；首次三星那行小金字保留
    for (const e of extras) {
      for (const l of e.getComponentsInChildren(Label)) {
        if (l.color.equals(COLOR.yellow)) continue;
        l.color = BROWN;
        l.enableOutline = false;
        l.enableShadow = false;
      }
    }
    const cells = [first, ...extras];
    const widths = cells.map((_n, i) => (i === 0 ? firstW : 116));
    const total = widths.reduce((a, b) => a + b, 0);
    const rowK = Math.min(1, 610 / total);
    let x = -total / 2;
    cells.forEach((cell, i) => {
      at(cell, (x + widths[i] / 2) * rowK, 0);
      cell.setScale(rowK, rowK, 1);
      x += widths[i];
    });

    // 按钮：下一关（绿，大）；下面一排主页（蓝）+ 看广告领奖（黄，难关才有）
    let adBtn: Btn | null = null;
    // 有看广告键时两键各 330：奖励字（+600 monedas、もどす ×3）按 32 号字要 230 左右，300 宽的键放不下
    const bw = hasAd ? 330 : 360;
    if (hasAd) {
      adBtn = button(c, {
        color: 'yellow',
        w: bw,
        h: 92,
        icon: 'kit/ic_video',
        fontSize: 32,
        label: prize ? (prize.kind === 'coins' ? tr('FINISH_AD_COINS', prize.amount) : tr('FINISH_AD_SKILL', skillName(prize.id ?? ''), prize.amount)) : tr('WIN_DOUBLE'),
        onTap: async () => {
          if (!adBtn || !adBtn.enabled) return;
          if (prize) {
            if (!(await watchAd('rv_finish'))) return;
            Settle.grantFinishAd(s, prize);
            App.save.write();
            rewardGranted('rv_finish');
            adBtn.setEnabled(false);
            if (prize.kind === 'coins') fx.countUp(coinLabel, r.coins, r.coins + prize.amount, 0.5, (v) => `+${v}`);
            else ui.toast(tr('FINISH_AD_GOT', skillName(prize.id ?? ''), prize.amount));
            sfx('coins');
            return;
          }
          if (!(await watchAd('rv_double_coin'))) return;
          const extra = Settle.doubleCoins(s, eco, r);
          App.save.write();
          rewardGranted('rv_double_coin');
          adBtn.setEnabled(false);
          fx.countUp(coinLabel, r.coins, r.coins + extra, 0.5, (v) => `+${v}`);
          sfx('coins');
        },
      });
    }
    const next = button(c, { color: 'green', w: 520, h: 124, label: tr('UI_NEXT_LEVEL'), fontSize: 60, onTap: () => void Flow.afterResult(d, true) });
    at(next.node, 0, nextY);
    const home = button(c, { color: 'blue', w: bw, h: 92, label: tr('RETURN_HOME'), onTap: () => void Flow.afterResult(d, false) });
    const row = [home, adBtn].filter((b): b is Btn => b !== null);
    row.forEach((b, i) => at(b.node, (i - (row.length - 1) / 2) * (bw + 18), rowY));
    const buttons = [next.node, ...row.map((b) => b.node)];
    const btnHome = buttons.map((b) => b.position.clone());

    // ---- 时间表
    // 花一朵接一朵飞，但整串最多拉开 flowerSpan 秒：盆多的长关（十几盆）不把后面的星星、金币、按钮一路往后推
    const flowerGap = n > 1 ? Math.min(T('flowerGap'), T('flowerSpan') / (n - 1)) : 0;
    const flowerEnd = T('flowerAt') + Math.max(0, n - 1) * flowerGap + T('flowerFly');
    const plaqueAt = flowerEnd + T('plaqueAfter');
    const starAt = plaqueAt + T('plaqueDrop');
    const coinsAt = starAt + Math.max(1, got) * T('starGap') + T('coinsAfter');
    // 按钮最晚 buttonsMaxAt 秒出来（docs/09：全程 ≤ 3 秒），金币还在滚也先让人能点
    const buttonsAt = Math.min(coinsAt + T('buttonsAfter'), T('buttonsMaxAt'));

    const settleIdle = () => {
      tween(garland)
        .repeatForever(tween(garland).to(1.6, { angle: 1.6 }, { easing: 'sineInOut' }).to(1.6, { angle: -1.6 }, { easing: 'sineInOut' }))
        .start();
      fx.bob(mascot, 5, 1.8);
      flowers.forEach((f, i) => fx.bob(f, 2.5, 2.2, i * 0.3));
      tween(rays).repeatForever(tween(rays).by(8, { angle: 360 })).start();
    };

    const finalState = () => {
      this.skipTo = null;
      for (const nd of [garland, wreath, mascot, rays, plaque, note.node, pill, coinLabel.node, ...stars, ...flowers, ...buttons, ...extras]) {
        Tween.stopAllByTarget(nd);
        Tween.stopAllByTarget(opacity(nd));
      }
      garland.setScale(1, 1, 1);
      garland.angle = 0;
      opacity(garland).opacity = 255;
      wreath.setScale(1, 1, 1);
      mascot.setScale(1, 1, 1);
      at(mascot, 0, ringY - ws * 0.02);
      opacity(mascot).opacity = 255;
      flowers.forEach((f, i) => {
        f.active = true;
        f.setPosition(slots[i]);
        f.setScale(1, 1, 1);
        f.angle = 0;
      });
      opacity(rays).opacity = 200;
      rays.setScale(1, 1, 1);
      plaque.setScale(1, 1, 1);
      plaque.angle = 0;
      at(plaque, 0, plaqueY);
      opacity(plaque).opacity = 255;
      stars.forEach((st, i) => {
        st.setScale(1, 1, 1);
        st.angle = 0;
        opacity(st).opacity = i < got ? 255 : 0;
      });
      opacity(note.node).opacity = 255;
      at(pill, 0, pillY);
      opacity(pill).opacity = 255;
      coinLabel.node.setScale(1, 1, 1);
      coinLabel.string = r.rewarded ? `+${r.coins}` : tr('UI_REPLAY_NO_REWARD');
      for (const e of extras) {
        e.active = true;
        e.setScale(rowK, rowK, 1);
      }
      buttons.forEach((b, i) => {
        b.active = true;
        b.setScale(1, 1, 1);
        b.setPosition(btnHome[i]);
        opacity(b).opacity = 255;
      });
      settleIdle();
      fx.breathe(next.node, 0.04, 1.2);
      this.reveal();
    };
    this.skipTo = finalState;
    const live = () => this.skipTo !== null;

    // 0. 起始状态
    garland.setScale(0.2, 0.2, 1);
    garland.angle = -120;
    opacity(garland).opacity = 0;
    mascot.setScale(0.01, 0.01, 1);
    opacity(plaque).opacity = 0;
    at(plaque, 0, plaqueY + 420);
    at(pill, 0, pillY - 70);
    opacity(pill).opacity = 0;
    for (const e of extras) e.active = false;
    for (const b of buttons) b.active = false;

    // 1. 花环转着放大出现
    sfx('win');
    tween(opacity(garland)).delay(T('wreathAt')).to(0.15, { opacity: 255 }).start();
    tween(garland)
      .delay(T('wreathAt'))
      .to(T('wreathIn'), { scale: new Vec3(1.06, 1.06, 1), angle: 6 }, { easing: 'quadOut' })
      .to(0.16, { scale: new Vec3(1, 1, 1), angle: 0 }, { easing: 'backOut' })
      .start();

    // 2. 吉祥物从花环里弹起来（压扁 → 拉长 → 回弹）
    tween(mascot)
      .delay(T('mascotAt'))
      .to(0.18, { scale: new Vec3(1.15, 0.8, 1) }, { easing: 'quadOut' })
      .to(0.12, { scale: new Vec3(0.92, 1.1, 1) })
      .to(0.16, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
      .start();

    // 3. 一朵朵花从下面飞上花环：每朵一个音、一朵比一朵高，落位压一下、冒星光
    flowers.forEach((f, i) => {
      fx.delay(c, T('flowerAt') + i * flowerGap, () => {
        if (!live() || !f.isValid) return;
        f.active = true;
        const sx = (i % 2 === 0 ? -1 : 1) * (60 + ((i * 53) % 220));
        f.setPosition(sx, Screen.bottom - wreathY - 40, 0);
        f.setScale(0.6, 0.6, 1);
        f.angle = 200;
        tween(f).to(T('flowerFly'), { angle: 0 }, { easing: 'quadOut' }).start();
        fx.flyArc(f, slots[i].x, slots[i].y, T('flowerFly'), 160, 'quadOut', () => {
          if (!live()) return;
          f.setScale(1, 1, 1);
          fx.squash(f, 0.78);
          sfx('hit', Math.min(i, 10), 0.7);
          const wp = f.worldPosition;
          const lp = (c.getComponent(UITransform) as UITransform).convertToNodeSpaceAR(wp.clone());
          fx.sparkle(c, lp.x, lp.y, 6, 70, COLOR.yellow, 24);
        });
      });
    });

    // 4. 收齐：花环一鼓、光芒放大转起来、两发烟花
    fx.delay(c, flowerEnd, () => {
      if (!live()) return;
      sfx('chest');
      buzz('medium');
      fx.flash(c, Screen.W, Screen.H, 70);
      fx.ring(c, 0, wreathY + ringY, ringR * 0.6, ringR * 2.2, COLOR.yellow);
      fx.sparkle(c, 0, wreathY + ringY, 18, ringR * 1.3, COLOR.yellow, 40);
      tween(wreath).to(0.12, { scale: new Vec3(1.08, 1.08, 1) }, { easing: 'quadOut' }).to(0.22, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
      rays.setScale(0.4, 0.4, 1);
      tween(opacity(rays)).to(0.25, { opacity: 200 }).start();
      tween(rays).to(0.35, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
      const cols = [new Color(255, 214, 64), new Color(255, 120, 200)];
      [
        [-ringR * 0.95, wreathY + ringY + ringR * 0.75],
        [ringR * 0.95, wreathY + ringY + ringR * 0.55],
      ].forEach(([fxX, fxY], i) => {
        fx.delay(c, 0.1 + i * 0.22, () => {
          if (!live()) return;
          fx.glowPop(c, fxX, fxY, 260, cols[i], 0.3);
          fx.ring(c, fxX, fxY, 40, 300, cols[i]);
          fx.sparkle(c, fxX, fxY, 20, 210, cols[i], 40);
          sfx('firework');
        });
      });
    });

    // 5. 木牌从上面落下来、晃两下
    fx.delay(c, plaqueAt, () => {
      if (!live()) return;
      opacity(plaque).opacity = 255;
      tween(plaque)
        .to(T('plaqueDrop'), { position: new Vec3(0, plaqueY, 0) }, { easing: 'bounceOut' })
        .call(() => live() && buzz('light'))
        .start();
      tween(plaque)
        .delay(T('plaqueDrop') * 0.6)
        .to(0.12, { angle: -3 })
        .to(0.16, { angle: 2 })
        .to(0.12, { angle: 0 })
        .start();
    });

    // 6. 星星依次点亮（没拿到的灰色星位留着、不响）
    stars.forEach((st, i) => {
      if (i >= got) return;
      fx.delay(c, starAt + i * T('starGap'), () => {
        if (!live()) return;
        const [sx, sy] = starPos[i];
        st.setScale(2.2, 2.2, 1);
        st.angle = -90;
        tween(opacity(st)).to(0.1, { opacity: 255 }).start();
        tween(st)
          .to(0.2, { scale: new Vec3(0.9, 0.9, 1), angle: 0 }, { easing: 'quadIn' })
          .call(() => {
            if (!live()) return;
            fx.ring(c, sx, sy, 40, 200, COLOR.yellow);
            fx.sparkle(c, sx, sy, 10, 110, COLOR.yellow, 30);
            sfx('star');
            sfx('hit', [0, 2, 4][i] ?? 4, 0.8);
            buzz('light');
          })
          .to(0.12, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
          .start();
      });
    });
    fx.delay(c, starAt, () => live() && tween(opacity(note.node)).to(0.25, { opacity: 255 }).start());

    // 7. 奖励条滑上来、金币滚动，宝箱开出的东西依次弹进来
    tween(pill).delay(coinsAt).to(0.25, { position: new Vec3(0, pillY, 0) }, { easing: 'backOut' }).start();
    tween(opacity(pill)).delay(coinsAt).to(0.2, { opacity: 255 }).start();
    if (r.rewarded) {
      fx.countUp(coinLabel, 0, r.coins, T('coinsRoll'), (v) => `+${v}`, coinsAt + 0.1);
      fx.delay(c, coinsAt + 0.1, () => live() && sfx('coins'));
      fx.delay(c, coinsAt + 0.1 + T('coinsRoll'), () => {
        if (!live()) return;
        coinLabel.node.setScale(1.3, 1.3, 1);
        tween(coinLabel.node).to(0.2, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
      });
    }
    fx.delay(c, coinsAt + 0.2, () => {
      if (!live()) return;
      extras.forEach((e, i) => {
        e.active = true;
        fx.popIn(e, i * 0.08, 0.25, rowK);
      });
    });

    // 8. 按钮从下往上升起，「下一关」呼吸；之后进入常驻状态、翻开送的卡
    fx.delay(c, buttonsAt, () => {
      if (!live()) return;
      buttons.forEach((b, i) => {
        b.active = true;
        b.setPosition(btnHome[i].x, btnHome[i].y - 90, 0);
        opacity(b).opacity = 0;
        tween(b).delay(i * 0.07).to(0.28, { position: btnHome[i] }, { easing: 'backOut' }).start();
        tween(opacity(b)).delay(i * 0.07).to(0.18, { opacity: 255 }).start();
      });
    });
    fx.delay(c, buttonsAt + 0.45, () => {
      if (!live()) return;
      this.skipTo = null;
      settleIdle();
      fx.breathe(next.node, 0.04, 1.2);
      this.reveal();
    });

    // 常驻：花瓣雨——这一关收的几种花，小小的、半透明，从上往下飘，边飘边转、左右摆
    const rain = harvest;
    let k = 0;
    const drop = () => {
      if (!petals.isValid || !petals.activeInHierarchy) return;
      const col = rain[k++ % rain.length];
      const sz = 24 + ((k * 37) % 20);
      const p = img(petals, col, sz, sz, 'petal');
      const x0 = -Screen.W / 2 + 30 + ((k * 211) % (Screen.W - 60));
      p.setPosition(x0, Screen.top + 40, 0);
      opacity(p).opacity = 150;
      const fall = T('petalFall') * (0.8 + ((k * 13) % 5) / 10);
      tween(p)
        .to(fall, { position: new Vec3(x0 + (k % 2 ? 60 : -60), Screen.bottom - 40, 0), angle: k % 2 ? 300 : -300 })
        .call(() => p.destroy())
        .start();
      fx.delay(petals, T('petalEvery'), drop);
    };
    fx.delay(petals, T('flowerAt'), drop);
  }
}
