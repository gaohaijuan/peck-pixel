// 内购的流程（docs/01 内购一节）：问平台要价格 → 付款 → 发货（core/meta/offers）→ 存档 → 告诉商店发完了 → 统计。
// 界面只调这里，不直接碰 App.platform.purchase（发货和确认的顺序不能错：先存档再确认，断电也不丢货）。
import type { OfferDef } from '../core/config';
import * as Offers from '../core/meta/offers';
import type { Prize } from '../core/meta/save';
import { App } from './app';

export type BuyOutcome = { status: 'ok'; prizes: Prize[] } | { status: 'cancel' | 'pending' | 'error' | 'busy' };

/** 商店回的本地价格（id → 写法）；启动后拉一次 */
const prices: Record<string, string> = {};
let buying = false;

/** 这一版能不能买东西 */
export function canBuy(): boolean {
  return App.platform.hasCapability('iap') && App.config.offers.offers.length > 0;
}

/** 开发版不看 live（全部显示看版式），正式包只卖 live 的 */
export function showAll(): boolean {
  return App.platform.isDevBuild();
}

/** 现在能看到的商品 */
export function visible(kind?: OfferDef['kind'], level = App.save.data.level): OfferDef[] {
  if (!canBuy()) return [];
  return Offers.visible(App.config.offers, App.save.data, level, showAll(), kind);
}

/** 卡片上的价格：商店给的本地价，没有就用参考价 */
export function priceOf(o: OfferDef): string {
  return prices[o.id] ?? Offers.usdLabel(o);
}

/** 启动后调一次：拉本地价格、接上晚到的订单 */
export async function init(): Promise<void> {
  const p = App.platform;
  p.onPurchaseLate = (id, orderId) => {
    const o = Offers.byId(App.config.offers, id);
    if (!o) return;
    const got = Offers.grant(App.save.data, App.config.eco, o, orderId);
    App.save.write();
    p.finishPurchase(orderId, o.consumable);
    if (got) p.track('iap_purchase', { product_id: id, late: '1' });
  };
  if (!canBuy()) return;
  try {
    Object.assign(prices, await p.storePrices(App.config.offers.offers.map((o) => o.id)));
  } catch (e) {
    console.warn('拉商品价格失败', e);
  }
}

/** 买一件：成功时已经发货、存档；复活这类就地效果由调用方接着做 */
export async function buy(o: OfferDef, where: string): Promise<BuyOutcome> {
  if (buying) return { status: 'busy' };
  buying = true;
  const p = App.platform;
  p.track('iap_click', { product_id: o.id, where });
  try {
    const r = await p.purchase(o.id, o.consumable);
    if (r.status !== 'ok') {
      p.track('iap_fail', { product_id: o.id, where, reason: r.status });
      return { status: r.status };
    }
    const got = Offers.grant(App.save.data, App.config.eco, o, r.orderId);
    App.save.write();
    p.finishPurchase(r.orderId, o.consumable);
    p.track('iap_purchase', { product_id: o.id, where, usd: o.usd });
    return { status: 'ok', prizes: got ?? [] };
  } catch (e) {
    console.warn('购买出错', e);
    return { status: 'error' };
  } finally {
    buying = false;
  }
}

/** 恢复购买：返回补上的商品 id；查不到返回 null */
export async function restore(): Promise<string[] | null> {
  const ids = await App.platform.restorePurchases();
  if (ids === null) return null;
  const done = Offers.restore(App.save.data, App.config.eco, App.config.offers, ids);
  if (done.length) App.save.write();
  App.platform.track('iap_restore', { count: done.length });
  return done;
}

/** 去广告生效没有 */
export function adsRemoved(): boolean {
  return Offers.adsRemoved(App.save.data);
}
