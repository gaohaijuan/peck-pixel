// 网页版平台实现。手机浏览器全屏;电脑上居中显示成一个竖屏。

import type { AdPlacement, Haptic, Platform, PointerKind, SoundName } from './types.ts';

/** 每个音效:[起始频率, 结束频率, 时长(秒), 波形, 音量]。先用合成音顶着,正式音效到了换成音频文件。 */
const VIBRATE_MS: Record<Haptic, number> = { light: 40, medium: 60, heavy: 120 };

const SOUNDS: Record<SoundName, [number, number, number, OscillatorType, number][]> = {
  tap: [[520, 520, 0.05, 'triangle', 0.12]],
  pick: [[380, 620, 0.1, 'triangle', 0.18]],
  peck: [[900, 620, 0.04, 'square', 0.035]],
  ice: [[1500, 2100, 0.06, 'triangle', 0.06]],
  leave: [[620, 940, 0.12, 'sine', 0.16]],
  reveal: [[500, 760, 0.12, 'sine', 0.14]],
  zap: [[240, 90, 0.09, 'sawtooth', 0.09]],
  deny: [[200, 150, 0.12, 'square', 0.07]],
  boom: [
    [240, 55, 0.22, 'triangle', 0.32],
    [1200, 300, 0.1, 'square', 0.05],
  ],
  win: [
    [523, 523, 0.12, 'triangle', 0.2],
    [659, 659, 0.12, 'triangle', 0.2],
    [784, 784, 0.12, 'triangle', 0.2],
    [1047, 1047, 0.3, 'triangle', 0.2],
  ],
  fail: [
    [392, 370, 0.18, 'triangle', 0.18],
    [330, 262, 0.35, 'triangle', 0.18],
  ],
};

export function createWebPlatform(canvas: HTMLCanvasElement): Platform {
  let muted = false;
  let ac: AudioContext | null = null;
  let lastPeck = 0;

  const size = () => {
    const h = window.innerHeight;
    const w = Math.min(window.innerWidth, Math.round(h * 0.62));
    return { w, h, dpr: Math.min(window.devicePixelRatio || 1, 3) };
  };
  const fit = () => {
    const { w, h, dpr } = size();
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  };
  fit();

  return {
    name: 'web',
    canvas,
    size,
    safeArea: () => ({ top: 0, bottom: 0, capsuleLeft: size().w }),
    onPointer(cb) {
      const send = (kind: PointerKind) => (e: PointerEvent) => {
        const r = canvas.getBoundingClientRect();
        cb(kind, e.clientX - r.left, e.clientY - r.top);
        e.preventDefault();
      };
      canvas.addEventListener('pointerdown', send('down'));
      canvas.addEventListener('pointermove', send('move'));
      canvas.addEventListener('pointerup', send('up'));
    },
    onResize(cb) {
      window.addEventListener('resize', () => {
        fit();
        cb();
      });
    },
    onVisibility(cb) {
      document.addEventListener('visibilitychange', () => cb(!document.hidden));
    },
    frame: (cb) => void requestAnimationFrame(cb),
    createCanvas(w, h) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    },
    loadImage: (src) =>
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      }),
    storage: {
      get: (key) => {
        try {
          return localStorage.getItem(key);
        } catch {
          return null;
        }
      },
      set: (key, value) => {
        try {
          localStorage.setItem(key, value);
        } catch {
          // 隐私模式下存不了,游戏照常进行,只是不记进度
        }
      },
    },
    audio: {
      play(name) {
        if (muted) return;
        try {
          ac ??= new AudioContext();
          if (ac.state === 'suspended') void ac.resume();
          // 搬的声音很密,限制一下频率,不然会糊成一片
          if (name === 'peck') {
            if (ac.currentTime - lastPeck < 0.045) return;
            lastPeck = ac.currentTime;
          }
          let t = ac.currentTime;
          for (const [f0, f1, dur, wave, vol] of SOUNDS[name]) {
            const osc = ac.createOscillator();
            const gain = ac.createGain();
            osc.type = wave;
            osc.frequency.setValueAtTime(f0, t);
            osc.frequency.linearRampToValueAtTime(f1, t + dur);
            gain.gain.setValueAtTime(vol, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
            osc.connect(gain).connect(ac.destination);
            osc.start(t);
            osc.stop(t + dur);
            t += dur;
          }
        } catch {
          // 没有声音设备
        }
      },
      setMuted: (m) => void (muted = m),
    },
    // 网页版没有接广告:直接算看完,方便试玩。上渠道时在各自的平台实现里接真广告。
    showRewarded: (_placement: AdPlacement) => Promise.resolve('earned' as const),
    share(levelId) {
      const url = `${location.origin}${location.pathname}?level=${levelId}`;
      void navigator.clipboard?.writeText(url);
    },
    track(event, props) {
      // 先留在本机,方便调试时看;接统计后台时换成上报
      const w = window as unknown as { __track?: unknown[] };
      (w.__track ??= []).push({ event, ...props, at: Date.now() });
    },
    // 马达不能调强度的手机(红米等)上 35ms 以下摸不出来,最短 40ms(技能 05 的实测)
    vibrate: (kind = 'light') => void navigator.vibrate?.(VIBRATE_MS[kind]),
    openUrl: (url) => void window.open(url, '_blank', 'noopener'),
    privacy: { available: () => false, show: async () => {} },
    setAudience: () => {},
  };
}
