// 内购商品的规则（纯逻辑，docs/01 内购一节）：哪些商品现在能看到、买到以后发什么、恢复购买、去广告。
// 付款本身走平台层（App.platform.purchase），这里只管「付完了发货」，同一个订单号只发一次。
import type { EconomyConfig, OfferDef, OffersConfig } from '../config';
import type { Prize, SaveData } from './save';
import * as Skills from './skills';

/** 记住最近多少个订单号（防重复发货；平台重发未确认的订单时用） */
export const ORDER_MEMORY = 50;

export function byId(cfg: OffersConfig, id: string): OfferDef | null {
  return cfg.offers.find((o) => o.id === id) ?? null;
}

export function owns(save: SaveData, id: string): boolean {
  return save.iap.owned.includes(id);
}

/** 去广告生效：不出插屏和横幅（激励广告照样能看，玩家自己点的） */
export function adsRemoved(save: SaveData): boolean {
  return save.iap.noAds;
}

/**
 * 现在能看到的商品（按表里的顺序）
 * @param all 开发版：不看 live，全部显示（看版式）
 * @param kind 只要某一种（失败弹窗只要 fail）
 */
export function visible(cfg: OffersConfig, save: SaveData, level: number, all: boolean, kind?: OfferDef['kind']): OfferDef[] {
  return cfg.offers.filter((o) => {
    if (kind && o.kind !== kind) return false;
    if (!all && !o.live) return false;
    if (level < o.from) return false;
    if (o.once && owns(save, o.id)) return false;
    if (o.noAds && save.iap.noAds) return false;
    return true;
  });
}

/** 一件商品里有什么（发货、卡片上画内容都用它） */
export function contents(o: OfferDef): Prize[] {
  const out: Prize[] = [];
  if (o.coins) out.push({ kind: 'coin', amount: o.coins });
  for (const [id, n] of Object.entries(o.skills ?? {})) if (n > 0) out.push({ kind: 'skill', skill: id, amount: n });
  return out;
}

/**
 * 发货：付款成功（或恢复购买）后调。同一个订单号发过就不再发，返回 null；商品不认识也返回 null。
 * 金币、道具直接进存档；非消耗型记进 owned；去广告立即生效。复活（失败礼包）由调用方接着做
 */
export function grant(save: SaveData, eco: EconomyConfig, o: OfferDef, orderId: string): Prize[] | null {
  const iap = save.iap;
  if (orderId && iap.orders.includes(orderId)) return null;
  if (!o.consumable && owns(save, o.id)) {
    // 非消耗型已经有了：只记订单号，不重复发金币
    if (orderId) remember(save, orderId);
    return [];
  }
  const got = contents(o);
  for (const p of got) {
    if (p.kind === 'coin') save.coins += p.amount ?? 0;
    else if (p.kind === 'skill' && p.skill && Skills.ids(eco).includes(p.skill)) Skills.add(save, p.skill, p.amount ?? 0);
  }
  if (o.noAds) iap.noAds = true;
  if (!o.consumable && !iap.owned.includes(o.id)) iap.owned.push(o.id);
  iap.count++;
  if (orderId) remember(save, orderId);
  return got;
}

function remember(save: SaveData, orderId: string): void {
  const list = save.iap.orders;
  list.push(orderId);
  if (list.length > ORDER_MEMORY) list.splice(0, list.length - ORDER_MEMORY);
}

/**
 * 恢复购买（iOS 必须有，换手机 / 重装后）：商店报回来的非消耗型商品，没有的补上（去广告补上开关；礼包按第一次买的内容再发一次，
 * 因为重装后存档也没了）。返回补上的商品 id
 */
export function restore(save: SaveData, eco: EconomyConfig, cfg: OffersConfig, ids: readonly string[]): string[] {
  const done: string[] = [];
  for (const id of ids) {
    const o = byId(cfg, id);
    if (!o || o.consumable || owns(save, id)) continue;
    grant(save, eco, o, '');
    done.push(id);
  }
  return done;
}

/** 参考价写法（商店没回本地价时）：$4.99 */
export function usdLabel(o: OfferDef): string {
  return `$${o.usd.toFixed(2)}`;
}

/** 金币包比最便宜那档多给几成（卡片角上「+40%」）：按每美元金币数比；最便宜那档或算不出返回 0 */
export function bonusPct(cfg: OffersConfig, o: OfferDef): number {
  if (o.kind !== 'coins' || !o.coins) return 0;
  const packs = cfg.offers.filter((p) => p.kind === 'coins' && p.coins && p.usd > 0);
  if (!packs.length) return 0;
  const base = packs.reduce((a, b) => (a.usd <= b.usd ? a : b));
  const rate = (p: OfferDef) => (p.coins ?? 0) / p.usd;
  const pct = Math.round((rate(o) / rate(base) - 1) * 100);
  return pct >= 5 ? Math.round(pct / 5) * 5 : 0;
}
