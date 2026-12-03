// 云存档（docs/01 4.13）：iOS 是 iCloud，Android 是 Play 游戏的存档，微信是云开发数据库；怎么读写在平台层（cloudLoad / cloudSave）。
// 选哪一份是 core/meta/cloud.ts 的规则：关数高的赢，一样时存得晚的赢。全自动，界面上没有入口。
//
// 什么时候和云端比：启动时（加载页里最多等 bootWait 秒）、切回前台（离上次比过 resumeGap 秒以上）、iCloud 说别的设备改了。
// 什么时候传：这一次启动和云端比过、定下来用本机的以后，存档每变一次攒 uploadDelay 秒传一次；切到后台马上传。
// 没比过（读不到云端：没登录、断网）就一直不传：新装的游戏没联网时玩的第 1 关不能盖掉云端第 50 关。
// 试玩模式（存档另放的那份）不碰云端。
import * as Cloud from '../core/meta/cloud';
import type { EconomyConfig, ShellUiConfig } from '../core/config';
import type { PlatformBase } from '../platform/platformBase';
import { now } from './clock';
import { clearRun } from './run';
import type { Save } from './save';

/** 本机记着上一次和云端同步到的那份的 savedAt（设备自己的，不进存档） */
const META_KEY = 'cloud';

export class CloudSync {
  readonly enabled: boolean;
  /** 这一次启动和云端比过了，可以往上传 */
  private pulled = false;
  /** 上一次和云端一致的那份的 savedAt（-1 = 这台设备还没同步过） */
  private syncedAt = -1;
  /** 上一次比完的时刻（秒） */
  private pulledAt = -Infinity;
  /** 读云端、比较（同时只有一次）；和上传不同时进行：传到一半的旧存档不能在换成云端那份之后才落到云端 */
  private syncing: Promise<void> | null = null;
  private uploading: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  /**
   * 现在能不能把存档换成云端那份（Boot 接上：不在局内、结算页，也没有弹窗开着）。
   * 不能换时这一次的结果丢掉，也不往上传，等下次切回前台再比
   */
  canReplace: () => boolean = () => true;
  /** 换成了云端那份以后调（Boot 进了首页后接上：提示「已读取云端进度」、重画当前页）。接上之前换的记在 replacedEarly，Boot 进首页时提示 */
  onReplaced: () => void = () => (this.replacedEarly = true);
  replacedEarly = false;
  /** 加载页里（启动时等云端的那几秒）：还没有界面，换存档不用看 canReplace */
  private booting = true;

  constructor(
    private readonly platform: PlatformBase,
    private readonly save: Save,
    private readonly eco: EconomyConfig,
    private readonly cfg: ShellUiConfig['cloud'],
    trial: boolean,
  ) {
    this.enabled = !trial && platform.hasCapability('cloud_save');
    if (!this.enabled) return;
    try {
      const m = JSON.parse(platform.loadData(META_KEY) || '{}') as { at?: unknown };
      if (typeof m.at === 'number') this.syncedAt = m.at;
    } catch {
      /* 没有或者坏了：当没同步过 */
    }
    save.onWritten = () => this.schedule();
    platform.onCloudChange = () => void this.sync();
  }

  /** 启动时：和云端比一次，最多等 bootWait 秒（等不到先进游戏，结果回来时按 canReplace 决定换不换） */
  async boot(): Promise<void> {
    if (!this.enabled) return;
    const wait = new Promise<void>((r) => setTimeout(r, this.cfg.bootWait * 1000));
    await Promise.race([this.sync(), wait]);
    this.booting = false;
  }

  /** 切回前台：离上次比过够久了就再比一次（换设备玩了一会儿再回来） */
  resume(): void {
    if (this.enabled && now() - this.pulledAt >= this.cfg.resumeGap) void this.sync();
  }

  /** 切到后台：马上传（被系统杀掉前把最后的进度带上去） */
  flush(): void {
    if (!this.enabled) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    void this.upload();
  }

  /** 和云端比一次；同时只比一次 */
  sync(): Promise<void> {
    if (!this.enabled) return Promise.resolve();
    if (!this.syncing) {
      this.syncing = this.pull().finally(() => {
        this.syncing = null;
        // 比的时候存档又改了（那时不传）：攒一会儿传
        this.schedule();
      });
    }
    return this.syncing;
  }

  private async pull(): Promise<void> {
    if (this.uploading) await this.uploading;
    const text = await this.platform.cloudLoad();
    if (text === null) return; // 读不到：不知道云端有什么，先不传
    const cloud = Cloud.unpack(text);
    const choice = Cloud.choose(this.save.data, cloud, this.syncedAt >= 0);
    this.pulledAt = now();
    console.info('[云存档]', choice, cloud ? `云端第 ${cloud.level} 关` : '云端没有', `本机第 ${this.save.data.level} 关`);
    if (choice === 'skip') {
      this.pulled = false;
      return;
    }
    if (choice === 'same') {
      this.pulled = true;
      this.remember(this.save.data.savedAt);
      return;
    }
    if (choice === 'local') {
      // 本机这份就算和上次同步的一样也要传：云端被别的设备改成了关数低的、或者被清空了
      this.pulled = true;
      await this.upload(true);
      return;
    }
    // 换成云端那份：这时候不能换（正在打一关）就整个作废，下次再比
    if (!cloud || !(this.booting || this.canReplace())) {
      this.pulled = false;
      return;
    }
    // 这台设备上没打完的那一局的现场作废：存档已经不是那一份了
    clearRun();
    this.save.replace(Cloud.adopt(this.save.data, cloud, this.eco, this.save.codec));
    this.pulled = true;
    this.remember(cloud.at);
    this.onReplaced();
  }

  /** 存档写了：攒一会儿再传 */
  private schedule(): void {
    if (!this.pulled || this.timer || this.uploading || this.save.data.savedAt === this.syncedAt) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.upload();
    }, this.cfg.uploadDelay * 1000);
  }

  /** 传上去。force：比完定下来用本机的（这时正在比，存档和上次同步的一样也传） */
  private upload(force = false): Promise<void> {
    if (!this.pulled) return Promise.resolve();
    if (this.uploading) return this.uploading;
    if (!force && (this.syncing || this.save.data.savedAt === this.syncedAt)) return Promise.resolve();
    const at = this.save.data.savedAt;
    const text = Cloud.pack(this.save.data);
    this.uploading = this.platform
      .cloudSave(text)
      .then((ok) => {
        if (ok) this.remember(at);
      })
      .finally(() => {
        this.uploading = null;
        // 传的时候又改了、或者没传成：再攒一次
        this.schedule();
      });
    return this.uploading;
  }

  private remember(at: number): void {
    this.syncedAt = at;
    try {
      this.platform.saveData(META_KEY, JSON.stringify({ at }));
    } catch {
      /* 记不下来：下次启动当这台设备没同步过，关数一样时用云端的 */
    }
  }
}
