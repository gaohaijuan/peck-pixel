// 开发用实现：头像昵称与排行榜写死，存档在 localStorage，广告是模拟的。
// 浏览器试玩、截图都用它；真实平台接入前三端都先跑它（docs/04 第 5 节）。
import { sys } from 'cc';
import { AdResult, AgeBand, Capability, PlatformBase, Profile, PurchaseResult, RankEntry, VibrateKind, WindowRect } from './platformBase';
import { legalUrl, loadPlatformConfig } from './platformConfig';

const PREFIX = 'tengdabase.'; // 存档键前缀 = game.json 的 codeName + '.'（./run.sh check 会查两边一致）

/** 模拟广告页由界面层提供（平台层不碰界面）：Boot 启动时注入 */
export interface MockAdView {
  show(kind: 'rewarded' | 'interstitial', placement: string): Promise<AdResult>;
  banner(placement: string | null): void;
}

export class PlatformDebug extends PlatformBase {
  readonly id = 'debug';
  /** 这一版有没有广告：跟 game.json 的 ads.enabled 走，地址栏 ?ads=1 / ?ads=0 能临时改（看两种版本的界面） */
  hasAds = false;
  /** 广告测试页可以把它关掉，检查「广告暂时加载不出来」时的降级表现 */
  adsOn = false;
  view: MockAdView | null = null;
  /** 今天每个广告位展示了几次（广告测试页看） */
  shown: Record<string, number> = {};
  private privacyUrl = '';
  private termsUrl = '';
  private email = '';
  private storeUrl = '';
  /**
   * 模拟云存档：地址栏 ?cloud=1 才有（./run.sh 后面加 cloud=1 不行，要在地址栏手动加）。「云端」是本地存储里的另一个键，
   * 控制台 gsDebug.App.platform.cloudLoad() / cloudSave(…) 能看能改，用来试换设备；?cloud=fail 模拟读不到云端
   */
  private cloud: '' | 'on' | 'fail' = '';
  /**
   * 模拟商店：开发版默认有（看商城、礼包的版式，买了直接成功、不花钱）；地址栏 ?iap=0 关掉（看没有内购的版本），
   * ?iap=cancel / ?iap=fail 模拟玩家取消、付款失败。网页正式包没有内购
   */
  private iap: '' | 'on' | 'cancel' | 'fail' = '';

  override async init(): Promise<void> {
    const q = this.launchQuery().ads;
    const cfg = await loadPlatformConfig();
    // 网页正式包（./package.sh 4，给玩家玩的）没有真广告：不出任何广告入口，不然模拟广告白发奖励。模拟广告只在开发版里用
    this.hasAds = !this.isDevBuild() ? false : q === '1' ? true : q === '0' ? false : cfg.adsEnabled === true;
    // 网页调试带 App 的全部语言；?lang=ja 这样指定系统语言（看各语言的默认选择）
    if (cfg.languages?.app?.length) this.languages = cfg.languages.app;
    this.adsOn = this.hasAds;
    this.privacyUrl = cfg.privacyPolicy ?? '';
    this.termsUrl = cfg.terms ?? '';
    this.email = cfg.contactEmail ?? '';
    this.storeUrl = cfg.store?.android || cfg.store?.ios || '';
    const iq = this.launchQuery().iap;
    this.iap = !this.isDevBuild() || iq === '0' ? '' : iq === 'cancel' ? 'cancel' : iq === 'fail' ? 'fail' : 'on';
    const c = this.launchQuery().cloud;
    this.cloud = !this.isDevBuild() ? '' : c === '1' ? 'on' : c === 'fail' ? 'fail' : '';
  }

  override async cloudLoad(): Promise<string | null> {
    await new Promise((r) => setTimeout(r, 500));
    if (this.cloud !== 'on') return null;
    return this.loadData('cloud_debug');
  }

  override async cloudSave(text: string): Promise<boolean> {
    await new Promise((r) => setTimeout(r, 500));
    if (this.cloud !== 'on') return false;
    this.saveData('cloud_debug', text);
    console.info('[调试] 云存档写上去了', text.length, '字');
    return true;
  }

  override openPrivacyPolicy(lang = 'en'): void {
    if (this.privacyUrl) sys.openURL(legalUrl(this.privacyUrl, lang));
  }

  override openTerms(lang = 'en'): void {
    if (this.termsUrl) sys.openURL(legalUrl(this.termsUrl, lang));
  }

  override contactEmail(): string {
    return this.email;
  }

  /** 网页没有统计（只打在控制台）：开发版里假装有资格，看「数据统计」开关和统计 ID 的样子；开关存本机 */
  override analyticsState(): { eligible: boolean; on: boolean; id: string } {
    if (!this.isDevBuild()) return { eligible: false, on: false, id: '' };
    const on = this.loadData('analytics_off') !== '1';
    return { eligible: true, on, id: on ? '0123456789abcdef0123456789abcdef' : '' };
  }

  override setAnalyticsOptIn(on: boolean): void {
    this.saveData('analytics_off', on ? '' : '1');
    console.log(`[analytics] ${on ? '打开' : '关掉'}`);
  }

  /** 网页：配了商店页就打开，没配（开发版才会有入口）只记一行日志 */
  override openRating(): void {
    if (this.storeUrl) sys.openURL(this.storeUrl);
    else console.info('[调试] 给个好评：game.json 还没有商店页（Android 包名还是 com.example、iOS 没填 appStoreId）');
  }

  override systemLanguage(): string {
    return this.launchQuery().lang ?? String(sys.languageCode ?? '');
  }

  override adsAvailable(): boolean {
    return this.adsOn;
  }

  // 模拟广告页（docs/01）：激励视频全屏、5 秒倒计时，「看完」「中途关闭」「加载失败」；插屏 1 秒后出关闭键
  override async showRewarded(placement: string): Promise<AdResult> {
    if (!this.adsOn) return 'unavailable';
    this.shown[placement] = (this.shown[placement] ?? 0) + 1;
    if (!this.view) return 'done';
    return this.view.show('rewarded', placement);
  }

  override async showInterstitial(placement: string): Promise<boolean> {
    if (!this.adsOn) return false;
    this.shown[placement] = (this.shown[placement] ?? 0) + 1;
    if (this.view) return (await this.view.show('interstitial', placement)) !== 'unavailable';
    return true;
  }

  override showBanner(placement: string): void {
    if (!this.adsOn) return;
    this.shown[placement] = (this.shown[placement] ?? 0) + 1;
    this.view?.banner(placement);
  }

  override hideBanner(): void {
    this.view?.banner(null);
  }

  // 开发阶段分享即成功（微信对分享得奖励有限制，接平台时按当时规则改）
  override async share(_payload: Record<string, unknown>): Promise<boolean> {
    return true;
  }

  override async getProfile(): Promise<Profile | null> {
    return { nickname: '测试玩家', avatar: '' };
  }

  override async getRankList(_board: string): Promise<RankEntry[]> {
    const names = ['小星星', 'SkyRunner', '橘子汽水', 'MintWave', '小饼干', 'PixelKing', '云朵朵', 'Luna'];
    const scores = [38, 32, 29, 21, 18, 12, 7, 3];
    return names.map((name, i) => ({ name, avatar: '', score: scores[i] ?? 0 }));
  }

  override loadData(key: string): string {
    const v: unknown = sys.localStorage.getItem(PREFIX + key);
    return typeof v === 'string' ? v : '';
  }

  override saveData(key: string, value: string): void {
    sys.localStorage.setItem(PREFIX + key, value);
  }

  // 浏览器：安卓 Chrome 支持 navigator.vibrate，桌面和 iOS 没有（不报错，直接不震）
  override vibrate(kind: VibrateKind): void {
    const nav = globalThis.navigator as (Navigator & { vibrate?: (ms: number) => boolean }) | undefined;
    nav?.vibrate?.(kind === 'light' ? 12 : kind === 'medium' ? 25 : 45);
  }

  override track(event: string, params: Record<string, unknown> = {}): void {
    console.log('[track]', event, params);
  }

  override requestReview(): void {
    console.log('[review] 请求应用内评价');
  }

  /** 网页试玩不问年龄（没有广告 SDK）；地址栏 ?age=ask 时问一次，看弹窗用（答案不存） */
  private ageAsked = false;

  override needsAge(): boolean {
    return this.launchQuery().age === 'ask' && !this.ageAsked;
  }

  override setAge(band: AgeBand): void {
    this.ageAsked = true;
    console.log(`[age] ${band}`);
  }

  override async storePrices(_ids: string[]): Promise<Record<string, string>> {
    return {};
  }

  override async purchase(id: string, consumable: boolean): Promise<PurchaseResult> {
    await new Promise((r) => setTimeout(r, 600));
    if (this.iap === 'cancel') return { status: 'cancel' };
    if (this.iap !== 'on') return { status: 'error', message: 'debug store off' };
    const orderId = `debug_${Date.now()}`;
    if (!consumable) {
      const owned = this.debugOwned();
      if (!owned.includes(id)) owned.push(id);
      this.saveData('iap_debug', JSON.stringify(owned));
    }
    console.info('[调试] 模拟购买成功', id, orderId);
    return { status: 'ok', orderId };
  }

  override finishPurchase(orderId: string, consumable: boolean): void {
    console.info('[调试] 发货完成、通知商店', orderId, consumable ? '消耗' : '确认');
  }

  override async restorePurchases(): Promise<string[] | null> {
    await new Promise((r) => setTimeout(r, 400));
    return this.iap === 'on' ? this.debugOwned() : null;
  }

  /** 模拟商店里「这个账号」买过的非消耗型商品（本地存储另一个键；清存档不清它，用来试恢复购买） */
  private debugOwned(): string[] {
    try {
      const v = JSON.parse(this.loadData('iap_debug') || '[]') as unknown;
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  override hasCapability(cap: Capability): boolean {
    if (cap === 'iap') return this.iap !== '';
    if (cap === 'ads' || cap === 'banner') return this.hasAds;
    if (cap === 'ad_test') return this.hasAds;
    if (cap === 'privacy_policy') return this.privacyUrl !== '';
    if (cap === 'terms') return this.termsUrl !== '';
    if (cap === 'cloud_save') return this.cloud !== '';
    // 开发版（./run.sh）一直有入口方便看界面；网页正式包只有配了商店页才有
    if (cap === 'rate') return this.isDevBuild() || this.storeUrl !== '';
    // 应用内评价：开发版只在控制台打一行（看时机对不对），网页正式包没有
    if (cap === 'review') return this.isDevBuild();
    return cap === 'friend_rank' || cap === 'share' || cap === 'vibrate';
  }

  /**
   * 模拟手机的刘海和微信的胶囊按钮（地址栏加 ?notch=1、?capsule=1；./run.sh 里同样能带），
   * 按 iPhone 15 的尺寸：宽 393，状态栏 + 灵动岛 59，底部手势条 34，胶囊在 y 63–95、x 300–387
   */
  override safeArea(): WindowRect | null {
    const q = this.launchQuery();
    if (q.notch !== '1' && q.capsule !== '1') return null;
    return { top: 59, bottom: 852 - 34, left: 0, right: 393, windowWidth: 393, windowHeight: 852 };
  }

  override menuButton(): WindowRect | null {
    if (this.launchQuery().capsule !== '1') return null;
    return { top: 63, bottom: 95, left: 300, right: 387, windowWidth: 393, windowHeight: 852 };
  }

  override launchQuery(): Record<string, string> {
    const search = (globalThis as { location?: { search?: string } }).location?.search ?? '';
    const out: Record<string, string> = {};
    new URLSearchParams(search).forEach((v, k) => (out[k] = v));
    return out;
  }
}
