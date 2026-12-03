// 商店（主页入口进来的子页面；docs/01）：金币买技能、金币买生命、看广告领金币；有内购商品在卖时加上礼包、去广告、金币包、恢复购买（docs/01 4.22）。
// 页头和别的子页面一样：返回键、标题牌，右边一条金币数（这一页花的是金币；生命数写在生命那张卡上）。
// 没有商品可卖（微信、game.json 的 iap.enabled 关着、?iap=0）：一屏放下——
//   技能卡两列排；技能是单数时（示例玩法是 3 个：撤销、提示、洗牌）生命做成同样大的卡补在最后一格，
//   「免费金币」（有广告时）在最下面占满一行；技能是双数时生命和免费金币在最下面并排两张小卡。
// 有内购：整页改成一列竖滑，从上往下：新手礼包（金卡）→ 去广告 →「金币」两列金币包 →「道具」同样的技能卡、生命、免费金币 → 恢复购买。
//   部件、颜色和上面同一套（蓝色凸块、金色凸块、主题表的按钮），只多了滚动；买完整页按新状态重排（买过的礼包、去广告卡消失）。
// 卡片同一种排法：左上名字、右上小字状态、中间图标、下面按钮。没解锁的技能换灰色锁定条和「第 N 关」。
// 金币不够：按钮照常可点，点了弹「金币不足」（spend；金币包在卖时弹窗里就地卖金币包）。
import { Color, Node, Sprite, UITransform } from 'cc';
import type { OfferDef } from '../core/config';
import { mix } from '../core/theme';
import * as Lives from '../core/meta/lives';
import * as Meta from '../core/meta/meta';
import * as Offers from '../core/meta/offers';
import * as Skills from '../core/meta/skills';
import { App } from '../services/app';
import { sfx } from '../services/audio';
import { now, today } from '../services/clock';
import * as Store from '../services/store';
import * as fx from '../ui/fx';
import { tr } from '../ui/i18n';
import { Btn, COLOR, Capsule, at, box, hex, button, fit, fitPair, fmt, fmtCoins, img, lazyImg, measure, opacity, plate, slice, text, tint } from '../ui/kit';
import { coinsFly, iapToast, prizeItems, rewardPopup, skillName, rewardGranted, spend, watchAd } from '../ui/popups';
import { Scroller } from '../ui/scroll';
import { Screen } from '../ui/screen';
import { PAGE_BOTTOM, Page, enterStagger, headBottom, pageHead, ui } from '../ui/shell';

/** 页边距、卡片间距 */
const M = 20;
const G = 16;
/** 最下面一行小卡（生命、免费金币）的高 */
const ROW_H = 168;
/** 竖滑时技能卡的高（一屏放下时按屏幕高算） */
const SCROLL_CARD_H = 360;

interface SkillCard {
  id: string;
  node: Node;
  name: ReturnType<typeof text>;
  /** 卡片里一行字能用的宽 */
  room: number;
  icon: Node;
  owned: ReturnType<typeof text>;
  buy: Btn;
  lock: Node;
}

/** 插画的视觉大小不一样（洗牌的箭头偏小），按图微调到看起来一样大 */
const ICON_K: Record<string, number> = { undo: 0.96, hint: 1, shuffle: 1.1, blow: 1.06, net: 1 };

/** 商品卡（蓝色凸块 f_block）上的次要文字（已有数量、今日次数）：白色里掺一点卡片的蓝，比标题淡一档。颜色跟主题表走 */
function soft(): Color {
  return hex(mix('#FFFFFF', App.config.theme.buttons.blue, 0.28));
}

export class ShopPage extends Page {
  private cards: SkillCard[] = [];
  /** 生命卡：没有生命系统（economy.json 的 lives.enabled）时不建 */
  private lifeBtn: Btn | null = null;
  private lifeTitle!: ReturnType<typeof text>;
  private adTitle!: ReturnType<typeof text>;
  private smallRoom = 0;
  /** 免费金币那张卡一行字能用的宽（技能是单数时它占满一行，比生命卡宽） */
  private adRoom = 0;
  private lifeCount!: ReturnType<typeof text>;
  private heart!: Node;
  /** 免费金币卡：这一版没有广告时不建 */
  private adBtn: Btn | null = null;
  private adPanel: Node | null = null;
  private adLeft!: ReturnType<typeof text>;
  /** 进场错峰弹出的卡（内购卡、生命、免费金币） */
  private rows: Node[] = [];
  private coins!: Capsule;
  /** 卡片都建在这下面：每次进来、买完东西整个重建 */
  private body!: Node;
  /** 竖滑（有内购商品时）；一屏放下时为空 */
  private scroll: Scroller | null = null;

  build(root: Node): void {
    const bgH = Math.max(Screen.H, Screen.W * 1.5);
    lazyImg(root, 'bg/home', (bgH * 1024) / 1536, bgH);
    this.body = box('body', root, Screen.W, Screen.H);
    this.coins = pageHead(root, tr('UI_TAB_SHOP'), { coins: true }) as Capsule;
  }

  /** 按现在的状态把整页重排一遍（进来、买完东西都调）：有内购商品时竖滑，否则一屏放下 */
  private fill(): void {
    const keep = this.scroll?.offsetNow ?? 0;
    this.body.destroyAllChildren();
    this.scroll = null;
    this.cards = [];
    this.rows = [];
    this.lifeBtn = null;
    this.adBtn = null;
    this.adPanel = null;
    if (Store.canBuy()) this.fillScroll(keep);
    else this.fillFixed();
    this.refresh();
  }

  /** 一屏放下：技能卡按屏幕高撑满（页边距 20，卡片间距 16） */
  private fillFixed(): void {
    // 技能加到 6 个以后第三排卡被最下面那一行压住了、撤销和提示没有名字
    const y1 = Screen.bottom + PAGE_BOTTOM;
    const { rows, bottomRow } = this.gridShape();
    // 页头下面（微信小游戏里金币条在胶囊那一行下面，再往下让出那一行）
    const top = headBottom(true) - 14;
    const room = top - y1;
    const below = bottomRow ? ROW_H + G : 0;
    const cardH = Math.min(430, (room - below - G * rows) / rows);
    const used = cardH * rows + G * (rows - 1) + below;
    // 屏幕高、放不满时整块略往下放，不贴着页头；微信小游戏里页头下面已经有一行金币条，不再往下推（间距太大）
    const y0 = Screen.cap ? top : top - Math.max(0, room - used) / 3;
    this.goods(this.body, y0, cardH);
  }

  /** 竖滑：礼包 → 去广告 → 金币包 → 道具（技能卡、生命、免费金币）→ 恢复购买 */
  private fillScroll(keep: number): void {
    const top = headBottom(true) - 8;
    const bottom = Screen.bottom + PAGE_BOTTOM;
    const sc = new Scroller(this.body, Screen.W, top - bottom);
    at(sc.node, 0, (top + bottom) / 2);
    this.scroll = sc;
    const c = sc.content;
    const W = Screen.W - M * 2;
    let y = -G;
    const put = (n: Node, h: number): void => {
      at(n, 0, y - h / 2);
      y -= h + G;
      this.rows.push(n);
    };
    const offers = Store.visible();
    const bundle = offers.find((o) => o.kind === 'bundle');
    if (bundle) put(this.bundleCard(c, bundle, W, 340), 340);
    const noAds = offers.find((o) => o.kind === 'noads');
    if (noAds) put(this.noAdsCard(c, noAds, W, 170), 170);
    const packs = offers.filter((o) => o.kind === 'coins');
    if (packs.length) {
      put(this.sectionTitle(c, tr('SHOP_COINS'), W), 50);
      const cw = (W - G) / 2;
      const ch = 262;
      for (let i = 0; i < packs.length; i += 2) {
        const row = box('row', c, W, ch);
        for (let k = 0; k < 2 && i + k < packs.length; k++) at(this.coinCard(row, packs[i + k], cw, ch, i + k), ((k === 0 ? -1 : 1) * (cw + G)) / 2, 0);
        put(row, ch);
      }
    }
    put(this.sectionTitle(c, tr('SHOP_TOOLS'), W), 50);
    y = this.goods(c, y, SCROLL_CARD_H) - G;
    // 恢复购买：有内购就放（iOS 审核必查）。按钮自己会缩字，这里不再 fit（会把 2 倍渲染的字号设回原值，实际只剩一半）
    const r = button(c, { color: 'gray', w: 400, h: 70, label: tr('SHOP_RESTORE'), fontSize: 28, onTap: () => void this.restore() });
    put(r.node, 70);
    sc.setContentHeight(-y + 10);
    sc.scrollTo(keep);
  }

  /** 技能几排、最下面一行要不要（生命、免费金币） */
  private gridShape(): { lifeInGrid: boolean; rows: number; bottomRow: boolean } {
    const eco = App.config.eco;
    const n = Skills.ids(eco).length;
    const ads = App.platform.hasCapability('ads');
    // 没有生命系统：不放生命卡，最下面一行只有「免费金币」（没有广告时这一行也不要）
    const lives = Lives.enabled(eco);
    const lifeInGrid = lives && n % 2 === 1;
    const rows = Math.ceil((n + (lifeInGrid ? 1 : 0)) / 2);
    const bottomRow = lives ? !lifeInGrid || ads : ads;
    return { lifeInGrid, rows, bottomRow };
  }

  /**
   * 技能卡两列 + 最下面一行小卡，从 y0 往下排，返回排完的下沿。
   * 技能是单数：生命做成同样大的卡补在技能卡的最后一格，最下面一行只有「免费金币」（没有广告时这一行不要）；
   * 技能是双数：最下面一行生命、免费金币并排（没有广告时生命占满一行）
   */
  private goods(parent: Node, y0: number, cardH: number): number {
    const ids = Skills.ids(App.config.eco);
    const ads = App.platform.hasCapability('ads');
    const lives = Lives.enabled(App.config.eco);
    const { lifeInGrid, rows, bottomRow } = this.gridShape();
    const cardW = (Screen.W - M * 2 - G) / 2;
    const cx = cardW / 2 + G / 2;
    const slotAt = (i: number): [number, number] => [(i % 2 === 0 ? -1 : 1) * cx, y0 - cardH / 2 - Math.floor(i / 2) * (cardH + G)];
    ids.forEach((id, i) => {
      const [x, y] = slotAt(i);
      this.cards.push(this.skillCard(parent, id, x, y, cardW, cardH));
    });
    if (lifeInGrid) {
      const [x, y] = slotAt(ids.length);
      this.rows.push(this.lifeCard(parent, x, y, cardW, cardH));
    }
    const rowY = y0 - rows * (cardH + G) - ROW_H / 2;
    if (lifeInGrid || !lives) {
      if (ads) this.rows.push(this.adRow(parent, 0, rowY, Screen.W - M * 2, ROW_H));
    } else if (ads) {
      this.rows.push(this.lifeRow(parent, -cx, rowY, cardW, ROW_H));
      this.rows.push(this.adRow(parent, cx, rowY, cardW, ROW_H));
    } else {
      this.rows.push(this.lifeRow(parent, 0, rowY, Screen.W - M * 2, ROW_H));
    }
    return bottomRow ? rowY - ROW_H / 2 : y0 - rows * (cardH + G) + G;
  }

  /** 生命做成和技能卡一样大的卡（技能是单数时补在最后一格）：名字 · 右上当前数量 · 大红心 · 金币买一条 */
  private lifeCard(root: Node, x: number, y: number, w: number, h: number): Node {
    const n = slice(root, 'kit/panel_blue', w, h, 'lives');
    at(n, x, y);
    this.lifeTitle = text(n, tr('H_LIVES_TITLE'), 38, { align: 'left' });
    at(this.lifeTitle.node, -w / 2 + 26, h / 2 - 44);
    this.lifeCount = text(n, '', 26, { color: soft(), align: 'right' });
    at(this.lifeCount.node, w / 2 - 24, h / 2 - 44);
    this.smallRoom = w - 50;
    const btnH = 92;
    const btnY = -h / 2 + 24 + btnH / 2;
    const lo = btnY + btnH / 2 + 10;
    const room = h / 2 - 76 - lo;
    const is = Math.max(100, Math.min(190, room));
    const cy = lo + room / 2;
    const glow = img(n, 'kit/fx_glow', is * 1.5, is * 1.5, 'glow');
    at(glow, 0, cy);
    opacity(glow).opacity = 110;
    this.heart = img(n, 'icon/heart', is, is, 'heart');
    at(this.heart, 0, cy);
    this.lifeBtn = button(n, {
      color: 'green',
      w: w - 44,
      h: btnH,
      icon: 'icon/coin',
      iconSize: 56,
      label: fmt(App.config.eco.lives.buyOneCoins),
      fontSize: 44,
      onTap: () => this.buyLife(),
    });
    at(this.lifeBtn.node, 0, btnY);
    return n;
  }

  /** 技能卡：名字 · 大插画 · 已有数量 · 金币价格按钮（主按钮色）；没开放的换灰色锁定条 */
  private skillCard(root: Node, id: string, x: number, y: number, w: number, h: number): SkillCard {
    const eco = App.config.eco;
    const n = slice(root, 'kit/panel_blue', w, h, `skill_${id}`);
    at(n, x, y);
    // 和下面两张小卡同一种排法：左上名字、右上小字状态（已有数量）
    const name = text(n, skillName(id), 38, { align: 'left' });
    at(name.node, -w / 2 + 26, h / 2 - 44);
    const owned = text(n, '', 26, { color: soft(), align: 'right' });
    at(owned.node, w / 2 - 24, h / 2 - 44);
    const btnH = 92;
    const btnW = w - 44;
    const btnY = -h / 2 + 24 + btnH / 2;
    // 插画占满名字和按钮之间，后面垫一团柔光把它从面板上托起来
    const lo = btnY + btnH / 2 + 10;
    const room = h / 2 - 76 - lo;
    const is = Math.max(110, Math.min(210, room)) * (ICON_K[id] ?? 1);
    const cy = lo + room / 2;
    const glow = img(n, 'kit/fx_glow', is * 1.5, is * 1.5, 'glow');
    at(glow, 0, cy);
    opacity(glow).opacity = 110;
    const icon = img(n, `icon/skill_${id}`, is, is, 'icon');
    at(icon, 0, cy);

    const buy = button(n, {
      color: 'green',
      w: btnW,
      h: btnH,
      icon: 'icon/coin',
      iconSize: 56,
      label: fmt(Skills.price(eco, id)),
      fontSize: 44,
      onTap: () => this.buySkill(id),
    });
    at(buy.node, 0, btnY);
    const lock = plate(n, 'skin/j_btn_gray', btnW, btnH, 'lock');
    at(lock, 0, btnY);
    const li = img(lock, 'kit/ic_lock', 44, 44, 'ic');
    const ll = text(lock, tr('SKILL_LOCKED', Skills.unlockLevel(eco, id)), 30);
    measure(ll);
    const lw = (ll.node.getComponent(UITransform) as UITransform).width;
    at(li, -(lw + 52) / 2 + 22, 4);
    at(ll.node, 26, 3);
    return { id, node: n, name, room: w - 50, icon, owned, buy, lock };
  }

  /** 生命：标题、心 + 当前数量、金币买一条 */
  private lifeRow(root: Node, x: number, y: number, w: number, h: number): Node {
    const n = slice(root, 'kit/panel_blue', w, h, 'lives');
    at(n, x, y);
    this.lifeTitle = text(n, tr('H_LIVES_TITLE'), 36, { align: 'left' });
    at(this.lifeTitle.node, -w / 2 + 26, h / 2 - 42);
    this.smallRoom = w - 50;
    // 和右边的小卡同一种排法：左上标题、右上小字状态、左下图标、右下按钮
    this.lifeCount = text(n, '', 26, { color: soft(), align: 'right' });
    at(this.lifeCount.node, w / 2 - 24, h / 2 - 42);
    this.heart = img(n, 'icon/heart', 88, 88, 'heart');
    at(this.heart, -w / 2 + 26 + 44, -30);
    this.lifeBtn = button(n, {
      color: 'green',
      w: 176,
      h: 78,
      icon: 'icon/coin',
      iconSize: 46,
      label: fmt(App.config.eco.lives.buyOneCoins),
      fontSize: 36,
      onTap: () => this.buyLife(),
    });
    at(this.lifeBtn.node, w / 2 - 24 - 88, -32);
    return n;
  }

  /** 免费金币：看广告（琥珀色按钮）+ 今日剩余次数 */
  private adRow(root: Node, x: number, y: number, w: number, h: number): Node {
    const eco = App.config.eco;
    const n = slice(root, 'kit/panel_blue', w, h, 'freeCoins');
    at(n, x, y);
    this.adTitle = text(n, tr('SHOP_FREE_COINS'), 36, { align: 'left' });
    this.adRoom = w - 50;
    at(this.adTitle.node, -w / 2 + 26, h / 2 - 42);
    this.adLeft = text(n, '', 26, { color: soft(), align: 'right' });
    at(this.adLeft.node, w / 2 - 24, h / 2 - 42);
    const pile = box3(n);
    at(pile, -w / 2 + 26 + 44, -28);
    pile.setScale(0.84, 0.84, 1);
    this.adBtn = button(n, {
      color: 'yellow',
      w: 192, // 日、韩文字体的数字宽一些，「+200」在 176 宽里放不下
      h: 78,
      icon: 'kit/ic_video',
      iconSize: 42,
      label: `+${eco.freeCoin.amount}`,
      fontSize: 36,
      onTap: () => void this.freeCoins(),
    });
    at(this.adBtn.node, w / 2 - 24 - 96, -32);
    this.adPanel = n;
    return n;
  }

  // ---------------------------------------------------------------- 内购卡（docs/01 4.22）

  /** 角标（最划算 / 最受欢迎）：红色小牌子斜压在卡的左上角 */
  private badge(card: Node, label: string, w: number, h: number): void {
    const tw = Math.max(120, Math.min(220, label.length * 26 + 40));
    const b = slice(card, 'kit/tag_red', tw, 44, 'badge');
    at(b, -w / 2 + tw / 2 + 6, h / 2 - 4);
    b.angle = 4;
    const t = text(b, label, 24);
    at(t.node, 0, 2);
    fit(t, tw - 20, 24, 16);
  }

  private priceBtn(parent: Node, o: OfferDef, w: number, h: number): Btn {
    return button(parent, { color: 'green', w, h, label: Store.priceOf(o), fontSize: Math.round(h * 0.44), onTap: () => void this.buy(o) });
  }

  /** 新手礼包：金色大卡，标题、内容一排（金币堆 + 道具，各带数量）、价格键 */
  private bundleCard(parent: Node, o: OfferDef, w: number, h: number): Node {
    const n = slice(parent, 'kit/cell_gold', w, h, 'bundle');
    const title = text(n, tr(o.name), 44);
    at(title.node, 0, h / 2 - 48);
    fit(title, w - 260, 44, 28);
    if (o.badge) this.badge(n, tr(o.badge === 'best' ? 'SHOP_BEST' : 'SHOP_POPULAR'), w, h);
    const items = Offers.contents(o);
    const cell = Math.min(118, (w - 60) / Math.max(1, items.length) - 12);
    const rowY = 18;
    items.forEach((p, i) => {
      const x = (i - (items.length - 1) / 2) * (cell + 18);
      const glow = img(n, 'kit/fx_glow', cell * 1.5, cell * 1.5, 'glow');
      at(glow, x, rowY + 8);
      opacity(glow).opacity = 120;
      const icon = img(n, p.kind === 'coin' ? 'icon/coin' : `icon/skill_${p.skill}`, cell * 0.86, cell * 0.86, 'icon');
      at(icon, x, rowY + 10);
      const q = text(n, p.kind === 'coin' ? fmt(p.amount ?? 0) : `×${p.amount}`, 34);
      at(q.node, x, rowY - cell * 0.5 - 6);
    });
    const b = this.priceBtn(n, o, 300, 90);
    at(b.node, 0, -h / 2 + 58);
    return n;
  }

  /** 去广告：左边红底视频图标压一道斜杠，中间名字和一句说明，右边价格键 */
  private noAdsCard(parent: Node, o: OfferDef, w: number, h: number): Node {
    const n = slice(parent, 'kit/panel_blue', w, h, 'noads');
    const ic = img(n, 'kit/round_red', 104, 104, 'ic');
    at(ic, -w / 2 + 30 + 52, 4);
    img(ic, 'kit/ic_video', 60, 60, 'video');
    const slash = tint(ic, 108, 12, COLOR.white, 'slash');
    slash.angle = -45;
    const tx = -w / 2 + 30 + 104 + 22;
    const btnW = 210;
    const room = w - (tx + w / 2) - btnW - 40;
    const title = text(n, tr(o.name), 38, { align: 'left' });
    at(title.node, tx, 24);
    fit(title, room, 38, 24);
    const desc = text(n, tr('OFFER_NO_ADS_DESC'), 24, { color: soft(), align: 'left' });
    at(desc.node, tx, -26);
    fit(desc, room, 24, 16);
    const b = this.priceBtn(n, o, btnW, 88);
    at(b.node, w / 2 - 24 - btnW / 2, 0);
    return n;
  }

  /** 金币包：角标、右上「多送几成」、金币堆（档位越高越大越多）、数量、价格键 */
  private coinCard(parent: Node, o: OfferDef, w: number, h: number, tier: number): Node {
    const n = slice(parent, 'kit/panel_blue', w, h, `coins_${o.id}`);
    if (o.badge) this.badge(n, tr(o.badge === 'best' ? 'SHOP_BEST' : 'SHOP_POPULAR'), w, h);
    const pct = Offers.bonusPct(App.config.offers, o);
    if (pct > 0) {
      // 136 宽：日文「60%おトク」、中文「多送 60%」都不缩字
      const pill = slice(n, 'kit/tag_amber', 136, 40, 'bonus');
      at(pill, w / 2 - 80, h / 2 - 32);
      const t = text(pill, tr('OFFER_BONUS', pct), 22);
      at(t.node, 0, 2);
      fit(t, 124, 22, 14);
    }
    const pile = coinPile(n, Math.min(5, 1 + tier));
    at(pile, 0, 56);
    const k = 0.8 + Math.min(tier, 5) * 0.06;
    pile.setScale(k, k, 1);
    const amt = text(n, fmt(o.coins ?? 0), 40);
    at(amt.node, 0, -18);
    const b = this.priceBtn(n, o, w - 44, 76);
    at(b.node, 0, -h / 2 + 50);
    return n;
  }

  /** 竖滑里的小标题（金币、道具），压在背景图上 */
  private sectionTitle(parent: Node, s: string, w: number): Node {
    const n = box('section', parent, w, 50);
    const t = text(n, s, 36, { align: 'left' });
    at(t.node, -w / 2 + 8, 0);
    return n;
  }

  override show(): void {
    this.fill();
    this.scroll?.scrollTo(0);
    const cards = this.cards.map((c) => c.node);
    // 竖滑时内购卡排在技能卡前面：按从上往下的顺序弹，屏幕外的不用弹
    if (this.scroll) enterStagger(this.rows.slice(0, 4).concat(cards).slice(0, 8), 0.05);
    else enterStagger(cards.concat(this.rows), 0.05);
  }

  override refresh(): void {
    const s = App.save.data;
    const eco = App.config.eco;
    const t = now();
    this.coins.set(fmtCoins(s.coins));
    for (const c of this.cards) {
      const open = Skills.isUnlocked(eco, c.id, App.unlockLevel());
      (c.icon.getComponent(Sprite) as Sprite).grayscale = !open;
      c.buy.node.active = open;
      c.lock.active = !open;
      c.owned.string = open ? tr('UI_OWNED', Skills.count(s, c.id)) : '';
      fitPair(c.name, c.owned, c.room, 38, 26);
    }
    if (this.lifeBtn) this.refreshLife(t);
    this.refreshAd();
  }

  private refreshLife(t: number): void {
    const s = App.save.data;
    const eco = App.config.eco;
    const lifeBtn = this.lifeBtn as Btn;
    Lives.refresh(s, eco, t);
    const unlimited = Lives.isUnlimited(s, t);
    const full = unlimited || Lives.count(s, eco, t) >= eco.lives.max;
    this.lifeCount.string = unlimited ? '∞' : `${Lives.count(s, eco, t)}/${eco.lives.max}`;
    fitPair(this.lifeTitle, this.lifeCount, this.smallRoom, 36, 26);
    lifeBtn.setEnabled(!full);
    if (lifeBtn.icon) lifeBtn.icon.active = !full;
    lifeBtn.setLabel(full ? tr('UI_FULL') : fmt(eco.lives.buyOneCoins));
  }

  private refreshAd(): void {
    const s = App.save.data;
    const eco = App.config.eco;
    if (!this.adBtn) return;
    const left = Meta.freeCoinLeft(s, eco, today());
    this.adLeft.string = tr('SHOP_AD_LEFT', left, eco.freeCoin.daily);
    fitPair(this.adTitle, this.adLeft, this.adRoom, 36, 26);
    this.adBtn.setEnabled(left > 0);
    // 拉不到广告时整块不出现；今天次数用完时还在，按钮变灰、写着剩 0 次
    if (this.adPanel) this.adPanel.active = App.platform.adsAvailable();
  }

  private buySkill(id: string): void {
    const s = App.save.data;
    const eco = App.config.eco;
    const price = Skills.price(eco, id);
    if (!spend(price)) return;
    if (!Skills.buy(s, eco, id)) return;
    App.save.write();
    sfx('coin');
    const c = this.cards.find((k) => k.id === id);
    if (c) {
      fx.squash(c.icon);
      const plus = text(null, '+1', 48, { color: COLOR.yellow });
      fx.floatUp(c.node, plus.node, 0, 40);
    }
    ui.refresh();
  }

  private buyLife(): void {
    const s = App.save.data;
    const eco = App.config.eco;
    if (!spend(eco.lives.buyOneCoins)) return;
    if (!Lives.buyOne(s, eco, now())) {
      ui.toast(tr('H_LIVES_FULL'));
      return;
    }
    App.save.write();
    sfx('coin');
    fx.squash(this.heart);
    ui.refresh();
  }

  private async freeCoins(): Promise<void> {
    const s = App.save.data;
    const eco = App.config.eco;
    if (Meta.freeCoinLeft(s, eco, today()) <= 0) {
      ui.toast(tr('SHOP_AD_DONE'));
      return;
    }
    if (!this.adBtn || !(await watchAd('rv_free_coin'))) return;
    if (!Meta.takeFreeCoin(s, eco, today())) return;
    App.save.write();
    rewardGranted('rv_free_coin');
    const tf = ui.fx.getComponent(UITransform) as UITransform;
    const from = tf.convertToNodeSpaceAR(this.adBtn.node.worldPosition.clone());
    const to = tf.convertToNodeSpaceAR((this.coins.icon as Node).worldPosition.clone());
    coinsFly([from.x, from.y], this.coins.label, [to.x, to.y]);
    sfx('coins');
    ui.refresh();
  }
  // ---------------------------------------------------------------- 内购

  private async buy(o: OfferDef): Promise<void> {
    ui.busy(true);
    let r: Store.BuyOutcome;
    try {
      r = await Store.buy(o, 'shop');
    } finally {
      ui.busy(false);
    }
    if (!this.node?.isValid) return;
    if (r.status !== 'ok') {
      iapToast(r.status);
      return;
    }
    sfx('coins');
    if (r.prizes.length) rewardPopup(prizeItems(r.prizes), { title: tr('IAP_THANKS') });
    else ui.toast(tr('IAP_THANKS'));
    this.fill();
    ui.refresh();
  }

  private async restore(): Promise<void> {
    ui.busy(true);
    let done: string[] | null;
    try {
      done = await Store.restore();
    } finally {
      ui.busy(false);
    }
    if (!this.node?.isValid) return;
    if (done === null) ui.toast(tr('IAP_RESTORE_FAIL'));
    else if (!done.length) ui.toast(tr('IAP_NOTHING'));
    else {
      ui.toast(tr('IAP_RESTORED', done.length));
      this.fill();
      ui.refresh();
    }
  }
}

/** 一堆金币（n 枚错开叠放，1–5；金币包卡用） */
function coinPile(parent: Node, n: number): Node {
  const root = box('pile', parent, 160, 120);
  const spots: [number, number, number][] = [
    [0, 0, 92],
    [-40, -18, 76],
    [40, -20, 76],
    [-20, 26, 70],
    [24, 30, 66],
  ];
  spots
    .slice(0, Math.max(1, Math.min(5, n)))
    .reverse()
    .forEach(([x, y, sz]) => at(img(root, 'icon/coin', sz, sz, 'coin'), x, y));
  return root;
}

/** 一小堆金币（三枚叠放） */
function box3(parent: Node): Node {
  const n = img(parent, 'icon/coin', 70, 70, 'pile');
  const a = img(n, 'icon/coin', 56, 56, 'a');
  at(a, -26, -16);
  const b = img(n, 'icon/coin', 56, 56, 'b');
  at(b, 26, -18);
  a.setSiblingIndex(0);
  b.setSiblingIndex(0);
  return n;
}
