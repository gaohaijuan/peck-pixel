// 存档读写。内容结构见 core/meta/playerData（core/meta/save.ts）：外壳块 + 玩法块（data.game），存在平台的本地存储里。
// 关键节点（过关、消费、领奖）调 write() 立即写本地；云存档在 services/cloud.ts（写成功后通知它，攒一会儿再传）。
import type { EconomyConfig } from '../core/config';
import type { GameSaveCodec } from '../core/gameplay';
import * as PlayerData from '../core/meta/playerData';
import type { SaveData } from '../core/meta/save';
import type { PlatformBase } from '../platform/platformBase';
import { now } from './clock';
import type { LaunchFlags } from './launch';

const KEY = 'save';
/** 试玩模式（调试构建、网址不带 real=1）的存档另放：试玩加满的金币、道具不会带进真实模式（同一个网址切 ?real=1） */
const TRIAL_KEY = 'save_trial';
/** 写失败后隔几秒再试一次 */
const RETRY_SECONDS = 5;

export class Save {
  data!: SaveData;
  private key = KEY;
  /** 上一次写进去的文本：内容没变就不改 savedAt（切后台这种没改东西的写档，不能让这份在云存档里显得更新） */
  private last = '';

  constructor(private readonly platform: PlatformBase) {}

  /** 玩法块的存档编解码（玩法自己的版本和迁移）：外壳读档时交给它 */
  codec: GameSaveCodec | undefined;

  load(eco: EconomyConfig, flags: LaunchFlags, codec?: GameSaveCodec): void {
    this.codec = codec;
    this.key = flags.boost ? TRIAL_KEY : KEY;
    const text = this.platform.loadData(this.key);
    let parsed: unknown = null;
    try {
      parsed = text !== '' ? JSON.parse(text) : null;
    } catch {
      console.warn('存档损坏，重新开始');
    }
    // 测试开发版不导入旧存档：版本不对就开新档（docs/09）
    this.data = PlayerData.load(parsed, eco, codec);
    this.last = JSON.stringify(this.data);
    if (flags.boost) this.applyBoost(flags, eco);
  }

  /** 换成另一份存档（云存档换成云端那份，services/cloud.ts）：马上写本地 */
  replace(data: SaveData): void {
    this.data = data;
    this.last = JSON.stringify(data);
    this.write();
  }

  /** 试玩模式：金币、生命和技能加满（每次启动补满，局内照样扣命，好测），可直接跳关。正式构建不会进这里（见 launch.ts） */
  private applyBoost(flags: LaunchFlags, eco: EconomyConfig): void {
    if (flags.level > 0) this.data.level = flags.level;
    this.data.lives.count = Math.max(this.data.lives.count, eco.lives.max);
    this.data.coins = Math.max(this.data.coins, 99999);
    for (const id of Object.keys(this.data.tools)) this.data.tools[id] = Math.max(this.data.tools[id], 99);
  }

  /** 写失败时调（Boot 接上提示）。存储满了、平台存储报错时不能把异常抛给调用方：过关时会卡在结算前 */
  onFail: (() => void) | null = null;
  /** 每次写成功后调（云存档接上：内容变了就攒一会儿传上去） */
  onWritten: (() => void) | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  /** 正在写不进去：同一次故障只提示一次，写成功一次才算故障结束 */
  private failing = false;

  /** 等下一次写成功再做的事（成功写盘 = 内存里的进度都落了地）：比如过关后清续局现场，要等主档写成了才能清 */
  private after: (() => void)[] = [];

  /** 下一次写成功后调 fn；写不成就一直等（后台每隔几秒重写，直到成功） */
  afterWrite(fn: () => void): void {
    this.after.push(fn);
  }

  /** 写本地。失败不抛：同一次故障只提示一次，后台每隔几秒再写，直到写成功（内存里的进度还在，奖励不会重复发） */
  write(): boolean {
    try {
      let text = JSON.stringify(this.data);
      if (text !== this.last) {
        this.data.savedAt = now();
        text = JSON.stringify(this.data);
      }
      this.platform.saveData(this.key, text);
      this.last = text;
      if (this.retry) {
        clearTimeout(this.retry);
        this.retry = null;
      }
      this.failing = false;
      for (const fn of this.after.splice(0)) fn();
      this.onWritten?.();
      return true;
    } catch (e) {
      console.error('存档写入失败', e);
      if (!this.failing) {
        this.failing = true;
        this.onFail?.();
      }
      if (!this.retry) {
        this.retry = setTimeout(() => {
          this.retry = null;
          this.write();
        }, RETRY_SECONDS * 1000);
      }
      return false;
    }
  }
}
