// 布置小空间（docs/01 4.21、docs/ux/decor.md）：主页入口进来的子页面，左上返回，右上金币。
// 中间是当前空间（房间背景 + 已摆的物件，按槽的 z 叠）；空槽上浮着「+」气泡和价格，点气泡或已摆的物件弹样式卡（2–3 种）：
// 买过的免费换、没买过的花金币买。买下：物件从小弹到大 + 光环 + 闪光 + 星星；最后一个槽填满：闪白、放射光、两角彩纸、
// 完成奖励弹窗。下面是布置进度和完成奖励，最下面「欣赏」（藏起全部界面，只剩房间和角落的 Logo，录屏、截图、分享用）和「去闯关」。
// 一个物件一张透明 PNG（ui/decor/<空间>/<样式>，./run.sh theme 先画占位）；表在 config/decor.json，规则在 core/meta/decor.ts。
import { Color, Node, Tween, UITransform, Vec3, tween } from 'cc';
import type { DecorSlot, DecorSpace } from '../core/config';
import * as Decor from '../core/meta/decor';
import type { Prize } from '../core/meta/save';
import { App } from '../services/app';
import { buzz, sfx } from '../services/audio';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { at, box, button, COLOR, fmt, fmtCoins, img, keyButton, lazyImg, onTap, opacity, plate, progressBar, slice, text, type Capsule } from '../ui/kit';
import { jiggle } from '../ui/motion';
import { openPopup } from '../ui/popup';
import { needCoins, prizeItems, rewardPopup } from '../ui/popups';
import { Screen } from '../ui/screen';
import { Page, headBottom, pageHead, ui } from '../ui/shell';
import * as Flow from './flow';

/** 底部那一块（进度 + 两个按钮）的高度 */
const FOOT_H = 270;
const BUBBLE = 86;
const CARD_W = 176;
const CARD_H = 250;

export class DecorPage extends Page {
  private root!: Node;
  private view: Node | null = null;
  private room: Node | null = null;
  private roomK = 1;
  private roomY = 0;
  private space: DecorSpace | null = null;
  private items = new Map<string, Node>();
  private bubbles = new Map<string, Node>();
  private chrome: Node[] = [];
  private coins: Capsule | null = null;
  private fxLayer!: Node;
  private admiring = false;
  private busy = false;

  build(root: Node): void {
    this.root = root;
    const bgH = Math.max(Screen.H, Screen.W * 1.5) * 1.04;
    lazyImg(root, App.config.theme.images.homeBg ?? 'bg/home', (bgH * 1024) / 1536, bgH);
  }

  override show(): void {
    this.busy = false;
    this.admiring = false;
    this.render(true);
  }

  override refresh(): void {
    if (!this.busy && !this.admiring) this.render(false);
  }

  override back(): boolean {
    if (this.admiring) {
      this.admire(false);
      return false;
    }
    return true;
  }

  private level(): number {
    return App.unlockLevel();
  }

  private render(enter: boolean): void {
    this.view?.destroy();
    this.items.clear();
    this.bubbles.clear();
    this.chrome = [];
    const v = box('view', this.root, Screen.W, Screen.H);
    this.view = v;
    const sp = Decor.currentSpace(App.config.decor, App.save.data, this.level());
    this.space = sp;
    this.coins = pageHead(v, tr(sp ? sp.name : 'H_FEAT_DECOR'), { coins: true });
    for (const c of v.children) this.chrome.push(c);
    if (!sp) {
      const l = text(v, tr('DECOR_LOCKED'), 40, { width: Screen.W - 120 });
      at(l.node, 0, 0);
      return;
    }
    // 房间：页头以下、底部那一块以上，按比例放到最大
    const top = headBottom(true) - 16;
    const bottom = -Screen.H / 2 + Math.max(Screen.safeBottom, 16) + FOOT_H;
    const k = Math.min((Screen.W - 32) / sp.w, (top - bottom) / sp.h);
    this.roomK = k;
    this.roomY = (top + bottom) / 2;
    const room = box('room', v, sp.w * k, sp.h * k);
    at(room, 0, this.roomY);
    this.room = room;
    img(room, Decor.spaceImage(sp), sp.w * k, sp.h * k, 'bg');
    const slots = sp.slots.slice().sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
    for (const sl of slots) this.placeItem(sl, false);
    // 气泡在所有物件上面
    for (const sl of sp.slots) this.placeBubble(sl, enter);
    this.fxLayer = box('fx', v, Screen.W, Screen.H);
    this.foot(v, sp, bottom);
    if (enter) {
      fx.popIn(room, 0, 0.32);
    }
  }

  /** 槽里摆着的物件（空槽不画） */
  private placeItem(sl: DecorSlot, pop: boolean): void {
    const sp = this.space as DecorSpace;
    const room = this.room as Node;
    const k = this.roomK;
    const old = this.items.get(sl.id);
    const id = Decor.chosen(App.save.data, sp.id, sl.id);
    if (!id) {
      old?.destroy();
      this.items.delete(sl.id);
      return;
    }
    const st = Decor.styleOf(sl, id) ?? sl.styles[0];
    const n = img(null, Decor.styleImage(sp, st), sl.w * k, sl.h * k, `item_${sl.id}`);
    room.addChild(n);
    at(n, sl.x * k, sl.y * k);
    // 按 z 插到对的位置（背景是第 0 个）
    const z = sl.z ?? 0;
    let idx = 1;
    for (const other of sp.slots) {
      const on = this.items.get(other.id);
      if (on && other.id !== sl.id && (other.z ?? 0) <= z) idx = Math.max(idx, on.getSiblingIndex() + 1);
    }
    old?.destroy();
    n.setSiblingIndex(idx);
    this.items.set(sl.id, n);
    onTap(n, () => !this.admiring && this.pick(sl), { press: 0.96 });
    if (pop) {
      // 弹进来：压扁拉长两下再站稳
      n.setScale(0, 0, 1);
      tween(n)
        .to(0.18, { scale: new Vec3(1.12, 0.9, 1) }, { easing: 'quadOut' })
        .to(0.12, { scale: new Vec3(0.94, 1.06, 1) }, { easing: 'sineInOut' })
        .to(0.14, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
        .start();
    }
  }

  /** 空槽上的「+」气泡和价格（最便宜的那款）：慢慢上下浮、隔一会跳一下 */
  private placeBubble(sl: DecorSlot, enter: boolean): void {
    const sp = this.space as DecorSpace;
    const v = this.view as Node;
    this.bubbles.get(sl.id)?.destroy();
    this.bubbles.delete(sl.id);
    if (Decor.chosen(App.save.data, sp.id, sl.id)) return;
    const k = this.roomK;
    const cheapest = sl.styles.reduce((m, s) => Math.min(m, s.price), Infinity);
    const b = box(`bubble_${sl.id}`, v, BUBBLE, BUBBLE + 40);
    at(b, sl.x * k, this.roomY + sl.y * k);
    keyButton(b, 'green', 'skin/f_g_plus', BUBBLE, null, 0.5);
    const tag = plate(b, 'skin/f_dock', 112, 40, 'tag');
    at(tag, 0, -BUBBLE / 2 - 12);
    const ic = img(tag, 'icon/coin', 30, 30, 'coin');
    at(ic, -34, 0);
    const pr = text(tag, fmt(cheapest), 26, { align: 'left' });
    at(pr.node, -16, 0);
    if (App.save.data.coins < cheapest) opacity(b).opacity = 200;
    onTap(b, () => !this.admiring && this.pick(sl), { press: 0.9 });
    this.bubbles.set(sl.id, b);
    this.chrome.push(b);
    if (enter) fx.popIn(b, 0.25 + this.bubbles.size * 0.05, 0.3);
    fx.delay(b, 0.6, () => fx.bob(b, 5, 2.2, sl.x * 0.01));
  }

  /** 底部：布置进度（条 + 几分之几）、完成奖励，「欣赏」和「去闯关」 */
  private foot(v: Node, sp: DecorSpace, bottom: number): void {
    const s = App.save.data;
    const p = Decor.progress(s, sp);
    const done = Decor.isDone(s, sp.id);
    const y0 = bottom - 72;
    const panel = slice(v, 'skin/f_card', Screen.W - 48, 116, 'progress');
    at(panel, 0, y0);
    this.chrome.push(panel);
    const lbl = text(panel, done ? tr('DECOR_DONE') : tr('DECOR_PROGRESS', p.filled, p.total), 30, { align: 'left' });
    at(lbl.node, -(Screen.W - 48) / 2 + 28, 18);
    const bar = progressBar(panel, Screen.W - 48 - 260, 26, done ? 'yellow' : 'green');
    at(bar.node, -(Screen.W - 48) / 2 + 28 + (Screen.W - 48 - 260) / 2, -20);
    bar.set(p.filled / p.total);
    // 完成奖励：金币 + 道具小图标
    const rw = box('reward', panel, 200, 80);
    at(rw, (Screen.W - 48) / 2 - 116, 0);
    const rt = text(rw, tr('DECOR_REWARD'), 22);
    at(rt.node, 0, 34);
    const icons: [string, string][] = [];
    if (sp.reward.coins) icons.push(['icon/coin', fmt(sp.reward.coins)]);
    for (const [id, n] of Object.entries(sp.reward.skills ?? {})) icons.push([`icon/skill_${id}`, `×${n}`]);
    icons.forEach(([ic, amt], i) => {
      const x = (i - (icons.length - 1) / 2) * 64;
      const n = img(rw, ic, 44, 44, 'ic');
      at(n, x, 0);
      const a = text(rw, amt, 20);
      at(a.node, x, -36);
      if (done) opacity(n).opacity = 110;
    });
    // 按钮
    const by = y0 - 58 - 70;
    const look = button(v, { color: 'blue', w: 230, h: 104, label: tr('DECOR_ADMIRE'), icon: 'skin/f_g_camera', iconSize: 46, onTap: () => this.admire(true) });
    at(look.node, -Screen.W / 2 + 32 + 115, by);
    const go = button(v, { color: 'green', w: Screen.W - 64 - 230 - 20, h: 104, label: tr('DECOR_GO_PLAY'), fontSize: 36, onTap: () => Flow.startLevel(App.save.data.level) });
    at(go.node, -Screen.W / 2 + 32 + 230 + 20 + (Screen.W - 64 - 250) / 2, by);
    this.chrome.push(look.node, go.node);
    if (done) fx.breathe(look.node, 0.03, 1.4);
  }

  // ---------------------------------------------------------------- 样式卡

  private pick(sl: DecorSlot): void {
    if (this.busy) return;
    const sp = this.space as DecorSpace;
    const n = sl.styles.length;
    const w = Math.max(560, n * (CARD_W + 20) + 60);
    const p = openPopup({ w, h: CARD_H + 92, title: tr(sl.name) });
    const s = App.save.data;
    sl.styles.forEach((st, i) => {
      const x = (i - (n - 1) / 2) * (CARD_W + 20);
      const card = slice(p.body, 'skin/f_inset', CARD_W, CARD_H, `card_${st.id}`);
      at(card, x, -11);
      const k = Math.min((CARD_W - 24) / sl.w, (CARD_H - 110) / sl.h);
      const pic = img(card, Decor.styleImage(sp, st), sl.w * k, sl.h * k, 'pic');
      at(pic, 0, 30);
      fx.popIn(card, 0.06 + i * 0.06, 0.26);
      const owned = Decor.owned(s, sp.id, sl.id).includes(st.id);
      const on = Decor.chosen(s, sp.id, sl.id) === st.id;
      let b;
      if (on) {
        b = button(card, { color: 'gray', w: CARD_W - 20, h: 70, label: tr('DECOR_PLACED'), fontSize: 26 });
        b.setEnabled(false);
      } else if (owned) {
        b = button(card, {
          color: 'blue',
          w: CARD_W - 20,
          h: 70,
          label: tr('DECOR_USE'),
          fontSize: 28,
          onTap: () => {
            p.close();
            this.use(sl, st.id);
          },
        });
      } else {
        b = button(card, {
          color: s.coins >= st.price ? 'green' : 'yellow',
          w: CARD_W - 20,
          h: 70,
          label: fmt(st.price),
          icon: 'icon/coin',
          iconSize: 38,
          fontSize: 30,
          onTap: () => {
            if (App.save.data.coins < st.price) {
              needCoins(st.price - App.save.data.coins, () => ui.refresh());
              return;
            }
            p.close();
            this.buy(sl, st.id);
          },
        });
      }
      at(b.node, 0, -CARD_H / 2 + 46);
    });
  }

  /** 换成买过的另一款（免费） */
  private use(sl: DecorSlot, styleId: string): void {
    const sp = this.space as DecorSpace;
    if (!Decor.choose(App.save.data, sp.id, sl.id, styleId)) return;
    App.save.write();
    sfx('tap');
    this.placeItem(sl, true);
    this.burst(sl, false);
  }

  private buy(sl: DecorSlot, styleId: string): void {
    const sp = this.space as DecorSpace;
    const r = Decor.buy(App.config.decor, App.save.data, sp.id, sl.id, styleId, this.level());
    if (!r.ok) return;
    App.save.write();
    App.platform.track('decor_buy', { space: sp.id, slot: sl.id, style: styleId });
    this.busy = true;
    this.coins?.set(fmtCoins(App.save.data.coins));
    // 气泡收掉 → 物件弹进来 → 光环、闪光、星星
    const b = this.bubbles.get(sl.id);
    if (b) {
      this.bubbles.delete(sl.id);
      fx.popOut(b, 0.14, () => b.destroy());
    }
    this.placeItem(sl, true);
    this.burst(sl, true);
    sfx('coins');
    buzz('light');
    // 别的气泡的价格颜色跟着剩下的钱变
    fx.delay(this.view as Node, 0.1, () => {
      for (const other of sp.slots) if (other.id !== sl.id && this.bubbles.has(other.id)) this.placeBubble(other, false);
    });
    if (r.completed) {
      const c = r.completed;
      fx.delay(this.view as Node, 0.55, () => this.celebrate(c));
    } else {
      fx.delay(this.view as Node, 0.5, () => {
        this.busy = false;
        this.render(false);
      });
    }
  }

  /** 物件落位的特效：光环、闪光、星星（big = 新买的，多一圈） */
  private burst(sl: DecorSlot, big: boolean): void {
    const k = this.roomK;
    const x = sl.x * k;
    const y = this.roomY + sl.y * k;
    const r = Math.max(sl.w, sl.h) * k;
    const layer = this.fxLayer;
    fx.glowPop(layer, x, y, r * 1.2, COLOR.yellow, 0.4, 200);
    fx.sparkle(layer, x, y, big ? 14 : 8, r * 0.7, COLOR.white, 34);
    if (big) {
      fx.ring(layer, x, y, r * 0.3, r * 1.3, COLOR.white, 0.45);
      fx.delay(layer, 0.12, () => fx.sparkle(layer, x, y, 8, r * 0.9, COLOR.yellow, 28));
      const n = this.items.get(sl.id);
      if (n) fx.delay(n, 0.5, () => jiggle(n, 4));
    }
  }

  /** 空间完成：闪白、放射光、两角彩纸、物件挨个跳一下，然后完成奖励 */
  private celebrate(c: NonNullable<Decor.BuyResult['completed']>): void {
    const layer = this.fxLayer;
    const half = Screen.W / 2;
    fx.flash(layer, Screen.W, Screen.H, 150);
    fx.rayBurst(layer, 0, this.roomY, Math.hypot(Screen.W, Screen.H), COLOR.yellow, 0.8, 160);
    fx.cannon(layer, -half - 10, -Screen.H / 2 + 60, 66, 50, 1150);
    fx.cannon(layer, half + 10, -Screen.H / 2 + 60, 114, 50, 1150);
    fx.trauma(this.room as Node, 0.35, 10);
    let i = 0;
    for (const n of this.items.values()) {
      const node = n;
      fx.delay(node, 0.15 + i++ * 0.08, () => fx.punch(node, 1.1, 0.2));
    }
    sfx('win');
    buzz('heavy');
    const prizes: Prize[] = [];
    if (c.coins) prizes.push({ kind: 'coin', amount: c.coins });
    for (const [id, n] of Object.entries(c.skills)) prizes.push({ kind: 'skill', skill: id, amount: n });
    App.platform.track('decor_complete', { space: c.space });
    fx.delay(this.view as Node, 1.1, () => {
      rewardPopup(prizeItems(prizes), {
        title: tr('DECOR_DONE_TITLE'),
        onClose: () => {
          this.busy = false;
          this.render(false);
          ui.refresh();
        },
      });
    });
  }

  // ---------------------------------------------------------------- 欣赏模式

  /** 藏起全部界面，房间放到最大，角落一个 Logo；点一下回来。有分享能力的端多一个分享键 */
  private admire(on: boolean): void {
    if (this.busy || !this.room || !this.space || this.admiring === on) return;
    this.admiring = on;
    const sp = this.space;
    const room = this.room;
    Tween.stopAllByTarget(room);
    for (const c of this.chrome) {
      if (!c.isValid) continue;
      const op = opacity(c);
      Tween.stopAllByTarget(op);
      if (on) tween(op).to(0.2, { opacity: 0 }).call(() => (c.active = false)).start();
      else {
        c.active = true;
        tween(op).to(0.25, { opacity: 255 }).start();
      }
    }
    const v = this.view as Node;
    if (on) {
      const k = Math.min((Screen.W - 16) / (sp.w * this.roomK), (Screen.H - Screen.safeBottom - 120) / (sp.h * this.roomK));
      tween(room).to(0.35, { position: new Vec3(0, 20, 0), scale: new Vec3(k, k, 1) }, { easing: 'quadOut' }).start();
      const layer = box('admire', v, Screen.W, Screen.H);
      onTap(layer, () => this.admire(false), { press: 0, sound: null });
      const logo = img(layer, App.config.theme.images.logo ?? 'bg/title', 180, 180 * 0.5, 'logo');
      at(logo, Screen.W / 2 - 110, -Screen.H / 2 + Screen.safeBottom + 70);
      opacity(logo).opacity = 220;
      const tip = text(layer, tr('DECOR_ADMIRE_TIP'), 26, { color: new Color(255, 255, 255, 230) });
      at(tip.node, 0, -Screen.H / 2 + Screen.safeBottom + 40);
      fx.fadeIn(tip.node, 0.3, 0.4);
      fx.delay(tip.node, 2.6, () => fx.popOut(tip.node, 0.3));
      if (App.platform.hasCapability('share')) {
        const sh = keyButton(layer, 'green', 'skin/f_g_share', 84, () => void App.platform.share({ title: tr('DECOR_SHARE'), query: 'from=decor' }));
        at(sh, -Screen.W / 2 + 70, -Screen.H / 2 + Screen.safeBottom + 70);
      }
      // 房间里慢慢飘几颗亮点（录屏的时候画面不死）
      const twinkle = (): void => {
        if (!layer.isValid) return;
        const rw = sp.w * this.roomK * k;
        const rh = sp.h * this.roomK * k;
        fx.sparkle(layer, (Math.random() - 0.5) * rw * 0.8, 20 + (Math.random() - 0.3) * rh * 0.6, 3, 50, COLOR.white, 26);
        fx.delay(layer, 0.6 + Math.random() * 0.6, twinkle);
      };
      fx.delay(layer, 0.5, twinkle);
    } else {
      v.getChildByName('admire')?.destroy();
      tween(room).to(0.3, { position: new Vec3(0, this.roomY, 0), scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' }).start();
    }
  }

  /** 房间的显示尺寸（截图对比用） */
  roomSize(): { w: number; h: number } {
    const t = this.room?.getComponent(UITransform);
    return { w: t?.width ?? 0, h: t?.height ?? 0 };
  }
}
