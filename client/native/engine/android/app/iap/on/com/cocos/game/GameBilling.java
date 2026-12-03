// 内购：Google Play 结算库 8（docs/01 4.22、docs/06 内购一节）。事件表见 assets/scripts/platform/platformNative.ts 的文件头。
// 只做一次性商品（消耗型金币包、非消耗型去广告 / 礼包），没有订阅；没有自建服务器，发货在脚本里（先存档、再 finish 确认）。
// 订单号 = purchaseToken（确认、消耗都要它，一笔一个，不会重复）。
// 没确认的购买 3 天后 Google 自动退款：启动连上后查一遍，把付了钱还没确认的报给脚本补发（game.iapLate），脚本发完货再 finish。
package com.cocos.game;

import android.app.Activity;
import android.util.Log;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.ConsumeParams;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class GameBilling {
    private GameBilling() {}

    private static final String TAG = "GameBilling";
    private static Activity activity;
    private static BillingClient client;
    /** 查过的商品（下单要用 ProductDetails） */
    private static final Map<String, ProductDetails> details = new HashMap<>();
    /** 最近见过的购买（finish 时看是否已确认）：purchaseToken → Purchase */
    private static final Map<String, Purchase> seen = new HashMap<>();
    /** 已经报给脚本、等 finish 的订单（同一笔不重复报 iapLate） */
    private static final Set<String> reported = new HashSet<>();
    /** 正在买的商品 id（一次只买一件；结果回 game.buy，别的到账走 game.iapLate） */
    private static String buying = null;

    static void start(Activity act) {
        activity = act;
        client = BillingClient.newBuilder(act)
                .setListener(GameBilling::onPurchases)
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .enableAutoServiceReconnection()
                .build();
        // 没确认的购买不在这里查：脚本还没起来，报了也收不到。脚本接好 game.iapLate 后第一次问价格（game.iapPrices）时查
    }

    /** 第一次问价格时查一遍没确认的购买 */
    private static boolean unfinishedChecked = false;

    private static void connect(Runnable ok, Runnable fail) {
        if (client == null) { fail.run(); return; }
        if (client.isReady()) { ok.run(); return; }
        client.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult r) {
                if (r.getResponseCode() == BillingClient.BillingResponseCode.OK) ok.run();
                else {
                    Log.w(TAG, "setup failed " + r.getResponseCode() + " " + r.getDebugMessage());
                    fail.run();
                }
            }

            @Override
            public void onBillingServiceDisconnected() {
                // enableAutoServiceReconnection：下一次调用前结算库自己重连
            }
        });
    }

    // ---------------------------------------------------------------- 价格

    /** game.iapPrices {ids} → game.iapPrices {prices: {id: 本地价格文字}}（查不到的不给，脚本用参考价） */
    static void prices(JSONArray ids) {
        List<String> list = new ArrayList<>();
        for (int i = 0; i < ids.length(); i++) {
            String id = ids.optString(i, "");
            if (!id.isEmpty()) list.add(id);
        }
        connect(() -> {
            if (!unfinishedChecked) {
                unfinishedChecked = true;
                queryUnfinished();
            }
            pricesNow(list);
        }, () -> GameBridge.send("game.iapPrices", "{\"prices\":{}}"));
    }

    private static void pricesNow(List<String> list) {
        query(list, () -> {
            JSONObject out = new JSONObject();
            for (String id : list) {
                ProductDetails d = details.get(id);
                ProductDetails.OneTimePurchaseOfferDetails offer = d == null ? null : d.getOneTimePurchaseOfferDetails();
                if (offer != null) put(out, id, offer.getFormattedPrice());
            }
            JSONObject reply = new JSONObject();
            put(reply, "prices", out);
            GameBridge.send("game.iapPrices", reply.toString());
        });
    }

    private static void query(List<String> ids, Runnable done) {
        if (ids.isEmpty()) { done.run(); return; }
        List<QueryProductDetailsParams.Product> products = new ArrayList<>();
        for (String id : ids) {
            products.add(QueryProductDetailsParams.Product.newBuilder().setProductId(id).setProductType(BillingClient.ProductType.INAPP).build());
        }
        client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(products).build(), (r, result) -> {
            if (r.getResponseCode() == BillingClient.BillingResponseCode.OK && result != null) {
                for (ProductDetails d : result.getProductDetailsList()) details.put(d.getProductId(), d);
            } else {
                Log.w(TAG, "product query failed " + r.getResponseCode() + " " + r.getDebugMessage());
            }
            activity.runOnUiThread(done);
        });
    }

    // ---------------------------------------------------------------- 购买

    /** game.buy {id} → game.buy {status: ok | cancel | pending | error, orderId, message} */
    static void buy(String id) {
        if (buying != null) { reply("error", "", "busy"); return; }
        buying = id;
        connect(() -> {
            ProductDetails d = details.get(id);
            if (d != null) launch(d);
            else query(java.util.Collections.singletonList(id), () -> {
                ProductDetails q = details.get(id);
                if (q != null) launch(q);
                else finishBuy("error", "", "product not found");
            });
        }, () -> finishBuy("error", "", "billing unavailable"));
    }

    private static void launch(ProductDetails d) {
        List<BillingFlowParams.ProductDetailsParams> items = new ArrayList<>();
        items.add(BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(d).build());
        BillingResult r = client.launchBillingFlow(activity, BillingFlowParams.newBuilder().setProductDetailsParamsList(items).build());
        int code = r.getResponseCode();
        if (code == BillingClient.BillingResponseCode.OK) return; // 结果走 onPurchases
        if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
            // 已经买过（非消耗型），或者上次付了钱还没消耗（消耗型，发货前退出了）：找到那笔，按成功回给脚本，脚本发货（重复的不发）后 finish
            owned(d.getProductId());
            return;
        }
        if (code == BillingClient.BillingResponseCode.USER_CANCELED) finishBuy("cancel", "", "");
        else finishBuy("error", "", code + " " + r.getDebugMessage());
    }

    private static void owned(String id) {
        client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(), (r, list) -> {
            String token = "";
            if (r.getResponseCode() == BillingClient.BillingResponseCode.OK && list != null) {
                for (Purchase p : list) {
                    if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED && p.getProducts().contains(id)) {
                        seen.put(p.getPurchaseToken(), p);
                        token = p.getPurchaseToken();
                    }
                }
            }
            String t = token;
            activity.runOnUiThread(() -> {
                if (!t.isEmpty()) {
                    reported.add(t);
                    finishBuy("ok", t, "");
                } else finishBuy("error", "", "owned but not found");
            });
        });
    }

    private static void onPurchases(BillingResult r, List<Purchase> list) {
        int code = r.getResponseCode();
        activity.runOnUiThread(() -> {
            if (code == BillingClient.BillingResponseCode.USER_CANCELED) { finishBuy("cancel", "", ""); return; }
            if (code != BillingClient.BillingResponseCode.OK || list == null) {
                finishBuy("error", "", code + " " + r.getDebugMessage());
                return;
            }
            for (Purchase p : list) handle(p);
        });
    }

    /** 一笔购买：正在买的那件回 game.buy；别的（等待中后来到账的）报 game.iapLate */
    private static void handle(Purchase p) {
        String id = p.getProducts().isEmpty() ? "" : p.getProducts().get(0);
        String token = p.getPurchaseToken();
        seen.put(token, p);
        boolean current = buying != null && buying.equals(id);
        if (p.getPurchaseState() == Purchase.PurchaseState.PENDING) {
            // 等家长批准 / 慢速付款：到账后再走这里（PURCHASED），或者下次启动时 queryUnfinished 补
            if (current) finishBuy("pending", "", "");
            return;
        }
        if (p.getPurchaseState() != Purchase.PurchaseState.PURCHASED) return;
        if (reported.contains(token)) return;
        reported.add(token);
        if (current) finishBuy("ok", token, "");
        else late(id, token);
    }

    private static void finishBuy(String status, String orderId, String message) {
        // 失败原因进 logcat（Play 只弹「无法购买」，不写错误码）
        if ("error".equals(status)) Log.w(TAG, "purchase failed " + buying + ": " + message);
        buying = null;
        reply(status, orderId, message);
    }

    private static void reply(String status, String orderId, String message) {
        JSONObject o = new JSONObject();
        put(o, "status", status);
        put(o, "orderId", orderId);
        put(o, "message", message);
        GameBridge.send("game.buy", o.toString());
    }

    private static void late(String id, String token) {
        JSONObject o = new JSONObject();
        put(o, "id", id);
        put(o, "orderId", token);
        GameBridge.send("game.iapLate", o.toString());
    }

    // ---------------------------------------------------------------- 确认、恢复

    /** game.finish {orderId, consumable}：脚本发完货（已存档）后调。消耗型消耗掉（能再买），非消耗型确认 */
    static void finish(String token, boolean consumable) {
        if (token.isEmpty()) return;
        connect(() -> {
            if (consumable) {
                client.consumeAsync(ConsumeParams.newBuilder().setPurchaseToken(token).build(), (r, t) -> {
                    if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) Log.w(TAG, "consume failed " + r.getResponseCode());
                });
                return;
            }
            Purchase p = seen.get(token);
            if (p != null && p.isAcknowledged()) return;
            client.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(token).build(), r -> {
                if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) Log.w(TAG, "acknowledge failed " + r.getResponseCode());
            });
        }, () -> Log.w(TAG, "finish skipped: billing unavailable"));
    }

    /** game.restore {} → game.restore {ok, ids}：这个 Google 帐号名下还有效的一次性商品（非消耗型；没消耗的消耗型也会在里面，脚本忽略） */
    static void restore() {
        connect(() -> client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(), (r, list) -> {
            JSONObject o = new JSONObject();
            boolean ok = r.getResponseCode() == BillingClient.BillingResponseCode.OK && list != null;
            JSONArray ids = new JSONArray();
            if (ok) {
                for (Purchase p : list) {
                    if (p.getPurchaseState() != Purchase.PurchaseState.PURCHASED) continue;
                    seen.put(p.getPurchaseToken(), p);
                    for (String id : p.getProducts()) ids.put(id);
                }
            }
            put(o, "ok", ok);
            put(o, "ids", ids);
            GameBridge.send("game.restore", o.toString());
        }), () -> GameBridge.send("game.restore", "{\"ok\":false,\"ids\":[]}"));
    }

    /** 启动连上后：付了钱还没确认的（上次发货前退出、等待中的到账了）报给脚本补发 */
    private static void queryUnfinished() {
        client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(), (r, list) -> {
            if (r.getResponseCode() != BillingClient.BillingResponseCode.OK || list == null) return;
            activity.runOnUiThread(() -> {
                for (Purchase p : list) {
                    if (p.getPurchaseState() != Purchase.PurchaseState.PURCHASED || p.isAcknowledged()) continue;
                    seen.put(p.getPurchaseToken(), p);
                    if (reported.add(p.getPurchaseToken()) && !p.getProducts().isEmpty()) late(p.getProducts().get(0), p.getPurchaseToken());
                }
            });
        });
    }

    private static void put(JSONObject o, String k, Object v) {
        try {
            o.put(k, v);
        } catch (org.json.JSONException ignored) {
            // 键是固定的字符串，不会失败
        }
    }
}
