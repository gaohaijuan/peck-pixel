// 平台适配层。游戏本体(src/app、src/core)只认这个接口,不直接碰 window / document / wx。
// 网页版见 web.ts,微信小游戏见 wechat.ts,App 壳(安卓 / 苹果)见 capacitor.ts。以后接别的渠道(抖音)就再写一个实现。

export type SoundName = 'tap' | 'pick' | 'peck' | 'ice' | 'leave' | 'reveal' | 'zap' | 'win' | 'fail' | 'deny' | 'boom';

/** 震动强度:light = 点盒子、烟花;heavy = 过关那一下 */
export type Haptic = 'light' | 'medium' | 'heavy';

export type PointerKind = 'down' | 'move' | 'up';

/** 年龄题的三档:12 岁及以下 / 13–17 岁 / 18 岁及以上 */
/** 一次激励视频的结果 */
export type AdResult = 'earned' | 'closed' | 'none';

export type AgeBand = 'child' | 'teen' | 'adult';

/** 激励视频的位置。每加一个广告点就在这里加一个名字,方便后台按位置看收入。 */
export type AdPlacement = 'undo' | 'booster_slot' | 'booster_grab' | 'booster_barrage' | 'booster_vacuum' | 'hint' | 'ad_slot' | 'speed' | 'daily_gift';

export interface Platform {
  readonly name: 'web' | 'wechat' | 'app';
  /** 主画布。整个游戏只画在这一张画布上(微信小游戏没有 DOM)。 */
  readonly canvas: { width: number; height: number; getContext(type: '2d'): CanvasRenderingContext2D | null };
  /** 画面的逻辑尺寸(CSS 像素)和设备像素比 */
  size(): { w: number; h: number; dpr: number };
  /** 顶部要让开多少(刘海、状态栏);右上角还要给微信的胶囊按钮留位置 */
  safeArea(): { top: number; bottom: number; capsuleLeft: number };
  onPointer(cb: (kind: PointerKind, x: number, y: number) => void): void;
  onResize(cb: () => void): void;
  /** 切到后台 / 回到前台 */
  onVisibility(cb: (visible: boolean) => void): void;
  frame(cb: (ms: number) => void): void;
  /** 新建一张离屏画布(糖块、蚂蚁先画进去,每帧直接贴)。尺寸是实际像素 */
  createCanvas(w: number, h: number): { width: number; height: number; getContext(type: '2d'): CanvasRenderingContext2D | null };
  /** 读一张图(网页版和 App 版是打进包里的 data URL,微信版是包里的文件路径);读不到返回 null */
  loadImage(src: string): Promise<CanvasImageSource | null>;

  storage: {
    get(key: string): string | null;
    set(key: string, value: string): void;
  };
  audio: {
    play(name: SoundName): void;
    setMuted(muted: boolean): void;
  };
  /** 激励视频:看完 'earned';中途关掉 'closed';没有广告可放(没填充、没网、没资格)'none' */
  showRewarded(placement: AdPlacement): Promise<AdResult>;
  /** 分享某一关给朋友 */
  share(levelId: number): void;
  /** 数据打点(每关开始/通关/失败/每一步)。见 docs/ARCHITECTURE.md 的“数据”一节。 */
  track(event: string, props?: Record<string, string | number | boolean>): void;
  vibrate(kind?: Haptic): void;
  /** 用系统浏览器 / 邮件程序打开一个链接(隐私政策、用户协议、联系我们) */
  openUrl(url: string): void;
  /**
   * 年龄题答完(或老玩家启动时已答过)告诉平台:之前不初始化广告 SDK、不发统计。
   * 未满 18 一律儿童待遇广告、不收统计;18+ 走 UMP 同意(技能 07、08)。
   */
  setAudience(age: AgeBand): void;
  /** 隐私选项(谷歌 UMP):欧洲等地区要在设置里能重新打开同意表;available() 为 false 时设置里不显示这一项 */
  privacy: { available(): boolean; show(): Promise<void> };
}
