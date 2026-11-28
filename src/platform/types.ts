// 平台适配层。游戏本体(src/app、src/core)只认这个接口,不直接碰 window / document / wx。
// 网页版见 web.ts,微信小游戏见 wechat.ts。以后接别的渠道(抖音、App 壳)就再写一个实现。

export type SoundName = 'tap' | 'pick' | 'peck' | 'ice' | 'leave' | 'reveal' | 'zap' | 'win' | 'fail' | 'deny';

export type PointerKind = 'down' | 'move' | 'up';

/** 激励视频的位置。每加一个广告点就在这里加一个名字,方便后台按位置看收入。 */
export type AdPlacement = 'undo' | 'booster_slot' | 'booster_grab' | 'booster_barrage' | 'booster_vacuum' | 'hint';

export interface Platform {
  readonly name: 'web' | 'wechat';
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

  storage: {
    get(key: string): string | null;
    set(key: string, value: string): void;
  };
  audio: {
    play(name: SoundName): void;
    setMuted(muted: boolean): void;
  };
  /** 激励视频:看完返回 true,中途关掉或没有广告返回 false */
  showRewarded(placement: AdPlacement): Promise<boolean>;
  /** 分享某一关给朋友 */
  share(levelId: number): void;
  /** 数据打点(每关开始/通关/失败/每一步)。见 docs/ARCHITECTURE.md 的“数据”一节。 */
  track(event: string, props?: Record<string, string | number | boolean>): void;
  vibrate(): void;
}
