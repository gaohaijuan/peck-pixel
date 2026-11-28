// 微信小游戏平台实现(骨架)。
// ⚠️ 这个文件还没有在微信开发者工具和真机上跑过:接口是照官方文档写的,只保证能编译、能打包。
// 第一次接微信时,按 docs/ARCHITECTURE.md 的“搬进微信”清单逐项验证,验证过的项把这段警告里对应的话删掉。
// 广告单元 ID、音频文件都还没有,见下面的 TODO。
// 图片染色用了 globalCompositeOperation 'multiply' / 'destination-in',也要在真机上确认支持。

import type { AdPlacement, Platform, PointerKind, SoundName } from './types.ts';

// 只声明用到的那一小部分 wx 接口,不引入整套类型包
type WxTouchEvent = { changedTouches: { clientX: number; clientY: number }[] };
type WxRewardedAd = {
  load(): Promise<void>;
  show(): Promise<void>;
  onClose(cb: (res: { isEnded: boolean }) => void): void;
  offClose(cb: (res: { isEnded: boolean }) => void): void;
};
declare const wx: {
  createCanvas(): HTMLCanvasElement;
  getSystemInfoSync(): { windowWidth: number; windowHeight: number; pixelRatio: number; safeArea?: { top: number; bottom: number } };
  getMenuButtonBoundingClientRect(): { left: number; bottom: number };
  onTouchStart(cb: (e: WxTouchEvent) => void): void;
  onTouchMove(cb: (e: WxTouchEvent) => void): void;
  onTouchEnd(cb: (e: WxTouchEvent) => void): void;
  onShow(cb: () => void): void;
  onHide(cb: () => void): void;
  getStorageSync(key: string): string;
  setStorageSync(key: string, value: string): void;
  createRewardedVideoAd(opt: { adUnitId: string }): WxRewardedAd;
  shareAppMessage(opt: { title: string; query: string }): void;
  vibrateShort(opt: { type: 'light' }): void;
  reportEvent?(event: string, props: Record<string, string | number | boolean>): void;
};
declare const requestAnimationFrame: (cb: (ms: number) => void) => number;

/** TODO(接微信时):在流量主后台建好激励视频广告单元,把 ID 填到这里 */
const AD_UNITS: Record<AdPlacement, string> = {
  undo: '',
  booster_slot: '',
  booster_grab: '',
  booster_barrage: '',
  booster_vacuum: '',
  hint: '',
};

export function createWechatPlatform(): Platform {
  const canvas = wx.createCanvas();
  const info = wx.getSystemInfoSync();
  const capsule = wx.getMenuButtonBoundingClientRect();
  canvas.width = Math.round(info.windowWidth * info.pixelRatio);
  canvas.height = Math.round(info.windowHeight * info.pixelRatio);
  const ads = new Map<AdPlacement, WxRewardedAd>();

  const touch = (kind: PointerKind, cb: (kind: PointerKind, x: number, y: number) => void) => (e: WxTouchEvent) => {
    const t = e.changedTouches[0];
    if (t) cb(kind, t.clientX, t.clientY);
  };

  return {
    name: 'wechat',
    canvas,
    size: () => ({ w: info.windowWidth, h: info.windowHeight, dpr: info.pixelRatio }),
    safeArea: () => ({
      top: capsule.bottom + 6,
      bottom: info.safeArea ? info.windowHeight - info.safeArea.bottom : 0,
      capsuleLeft: capsule.left,
    }),
    onPointer(cb) {
      wx.onTouchStart(touch('down', cb));
      wx.onTouchMove(touch('move', cb));
      wx.onTouchEnd(touch('up', cb));
    },
    onResize() {
      // 小游戏窗口大小不会变
    },
    onVisibility(cb) {
      wx.onShow(() => cb(true));
      wx.onHide(() => cb(false));
    },
    frame: (cb) => void requestAnimationFrame(cb),
    storage: {
      get: (key) => wx.getStorageSync(key) || null,
      set: (key, value) => wx.setStorageSync(key, value),
    },
    audio: {
      // TODO(接微信时):小游戏没有 WebAudio 合成,用 wx.createInnerAudioContext() 播放音频文件
      play: (_name: SoundName) => {},
      setMuted: () => {},
    },
    showRewarded(placement) {
      const adUnitId = AD_UNITS[placement];
      if (!adUnitId) return Promise.resolve(true); // 还没配广告单元:先放行,不卡流程
      let ad = ads.get(placement);
      if (!ad) {
        ad = wx.createRewardedVideoAd({ adUnitId });
        ads.set(placement, ad);
      }
      const video = ad;
      return new Promise((resolve) => {
        const done = (res: { isEnded: boolean }) => {
          video.offClose(done);
          resolve(!!res?.isEnded);
        };
        video.onClose(done);
        video.show().catch(() =>
          video
            .load()
            .then(() => video.show())
            .catch(() => {
              video.offClose(done);
              resolve(false);
            }),
        );
      });
    },
    share: (levelId) => wx.shareAppMessage({ title: `这一关我过了,你来试试`, query: `level=${levelId}` }),
    track: (event, props) => wx.reportEvent?.(event, props ?? {}),
    vibrate: () => wx.vibrateShort({ type: 'light' }),
  };
}
