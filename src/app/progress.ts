// 存档:打到第几关、每关几颗星、道具库存、设置。

import type { BoosterKind } from '../core/types.ts';
import type { AgeBand, Platform } from '../platform/types.ts';

const KEY = 'peck-pixel-save-v1';

/** 每种道具从第几关开始出现;第一次打到那一关时送 BOOSTER_GIFT 个,之后不自动补 */
export const BOOSTER_UNLOCK: Record<BoosterKind, number> = { slot: 3, grab: 4, barrage: 5, vacuum: 6 };
export const BOOSTER_GIFT = 3;
export const HINT_GIFT = 3;

declare const __APP_RELEASE__: boolean;
/**
 * 试玩开关:true = 所有关卡都能直接选(不影响存档里真实的进度)。
 * 只在网页试玩版和 QA 包里打开(方便抽测后面的关);正式包(npm run build:app -- --release)一律关。
 */
export const UNLOCK_ALL = !(typeof __APP_RELEASE__ === 'boolean' && __APP_RELEASE__);

export type Save = {
  /** 已解锁的最大关卡号 */
  unlocked: number;
  stars: Record<number, number>;
  /** 每关试了几次(通关 + 失败 + 重来) */
  attempts: Record<number, number>;
  boosters: Record<BoosterKind, number>;
  /** 已经送过的道具 */
  gifted: BoosterKind[];
  hints: number;
  /** 已经看过的说明卡 */
  seen: string[];
  muted: boolean;
  /** 关掉震动 */
  noVibrate: boolean;
  /** 年龄题的答案;'' = 还没问(之前不出广告、不收统计) */
  age: AgeBand | '';
  /** 上次领每日礼包是哪一天(本地日期 YYYY-MM-DD) */
  giftDay: string;
};

const fresh = (): Save => ({
  unlocked: 1,
  stars: {},
  attempts: {},
  boosters: { slot: 0, grab: 0, barrage: 0, vacuum: 0 },
  gifted: [],
  hints: HINT_GIFT,
  seen: [],
  muted: false,
  noVibrate: false,
  age: '',
  giftDay: '',
});

export class Progress {
  data: Save;
  private platform: Platform;

  constructor(platform: Platform) {
    this.platform = platform;
    let loaded: Partial<Save> = {};
    try {
      loaded = JSON.parse(platform.storage.get(KEY) ?? '{}') as Partial<Save>;
    } catch {
      // 存档坏了就当新玩家
    }
    this.data = { ...fresh(), ...loaded, boosters: { ...fresh().boosters, ...loaded.boosters } };
  }

  save(): void {
    this.platform.storage.set(KEY, JSON.stringify(this.data));
  }

  /** 进入一关:该送的道具送掉,记一次尝试 */
  enterLevel(id: number): void {
    for (const kind of Object.keys(BOOSTER_UNLOCK) as BoosterKind[]) {
      if (id >= BOOSTER_UNLOCK[kind] && !this.data.gifted.includes(kind)) {
        this.data.gifted.push(kind);
        this.data.boosters[kind] += BOOSTER_GIFT;
      }
    }
    this.data.attempts[id] = (this.data.attempts[id] ?? 0) + 1;
    this.save();
  }

  win(id: number, stars: number): void {
    this.data.stars[id] = Math.max(this.data.stars[id] ?? 0, stars);
    this.data.unlocked = Math.max(this.data.unlocked, id + 1);
    this.save();
  }

  /** 收藏册:通关过的关卡 */
  collected(id: number): boolean {
    return (this.data.stars[id] ?? 0) > 0;
  }

  canPlay(id: number): boolean {
    return UNLOCK_ALL || id <= this.data.unlocked;
  }
}
