// App 壳平台实现(安卓 / 苹果:用 Capacitor 把网页包成 App)。
// 画布、触摸、存储、声音和网页版一样,直接复用 web.ts;不同的是:安全区(刘海、手势条)、
// 激励视频(谷歌 AdMob)、打点(Firebase Analytics)。
// ⚠️ 还没在真机上跑过:接口是照插件的类型定义写的,只保证能编译、能打包。第一次装到手机上时按
//    docs/ARCHITECTURE.md 第 7 节“App 版”的清单逐项验证,验证过的项把这段警告里对应的话删掉。

import { AdMob, AdmobConsentDebugGeography, AdmobConsentStatus, RewardAdPluginEvents } from '@capacitor-community/admob';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { ConsentStatus, ConsentType, FirebaseAnalytics } from '@capacitor-firebase/analytics';
import { FirebaseCrashlytics } from '@capacitor-firebase/crashlytics';
import { REWARDED_AD_UNIT, TEST_REWARDED_AD_UNIT } from './appIds.ts';
import { adPath, adultCanLoad, analyticsPlan, audienceMatches, createRewardedRunner, toAnalyticsParams, type Tcf } from './appServices.ts';
import type { AgeBand, Platform } from './types.ts';
import { createWebPlatform } from './web.ts';

/** 打包时注入:npm run build:app -- --release 为 true(正式包),否则是开发包 */
declare const __APP_RELEASE__: boolean;
const RELEASE = typeof __APP_RELEASE__ === 'boolean' && __APP_RELEASE__;

/** 安卓工程里自己写的原生小插件(android/app/src/main/java/.../PrivacyBridge.java) */
type Audience = { child: boolean; rating: string };
const PrivacyBridge = registerPlugin<{
  setAdAudience(o: { child: boolean }): Promise<Audience>;
  getAdAudience(): Promise<Audience>;
  tcf(): Promise<Tcf>;
  /** QA 调试开关:只有开发包读得到 files/qa_ump.json,正式包永远是空的 */
  qa(): Promise<{ geography?: string; device?: string }>;
}>('PrivacyBridge');

/** 模拟地区(只在开发包生效,技能 07 第 5 节) */
const QA_GEO: Record<string, AdmobConsentDebugGeography> = {
  eea: AdmobConsentDebugGeography.EEA,
  us: AdmobConsentDebugGeography.US,
  other: AdmobConsentDebugGeography.OTHER,
};

/** 关键日志行(不含任何 ID),验收时在 logcat 的 Capacitor/Console 里看 */
const log = (line: string): void => console.info(line);

/** 拿到奖励以后最多等多久广告关掉(防止插件没发“关掉”的事件,游戏一直卡在等广告) */
const AD_CLOSE_TIMEOUT_MS = 120_000;

export function createCapacitorPlatform(canvas: HTMLCanvasElement): Platform {
  const web = createWebPlatform(canvas);
  const os = Capacitor.getPlatform() === 'ios' ? 'ios' : 'android';
  const adId = REWARDED_AD_UNIT[os] || TEST_REWARDED_AD_UNIT[os];

  // ───────── 激励视频 ─────────
  // 开发包一律请求测试广告:自己点自己的真广告,AdMob 会封号
  const rewarded = createRewardedRunner({
    load: async () => {
      await AdMob.prepareRewardVideoAd({ adId, isTesting: !RELEASE });
    },
    show: async () => {
      let closed: () => void = () => {};
      const dismissed = new Promise<void>((resolve) => (closed = resolve));
      const handle = await AdMob.addListener(RewardAdPluginEvents.Dismissed, () => closed());
      try {
        // 插件在用户拿到奖励时 resolve,中途关掉或放不出来时 reject
        const ok = await AdMob.showRewardVideoAd({ adId }).then(
          () => true,
          () => false,
        );
        // 拿到奖励时广告还开着:等用户关掉广告再回到游戏
        if (ok) await Promise.race([dismissed, new Promise((resolve) => setTimeout(resolve, AD_CLOSE_TIMEOUT_MS))]);
        return ok;
      } finally {
        void handle.remove();
      }
    },
  });

  // ───────── 年龄分流 → 广告初始化 → 统计资格(技能 07 第 2–3 节、08 第 2 节) ─────────
  // 启动时什么都不初始化(清单里去掉了 MobileAdsInitProvider);游戏把年龄题的答案交给 setAudience 以后才开始。
  //   儿童路径(未满 18):CHILD + G,UMP 带 TFUA 不出表,不收统计;GDPR 地区没同意也照常请求(有限广告)。
  //   成人路径:UMP 同意表(需要时)→ canRequestAds 且 GDPR 适用时第 1 项已同意才加载;统计按地区开。
  let age: AgeBand | null = null;
  let init: Promise<boolean> | null = null;
  /** UMP 说这个地区要在设置里放“隐私选项”入口 */
  let privacyRequired = false;
  let analyticsOn = false;

  const applyAnalytics = async (tcf: Tcf): Promise<void> => {
    const plan = analyticsPlan(age, tcf);
    try {
      if (plan.storage !== 'ump') {
        const status = plan.storage === 'grant' ? ConsentStatus.Granted : ConsentStatus.Denied;
        await FirebaseAnalytics.setConsent({ type: ConsentType.AnalyticsStorage, status });
      }
      // 广告类信号一律拒绝:统计只用来看关卡数据
      for (const type of [ConsentType.AdStorage, ConsentType.AdUserData, ConsentType.AdPersonalization]) {
        await FirebaseAnalytics.setConsent({ type, status: ConsentStatus.Denied });
      }
      await FirebaseAnalytics.setEnabled({ enabled: plan.enabled });
      // 崩溃统计和统计同一套资格(技能 08 第 2 节):没资格时先存在本机的崩溃报告删掉,不发
      await FirebaseCrashlytics.setEnabled({ enabled: plan.enabled });
      if (!plan.enabled) await FirebaseCrashlytics.deleteUnsentReports();
      analyticsOn = plan.enabled;
    } catch {
      analyticsOn = false; // 没放 Firebase 配置文件时会失败:不影响游戏
    }
  };

  const initAds = (): Promise<boolean> =>
    (init ??= (async () => {
      const path = adPath(age);
      log(`AGE eligibility path=${path}`);
      if (path === 'none') return false;
      const child = path === 'child';
      // 技能 07 第 5–6 条:先走 UMP,成人只有同意允许(canRequestAds + TCF 第 1 项)才初始化广告 SDK;
      // 以前是先 initialize 再问同意，欧洲成人拒绝时 SDK 也已经启动过了(12-01 真机验收发现)
      const qa = RELEASE ? {} : await PrivacyBridge.qa().catch(() => ({}) as { geography?: string; device?: string });
      const geo = qa.geography ? QA_GEO[qa.geography] : undefined;
      let consent = await AdMob.requestConsentInfo({
        tagForUnderAgeOfConsent: child,
        ...(geo !== undefined ? { debugGeography: geo } : {}),
        ...(qa.device ? { testDeviceIdentifiers: [qa.device] } : {}),
      });
      log(`UMP status=${consent.status} form=${consent.isConsentFormAvailable} canRequestAds=${consent.canRequestAds}${geo !== undefined ? ` qa_geo=${qa.geography}` : ''}`);
      if (!child && consent.status === AdmobConsentStatus.REQUIRED && consent.isConsentFormAvailable) {
        consent = await AdMob.showConsentForm();
        log(`UMP form_closed status=${consent.status} canRequestAds=${consent.canRequestAds}`);
      }
      // 插件没导出这个枚举，按字符串比
      privacyRequired = !child && String(consent.privacyOptionsRequirementStatus) === 'REQUIRED';
      const tcf = await PrivacyBridge.tcf();
      await applyAnalytics(tcf);
      log(`UMP tcf gdpr=${tcf.gdprApplies} purpose1=${tcf.purpose1} analytics=${analyticsOn} privacyOptions=${privacyRequired}`);
      if (!child) {
        if (os === 'ios') {
          const { status } = await AdMob.trackingAuthorizationStatus();
          if (status === 'notDetermined') await AdMob.requestTrackingAuthorization();
        }
        if (!adultCanLoad(consent.canRequestAds, tcf)) return false; // 不初始化、不加载
      }
      await AdMob.initialize({ initializeForTesting: !RELEASE });
      // 插件的 initialize 会覆盖请求配置：之后再设年龄待遇，并读回核对
      const back = await PrivacyBridge.setAdAudience({ child });
      log(`ADS config_set readback child=${back.child} rating=${back.rating}`);
      return audienceMatches(path, back);
    })().then(
      (ok) => {
        log(`ADS sdk_ready ok=${ok}`);
        if (!ok) init = null;
        else void rewarded.preload();
        return ok;
      },
      () => {
        init = null;
        return false;
      },
    ));

  // 回到前台:地区和同意可能变了(在系统设置里撤回等),重新判定统计资格
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && age) void PrivacyBridge.tcf().then(applyAnalytics, () => {});
  });

  // ───────── 安全区:读 CSS 的 env(safe-area-inset-*) ─────────
  // 安卓由 Capacitor 的 SystemBars(insetsHandling: native)处理:新版 WebView 全屏 + env() 给出正确的值,旧版直接把 WebView 让开、env() 为 0
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)';
  document.body.appendChild(probe);
  let inset = { top: 0, bottom: 0 };
  const measure = (): void => {
    const st = getComputedStyle(probe);
    inset = { top: parseFloat(st.paddingTop) || 0, bottom: parseFloat(st.paddingBottom) || 0 };
  };
  measure();
  window.addEventListener('resize', measure);

  return {
    ...web,
    name: 'app',
    safeArea: () => ({ top: inset.top, bottom: inset.bottom, capsuleLeft: web.size().w }),
    setAudience(a) {
      if (age === a) return;
      age = a;
      init = null;
      void initAds();
    },
    async showRewarded(_placement) {
      if (!(await initAds())) return 'none';
      // 每次放之前读回请求配置,不对就不放
      const path = adPath(age);
      const back = await PrivacyBridge.getAdAudience().catch(() => ({ child: false, rating: '' }));
      log(`ADS readback before_show child=${back.child} rating=${back.rating}`);
      if (path === 'none' || !audienceMatches(path, back)) return 'none';
      const r = await rewarded.show();
      log(`ADS closed result=${r}`);
      return r;
    },
    privacy: {
      available: () => privacyRequired,
      show: async () => {
        try {
          await AdMob.showPrivacyOptionsForm();
          // 玩家可能改了选择:统计资格和广告资格重新判定
          await applyAnalytics(await PrivacyBridge.tcf());
          init = null;
        } catch {
          // 表单拉不下来(没网):下次再试
        }
      },
    },
    // 分享入口还没做(ROADMAP C8);做的时候用 @capacitor/share 插件
    share: () => {},
    track(event, props) {
      web.track(event, props); // 本机也留一份,调试时在 WebView 控制台看 window.__track
      // 资格(年龄 + 地区/同意)确定之前、未满 18 的事件一律丢弃
      if (!analyticsOn) return;
      FirebaseAnalytics.logEvent({ name: event, params: toAnalyticsParams(props) }).catch(() => {
        // 没放 Firebase 配置文件时这里会失败:不影响游戏
      });
    },
  };
}
