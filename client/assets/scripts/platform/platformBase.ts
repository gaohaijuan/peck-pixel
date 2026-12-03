// 平台能力接口，见 docs/04 第 5 节。wx / tt / FBInstant / 原生调用只许出现在 platform/ 里，
// 业务代码只认这个接口，功能差异一律用 hasCapability 判断，不按平台 id 分支（CLAUDE.md 硬性约束 4）。
import { DEBUG } from 'cc/env';

export type AdResult = 'done' | 'skipped' | 'unavailable';

export interface Profile {
  nickname: string;
  /** 头像图片地址；空串 = 用默认头像 */
  avatar: string;
}

export interface RankEntry {
  name: string;
  avatar: string;
  score: number;
}

/** 平台能力名 */
/** ads：这一版有广告（game.json 的 ads.enabled、配了广告位、包里有广告 SDK）；没有时看广告的入口整个隐藏；有但暂时拉不到广告（adsAvailable 为假）时入口也不出现（docs/01） */
/** health_notice：加载页显示健康游戏忠告（中国大陆上线的版本，即微信版） */
/** privacy_policy：设置里有「隐私政策」，点了打开 game.json 的 privacyPolicy 网页（只有 App；微信小游戏打不开网页，不放这个入口） */
/** banner：这一版配了横幅广告位（和有没有填充无关，界面按它决定留不留横幅的位置） */
/** review：能在游戏里请求商店的应用内评价（Android 的 Play In-App Review，docs/01 4.20） */
/** cloud_save：这一版有云存档（iOS 的 iCloud、Android 的 Play 游戏存档、微信的云开发数据库，game.json 里配好了才有，docs/01 4.13） */
export type Capability = 'ads' | 'banner' | 'cloud_save' | 'health_notice' | 'iap' | 'sidebar' | 'add_to_desktop' | 'friend_rank' | 'share' | 'vibrate' | 'ad_test' | 'privacy_options' | 'privacy_policy' | 'terms' | 'rate' | 'review';

export type VibrateKind = 'light' | 'medium' | 'heavy';

/**
 * 一次购买的结果（docs/06 内购一节）：ok 带订单号（发完货再 finishPurchase）；cancel = 玩家自己取消；
 * pending = 等家长批准 / 慢速支付（以后到账时走 onPurchaseLate）；error = 失败（没网、商店不可用、商品没上架）
 */
export type PurchaseResult = { status: 'ok'; orderId: string } | { status: 'cancel' | 'pending' | 'error'; message?: string };

/** 年龄题的答案（docs/06 第 4 节）：12 岁及以下、13–15、16–17、18 及以上、暂不回答 */
export type AgeBand = 'u12' | '13_17' | '18';
export const AGE_BANDS: AgeBand[] = ['u12', '13_17', '18'];

/** 屏幕上的一块区域，单位是平台的窗口坐标（微信是逻辑像素），附窗口宽高，界面层自己换算成设计单位 */
export interface WindowRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  windowWidth: number;
  windowHeight: number;
}

export abstract class PlatformBase {
  abstract readonly id: string;

  /**
   * 开发版：编辑器预览和调试构建（cc/env 的 DEBUG），也就是 ./run.sh 打的包。./package.sh 打的包都是正式构建，不算开发版——
   * 微信上传后的开发版、体验版也不算（打包的都要隐藏，体验版、审核时不能露出来）。
   * 开发版才有的东西（难度调试页等，devtools/）按它显示（只在开发版里显示，代码保留）
   */
  isDevBuild(): boolean {
    return DEBUG;
  }

  async init(): Promise<void> {}

  /** 激励视频。必须完整看完才返回 done */
  async showRewarded(_placement: string): Promise<AdResult> {
    return 'unavailable';
  }

  /** 插屏。真的播出来了返回 true（没拉到、播放失败返回 false，这时不记频控） */
  async showInterstitial(_placement: string): Promise<boolean> {
    return false;
  }

  showBanner(_placement: string): void {}

  hideBanner(): void {}

  /** 广告能不能用变了（拉到了、播完要重新拉、改了同意）时调：界面层在启动时接上，重画当前页 */
  onAdsChange: () => void = () => undefined;

  /**
   * 年龄题（docs/06 第 4 节）：这个平台要先问年龄才能决定广告和统计、而且还没问过时返回 true。
   * 网页试玩不问（没有广告 SDK、统计只打在控制台）
   */
  needsAge(): boolean {
    return false;
  }

  /** 记下年龄题的答案（存在本机），由原生按年龄和地区决定能不能放广告、开统计 */
  setAge(_band: AgeBand): void {}

    /** 广告当前能不能用；不能用时界面要降级（改金币支付或隐藏入口，docs/01） */
  adsAvailable(): boolean {
    return false;
  }

  /** 头像昵称；拒绝授权时返回 null（界面用默认头像和随机昵称） */
  async getProfile(): Promise<Profile | null> {
    return null;
  }

  /** 好友周榜（不含自己）。平台不支持时返回空，排行页只显示过关目标 */
  async getRankList(_board: string): Promise<RankEntry[]> {
    return [];
  }

  /** 本地存档读写 */
  loadData(_key: string): string {
    return '';
  }

  saveData(_key: string, _value: string): void {}

  /**
   * 云存档：读回云端那一份（hasCapability('cloud_save') 时才调）。云端还没有返回 ''；读不到（没登录、没网、超时）返回 null，
   * 这时调用方不往上传（不知道云端有什么，不能盖掉）
   */
  async cloudLoad(): Promise<string | null> {
    return null;
  }

  /** 云存档：整份写上去，写成了返回 true */
  async cloudSave(_text: string): Promise<boolean> {
    return false;
  }

  /** 云端被别的设备改了（iCloud 推过来的）：services/cloud.ts 接上，再比一次 */
  onCloudChange: () => void = () => undefined;

  /** 调起普通分享（不发奖励：微信禁止诱导分享，docs/01）。true 表示平台报告分享完成 */
  async share(_payload: Record<string, unknown>): Promise<boolean> {
    return false;
  }

  submitScore(_board: string, _value: number): void {}

  vibrate(_kind: VibrateKind): void {}

  track(_event: string, _params: Record<string, unknown> = {}): void {}

  /** 原生广告现在的状态（SDK、同意、拉没拉到、最近的失败错误码），广告测试页显示；没有就空 */
  adStatus(): string[] {
    return [];
  }

  /** 打开广告的隐私选项（欧洲等地的同意设置）；hasCapability('privacy_options') 时设置里才有入口。表单打不开返回 false（界面提示） */
  async openPrivacyOptions(): Promise<boolean> {
    return false;
  }

  /** 打开隐私政策（lang = 界面语言，中文打开中文版）；hasCapability('privacy_policy') 时设置里才有入口 */
  openPrivacyPolicy(_lang = 'en'): void {}

  /** 打开用户协议；hasCapability('terms') 时才有入口 */
  openTerms(_lang = 'en'): void {}

  /** 联系邮箱（设置 → 隐私与条款里显示），没有是空串 */
  contactEmail(): string {
    return '';
  }

  /**
   * 统计的状态（工作室基线第 33 条，用户层技能 game-studio-pipeline 08 第 2 节）：eligible = 按年龄、地区、同意有资格统计（这时设置里才出「数据统计」开关），
   * on = 现在真在统计（有资格且玩家没关），id = 统计 ID（Firebase 应用实例 ID，玩家要删除数据时报给我们；拿不到是空串）
   */
  analyticsState(): { eligible: boolean; on: boolean; id: string } {
    return { eligible: false, on: false, id: '' };
  }

  /** 玩家在设置里开关统计（存在本机）；关掉立即停（原生 setAnalyticsCollectionEnabled(false) + 同意全拒） */
  setAnalyticsOptIn(_on: boolean): void {}

  /** 打开商店的评分页；hasCapability('rate') 时设置里才有「给个好评」 */
  openRating(): void {}

  /** 请求一次应用内评价（docs/01 4.20）；弹不弹由商店决定，没有回复。hasCapability('review') 时才调 */
  requestReview(): void {}

  /**
   * 内购（hasCapability('iap') 时才调；Android Play Billing、iOS StoreKit，还没接）。
   * 商品的本地价格（id → 「US$4.99」「¥30」这种商店给好的写法）；拿不到的不在结果里，界面用参考价
   */
  async storePrices(_ids: string[]): Promise<Record<string, string>> {
    return {};
  }

  /** 买一件商品（consumable：消耗型，发完货要消耗掉才能再买） */
  async purchase(_id: string, _consumable: boolean): Promise<PurchaseResult> {
    return { status: 'error', message: 'iap not supported' };
  }

  /** 发完货告诉商店（Android 消耗 / 确认，iOS finishTransaction）；不调的话商店会退款或重发 */
  finishPurchase(_orderId: string, _consumable: boolean): void {}

  /** 恢复购买：商店里这个账号买过的非消耗型商品 id；查不到（没登录、没网）返回 null */
  async restorePurchases(): Promise<string[] | null> {
    return null;
  }

  /** 购买晚到（pending 的单批下来了、上次没发完货的单）：services/store.ts 启动时接上，发货 */
  onPurchaseLate: (id: string, orderId: string) => void = () => undefined;

  hasCapability(_cap: Capability): boolean {
    return false;
  }

  /**
   * 右上角平台自带的按钮（微信小游戏的「胶囊」：··· 和关闭），游戏的顶栏要让开它。没有返回 null
   */
  menuButton(): WindowRect | null {
    return null;
  }

  /**
   * 安全区（刘海、灵动岛、状态栏、底部手势条之外的区域）。返回 null = 用引擎的 sys.getSafeAreaRect()。
   * 调试平台用它模拟刘海屏
   */
  safeArea(): WindowRect | null {
    return null;
  }

  /** 这一端带的语言（game.json 的 languages，各平台 init 时按自己那份填好），第一个是认不出系统语言时的默认语言 */
  languages: string[] = ['zh_CN', 'en'];

  /** 系统语言，原样返回平台给的写法（zh-Hant-TW、zh_TW、ja-JP、en…），由 ui/i18n 的 matchLanguage 认；拿不到返回 '' */
  systemLanguage(): string {
    return '';
  }

  /** 启动参数：网页是地址栏的 ?level=65&autoplay=1，小游戏是启动 query */
  launchQuery(): Record<string, string> {
    return {};
  }
}
