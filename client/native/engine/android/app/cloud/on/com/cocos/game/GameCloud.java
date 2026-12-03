// 云存档：Play 游戏服务 v2 的存档（Saved Games / Snapshots，docs/01 4.13），整份存档一个快照 save。
// game.json 的 android.playGamesAppId 配了才用这一份（app/build.gradle 的 GAME_CLOUD）；Play 管理中心里要开 Play 游戏服务和「已保存的游戏」。
//
// 登录：v2 启动时自己悄悄登录。没登上（这台手机第一次玩、没有 Play 游戏账号）时只在第一次需要云存档时调一次 signIn() 弹登录，
// 之后不再弹（记在 SharedPreferences）；没登录就当读不到云端，脚本不往上传。
// 冲突：两台设备离线各写各的，按「最后改的」自动选（RESOLUTION_POLICY_MOST_RECENTLY_MODIFIED）；万一还报冲突，用服务器那份重试几次。
package com.cocos.game;

import android.app.Activity;
import android.content.SharedPreferences;

import com.google.android.gms.games.GamesSignInClient;
import com.google.android.gms.games.PlayGames;
import com.google.android.gms.games.PlayGamesSdk;
import com.google.android.gms.games.SnapshotsClient;
import com.google.android.gms.games.snapshot.Snapshot;
import com.google.android.gms.games.snapshot.SnapshotMetadataChange;
import com.google.android.gms.tasks.Task;

import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;

final class GameCloud {
    private static final String NAME = "save";
    private static final String PREFS = "game_cloud";
    private static final String ASKED = "sign_in_asked";
    /** 报冲突时最多重试几次 */
    private static final int MAX_CONFLICT_RETRIES = 3;
    /** 快照内容最多 3 MB（存档实际几十 KB），留点余量 */
    private static final int MAX_BYTES = 2 * 1024 * 1024;

    private static Activity activity;

    private GameCloud() {}

    interface Opened {
        void run(Snapshot snapshot);
    }

    static void start(Activity act) {
        activity = act;
        PlayGamesSdk.initialize(act.getApplicationContext());
    }

    static void load() {
        signedIn(ok -> {
            if (!ok) {
                reply("game.cloudLoad", false, null);
                return;
            }
            open(0, snapshot -> {
                if (snapshot == null) {
                    reply("game.cloudLoad", false, null);
                    return;
                }
                String data;
                try {
                    byte[] bytes = snapshot.getSnapshotContents().readFully();
                    data = bytes == null ? "" : new String(bytes, StandardCharsets.UTF_8);
                } catch (Exception e) {
                    data = null;
                }
                client().discardAndClose(snapshot);
                reply("game.cloudLoad", data != null, data);
            });
        });
    }

    static void save(String data) {
        byte[] bytes = data == null ? new byte[0] : data.getBytes(StandardCharsets.UTF_8);
        if (bytes.length == 0 || bytes.length > MAX_BYTES) {
            reply("game.cloudSave", false, null);
            return;
        }
        signedIn(ok -> {
            if (!ok) {
                reply("game.cloudSave", false, null);
                return;
            }
            open(0, snapshot -> {
                if (snapshot == null) {
                    reply("game.cloudSave", false, null);
                    return;
                }
                if (!snapshot.getSnapshotContents().writeBytes(bytes)) {
                    client().discardAndClose(snapshot);
                    reply("game.cloudSave", false, null);
                    return;
                }
                client().commitAndClose(snapshot, SnapshotMetadataChange.EMPTY_CHANGE)
                        .addOnCompleteListener(t -> reply("game.cloudSave", t.isSuccessful(), null));
            });
        });
    }

    interface SignedIn {
        void run(boolean ok);
    }

    /** 登上了没有；没登上而且从来没弹过登录，弹一次 */
    private static void signedIn(SignedIn done) {
        GamesSignInClient signIn = PlayGames.getGamesSignInClient(activity);
        signIn.isAuthenticated().addOnCompleteListener(t -> {
            if (t.isSuccessful() && t.getResult().isAuthenticated()) {
                done.run(true);
                return;
            }
            SharedPreferences prefs = activity.getSharedPreferences(PREFS, Activity.MODE_PRIVATE);
            if (prefs.getBoolean(ASKED, false)) {
                done.run(false);
                return;
            }
            prefs.edit().putBoolean(ASKED, true).apply();
            signIn.signIn().addOnCompleteListener(s -> done.run(s.isSuccessful() && s.getResult().isAuthenticated()));
        });
    }

    /** 打开快照（没有就建一个空的）；打不开回 null */
    private static void open(int retry, Opened done) {
        client().open(NAME, true, SnapshotsClient.RESOLUTION_POLICY_MOST_RECENTLY_MODIFIED).addOnCompleteListener(t -> {
            if (!t.isSuccessful()) {
                done.run(null);
                return;
            }
            SnapshotsClient.DataOrConflict<Snapshot> r = t.getResult();
            if (!r.isConflict()) {
                done.run(r.getData());
                return;
            }
            if (retry >= MAX_CONFLICT_RETRIES) {
                done.run(null);
                return;
            }
            SnapshotsClient.SnapshotConflict c = r.getConflict();
            Task<SnapshotsClient.DataOrConflict<Snapshot>> resolved = client().resolveConflict(c.getConflictId(), c.getSnapshot());
            resolved.addOnCompleteListener(x -> open(retry + 1, done));
        });
    }

    private static SnapshotsClient client() {
        return PlayGames.getSnapshotsClient(activity);
    }

    private static void reply(String event, boolean ok, String data) {
        JSONObject o = new JSONObject();
        try {
            o.put("ok", ok);
            if (data != null) o.put("data", data);
        } catch (JSONException ignored) {
            // put 只在键是 null 时抛
        }
        GameBridge.send(event, o.toString());
    }
}
