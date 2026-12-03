// 正在打的主线关的现场（docs/01 4.2「中途关掉 App」）：走过步后每一步都写一份，App 被杀、系统回收后下次启动能接着打，不扣命。
// 和存档分开放（键 run）：每步都写，存档本身不用跟着整份重写。正常结束（过关、失败、主动离开）时清掉。
// 局面是玩法块给的快照（GameView.snapshot，可直接转 JSON），外壳不懂里面是什么；game 记是哪个玩法的，换了玩法旧现场作废。
import type { ComboSave } from '../core/meta/combo';
import { App } from './app';

/** 试玩模式（存档也另放）用另一个键 */
const key = (): string => (App.flags?.boost ? 'run_trial' : 'run');

export interface RunSave {
  v: 2;
  /** 玩法 id（GameRules.id） */
  game: string;
  level: number;
  /** 玩法的局面快照 */
  state: unknown;
  /** 这一局各技能用了几次、送的免费次数 */
  used: Record<string, number>;
  freebies: number;
  steps: number;
  combo?: ComboSave;
  /** 还没走第一步、只用了道具：道具已经扣了，被关掉后要能接着打；存档里没有 playing（不算开局，不扣命） */
  fresh?: boolean;
  /** 局内时钟（秒）：只记打过的时间 */
  clock?: number;
  /** 复活过几次 */
  revives?: number;
}

export function readRun(): RunSave | null {
  try {
    const text = App.platform.loadData(key());
    if (!text) return null;
    const r = JSON.parse(text) as RunSave;
    return r && r.v === 2 && typeof r.level === 'number' && r.state !== undefined && r.game === App.rules.id ? r : null;
  } catch {
    return null;
  }
}

/** 写过几次现场（clearRunLater 用它认出「清的时候已经是新的一局了」） */
let runWrites = 0;

export function writeRun(r: RunSave): void {
  runWrites++;
  try {
    App.platform.saveData(key(), JSON.stringify(r));
  } catch (e) {
    // 写不进去（存储满了）：这一局照常打，只是被杀后不能续
    console.warn('续局现场写不进去', e);
  }
}

/** 启动时有一局能续：存档说有一局没打完（playing）而且现场对得上；或者现场是 fresh */
export function pendingRun(): RunSave | null {
  const lv = App.save.data.playing;
  const r = readRun();
  if (!r) return null;
  if (lv) return r.level === lv ? r : null;
  return r.fresh ? r : null;
}

export function clearRun(): void {
  try {
    App.platform.saveData(key(), '');
  } catch {
    // 清不掉也没关系：启动时按存档的 playing 核对，对不上就不用
  }
}

/** 一局结束：等存档写成功再清现场（主档写失败后马上重启时，现场还在就能接着打）；等的时候开了新局就不清了 */
export function clearRunLater(): void {
  const at = runWrites;
  App.save.afterWrite(() => {
    if (runWrites === at) clearRun();
  });
}
