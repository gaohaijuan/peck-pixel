// 广告：Google Mobile Ads（AdMob）+ 用户同意（UMP，欧洲等地要先问）。game.json 的 ads.enabled 为 true 时编进包
// （app/build.gradle 的 GAME_ADS；关掉时用 ads/off 里的空实现，也不依赖广告 SDK）。由 GameBridge 转调，事件表见 platformNative.ts。
// 启动顺序（docs/06 第 4 节，公司规矩）：App 启动时不跑广告 SDK（清单去掉了 MobileAdsInitProvider）→ 玩家答了年龄题 →
// GameBridge.audience 按年龄分成 adult / child / off（工作室规则 2026-11-29：不分地区）→ off（没答）什么都不做 →
// adult：问同意（UMP，欧洲经济区 / 英国 / 瑞士弹表）→ 同意了、GDPR 地区还要 TCF 第 1 项用途同意 → 分级上限 T；
// child（未满 18 岁）：UMP 请求标 TFUA（低于同意年龄，不弹表）→ 儿童待遇 + 内容分级 G，没有第 1 项同意也照常请求（有限广告）；
// 两条路都是 设请求配置并读回核对 → MobileAds.initialize → 拉广告。只有激励视频（果园集市不出插屏、横幅）。
package com.cocos.game;

import android.app.Activity;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.preference.PreferenceManager;
import android.util.Log;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;

import androidx.annotation.NonNull;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.AgeRestrictedTreatment;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.RequestConfiguration;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.ump.ConsentDebugSettings;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

import org.json.JSONObject;

final class GameAds {
    private static Activity activity;
    private static String rewardedUnit = "";
    private static String interstitialUnit = "";
    private static String bannerUnit = "";
    private static RewardedAd rewarded;
    private static InterstitialAd interstitial;
    private static AdView banner;
    private static boolean earned;
    /** 加载失败后隔多久再试（秒）：15 秒起逐次加倍，最长 5 分钟；加载成功就重置。
     * 上架前和刚上架时填充很低、断网时也会失败，不重试的话这一局入口一直是灰的 */
    private static final int RETRY_FIRST = 15;
    private static final int RETRY_MAX = 300;
    private static int rewardedRetry = RETRY_FIRST;
    private static int interstitialRetry = RETRY_FIRST;
    private static int consentRetry = RETRY_FIRST;
    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final String TAG = "GameAds";
    /** 年龄题答案（没答是空串）和由它定的路线：adult / child / off（GameBridge.audience） */
    private static String age = "";
    private static String mode = "off";
    /** 只看年龄题（和地区）定的路线，不管有没有配广告位：统计跟它走（updateAnalytics） */
    private static String route = "off";
    /** 上次给 GameBridge 的统计资格（null = 还没给过），没变就不重复设 */
    private static String analytics;
    private static boolean sdkStarted;

    private GameAds() {}

    private static void send(String event, String json) {
        GameBridge.send(event, json);
    }

    /** game.init：记下广告位和年龄题答案（没答就什么都不做，等 game.age） */
    static void start(Activity act, JSONObject ads, String ageBand) {
        activity = act;
        if (ads != null) {
            rewardedUnit = ads.optString("rewarded", "");
            interstitialUnit = ads.optString("interstitial", "");
            bannerUnit = ads.optString("banner", "");
        }
        setAge(ageBand);
    }

    /** game.age（刚答完，或设置里改了）：重新分路线。路线变了先丢掉已经拉到的广告 */
    static void setAge(String ageBand) {
        age = ageBand == null ? "" : ageBand;
        if (activity == null || age.isEmpty()) return;
        route = GameBridge.audience(age);
        String next = route;
        updateAnalytics();
        // 没配激励视频广告位就当这一版没有广告：不问同意，看广告的入口隐藏
        if (rewardedUnit.isEmpty()) next = "off";
        boolean changed = !next.equals(mode);
        mode = next;
        Log.i(TAG, "AGE eligibility mode=" + mode);
        if (changed) dropAds();
        if ("off".equals(mode)) send("game.ads", "{\"ready\":false,\"off\":true}");
        // 广告关着但年龄够统计（没配广告位的版本）也要问 UMP：GDPR 地区统计要看同意结果
        askConsentThenStart();
    }

    /**
     * 统计资格（用户层技能 game-studio-pipeline 08 第 2 节，2026-11-29 定；docs/05 第 7 节）：年龄路线不是 off、问过 UMP（同意状态不是「未知」）。
     * GDPR 地区（欧洲经济区 / 英国 / 瑞士）不另弹窗：同意模式由 UMP 写给 Firebase，GameBridge 只按年龄和设置开关收；
     * 拒绝了 TCF 第 1 项（在设备上存取信息）时 analytics_storage 也拒绝。答年龄、问完同意、改隐私选项、回到前台都重判
     */
    private static void updateAnalytics() {
        boolean eligible = false;
        boolean gdpr = false;
        boolean storageOk = true;
        if (activity != null && "adult".equals(route)) {
            ConsentInformation info = UserMessagingPlatform.getConsentInformation(activity);
            if (info.getConsentStatus() != ConsentInformation.ConsentStatus.UNKNOWN) {
                eligible = true;
                SharedPreferences prefs = PreferenceManager.getDefaultSharedPreferences(activity);
                gdpr = prefs.getInt("IABTCF_gdprApplies", 0) == 1;
                String purposes = prefs.getString("IABTCF_PurposeConsents", "");
                storageOk = !gdpr || (purposes != null && purposes.startsWith("1"));
            }
        }
        String key = eligible + "/" + gdpr + "/" + storageOk + "/" + route;
        if (key.equals(analytics)) return;
        analytics = key;
        GameBridge.setAnalytics(eligible, gdpr, storageOk);
    }

    /** 玩家在设置里重新打开统计（GDPR 地区）：再问一次 UMP 的同意状态，让它把玩家原来的选择重新写给 Firebase（不会重复弹表，除非 UMP 认为需要） */
    static void refreshConsent() {
        if (activity == null || "off".equals(route)) return;
        analytics = null;
        askConsentThenStart();
    }

    /** 回到前台：地区可能变了（换卡、漫游），按原来的年龄题答案再判一次；路线没变什么都不做 */
    static void recheck() {
        if (activity == null || age.isEmpty()) return;
        String next = rewardedUnit.isEmpty() ? "off" : GameBridge.audience(age);
        if (!next.equals(mode) || !GameBridge.audience(age).equals(route)) setAge(age);
        else updateAnalytics();
    }

    /** 失去资格或换路线：已经拉到的广告不能再用，横幅收掉 */
    private static void dropAds() {
        rewarded = null;
        interstitial = null;
        if (banner != null) {
            banner.setVisibility(View.GONE);
            banner.destroy();
            banner = null;
        }
    }

    /** 能请求广告吗：有路线、UMP 说能请求；GDPR 地区还要 TCF 第 1 项用途（在设备上存取信息）同意 */
    private static boolean allowed() {
        if ("off".equals(mode) || activity == null) return false;
        // 未满 18 岁：儿童待遇 + G，不看同意结果照常请求（没有同意时 Google 只出有限广告）
        if ("child".equals(mode)) return true;
        if (!UserMessagingPlatform.getConsentInformation(activity).canRequestAds()) return false;
        SharedPreferences prefs = PreferenceManager.getDefaultSharedPreferences(activity);
        int gdpr = prefs.getInt("IABTCF_gdprApplies", 0);
        if (gdpr != 1) return true;
        String purposes = prefs.getString("IABTCF_PurposeConsents", "");
        return purposes != null && purposes.startsWith("1");
    }

    /** 按路线设请求配置，再读回核对：child（未满 18 岁）儿童待遇 + 分级 G，adult 不设待遇、分级上限 T。对不上返回 false（不初始化、不拉广告） */
    private static boolean configure() {
        boolean child = "child".equals(mode);
        String rating = child ? RequestConfiguration.MAX_AD_CONTENT_RATING_G : RequestConfiguration.MAX_AD_CONTENT_RATING_T;
        AgeRestrictedTreatment treatment = child ? AgeRestrictedTreatment.CHILD : AgeRestrictedTreatment.UNSPECIFIED;
        try {
            MobileAds.setRequestConfiguration(MobileAds.getRequestConfiguration().toBuilder()
                .setMaxAdContentRating(rating)
                .setAgeRestrictedTreatment(treatment)
                .build());
        } catch (RuntimeException e) {
            Log.w(TAG, "ADS config_set failed");
            return false;
        }
        return readback();
    }

    /** 读回 SDK 实际拿着的请求配置，和路线要求的一致才算数（每次拉广告前都查） */
    private static boolean readback() {
        boolean child = "child".equals(mode);
        RequestConfiguration now = MobileAds.getRequestConfiguration();
        String want = child ? RequestConfiguration.MAX_AD_CONTENT_RATING_G : RequestConfiguration.MAX_AD_CONTENT_RATING_T;
        AgeRestrictedTreatment got = now.getAgeRestrictedTreatment();
        boolean ok = want.equals(now.getMaxAdContentRating())
            && (child ? got == AgeRestrictedTreatment.CHILD : (got == null || got == AgeRestrictedTreatment.UNSPECIFIED));
        if (!ok) Log.w(TAG, "ADS readback mismatch mode=" + mode);
        return ok;
    }

    /** 拉广告前的总检查：有资格、同意、请求配置读回对得上 */
    private static boolean canLoad() {
        return sdkStarted && allowed() && readback();
    }

    static void openPrivacyOptions() {
        // 改完同意重新判断：原来不同意、现在同意了就初始化并拉广告。表单打不开（没网、这个地区不需要）回给脚本提示
        UserMessagingPlatform.showPrivacyOptionsForm(activity, error -> {
            send("game.privacy", error == null ? "{\"ok\":true}" : "{\"ok\":false}");
            ConsentInformation info = UserMessagingPlatform.getConsentInformation(activity);
            sendConsent(info);
            updateAnalytics();
            startSdk(info);
        });
    }

    /** game.consent：这个用户要不要「隐私选项」入口（UMP 说需要才给，欧洲等地） */
    private static void sendConsent(ConsentInformation info) {
        boolean required = info.getPrivacyOptionsRequirementStatus() == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
        send("game.consent", required ? "{\"privacy\":true}" : "{\"privacy\":false}");
    }

    /** 只有 QA 包（包名以 .qa 结尾）：应用外部目录里放了 ump_eea.txt 就把 UMP 调试地区设成欧洲经济区，
     * 用来在国内的模拟器 / 真机上测欧洲的同意、不同意、撤回（基准 07 第 6b 节）。文件每行一个测试设备哈希 ID
     * （logcat 里 UMP 首次请求会打印；模拟器不用填）。放法：adb push ump_eea.txt /sdcard/Android/data/<包名>/files/，
     * 清数据会连这个文件一起删，所以先清数据、再 push、再启动。正式包包名没有 .qa，这里永远返回 null。 */
    private static ConsentDebugSettings qaDebugGeography() {
        try {
            if (!activity.getPackageName().endsWith(".qa")) return null;
            java.io.File f = new java.io.File(activity.getExternalFilesDir(null), "ump_eea.txt");
            if (!f.exists()) return null;
            ConsentDebugSettings.Builder b = new ConsentDebugSettings.Builder(activity)
                .setDebugGeography(ConsentDebugSettings.DebugGeography.DEBUG_GEOGRAPHY_EEA);
            byte[] buf = new byte[(int) Math.min(f.length(), 4096)];
            try (java.io.FileInputStream in = new java.io.FileInputStream(f)) { int n = in.read(buf); if (n < 0) n = 0; buf = java.util.Arrays.copyOf(buf, n); }
            for (String line : new String(buf, "UTF-8").split("\\s+")) {
                if (!line.isEmpty()) b.addTestDeviceHashedId(line.trim());
            }
            Log.i(TAG, "UMP debug geography EEA (qa)");
            return b.build();
        } catch (Exception e) {
            Log.w(TAG, "UMP debug geography skipped: " + e);
            return null;
        }
    }

    private static void askConsentThenStart() {
        if ("off".equals(route)) return;
        ConsentInformation info = UserMessagingPlatform.getConsentInformation(activity);
        // 未满 18 岁标 TFUA（低于同意年龄）：UMP 不弹同意表
        ConsentRequestParameters.Builder pb = new ConsentRequestParameters.Builder().setTagForUnderAgeOfConsent("child".equals(route));
        ConsentDebugSettings dbg = qaDebugGeography();
        if (dbg != null) pb.setConsentDebugSettings(dbg);
        ConsentRequestParameters params = pb.build();
        info.requestConsentInfoUpdate(activity, params,
            () -> UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity, formError -> {
                consentRetry = RETRY_FIRST;
                if (formError != null) reportFail("consent_form", formError.getErrorCode(), formError.getMessage());
                sendConsent(info);
                updateAnalytics();
                startSdk(info);
            }),
            requestError -> {
                reportFail("consent", requestError.getErrorCode(), requestError.getMessage());
                sendConsent(info);
                updateAnalytics();
                startSdk(info);
                // 问同意本身失败了（第一次打开时连不上 Google 等）：同意状态停在「未知」、请求不了广告。
                // 不再问的话这一局广告入口一直是灰的，要杀掉重开；隔一会儿再问，间隔和拉广告失败的重试一样
                if (!info.canRequestAds() && !"off".equals(route)) {
                    int wait = consentRetry;
                    consentRetry = Math.min(RETRY_MAX, consentRetry * 2);
                    main.postDelayed(GameAds::askConsentThenStart, wait * 1000L);
                }
            });
    }

    private static void startSdk(ConsentInformation info) {
        if ("off".equals(mode)) return;
        if (!allowed()) {
            // 用户没同意：这次请求不了广告，入口变灰；设置里的「隐私选项」还能改。
            // consent:false 让脚本那头插屏、横幅也停，之前发出的加载请求晚到的 ready 也不算（fishsort #215）
            send("game.ads", "{\"ready\":false,\"consent\":false}");
            return;
        }
        // 请求配置一定在 initialize 之前设好、读回核对；对不上不启动
        if (!configure()) {
            send("game.ads", "{\"ready\":false,\"consent\":false}");
            return;
        }
        if (sdkStarted) {
            // 已经起来了（改了年龄、在隐私选项里重新同意）：直接按新路线拉
            send("game.ads", "{\"ready\":false,\"started\":true}");
            loadRewarded();
            loadInterstitial();
            return;
        }
        MobileAds.initialize(activity, status -> {
            sdkStarted = true;
            Log.i(TAG, "ADS sdk_ready mode=" + mode);
            // SDK 起来了：插屏、横幅从这时起就能请求，不用等激励视频加载好（激励一直拉不到时插屏、横幅原来也被挡着）
            send("game.ads", "{\"ready\":false,\"started\":true}");
            loadRewarded();
            loadInterstitial();
        });
    }

    /** 拉广告失败：告诉脚本是哪种广告、错误码，脚本记一条埋点（ad_load_fail），查「为什么没有广告」用 */
    private static void reportFail(String format, LoadAdError error) {
        reportFail(format, error.getCode(), error.getMessage());
    }

    /** format 还有 consent（问同意失败）、consent_form（同意弹窗出错） */
    private static void reportFail(String format, int code, String message) {
        String msg = JSONObject.quote(message == null ? "" : message);
        send("game.adfail", "{\"format\":\"" + format + "\",\"code\":" + code + ",\"msg\":" + msg + "}");
    }

    private static boolean rewardedLoading;
    private static boolean interstitialLoading;

    private static void loadRewarded() {
        // 已经有一条或正在加载就不重复请求（点了入口、到点重试可能同时触发）
        if (rewardedUnit.isEmpty() || rewarded != null || rewardedLoading) return;
        // 同意被收回、失去资格后，排队的重试不再发请求（fishsort #215）
        if (!canLoad()) return;
        rewardedLoading = true;
        RewardedAd.load(activity, rewardedUnit, new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
            @Override
            public void onAdLoaded(@NonNull RewardedAd ad) {
                rewardedLoading = false;
                rewarded = ad;
                rewardedRetry = RETRY_FIRST;
                rewarded.setFullScreenContentCallback(new FullScreenContentCallback() {
                    @Override
                    public void onAdDismissedFullScreenContent() {
                        send("game.rewarded", earned ? "{\"result\":\"done\"}" : "{\"result\":\"skipped\"}");
                        rewarded = null;
                        send("game.ads", "{\"ready\":false}");
                        loadRewarded();
                    }

                    @Override
                    public void onAdFailedToShowFullScreenContent(@NonNull AdError error) {
                        send("game.rewarded", "{\"result\":\"unavailable\"}");
                        rewarded = null;
                        send("game.ads", "{\"ready\":false}");
                        loadRewarded();
                    }
                });
                send("game.ads", "{\"ready\":true}");
            }

            @Override
            public void onAdFailedToLoad(@NonNull LoadAdError error) {
                rewardedLoading = false;
                rewarded = null;
                send("game.ads", "{\"ready\":false}");
                reportFail("rewarded", error);
                int wait = rewardedRetry;
                rewardedRetry = Math.min(RETRY_MAX, rewardedRetry * 2);
                main.postDelayed(GameAds::loadRewarded, wait * 1000L);
            }
        });
    }

    private static void loadInterstitial() {
        if (interstitialUnit.isEmpty() || interstitial != null || interstitialLoading) return;
        // 插屏只给成人（13–17 岁只有玩家自己选的激励视频）
        if (!"adult".equals(mode) || !canLoad()) return;
        interstitialLoading = true;
        InterstitialAd.load(activity, interstitialUnit, new AdRequest.Builder().build(), new InterstitialAdLoadCallback() {
            @Override
            public void onAdLoaded(@NonNull InterstitialAd ad) {
                interstitialLoading = false;
                interstitial = ad;
                interstitialRetry = RETRY_FIRST;
                interstitial.setFullScreenContentCallback(new FullScreenContentCallback() {
                    @Override
                    public void onAdDismissedFullScreenContent() {
                        send("game.interstitial", "{\"shown\":true}");
                        interstitial = null;
                        loadInterstitial();
                    }

                    @Override
                    public void onAdFailedToShowFullScreenContent(@NonNull AdError error) {
                        send("game.interstitial", "{\"shown\":false}");
                        interstitial = null;
                        loadInterstitial();
                    }
                });
            }

            @Override
            public void onAdFailedToLoad(@NonNull LoadAdError error) {
                interstitialLoading = false;
                interstitial = null;
                reportFail("interstitial", error);
                int wait = interstitialRetry;
                interstitialRetry = Math.min(RETRY_MAX, interstitialRetry * 2);
                main.postDelayed(GameAds::loadInterstitial, wait * 1000L);
            }
        });
    }

    static void showRewarded() {
        if (rewarded == null || !allowed()) {
            send("game.rewarded", "{\"result\":\"unavailable\"}");
            loadRewarded();
            return;
        }
        earned = false;
        rewarded.show(activity, reward -> earned = true);
    }

    static void showInterstitial() {
        if (interstitial == null || !"adult".equals(mode) || !allowed()) {
            send("game.interstitial", "{\"shown\":false}");
            loadInterstitial();
            return;
        }
        interstitial.show(activity);
    }

    static void setBannerVisible(boolean show) {
        if (bannerUnit.isEmpty()) return;
        // 横幅只给成人；没资格时收掉
        if (show && (!"adult".equals(mode) || !canLoad())) show = false;
        if (show && banner == null) {
            DisplayMetrics dm = activity.getResources().getDisplayMetrics();
            int widthDp = (int) (dm.widthPixels / dm.density);
            banner = new AdView(activity);
            banner.setAdUnitId(bannerUnit);
            banner.setAdSize(AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(activity, widthDp));
            FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
            activity.addContentView(banner, lp);
            banner.loadAd(new AdRequest.Builder().build());
        }
        if (banner != null) banner.setVisibility(show ? View.VISIBLE : View.GONE);
    }
}
