package com.tengdagames.antparade;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.ads.AgeRestrictedTreatment;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.RequestConfiguration;

/**
 * 年龄分流和欧洲同意状态(技能 07 第 2、3 节)。AdMob 插件只有旧的 tagForChildDirectedTreatment,
 * 这里用新的 setAgeRestrictedTreatment(CHILD) + 分级 G,设完读回 SDK 里的实际值给网页那边核对。
 * 插件的 initialize 会用新配置覆盖,所以要在 initialize 之后、第一次加载广告之前调用。
 */
@CapacitorPlugin(name = "PrivacyBridge")
public class PrivacyBridge extends Plugin {

    /** child = true:未满 18(CHILD + G);false:成人(不设年龄待遇,分级上限 T) */
    @PluginMethod
    public void setAdAudience(PluginCall call) {
        boolean child = Boolean.TRUE.equals(call.getBoolean("child", true));
        RequestConfiguration.Builder b = MobileAds.getRequestConfiguration().toBuilder();
        b.setAgeRestrictedTreatment(child ? AgeRestrictedTreatment.CHILD : AgeRestrictedTreatment.UNSPECIFIED);
        b.setMaxAdContentRating(child ? RequestConfiguration.MAX_AD_CONTENT_RATING_G : RequestConfiguration.MAX_AD_CONTENT_RATING_T);
        // 旧标签不混用(混用时谷歌按最保守的算,读回也对不上)
        b.setTagForChildDirectedTreatment(RequestConfiguration.TAG_FOR_CHILD_DIRECTED_TREATMENT_UNSPECIFIED);
        b.setTagForUnderAgeOfConsent(RequestConfiguration.TAG_FOR_UNDER_AGE_OF_CONSENT_UNSPECIFIED);
        MobileAds.setRequestConfiguration(b.build());
        call.resolve(readBack());
    }

    /** 读回 SDK 里现在的请求配置 */
    @PluginMethod
    public void getAdAudience(PluginCall call) {
        call.resolve(readBack());
    }

    private JSObject readBack() {
        RequestConfiguration rc = MobileAds.getRequestConfiguration();
        JSObject r = new JSObject();
        r.put("child", rc.getAgeRestrictedTreatment() == AgeRestrictedTreatment.CHILD);
        r.put("rating", rc.getMaxAdContentRating());
        return r;
    }

    /** UMP 写下的 TCF 状态:gdprApplies(1 = 适用,0 = 不适用,-1 = 还没有),purpose1 = 第 1 项用途(存储和访问设备信息)已同意 */
    @PluginMethod
    public void tcf(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences p = ctx.getSharedPreferences(ctx.getPackageName() + "_preferences", Context.MODE_PRIVATE);
        int gdpr = -1;
        try {
            gdpr = p.getInt("IABTCF_gdprApplies", -1);
        } catch (ClassCastException e) {
            String s = p.getString("IABTCF_gdprApplies", "");
            if ("1".equals(s)) gdpr = 1;
            else if ("0".equals(s)) gdpr = 0;
        }
        String consents = p.getString("IABTCF_PurposeConsents", "");
        JSObject r = new JSObject();
        r.put("gdprApplies", gdpr);
        r.put("purpose1", consents != null && consents.length() > 0 && consents.charAt(0) == '1');
        call.resolve(r);
    }

    /**
     * QA 调试开关(技能 07 第 5 节):只在可调试的包(开发包 .qa)里读 files/qa_ump.json,正式包永远返回空。
     * 内容例:{"geography":"eea","device":"<UMP 日志里打印的测试设备哈希>"};geography 可填 eea / us / other。
     * 写法:adb shell run-as com.tengdagames.antparade.qa sh -c 'echo {...} > files/qa_ump.json'
     */
    @PluginMethod
    public void qa(PluginCall call) {
        Context ctx = getContext();
        JSObject r = new JSObject();
        if ((ctx.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            try {
                File f = new File(ctx.getFilesDir(), "qa_ump.json");
                if (f.exists()) r = new JSObject(new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8));
            } catch (Exception e) {
                // 文件写坏了:当没有
            }
        }
        call.resolve(r);
    }
}
