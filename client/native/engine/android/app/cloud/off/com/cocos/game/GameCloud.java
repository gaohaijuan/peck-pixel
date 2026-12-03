// 没有云存档的版本（game.json 的 android.playGamesAppId 空着，app/build.gradle 的 GAME_CLOUD）：不依赖 Play 游戏 SDK。
// 脚本按 platform.json 知道这一版没有云存档，不会发请求；万一发了，按读不到 / 没写成回复。
package com.cocos.game;

import android.app.Activity;

final class GameCloud {
    private GameCloud() {}

    static void start(Activity act) {}

    static void load() {
        GameBridge.send("game.cloudLoad", "{\"ok\":false}");
    }

    static void save(String data) {
        GameBridge.send("game.cloudSave", "{\"ok\":false}");
    }
}
