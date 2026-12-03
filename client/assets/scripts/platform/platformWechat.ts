// 微信小游戏实现（docs/04 第 5 节、docs/06 第 2 节）。wx 只许出现在 platform/ 里。
// 广告位在 game.json 的 ads.wechat（开通流量主后在后台建好填进来）；空着就当没有广告，看广告的入口自动隐藏（docs/01）。
import { sys } from 'cc';
import { AdResult, Capability, PlatformBase, VibrateKind, WindowRect } from './platformBase';
import { adUnits, AdUnits, loadPlatformConfig } from './platformConfig';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const wx: any;

const PREFIX = 'tengdabase.'; // 存档键前缀 = game.json 的 codeName + '.'（./run.sh check 会查两边一致）

/** 是不是在微信小游戏里跑 */
export function inWechat(): boolean {
  return typeof wx !== 'undefined' && typeof wx.getSystemInfoSync === 'function';
}


/**
 * 广告的兜底（秒）：show() 多久还没播出来就不等了（插屏、激励视频都用）；插屏播出来以后多久还没收到关闭也不等了。都按没播算（不记频控）。
 * 播出来以前卡住是最常见的（拉不到、SDK 不回），玩家对着遮罩最多等 10 秒；播出来以后广告盖着整个屏幕，30 秒后就算没收到关闭，游戏在广告底下照常往下走
 */
const AD_SHOW_TIMEOUT = 10;
const INTERSTITIAL_CLOSE_TIMEOUT = 30;
/** 激励视频播出来以后最多等多久收到关闭（视频本身十几到三十秒，和原生的 120 秒一样） */
const REWARDED_CLOSE_TIMEOUT = 120;

/**
 * 云存档（docs/01 4.13、docs/06 第 2 节）：云开发数据库的这个集合，每个玩家一条（_openid 由云开发自动填，权限设「仅创建者可读写」）。
 * 字段：text（整份存档的文本）、level、at（和文本里的一样，控制台里好看）
 */
const SAVE_COLLECTION = 'saves';
/** 读写云开发数据库最多等几秒，超时按读不到 / 没写成算 */
const CLOUD_TIMEOUT = 15;

export class PlatformWechat extends PlatformBase {
  readonly id = 'wechat';
  private units: AdUnits = { rewarded: '', interstitial: '', banner: '' };
  private rewarded: any = null;
  private rewardedReady = false;
  private playingRewarded = false;
  private interstitial: any = null;
  private banner: any = null;
  private title = '';
  /** 云开发的数据库；没配环境 ID、基础库没有 wx.cloud 时是 null（没有云存档） */
  private db: any = null;
  /** 这个玩家在集合里的那条记录的 _id（读到过或者新建过以后才有） */
  private saveDoc = '';

  private setReady(on: boolean): void {
    const was = this.rewardedReady;
    this.rewardedReady = on;
    if (was !== on) this.onAdsChange();
  }

  override async init(): Promise<void> {
    const cfg = await loadPlatformConfig();
    this.units = adUnits(cfg, 'wechat');
    if (cfg.languages?.wechat?.length) this.languages = cfg.languages.wechat;
    this.title = cfg.name.zh_CN ?? '';
    // 右上角菜单里的「转发」「分享到朋友圈」（不给奖励，docs/01）
    try {
      wx.showShareMenu({ withShareTicket: false, menus: ['shareAppMessage', 'shareTimeline'] });
      wx.onShareAppMessage(() => ({ title: this.title }));
    } catch {
      /* 老版本基础库没有 */
    }
    this.createAds();
    if (cfg.cloud?.wechat && wx.cloud && typeof wx.cloud.init === 'function') {
      try {
        wx.cloud.init({ env: cfg.cloud.wechat, traceUser: false });
        this.db = wx.cloud.database();
      } catch (e) {
        console.warn('云开发初始化失败，这次没有云存档', e);
      }
    }
  }

  override async cloudLoad(): Promise<string | null> {
    if (!this.db) return null;
    try {
      // '{openid}' 是云开发的占位，换成当前玩家；按 at 取最新一条（两台设备同时新建过会有两条）
      const res = await withTimeout<any>(
        this.db.collection(SAVE_COLLECTION).where({ _openid: '{openid}' }).orderBy('at', 'desc').limit(1).get(),
        CLOUD_TIMEOUT,
      );
      const doc = res?.data?.[0];
      if (!doc) return '';
      this.saveDoc = String(doc._id ?? '');
      return typeof doc.text === 'string' ? doc.text : '';
    } catch (e) {
      console.warn('读云存档失败', e);
      return null;
    }
  }

  override async cloudSave(text: string): Promise<boolean> {
    if (!this.db) return false;
    let head: { level?: unknown; at?: unknown } = {};
    try {
      head = JSON.parse(text) as { level?: unknown; at?: unknown };
    } catch {
      /* 只是控制台里好看的两个字段，解不开就不写 */
    }
    const data = { text, level: Number(head.level) || 0, at: Number(head.at) || 0 };
    const col = this.db.collection(SAVE_COLLECTION);
    try {
      if (this.saveDoc) {
        const res = await withTimeout<any>(col.doc(this.saveDoc).update({ data }), CLOUD_TIMEOUT);
        if (res?.stats?.updated === 1) return true;
        // 那条被删了（控制台里清过）：下面新建一条
      }
      const res = await withTimeout<any>(col.add({ data }), CLOUD_TIMEOUT);
      this.saveDoc = String(res?._id ?? '');
      return this.saveDoc !== '';
    } catch (e) {
      console.warn('写云存档失败', e);
      return false;
    }
  }

  private createAds(): void {
    if (this.units.rewarded && typeof wx.createRewardedVideoAd === 'function') {
      this.rewarded = wx.createRewardedVideoAd({ adUnitId: this.units.rewarded });
      this.rewarded.onLoad(() => this.setReady(true));
      this.rewarded.onError(() => this.setReady(false));
      const preload = () => {
        if (!this.rewardedReady && !this.playingRewarded) this.rewarded.load().catch(() => (this.rewardedReady = false));
      };
      preload();
      wx.onShow(preload);
    }
    if (this.units.interstitial && typeof wx.createInterstitialAd === 'function') {
      this.interstitial = wx.createInterstitialAd({ adUnitId: this.units.interstitial });
      this.interstitial.onError(() => undefined);
    }
  }

  override adsAvailable(): boolean {
    return this.rewarded !== null && this.rewardedReady && !this.playingRewarded;
  }

  override showRewarded(_placement: string): Promise<AdResult> {
    const ad = this.rewarded;
    if (!ad || !this.rewardedReady || this.playingRewarded) return Promise.resolve('unavailable');
    this.playingRewarded = true;
    this.rewardedReady = false;
    return new Promise<AdResult>((resolve) => {
      let settled = false;
      let clearTimer = (): void => undefined;
      const finish = (result: AdResult) => {
        if (settled) return;
        settled = true;
        clearTimer();
        ad.offClose(onClose);
        ad.offError(onError);
        this.playingRewarded = false;
        resolve(result);
      };
      // 播放失败（没填充、网络断了）：这次按不可用，同时重新加载一条，不然要等切回前台才会再加载
      const onError = () => {
        finish('unavailable');
        ad.load().catch(() => (this.rewardedReady = false));
      };
      const onClose = (res?: { isEnded?: boolean }) => {
        finish(res?.isEnded === true ? 'done' : 'skipped');
        ad.load().catch(() => (this.rewardedReady = false));
      };
      ad.onClose(onClose);
      ad.onError(onError);
      // 兜底：show() 10 秒还没播出来、或者播出来 120 秒还没收到关闭（微信偶尔不回调），按不可用返回，入口不会一直被遮罩挡住
      let timer = setTimeout(onError, AD_SHOW_TIMEOUT * 1000);
      ad.show().then(
        () => {
          if (settled) return;
          clearTimeout(timer);
          timer = setTimeout(onError, REWARDED_CLOSE_TIMEOUT * 1000);
        },
        onError,
      );
      clearTimer = () => clearTimeout(timer);
    });
  }

  override async showInterstitial(_placement: string): Promise<boolean> {
    const ad = this.interstitial;
    if (!ad) return false;
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (shown: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        ad.offClose(onClose);
        ad.offError(onError);
        resolve(shown);
      };
      const onClose = () => finish(true);
      // 播放中出错、或者微信既不回调关闭、show() 也不报错：都按「没播」返回（不记频控），结算页照常往下走，不会一直挂着遮罩
      const onError = () => finish(false);
      let timer = setTimeout(() => finish(false), AD_SHOW_TIMEOUT * 1000);
      ad.onClose(onClose);
      ad.onError(onError);
      ad.show().then(
        () => {
          if (settled) return;
          clearTimeout(timer);
          timer = setTimeout(() => finish(false), INTERSTITIAL_CLOSE_TIMEOUT * 1000);
        },
        onError,
      );
    });
  }

  override showBanner(_placement: string): void {
    if (!this.units.banner || typeof wx.createBannerAd !== 'function') return;
    if (!this.banner) {
      const info = windowInfo();
      const width = Math.min(info.windowWidth, 360);
      this.banner = wx.createBannerAd({
        adUnitId: this.units.banner,
        adIntervals: 30,
        style: { left: (info.windowWidth - width) / 2, top: info.windowHeight - 100, width },
      });
      // 实际高度出来以后贴底（避开底部安全区）
      this.banner.onResize((size: { width: number; height: number }) => {
        const bottom = info.safeArea ? info.safeArea.bottom : info.windowHeight;
        this.banner.style.top = bottom - size.height;
        this.banner.style.left = (info.windowWidth - size.width) / 2;
      });
      this.banner.onError(() => undefined);
    }
    this.banner.show().catch(() => undefined);
  }

  override hideBanner(): void {
    this.banner?.hide();
  }

  override async share(payload: Record<string, unknown>): Promise<boolean> {
    // 分享面板没有完成回执，只做普通分享。
    wx.shareAppMessage({ title: String(payload.title ?? this.title) });
    return false;
  }

  override vibrate(kind: VibrateKind): void {
    if (kind === 'heavy') wx.vibrateLong?.({});
    else wx.vibrateShort?.({ type: kind === 'light' ? 'light' : 'medium' });
  }

  override loadData(key: string): string {
    const v: unknown = sys.localStorage.getItem(PREFIX + key);
    return typeof v === 'string' ? v : '';
  }

  override saveData(key: string, value: string): void {
    sys.localStorage.setItem(PREFIX + key, value);
  }

  override menuButton(): WindowRect | null {
    try {
      const r = wx.getMenuButtonBoundingClientRect();
      const info = windowInfo();
      if (!r || !r.bottom) return null;
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, windowWidth: info.windowWidth, windowHeight: info.windowHeight };
    } catch {
      return null;
    }
  }

  override systemLanguage(): string {
    try {
      return String((wx.getSystemInfoSync() as { language?: string }).language ?? '');
    } catch {
      return '';
    }
  }

  override safeArea(): WindowRect | null {
    const info = windowInfo();
    const s = info.safeArea;
    if (!s) return null;
    return { top: s.top, bottom: s.bottom, left: s.left, right: s.right, windowWidth: info.windowWidth, windowHeight: info.windowHeight };
  }

  override hasCapability(cap: Capability): boolean {
    if (cap === 'ads') return this.rewarded !== null;
    if (cap === 'banner') return this.units.banner !== '' && typeof wx.createBannerAd === 'function';
    if (cap === 'cloud_save') return this.db !== null;
    // 没有 privacy_policy：小游戏里打不开网页，设置里不放「隐私政策」；隐私保护指引在小游戏后台填，微信自己弹
    return cap === 'share' || cap === 'vibrate' || cap === 'health_notice';
  }

  override launchQuery(): Record<string, string> {
    try {
      const q = wx.getLaunchOptionsSync()?.query ?? {};
      const out: Record<string, string> = {};
      for (const k of Object.keys(q)) out[k] = String(q[k]);
      return out;
    } catch {
      return {};
    }
  }
}

interface WindowInfo {
  windowWidth: number;
  windowHeight: number;
  safeArea?: { top: number; bottom: number; left: number; right: number };
}

/** 微信的接口偶尔既不成功也不失败：最多等 sec 秒，到了按失败算 */
function withTimeout<T>(p: Promise<T>, sec: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('超时')), sec * 1000);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/** 新基础库用 getWindowInfo，老的用 getSystemInfoSync */
function windowInfo(): WindowInfo {
  try {
    if (typeof wx.getWindowInfo === 'function') return wx.getWindowInfo() as WindowInfo;
  } catch {
    /* 落到下面 */
  }
  return wx.getSystemInfoSync() as WindowInfo;
}
