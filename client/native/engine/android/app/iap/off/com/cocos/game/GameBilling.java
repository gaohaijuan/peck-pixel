// 没有内购的版本（game.json 的 iap.enabled 为 false，app/build.gradle 的 GAME_IAP）：不依赖结算库。
// 脚本那头 hasCapability('iap') 也是 false，不会发这些事件；万一收到，按买不了回复，免得脚本干等。
package com.cocos.game;

import android.app.Activity;

import org.json.JSONArray;

final class GameBilling {
    private GameBilling() {}

    static void start(Activity act) {}

    static void prices(JSONArray ids) {
        GameBridge.send("game.iapPrices", "{\"prices\":{}}");
    }

    static void buy(String id) {
        GameBridge.send("game.buy", "{\"status\":\"error\",\"orderId\":\"\",\"message\":\"iap off\"}");
    }

    static void finish(String token, boolean consumable) {}

    static void restore() {
        GameBridge.send("game.restore", "{\"ok\":false,\"ids\":[]}");
    }
}
