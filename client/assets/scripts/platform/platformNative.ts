// iOS / Android 原生实现（docs/04 第 5 节）：两端共用这一份，经 Cocos 的 jsbBridgeWrapper 和原生代码收发事件。
// 原生那头在 client/native/engine/ios/game/GameBridge.mm 和 client/native/engine/android/app/src/com/cocos/game/GameBridge.java，
// 两边实现同一组事件（下面 EV），参数和回复都是 JSON 字符串。
//
//   脚本 → 原生                         原生 → 脚本
//   game.init    {ads: 广告位, age: 年龄题答案（没答是空串）, analyticsOff: 玩家在设置里关了统计}
//   game.age     {age: 年龄题答案}（刚答完；原生按年龄和地区决定广告、统计，docs/06 第 4 节）
//                                          game.ads      {ready: 激励视频能播了没有, started: 广告 SDK 起来了（插屏、横幅能请求）, off: 这一版没有广告（没配广告位、包里没有 SDK）,
//                                                         consent: false = 用户没同意（或改成不同意），请求不了广告}
//                                          game.adfail   {format: rewarded | interstitial | consent | consent_form, code: 错误码, msg}（拉广告失败，记埋点 ad_load_fail）
//   game.rewarded {placement}              game.rewarded {result: done | skipped | unavailable}
//   game.interstitial {placement}          game.interstitial {shown: 播出来了没有}（关掉了，或者没播成）
//   game.banner  {show: true | false}
//   game.vibrate {kind}
//   game.share   {text}                    game.share    {ok}
//   game.review  {}（请求一次应用内评价，Android 的 Play In-App Review；弹不弹由 Google 定，不回复。iOS 还没接）
//   game.track   {name, params}（统计，Firebase Analytics；不回复）
//   game.error   {msg, stack}（脚本错误，Crashlytics 非致命问题；不回复）
//   game.analytics {off: 玩家在设置里关了统计}  game.analytics {eligible: 有资格统计, on: 真在统计, id: 统计 ID（Firebase 应用实例 ID）}
//   game.privacy {}（打开隐私选项）          game.privacy  {ok: 表单打开了没有}
//                                          game.consent  {privacy: 要不要「隐私选项」入口（UMP 说需要才给，欧洲等地）}
//   game.cloudLoad {}                      game.cloudLoad {ok: 读到了没有, data: 云端那份（还没有是空串）}（iOS iCloud 键值存储、Android Play 游戏存档）
//   game.cloudSave {data}                  game.cloudSave {ok}
//                                          game.cloudChange {}（iCloud 说别的设备改了云端那份）
//   内购（docs/01 4.22；platform.json 的 iap 开着才发；Android GameBilling.java 的 Play 结算库，iOS GameBridge.mm 的 StoreKit）：
//   game.iapPrices {ids}                   game.iapPrices {prices: {id: 本地价格文字}}（查不到的不给；第一次问时原生顺便查没确认的购买）
//   game.buy     {id, consumable}          game.buy      {status: ok | cancel | pending | error, orderId（Android purchaseToken、iOS 交易号）, message}
//   game.finish  {orderId, consumable}（发完货、存了档再调：Android 消耗 / 确认，iOS finishTransaction；不回复）
//   game.restore {}                        game.restore  {ok, ids: 这个帐号名下的非消耗型商品}
//                                          game.iapLate  {id, orderId}（付了钱还没发货的：等待中的后来到账、上次发货前退出了）
import { native, sys } from 'cc';
import { AdResult, AGE_BANDS, AgeBand, Capability, PlatformBase, PurchaseResult, VibrateKind } from './platformBase';
import { adUnits, legalUrl, loadPlatformConfig, PlatformConfig } from './platformConfig';

const PREFIX = 'tengdabase.'; // 存档键前缀 = game.json 的 codeName + '.'（./run.sh check 会查两边一致）

const EV = {
  init: 'game.init',
  age: 'game.age',
  ads: 'game.ads',
  adfail: 'game.adfail',
  rewarded: 'game.rewarded',
  interstitial: 'game.interstitial',
  banner: 'game.banner',
  vibrate: 'game.vibrate',
  share: 'game.share',
  review: 'game.review',
  privacy: 'game.privacy',
  consent: 'game.consent',
  track: 'game.track',
  analytics: 'game.analytics',
  error: 'game.error',
  cloudLoad: 'game.cloudLoad',
  cloudSave: 'game.cloudSave',
  cloudChange: 'game.cloudChange',
  iapPrices: 'game.iapPrices',
  buy: 'game.buy',
  finish: 'game.finish',
  restore: 'game.restore',
  iapLate: 'game.iapLate',
} as const;

/** 等原生回复最多几秒：看一条激励视频连加载带播放不会超过这么久，超时按没看完算 */
const AD_TIMEOUT = 120;
/**
 * 插屏等多久：原生没加载好时马上回「没播」；播出来以后丢了关闭回调，转场最多等这么久就照常往下走
 * （原来和激励视频一样等 120 秒，结算后卡两分钟）。插屏真的还在播也没关系：它盖在游戏上面，关掉时游戏已经到下一页
 */
const INTERSTITIAL_TIMEOUT = 45;
/**
 * 云存档等多久（秒）：Android 要先等 Play 游戏登录（第一次打开可能弹登录），iOS 新装时等 iCloud 第一次同步下来；
 * 超时按读不到 / 没写成算，下次再来
 */
const CLOUD_TIMEOUT = 60;
/** 内购：问价格等多久；付款最多等多久（玩家在支付页里输密码、换卡）；恢复购买等多久（iOS 要登录 Apple 帐号） */
const PRICE_TIMEOUT = 20;
const BUY_TIMEOUT = 900;
const RESTORE_TIMEOUT = 120;

export class PlatformNative extends PlatformBase {
  readonly id: string;
  private cfg: PlatformConfig | null = null;
  /** 激励视频现在能播 */
  private ready = false;
  /** 这次启动里激励视频准备好过：说明用户同意了、广告 SDK 起来了。插屏、横幅按它判断，不跟着激励视频此刻有没有加载好走 */
  private started = false;
  /** 广告请求资格已关闭（原生报了 consent: false，还没收到新的 started）：期间晚到的 ready 一律不算（fishsort #215） */
  private denied = false;
  /** 原生说这一版没有广告（game.json 关了广告、包里没有广告 SDK） */
  private off = false;
  /** 年龄题的答案（本机存的，没答是空串） */
  private ageBand: AgeBand | '' = '';
  /** 这一局已经记过的拉广告失败（种类 + 错误码）：失败会隔一阵重试，同一种只记一次 */
  private failsLogged = new Set<string>();
  /** 每种广告最近一次失败（广告测试页看，查「为什么没有广告」）：format → 「错误码 说明」 */
  private lastFail = new Map<string, string>();
  /** UMP 说这个用户要有「隐私选项」入口（欧洲等地）；没说之前不出入口 */
  private privacyRequired = false;
  /** 原生报来的统计状态（game.analytics） */
  private analytics = { eligible: false, on: false, id: '' };
  private waiting = new Map<string, (arg: string) => void>();

  constructor() {
    super();
    this.id = sys.os === sys.OS.IOS ? 'ios' : 'android';
  }

  /** 引擎给的系统语言：iOS 是 zh-Hant-TW 这种，Android 是 zh-TW / zh_TW_#Hant 这种 */
  override systemLanguage(): string {
    return String(sys.languageCode ?? '');
  }

  override async init(): Promise<void> {
    this.cfg = await loadPlatformConfig();
    if (this.cfg.languages?.app?.length) this.languages = this.cfg.languages.app;
    const bridge = native.jsbBridgeWrapper;
    bridge.addNativeEventListener(EV.ads, (arg: string) => {
      const r = parse(arg);
      const was = this.ready;
      // off：这一版没有广告，或者按年龄和地区不能放（12 岁及以下、不回答、受限地区的 13–17）；
      // 在设置里改了年龄重新有资格时，原生会再发 started 恢复
      if (r.off === true) this.off = true;
      else if (r.started === true) this.off = false;
      if (r.consent === false) {
        // 没同意（或在隐私选项里改成不同意）：插屏、横幅也停，已显示的横幅收掉。之后只有新的 started（原生重新确认同意、SDK 启动）能恢复；
        // 资格关闭前发出的加载请求晚到的 ready: true 不算（fishsort #215）
        this.denied = true;
        this.started = false;
        this.ready = false;
        native.jsbBridgeWrapper.dispatchEventToNative(EV.banner, JSON.stringify({ show: false }));
      } else {
        if (r.started === true) this.denied = false;
        if (this.denied) this.ready = false;
        else {
          this.ready = r.ready === true;
          // started：广告 SDK 起来了（插屏、横幅能请求）；原生初始化完成时单独发，激励视频加载好也算
          if (this.ready || r.started === true) this.started = true;
        }
      }
      if (was !== this.ready) this.onAdsChange();
    });
    // 拉广告失败（「为什么没有广告」）：记一条埋点，同一种广告、同一个错误码这一局只记一次（失败后会隔 15 秒起加倍重试）
    bridge.addNativeEventListener(EV.adfail, (arg: string) => {
      const r = parse(arg);
      const format = String(r.format ?? '');
      const code = typeof r.code === 'number' ? r.code : -1;
      this.lastFail.set(format, `${code} ${String(r.msg ?? '')}`.slice(0, 120));
      const key = `${format}:${code}`;
      if (this.failsLogged.has(key)) return;
      this.failsLogged.add(key);
      console.warn(`[ads] ${format} 拉取失败 ${code} ${String(r.msg ?? '')}`);
      this.track('ad_load_fail', { format, code: String(code) });
    });
    bridge.addNativeEventListener(EV.consent, (arg: string) => {
      const was = this.privacyRequired;
      this.privacyRequired = parse(arg).privacy === true;
      if (was !== this.privacyRequired) this.onAdsChange();
    });
    bridge.addNativeEventListener(EV.analytics, (arg: string) => {
      const r = parse(arg);
      this.analytics = { eligible: r.eligible === true, on: r.on === true, id: typeof r.id === 'string' ? r.id : '' };
    });
    bridge.addNativeEventListener(EV.cloudChange, () => this.onCloudChange());
    bridge.addNativeEventListener(EV.iapLate, (arg: string) => {
      const r = parse(arg);
      const id = typeof r.id === 'string' ? r.id : '';
      const orderId = typeof r.orderId === 'string' ? r.orderId : '';
      if (id && orderId) this.onPurchaseLate(id, orderId);
    });
    for (const ev of [EV.rewarded, EV.interstitial, EV.share, EV.privacy, EV.cloudLoad, EV.cloudSave, EV.iapPrices, EV.buy, EV.restore]) {
      bridge.addNativeEventListener(ev, (arg: string) => {
        const done = this.waiting.get(ev);
        this.waiting.delete(ev);
        done?.(arg);
      });
    }
    // 脚本错误按 Crashlytics 非致命问题上报（工作室基线第 35 条）：Cocos 原生在脚本异常时调 __errorHandler(文件, 行, 信息, 调用栈)
    const g = globalThis as unknown as Record<string, unknown>;
    const prev = g.__errorHandler as ((...a: unknown[]) => void) | undefined;
    g.__errorHandler = (file: unknown, line: unknown, msg: unknown, stack: unknown) => {
      this.reportError(String(msg ?? ''), typeof stack === 'string' && stack ? stack : `${String(file)}:${String(line)}`);
      prev?.(file, line, msg, stack);
    };
    const saved = this.loadData('age') as AgeBand;
    this.ageBand = AGE_BANDS.includes(saved) ? saved : '';
    bridge.dispatchEventToNative(EV.init, JSON.stringify({ ads: adUnits(this.cfg, this.id), age: this.ageBand, analyticsOff: this.loadData('analytics_off') === '1' }));
  }

  /** 发一个事件，等同名的回复 */
  private ask(ev: string, payload: Record<string, unknown>, timeoutSec: number): Promise<Record<string, unknown>> {
    return new Promise((resolve) => {
      // 同一种请求同时只有一个（广告一次只播一个）
      if (this.waiting.has(ev)) { resolve({}); return; }
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.waiting.delete(ev);
        resolve({});
      }, timeoutSec * 1000);
      this.waiting.set(ev, (arg) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(parse(arg));
      });
      native.jsbBridgeWrapper.dispatchEventToNative(ev, JSON.stringify(payload));
    });
  }

  override adsAvailable(): boolean {
    return this.ready;
  }

  override async showRewarded(placement: string): Promise<AdResult> {
    if (!this.ready) return 'unavailable';
    const r = await this.ask(EV.rewarded, { placement }, AD_TIMEOUT);
    const result = r.result;
    return result === 'done' || result === 'skipped' ? result : 'unavailable';
  }

  override async showInterstitial(placement: string): Promise<boolean> {
    // 插屏自己有没有加载好由原生判断（没有就马上回 shown: false）；不看激励视频此刻好没好
    if (!this.started || this.off) return false;
    const r = await this.ask(EV.interstitial, { placement }, INTERSTITIAL_TIMEOUT);
    return r.shown === true;
  }

  override showBanner(_placement: string): void {
    if (this.started && !this.off) native.jsbBridgeWrapper.dispatchEventToNative(EV.banner, JSON.stringify({ show: true }));
  }

  override hideBanner(): void {
    native.jsbBridgeWrapper.dispatchEventToNative(EV.banner, JSON.stringify({ show: false }));
  }

  override async share(payload: Record<string, unknown>): Promise<boolean> {
    const name = this.cfg?.name.en ?? '';
    const r = await this.ask(EV.share, { text: String(payload.text ?? name) }, 300);
    return r.ok === true;
  }

  override vibrate(kind: VibrateKind): void {
    native.jsbBridgeWrapper.dispatchEventToNative(EV.vibrate, JSON.stringify({ kind }));
  }

  /**
   * 统计：交给原生的 Firebase Analytics。事件名、参数名按 Analytics 的规矩（字母开头，字母数字下划线，事件名 ≤ 40 字、参数名 ≤ 40 字）；
   * 参数值只留字符串（截到 100 字）、数字和真假（原生记成 1 / 0），别的丢掉
   */
  override track(event: string, params: Record<string, unknown> = {}): void {
    if (!okName(event)) return;
    const out: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(params)) {
      if (!okName(k)) continue;
      if (typeof v === 'string') out[k] = v.slice(0, 100);
      else if ((typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean') out[k] = v;
    }
    native.jsbBridgeWrapper.dispatchEventToNative(EV.track, JSON.stringify({ name: event, params: out }));
  }

  override async cloudLoad(): Promise<string | null> {
    if (!this.hasCapability('cloud_save')) return null;
    const r = await this.ask(EV.cloudLoad, {}, CLOUD_TIMEOUT);
    return r.ok === true && typeof r.data === 'string' ? r.data : null;
  }

  override async cloudSave(text: string): Promise<boolean> {
    if (!this.hasCapability('cloud_save')) return false;
    const r = await this.ask(EV.cloudSave, { data: text }, CLOUD_TIMEOUT);
    return r.ok === true;
  }

  override async storePrices(ids: string[]): Promise<Record<string, string>> {
    if (!this.hasCapability('iap')) return {};
    const r = await this.ask(EV.iapPrices, { ids }, PRICE_TIMEOUT);
    const out: Record<string, string> = {};
    const prices = r.prices;
    if (typeof prices === 'object' && prices !== null) {
      for (const [id, v] of Object.entries(prices as Record<string, unknown>)) if (typeof v === 'string' && v) out[id] = v;
    }
    return out;
  }

  override async purchase(id: string, consumable: boolean): Promise<PurchaseResult> {
    if (!this.hasCapability('iap')) return { status: 'error', message: 'iap off' };
    // 同时只能买一件：上一件还在等（ask 发现有人在等会直接回空），按失败算
    if (this.waiting.has(EV.buy)) return { status: 'error', message: 'busy' };
    const r = await this.ask(EV.buy, { id, consumable }, BUY_TIMEOUT);
    const message = typeof r.message === 'string' ? r.message : '';
    if (r.status === 'ok' && typeof r.orderId === 'string' && r.orderId) return { status: 'ok', orderId: r.orderId };
    if (r.status === 'cancel' || r.status === 'pending') return { status: r.status, message };
    // 超时也按失败：真付了钱的话原生下次启动（或到账时）会走 game.iapLate 补发
    return { status: 'error', message: message || 'no reply' };
  }

  override finishPurchase(orderId: string, consumable: boolean): void {
    if (!orderId || !this.hasCapability('iap')) return;
    native.jsbBridgeWrapper.dispatchEventToNative(EV.finish, JSON.stringify({ orderId, consumable }));
  }

  override async restorePurchases(): Promise<string[] | null> {
    if (!this.hasCapability('iap')) return null;
    const r = await this.ask(EV.restore, {}, RESTORE_TIMEOUT);
    if (r.ok !== true || !Array.isArray(r.ids)) return null;
    return r.ids.filter((x): x is string => typeof x === 'string');
  }

  override loadData(key: string): string {
    const v: unknown = sys.localStorage.getItem(PREFIX + key);
    return typeof v === 'string' ? v : '';
  }

  override saveData(key: string, value: string): void {
    sys.localStorage.setItem(PREFIX + key, value);
  }

  override needsAge(): boolean {
    return this.ageBand === '';
  }

  override setAge(band: AgeBand): void {
    this.ageBand = band;
    this.saveData('age', band);
    native.jsbBridgeWrapper.dispatchEventToNative(EV.age, JSON.stringify({ age: band }));
  }

  override hasCapability(cap: Capability): boolean {
    // 隐私选项是广告的同意设置，没有广告就不要
    if (cap === 'ads') return this.hasAds();
    if (cap === 'banner') return this.hasAds() && adUnits(this.cfg as PlatformConfig, this.id).banner !== '';
    // 隐私选项入口：有广告、而且 UMP 说这个用户需要（欧洲等地）才出；原来有广告就出，点了可能没反应
    if (cap === 'privacy_options') return this.hasAds() && this.privacyRequired;
    // 隐私政策和有没有广告无关，一直要有（苹果 5.1.1、Google Play 用户数据政策）
    if (cap === 'privacy_policy') return !!this.cfg?.privacyPolicy;
    if (cap === 'terms') return !!this.cfg?.terms;
    if (cap === 'rate') return this.storeUrl() !== '';
    // 应用内评价：只有 Android 的原生桥接了 game.review（GameBridge.java）；iOS 的 GameBridge.mm 还没接
    if (cap === 'review') return this.id === 'android';
    // 广告测试页：入口只在测试模式里出（devtools/testMode.ts），上架包也能看原生广告状态
    if (cap === 'ad_test') return this.hasAds();
    if (cap === 'cloud_save') return (this.id === 'ios' ? this.cfg?.cloud?.ios : this.cfg?.cloud?.android) === true;
    if (cap === 'iap') return this.cfg?.iap === true;
    return cap === 'share' || cap === 'vibrate';
  }

  override adStatus(): string[] {
    const unit = this.cfg ? adUnits(this.cfg, this.id).rewarded : '';
    const lines = [
      `SDK ${this.started ? '已启动' : '未启动'} · 同意 ${this.denied ? '拿不到（consent:false）' : '正常'} · 激励视频 ${this.ready ? '已拉到' : '没拉到'}`,
      `激励视频广告位 ${unit.includes('3940256099942544') ? '（Google 测试位）' : ''}${unit || '（没配）'}`,
    ];
    if (this.lastFail.size === 0) lines.push('还没有失败记录');
    for (const [f, m] of this.lastFail) lines.push(`${f} 失败：${m}`);
    return lines;
  }

  private hasAds(): boolean {
    return !this.off && this.cfg !== null && adUnits(this.cfg, this.id).rewarded !== '';
  }

  override async openPrivacyOptions(): Promise<boolean> {
    // 表单要联网读，读不下来原生回 ok: false；用户在表单里停多久都行，等 10 分钟没回复按打不开算。
    // 已经打开着（连点了两下）：不再发，也不提示
    if (this.waiting.has(EV.privacy)) return true;
    const r = await this.ask(EV.privacy, {}, 600);
    return r.ok === true;
  }

  /** 这一端的商店页（game.json 生成）：Android 是 Play 商店详情页（系统会交给 Play 商店 App 打开），iOS 是 App Store 写评价页 */
  private storeUrl(): string {
    return (this.id === 'ios' ? this.cfg?.store?.ios : this.cfg?.store?.android) ?? '';
  }

  override openRating(): void {
    const url = this.storeUrl();
    if (url) sys.openURL(url);
  }

  override requestReview(): void {
    native.jsbBridgeWrapper.dispatchEventToNative(EV.review, '{}');
  }

  /** 用系统浏览器打开隐私政策网页 */
  override openPrivacyPolicy(lang = 'en'): void {
    if (this.cfg?.privacyPolicy) sys.openURL(legalUrl(this.cfg.privacyPolicy, lang));
  }

  override openTerms(lang = 'en'): void {
    if (this.cfg?.terms) sys.openURL(legalUrl(this.cfg.terms, lang));
  }

  /** 这次启动报过的脚本错误（信息 + 栈第一行）：同一个只报一次，最多 20 个（统计没资格时原生直接丢） */
  private errorsSent = new Set<string>();

  reportError(msg: string, stack: string): void {
    const key = `${msg}|${stack.split('\n')[0] ?? ''}`;
    if (this.errorsSent.has(key) || this.errorsSent.size >= 20) return;
    this.errorsSent.add(key);
    native.jsbBridgeWrapper.dispatchEventToNative(EV.error, JSON.stringify({ msg: msg.slice(0, 300), stack: stack.slice(0, 3000) }));
  }

  override contactEmail(): string {
    return this.cfg?.contactEmail ?? '';
  }

  override analyticsState(): { eligible: boolean; on: boolean; id: string } {
    return { ...this.analytics };
  }

  override setAnalyticsOptIn(on: boolean): void {
    this.saveData('analytics_off', on ? '' : '1');
    native.jsbBridgeWrapper.dispatchEventToNative(EV.analytics, JSON.stringify({ off: !on }));
  }
}

/** Analytics 的事件名、参数名：字母开头，字母数字下划线，最长 40 字；firebase_、google_、ga_ 开头的是保留的 */
function okName(name: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(name) && !/^(firebase_|google_|ga_)/.test(name);
}

function parse(arg: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(arg || '{}');
    return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
