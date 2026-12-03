// 平台配置：config/platform.json（由仓库根目录的 game.json 生成，tools/native/apply.mjs），平台实现启动时自己读。
// 只放平台层要的东西：广告总开关、各平台的广告位 ID。
import { JsonAsset, resources } from 'cc';

export interface AdUnits {
  rewarded: string;
  interstitial: string;
  banner: string;
}

export interface PlatformConfig {
  name: Record<string, string>;
  version: string;
  /** 各端带哪些语言（game.json 的 languages）：app = iOS、Android 和调试网页，wechat = 微信小游戏 */
  languages?: { app?: string[]; wechat?: string[] };
  /** 广告总开关（game.json 的 ads.enabled）：false = 三端都没有广告 */
  adsEnabled: boolean;
  /** 隐私政策网页（game.json 的 privacyPolicy），设置里的「隐私政策」打开它 */
  privacyPolicy?: string;
  /** 用户协议网页（game.json 的 terms），设置 → 隐私与条款里打开 */
  terms?: string;
  /** 联系邮箱（game.json 的 contactEmail），设置 → 隐私与条款里显示 */
  contactEmail?: string;
  /** 设置里「给个好评」打开的商店页（apply.mjs 按 game.json 生成），空 = 这一端没有入口 */
  store?: { android?: string; ios?: string };
  /** App Store IPA 或 Google Play AAB，关闭测试模式和难度调试 */
  storeRelease?: boolean;
  /** 非商店发行包的难度调试页配置 */
  levelLab?: boolean;
  /** 布置小空间的总开关（game.json 的 decor，docs/01 4.21）；不给 = 开 */
  decor?: boolean;
  ads: Record<string, AdUnits>;
  /**
   * 云存档（docs/01 4.13）：ios = 开了 iCloud（game.json 的 ios.cloudSave）；android = 配了 Play 游戏服务（android.playGamesAppId 不空）；
   * wechat = 云开发环境 ID（wechat.cloudEnv，空 = 微信版没有云存档）
   */
  cloud?: { ios?: boolean; android?: boolean; wechat?: string };
  /** 内购总开关（game.json 的 iap.enabled，docs/01 4.22）：iOS、Android 才用 */
  iap?: boolean;
}

const EMPTY: PlatformConfig = { name: {}, version: '', adsEnabled: false, ads: {} };

let loading: Promise<PlatformConfig> | null = null;

/**
 * 读平台配置（只读一次，几处调用共用）。读失败要报错，由加载页重试：原来读不到就当空配置进游戏，
 * 微信上一次网络抖动就整局没有广告、没有隐私入口。失败后下次调用重新读
 */
export function loadPlatformConfig(): Promise<PlatformConfig> {
  if (!loading) {
    loading = new Promise<PlatformConfig>((resolve, reject) => {
      resources.load('config/platform', JsonAsset, (err: Error | null, asset: JsonAsset) => {
        if (err) reject(err);
        else if (!asset?.json) reject(new Error('config/platform 是空的'));
        else resolve({ ...EMPTY, ...(asset.json as PlatformConfig) });
      });
    });
    loading.catch(() => (loading = null));
  }
  return loading;
}

/** 法律页按界面语言选版本：网址以 /en/ 结尾时，中文（简繁）换成 /zh/，其它语言用英文版 */
export function legalUrl(url: string, lang: string): string {
  return lang.startsWith('zh') ? url.replace(/\/en\/$/, '/zh/') : url;
}

/** 这个平台的广告位；广告总开关关着时全空（等于没有广告） */
export function adUnits(cfg: PlatformConfig, platform: string): AdUnits {
  const none = { rewarded: '', interstitial: '', banner: '' };
  return cfg.adsEnabled === true ? (cfg.ads[platform] ?? none) : none;
}
