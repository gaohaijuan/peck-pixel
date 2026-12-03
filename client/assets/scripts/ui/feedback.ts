// 反馈链（docs/polish.md 第 4 节）：点击、拒绝、成功、大事件、连击、失败、过关各一套——音效钩子 + 震动（设置里能关）+ 震屏 + 停顿。
// “这一下多大”在 core/fx/feedback.ts 定（纯逻辑、有单测），画面、声音、震动按同一个大小走。
// 音效钩子：默认接 services/audio.ts（换声音只换 resources/audio 下的文件）；新游戏要接别的音频系统，setSoundHook 换掉即可。
import type { Node } from 'cc';
import { comboSpec, feedbackSpec, SOUND_GAP, type FeedbackKind, type FeedbackSpec } from '../core/fx/feedback';
import { buzz, sfx } from '../services/audio';
import * as fx from './fx';

export type SoundHook = (name: string, pitchStep: number, volume: number) => void;

/** 音名 → 实际播放：连击按半音升调，用 hit_0…hit_10 那一组（沿五声音阶升）近似 */
let soundHook: SoundHook = (name, step, volume) => {
  if (name === 'combo') sfx('hit', step, volume);
  else sfx(name, 0, volume);
};

export function setSoundHook(h: SoundHook): void {
  soundHook = h;
}

const lastAt = new Map<string, number>();

/** 播一个音效钩子（同一种音两次之间至少隔 SOUND_GAP 秒，密集触发不糊） */
export function sound(name: string | null, pitchStep = 0, volume = 1): void {
  if (!name) return;
  const t = Date.now() / 1000;
  const k = `${name}:${pitchStep}`;
  if (t - (lastAt.get(k) ?? -1) < SOUND_GAP) return;
  lastAt.set(k, t);
  soundHook(name, pitchStep, volume);
}

export function haptic(level: 0 | 1 | 2 | 3): void {
  if (level <= 0) return;
  buzz(level === 1 ? 'light' : level === 2 ? 'medium' : 'heavy');
}

/**
 * 播一次反馈：stage 是会被震的节点（局内的场地层）。返回这一下的规格（停顿多久等，调用方据此安排动画）
 */
export function feedback(kind: FeedbackKind, size = 0, stage: Node | null = null): FeedbackSpec {
  const spec = feedbackSpec(kind, size);
  play(spec, stage);
  return spec;
}

/** 连击第 n 下 */
export function comboFeedback(n: number, stage: Node | null): FeedbackSpec {
  const spec = comboSpec(n);
  play(spec, stage, Math.min(10, n - 1));
  return spec;
}

function play(spec: FeedbackSpec, stage: Node | null, step = 0): void {
  sound(spec.sound, step);
  haptic(spec.haptic);
  if (stage && spec.trauma > 0) fx.trauma(stage, spec.trauma);
}
