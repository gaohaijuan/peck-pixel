// 全局服务的入口：平台、配置、存档。启动时 Boot 调 App.start()，之后界面层从这里取。
import type { Capability, PlatformBase } from '../platform/platformBase';
import { createPlatform } from '../platform/index';
import * as Features from '../core/meta/features';
import * as Meta from '../core/meta/meta';
import { now, today } from './clock';
import { Config } from './config';
import { LaunchFlags, parseLaunch } from './launch';
import { CloudSync } from './cloud';
import { Save } from './save';
import { clearRun, pendingRun } from './run';
import type { GameRules, GameSaveCodec, LevelBase } from '../core/gameplay';

/** 平台初始化（只做一次；失败了清掉，加载页重试时再来） */
let platformReady: Promise<PlatformBase> | null = null;

export class App {
  static platform: PlatformBase;
  static config: Config;
  static save: Save;
  static cloud: CloudSync;
  static flags: LaunchFlags;
  /** 玩法块的规则层和存档编解码（Boot 从 game/index.ts 交进来；服务层不直接 import 玩法块，分层只向下） */
  static rules: GameRules<LevelBase, unknown, unknown>;
  static codec: GameSaveCodec;

  /** 玩法块要另外读的配置（config/game/<玩法 id>/<名字>.json，比如排序玩法的出题参数 gen） */
  static gameFiles: string[] = [];

  static useGame(rules: GameRules<LevelBase, unknown, unknown>, codec: GameSaveCodec, files: string[] = []): void {
    App.rules = rules;
    App.gameFiles = files;
    App.codec = codec;
  }

  /**
   * 能点开的最高一关：平时是存档进度；试玩模式（./run.sh 不带 real）所有关都能点开，进度本身不改
   * （run.sh 里所有关卡都解锁）
   */
  static reach(): number {
    return App.flags.boost ? Math.max(App.save.data.level, App.config.levelCount) : App.save.data.level;
  }

  /**
   * 按关号开放的东西（功能入口、技能、收藏册）拿哪一关来比：平时是 level（默认存档进度）；
   * 试玩模式（./run.sh 不带 real）全部开放，进度本身不改
   */
  static unlockLevel(level = App.save.data.level): number {
    return App.flags.boost ? Number.MAX_SAFE_INTEGER : level;
  }

  /** 功能开没开：按存档进度；试玩模式下全部开着 */
  static featureOpen(f: string): boolean {
    return Features.isUnlocked(App.config.eco, f, App.unlockLevel());
  }

  /** 布置小空间的总开关（game.json 的 decor → platform.json；Boot 读完平台配置后设）：关着时主页没有入口、过关不提示 */
  static decorOn = true;

  /** 布置小空间有没有（总开关开着 + 配了空间）；开没开放另看 featureOpen('decor') */
  static hasDecor(): boolean {
    return App.decorOn && App.config.decor.spaces.length > 0;
  }

  /** 只把平台建好（加载页要先知道用哪种语言：配置下载失败时重试页也要按玩家的语言写） */
  static async startPlatform(): Promise<void> {
    if (!platformReady) {
      platformReady = (async () => {
        const p = createPlatform();
        await p.init();
        return p;
      })();
      platformReady.catch(() => (platformReady = null));
    }
    App.platform = await platformReady;
  }

  static async start(): Promise<void> {
    // 平台只建、只初始化一次：加载页重试这一步（比如后面的配置没读下来）时不再新建平台、重复向原生注册监听和初始化广告
    await App.startPlatform();
    App.flags = parseLaunch(App.platform.launchQuery());
    App.config = new Config(App.rules, App.gameFiles);
    await App.config.load();
    // 每日任务：平台没有对应能力的不进池子（如分享；cap 为 ads 的「看广告」在这一版没有广告时不进，docs/01）
    const tasks = App.config.eco.tasks;
    if (tasks) tasks.pool = tasks.pool.filter((t) => t.cap === undefined || App.platform.hasCapability(t.cap as Capability));
    App.save = new Save(App.platform);
    App.save.load(App.config.eco, App.flags, App.codec);
    // 第一次打开的那天（新玩家插屏保护，docs/01 第 7 节）
    if (App.save.data.installDay < 0) {
      App.save.data.installDay = today();
      App.save.write();
    }
    // 上次走过步后 App 被关掉了：现场存着就留给主页问「接着打吗」（不扣命）；现场没有、对不上，按中途离开扣命（docs/01 4.2）
    if (App.save.data.playing && !pendingRun()) {
      Meta.settleAbandoned(App.save.data, App.config.eco, now());
      clearRun();
      App.save.write();
    }
    // 云存档（docs/01 4.13）：和云端比一次，最多等几秒；云端的进度更多就换成云端那份（这台设备没打完的那一局作废）
    App.cloud = new CloudSync(App.platform, App.save, App.config.eco, App.config.ui.cloud, App.flags.boost);
    await App.cloud.boot();
  }
}
