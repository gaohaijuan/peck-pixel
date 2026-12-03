// 反馈链（docs/polish.md 第 4 节）：点击、成功、失败、连击各一套“这一下多大”的描述，粒子数、震屏、停顿、音调、震动都从它取，
// 保证画面、声音、震动描述同一个“事件大小”（Swink：对不上就显得小）。纯逻辑，界面层 ui/feedback.ts 照着播。

export type FeedbackKind = 'tap' | 'reject' | 'success' | 'big' | 'combo' | 'fail' | 'win';

export interface FeedbackSpec {
  /** 音效名（services/audio.ts 的 MAP；null = 不响） */
  sound: string | null;
  /** 播放速率（音调）：1 = 原调；连击按半音往上走 */
  pitch: number;
  /** 震动档：0 不震、1 轻、2 中、3 重（设置里关了就不震） */
  haptic: 0 | 1 | 2 | 3;
  /** 震屏创伤（0 = 不震） */
  trauma: number;
  /** 停顿（秒，hit-stop）：0 = 不停 */
  hitStop: number;
  /** 粒子数的倍数 */
  particles: number;
}

/** 一个半音的速率比 */
export const SEMITONE = 1.0594630943592953;

/**
 * 连击第 n 下（n 从 1 起）：粒子 ×(1 + 0.3n)、每下升一个半音（最多 maxSteps 个）、到 heavyAt 档加一次轻震和短停顿。
 * Peggle 的做法：每回合重置，约 1 秒没新命中就断
 */
export function comboSpec(n: number, maxSteps = 12, heavyAt = 5): FeedbackSpec {
  const k = Math.max(1, n);
  const heavy = k >= heavyAt;
  return {
    sound: 'combo',
    pitch: Math.pow(SEMITONE, Math.min(k - 1, maxSteps)),
    haptic: heavy ? 2 : 1,
    trauma: heavy ? Math.min(0.45, 0.18 + 0.04 * (k - heavyAt)) : 0,
    hitStop: heavy ? Math.min(0.1, 0.05 + 0.01 * (k - heavyAt)) : 0,
    particles: 1 + 0.3 * k,
  };
}

/** 各类事件的默认反馈（size：这一下有多大，0..1，比如消了几块 / 最多几块） */
export function feedbackSpec(kind: FeedbackKind, size = 0): FeedbackSpec {
  const s = Math.max(0, Math.min(1, size));
  switch (kind) {
    case 'tap':
      return { sound: 'tap', pitch: 1, haptic: 1, trauma: 0, hitStop: 0, particles: 0 };
    case 'reject':
      // 拒绝不惩罚：只摇被点的那个 + 红闪，不震整屏、不弹窗
      return { sound: 'error', pitch: 1, haptic: 1, trauma: 0, hitStop: 0, particles: 0 };
    case 'success':
      return { sound: 'pop', pitch: 1 + 0.08 * s, haptic: 1, trauma: 0, hitStop: 0, particles: 1 + s };
    case 'big':
      // 特殊块/道具触发：50–100 毫秒停顿 + 中震
      return { sound: 'blast', pitch: 1, haptic: 2, trauma: 0.3 + 0.25 * s, hitStop: 0.06 + 0.04 * s, particles: 2 + s };
    case 'combo':
      return comboSpec(Math.round(1 + s * 10));
    case 'fail':
      return { sound: 'lose', pitch: 1, haptic: 3, trauma: 0.65, hitStop: 0, particles: 0 };
    case 'win':
      return { sound: 'win', pitch: 1, haptic: 2, trauma: 0, hitStop: 0, particles: 3 };
  }
}

/** 同一种音效两次之间至少隔多久（秒），密集触发时限流，不然糊成噪音 */
export const SOUND_GAP = 0.045;

/** 频繁的音每次随机一点速率（0.94–1.06，约 ±1 个半音），避免机械重复；r 是 0..1 的随机数 */
export function jitterPitch(pitch: number, r: number, amount = 0.06): number {
  return pitch * (1 - amount + 2 * amount * r);
}
