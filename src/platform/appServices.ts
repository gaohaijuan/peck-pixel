// App 壳(安卓 / 苹果)里统计和广告的纯逻辑。
// 不碰 Capacitor、不碰浏览器,方便在 node 里测试;真正调插件的是 capacitor.ts。

import type { AdResult, AgeBand } from './types.ts';

export type { AgeBand };

/** Firebase Analytics 的限制:参数名不超过 40 个字、字符串值不超过 100 个字、一个事件最多 25 个参数 */
const MAX_PARAM_KEY = 40;
const MAX_PARAM_VALUE = 100;
const MAX_PARAMS = 25;

/**
 * 把游戏里的打点属性改成 Firebase 能收的样子。
 * 布尔值 Firebase 不认,改成 1 / 0;过长的名字和字符串截断;超过 25 个的参数丢掉。
 */
export function toAnalyticsParams(props: Record<string, string | number | boolean> = {}): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  let n = 0;
  for (const [rawKey, value] of Object.entries(props)) {
    if (n >= MAX_PARAMS) break;
    const key = rawKey.slice(0, MAX_PARAM_KEY);
    if (typeof value === 'boolean') out[key] = value ? 1 : 0;
    else if (typeof value === 'number') {
      if (!Number.isFinite(value)) continue;
      out[key] = value;
    } else out[key] = String(value).slice(0, MAX_PARAM_VALUE);
    n++;
  }
  return out;
}

/** 激励视频要用到的插件能力。capacitor.ts 用 AdMob 插件实现,测试里用假的 */
export interface RewardedBackend {
  /** 加载一条广告;失败就 reject */
  load(): Promise<void>;
  /** 放出来。用户拿到奖励就 resolve(true),中途关掉或放不出来就 resolve(false)。拿到奖励后要等广告关掉才 resolve */
  show(): Promise<boolean>;
}

/**
 * 激励视频的流程:提前加载一条,点了就放;放完马上再加载下一条。
 * 没加载好时现场加载,加载失败返回 false(界面会提示“广告还没准备好”)。
 */
export function createRewardedRunner(backend: RewardedBackend) {
  let ready = false;
  let loading: Promise<boolean> | null = null;
  let showing = false;

  const preload = (): Promise<boolean> => {
    if (ready) return Promise.resolve(true);
    loading ??= backend.load().then(
      () => {
        loading = null;
        ready = true;
        return true;
      },
      () => {
        loading = null;
        return false;
      },
    );
    return loading;
  };

  const show = async (): Promise<AdResult> => {
    if (showing) return 'closed'; // 前一条还在放:这次点击不算
    showing = true;
    try {
      if (!(await preload())) return 'none';
      ready = false; // 一条广告只能放一次
      return (await backend.show().catch(() => false)) ? 'earned' : 'closed';
    } finally {
      showing = false;
      void preload();
    }
  };

  return { preload, show, isReady: () => ready };
}

// ───────── 年龄分流、广告资格、统计资格(技能 07 第 2–3 节、08 第 2 节;纯函数,有测试) ─────────


/** UMP 写下的 TCF 状态:gdprApplies 1 = 适用,0 = 不适用,-1 = 还没有;purpose1 = 第 1 项用途(存储和访问设备信息)已同意 */
export type Tcf = { gdprApplies: number; purpose1: boolean };

/** 广告走哪条路:未答不请求;未满 18(12 岁及以下、13–17)一律儿童待遇(CHILD + G),不分地区;18+ 成人路径 */
export function adPath(age: AgeBand | null): 'none' | 'child' | 'adult' {
  if (!age) return 'none';
  return age === 'adult' ? 'adult' : 'child';
}

/** SDK 读回来的请求配置对不对:儿童要 CHILD + G,成人不设年龄待遇、分级上限 T。不对就不初始化不加载 */
export function audienceMatches(path: 'child' | 'adult', back: { child: boolean; rating: string }): boolean {
  return path === 'child' ? back.child && back.rating === 'G' : !back.child && back.rating === 'T';
}

/**
 * 成人路径能不能加载广告:UMP 说 canRequestAds,而且 GDPR 适用时 TCF 第 1 项已同意。
 * 儿童路径不走这条(GDPR 地区没有同意也照常请求,谷歌出“有限广告”)。
 */
export function adultCanLoad(canRequestAds: boolean, tcf: Tcf): boolean {
  return canRequestAds && (tcf.gdprApplies !== 1 || tcf.purpose1);
}

/**
 * 统计开不开:未答、未满 18、地区还没判出来一律不收;18+ 在欧洲经济区/英国/瑞士以外自动开(analytics_storage 由我们设成允许),
 * 欧洲跟随 UMP 同意模式(我们不设成允许;第 1 项被拒时设成拒绝)。
 * storage:'grant' = 我们设允许,'deny' = 我们设拒绝,'ump' = 交给 UMP,不动。
 */
export function analyticsPlan(age: AgeBand | null, tcf: Tcf): { enabled: boolean; storage: 'grant' | 'deny' | 'ump' } {
  if (age !== 'adult') return { enabled: false, storage: 'deny' };
  // UMP 还没判出来(没网、第一次请求失败):先不开,判出来再说
  if (tcf.gdprApplies < 0) return { enabled: false, storage: 'deny' };
  if (tcf.gdprApplies === 1) return { enabled: true, storage: tcf.purpose1 ? 'ump' : 'deny' };
  return { enabled: true, storage: 'grant' };
}
