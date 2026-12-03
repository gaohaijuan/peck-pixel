// 启动：画布与相机 → 加载页 → 资源包（微信版从网上下）→ 平台、配置、存档 → 文案、字体、界面图 → 界面外壳 → 主页。
// 加载页见 docs/09：每一步按量占一段进度；哪步下载失败就停在那步，点「重试」从那步接着来。
// 唯一挂在场景里的脚本，界面全部由代码生成（docs/09）。
import { _decorator, Camera, Canvas, Color, Component, Game, Label, Layers, Node, ResolutionPolicy, UITransform, Widget, director, dynamicAtlasManager, game, macro, profiler, tween, view } from 'cc';
import { DEBUG } from 'cc/env';
// 玩法块：换玩法 = 换这一行 import（docs/gameplay-block.md）
import { gameplay } from './game/antsort/index';
import { PlayPage } from './pages/play';
import { ResultPage } from './pages/result';
import { HomePage } from './pages/home';
import { AdTestPage } from './pages/adtest';
import * as TestMode from './devtools/testMode';
import * as Qa from './devtools/qa';
import { PlatformDebug } from './platform/platformDebug';
import { mockAdView } from './ui/mockAd';
import { CollectPage } from './pages/collect';
import { DailyPage } from './pages/daily';
import { LevelsPage } from './pages/levels';
import { MapPage } from './pages/map';
import { profilePopup } from './pages/profile';
import { TasksPage } from './pages/tasks';
import { WheelPage } from './pages/wheel';
import { DecorPage } from './pages/decor';
import { ShopPage } from './pages/shop';
import * as Store from './services/store';
import { LockPage } from './pages/lock';
import { App } from './services/app';
import { initAudio, sfx, startMusic } from './services/audio';
import { today } from './services/clock';
import { language, loadStrings, matchLanguage, onLanguage, tr } from './ui/i18n';
import { applyTheme, fitLog, setTapSound, setThick } from './ui/kit';
import { useGameplay } from './ui/gameHost';
import { MotionTicker } from './ui/motion';
import { setTheme } from './ui/theme';
import * as Popups from './ui/popups';
import { livesPopup, settingsPopup, switchLanguage } from './ui/popups';
import { closeAllPopups, popupCount } from './ui/popup';
import { signInPopup } from './pages/signin';
import * as Flow from './pages/flow';
import { ensureResources, gameFrames, loadBootBundle, loadFont, loadFrames, rewardFrames, startupFrames } from './ui/res';
import { LoadingView } from './ui/loading';
import { loadPlatformConfig } from './platform/platformConfig';
import { Screen } from './ui/screen';
import { reportError, setErrorSink, ui } from './ui/shell';

const { ccclass } = _decorator;

/** 开局用哪种语言：设置里选过、并且这一端带这种语言就用它，否则按系统语言（docs/10 第 8 节） */
function startLanguage(): string {
  const langs = App.platform.languages;
  const saved = App.save.data.settings.lang;
  if (saved && langs.includes(saved)) return saved;
  return matchLanguage(App.platform.systemLanguage(), langs);
}

/**
 * 存档读出来之前加载页用的语言：上次记下的（平台存储里单独一条 lang，存档在配置之后才读得到），没有就按系统语言。
 * 配置下载失败时重试页就按它写（英文玩家断网看到的是英文）
 */
function bootLanguage(): string {
  const langs = App.platform.languages;
  const hint = App.platform.loadData('lang');
  if (hint && langs.includes(hint)) return hint;
  return matchLanguage(App.platform.systemLanguage(), langs);
}

/** 设计分辨率：750×1334 竖屏，适配宽度（docs/09） */
const DESIGN_WIDTH = 750;
const DESIGN_HEIGHT = 1334;

/** 加载失败后隔几秒自动再试（第 1、2、3 次……，最后一个一直用）；前 SILENT_RETRIES 次不出失败页。
 * 启动时还读不到配置（配置就在要下载的资源里），所以写在这里 */
const RETRY_WAIT = [1, 2, 4, 5];
const SILENT_RETRIES = 3;

@ccclass('Boot')
export class Boot extends Component {
  protected override onLoad(): void {
    guardTick();
    // 玩法块先登记：配置（关卡按玩法规则校验）、存档（玩法存档块）都要用
    useGameplay(gameplay);
    App.useGame(gameplay.rules, gameplay.saveCodec, gameplay.configFiles ?? []);
    // 合批（docs/polish.md 第 7 节，局内 ≤40 次绘制）：部件、元素、图标都是小图，打开动态图集把它们拼到一张大图上；
    // 字默认按位图缓存（kit.text），也拼进去。图集要留着图片的像素才能拼，所以不清图片缓存
    macro.CLEANUP_IMAGE_CACHE = false;
    dynamicAtlasManager.enabled = true;
    // 一张 4096 的图集装得下一整页（局内约 2.3 百万像素，加上一关里新建的字）；2048 的一关没打完就满了、拆成几张（实测局内 30+ 次绘制）。
    // 最多 2 张（显存最多约 128MB，平时 64MB），换页时到 2 张就重拼（ui/atlas.ts）
    dynamicAtlasManager.textureSize = Math.min(4096, director.root?.device.capabilities.maxTextureSize ?? 2048);
    dynamicAtlasManager.maxAtlasCount = 2;
    // 动效库的每帧驱动（弹簧、震屏、粒子）
    this.node.addComponent(MotionTicker);
    view.setDesignResolutionSize(DESIGN_WIDTH, DESIGN_HEIGHT, Screen.wide() ? ResolutionPolicy.FIXED_HEIGHT : ResolutionPolicy.FIXED_WIDTH);
    Screen.init();
    profiler.hideStats();
    const canvas = this.createCanvas();
    if (DEBUG) this.errorOverlay(canvas);
    const loading = new LoadingView(canvas);
    loadBootBundle()
      .then((b) => loading.useBundle(b))
      .catch((e: unknown) => console.warn('boot 包读不出来', e));
    this.load(loading)
      .then(() => this.boot(canvas))
      .then(() => loading.finish())
      .catch((e: unknown) => {
        if (DEBUG) reportError('启动失败', e);
        console.error(e);
      });
  }

  /** 加载的几步（[进度占比, 做什么]）；失败停在那一步，显示「重试」，点了从那一步接着来 */
  private load(view: LoadingView): Promise<void> {
    let lang = 'zh_CN';
    const steps: [number, (p: (done: number, total: number) => void) => Promise<void>][] = [
      [0.04, () => ensureResources()],
      [
        0.04,
        async () => {
          await App.startPlatform();
          view.setLanguage(bootLanguage(), App.platform.hasCapability('health_notice'));
          await App.start();
          // 内购：拉本地价格、接上晚到的订单（不等它，拉不到用参考价）
          void Store.init();
          gameplay.onConfig?.();
          // 主题表：界面颜色、部件影子边、按钮厚度（docs/theme.md）
          setTheme(App.config.theme);
          applyTheme(App.config.theme, App.config.skin);
          // 底色 = 主题背景的中间色：换页时新页面淡入，底下透出来的是它（原来是写死的蓝，结算页淡入会闪一下蓝）
          const pal = App.config.theme.palette;
          const top = new Color().fromHEX(pal.bgTop);
          const bottom = new Color().fromHEX(pal.bgBottom);
          if (this.camera) this.camera.clearColor = new Color().set((top.r + bottom.r) >> 1, (top.g + bottom.g) >> 1, (top.b + bottom.b) >> 1, 255);
          setThick(App.config.theme.shape.thick);
          Screen.applyPlatform(App.platform);
          lang = startLanguage();
          view.setLanguage(lang, App.platform.hasCapability('health_notice'));
          App.platform.saveData('lang', lang);
          const c = await loadPlatformConfig();
          view.setVersion(c.version);
          App.decorOn = c.decor !== false;
          if (c.storeRelease) return;
          TestMode.init(App.platform);
        },
      ],
      [0.02, () => loadStrings(lang)],
      [0.04, () => loadFont(lang).then(() => undefined)],
      [
        0.75,
        (p) => {
          return loadFrames([...startupFrames(), ...(gameplay.homeFrames ?? []), ...this.startupCards()], p);
        },
      ],
    ];
    let i = 0;
    let base = 0;
    // 下载失败自动重试（微信审核驳回过「打不开」：审核员的手机刚启动时微信报「offline mode」、
    // 资源一个都没下下来，停在失败页没人点重试）。前 SILENT_RETRIES 次不出失败页、进度条停着悄悄再试；
    // 之后出「网络不太好」和「重试」，后台照样隔一会儿自己再试，网络好了直接进游戏
    let fails = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let waiting = false;
    return new Promise((resolve) => {
      const retry = (): void => {
        if (!waiting) return;
        waiting = false;
        if (timer) clearTimeout(timer);
        timer = null;
        view.hideFail();
        next();
      };
      const next = (): void => {
        if (i >= steps.length) return resolve();
        const [w, run] = steps[i];
        run((done, total) => view.setProgress(base + (w * done) / Math.max(1, total)))
          .then(() => {
            fails = 0;
            base += w;
            view.setProgress(base);
            i++;
            next();
          })
          .catch((e: unknown) => {
            console.warn('加载失败', e);
            fails++;
            waiting = true;
            if (fails > SILENT_RETRIES) view.showFail(retry);
            timer = setTimeout(retry, RETRY_WAIT[Math.min(fails, RETRY_WAIT.length) - 1] * 1000);
          });
      };
      next();
    });
  }

  /** 首页出来之前读好的卡面：头像（其余卡面在首页出来后后台读；主页中间的吉祥物在 res.ts 的 startupFrames） */
  private startupCards(): string[] {
    const { save } = App;
    const ids: string[] = [];
    if (save.data.avatar) ids.push(save.data.avatar);
    return ids.map((id) => `card/${id}`);
  }

  private async boot(canvas: Node): Promise<void> {
    // 音效不挡启动：后台读，读到之前没声音
    void initAudio(this.node);
    setTapSound((n) => sfx(n));
    App.save.onFail = () => ui.toast(tr('SAVE_FAIL'));
    // 切到后台（可能接着被系统杀掉）：再写一次，写档失败的那段时间的进度也不丢；云存档马上传
    game.on(Game.EVENT_HIDE, () => {
      App.save.write();
      App.cloud.flush();
    });
    // 云存档：切回前台再和云端比一次（换了台设备玩过）；换成云端那份只在局外、没有弹窗时换（局内、结算、「接着打？」时不换，下次再比）
    game.on(Game.EVENT_SHOW, () => App.cloud.resume());
    App.cloud.canReplace = () => ui.currentName !== 'game' && ui.currentName !== 'result' && popupCount() === 0;
    startMusic();
    const topActions = {
      coins: () => ui.go('shop'),
      lives: () => livesPopup(),
      settings: () => settingsPopup('home'),
      profile: () => profilePopup(),
    };
    ui.init(canvas, topActions);
    // 广告拉到了 / 改了同意：商城、抽奖、每日挑战这些已经打开的页面跟着亮起来（局内不重画）
    App.platform.onAdsChange = () => {
      if (ui.currentName !== 'game') ui.refresh();
    };
    // 过了零点：开着的外围页面（每日挑战的「明天再来」、任务、签到、转盘）跟着刷新，不用退出再进
    let day = today();
    const checkDay = () => {
      const d = today();
      if (d === day) return;
      day = d;
      if (ui.currentName !== 'game' && ui.currentName !== 'result') ui.refresh();
    };
    setInterval(checkDay, 10_000);
    game.on(Game.EVENT_SHOW, checkDay);
    // 调试平台：广告弹模拟广告页（docs/01）；机器人代打时直接算看完
    if (App.platform instanceof PlatformDebug && !App.flags.autoplay) App.platform.view = mockAdView(() => ui.toasts);
    ui.register('home', () => new HomePage());
    ui.register('game', () => new PlayPage());
    ui.register('result', () => new ResultPage());
    ui.register('lock', () => new LockPage());
    ui.register('shop', () => new ShopPage());
    ui.register('collect', () => new CollectPage());
    ui.register('tasks', () => new TasksPage());
    ui.register('levels', () => new LevelsPage());
    ui.register('map', () => new MapPage());
    ui.register('daily', () => new DailyPage());
    ui.register('wheel', () => new WheelPage());
    ui.register('decor', () => new DecorPage());
    // 设置里的玩法说明在界面层，配图要用场上的贴图拼（玩法块的 tipArt），从这里交给它
    Popups.setTipArt(gameplay.tipArt);
    if (TestMode.isAvailable()) ui.register('adtest', () => new AdTestPage());
    onLanguage(() => ui.rebuild(topActions));
    // 屏幕尺寸、安全区变了（网页改窗口大小、折叠屏展开、转屏）：按新尺寸重新适配、重排界面（停 0.25 秒再排，拖窗口时不一直重建）
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    view.on('canvas-resize', () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resizeTimer = null;
        const old = `${Screen.W}x${Screen.H}/${Screen.safeTop}/${Screen.safeBottom}`;
        view.setDesignResolutionSize(DESIGN_WIDTH, DESIGN_HEIGHT, Screen.wide() ? ResolutionPolicy.FIXED_HEIGHT : ResolutionPolicy.FIXED_WIDTH);
        Screen.init();
        Screen.applyPlatform(App.platform);
        if (`${Screen.W}x${Screen.H}/${Screen.safeTop}/${Screen.safeBottom}` !== old) ui.relayout(topActions);
      }, 250);
    });
    // 调试构建：控制台里 gsDebug.ui.go('tasks')、gsDebug.Popups.livesPopup() 直接打开页面、弹窗（截图审查用，./run.sh cdp eval）
    if (DEBUG) (globalThis as unknown as Record<string, unknown>).gsDebug = { ui, App, Popups, Flow, signInPopup, profilePopup, closeAllPopups, fitLog, setLanguage: switchLanguage };
    // QA 调试接口：调试构建 + 网址带 ?debug=1 时挂 window.__game（跳页面、跳关、加速、发奖励；工作室基准 01 第 5.2 节）
    Qa.install(App.platform.launchQuery(), DEBUG);
    // 调试：直接进关（./run.sh level N、./run.sh auto）；没给关卡号就进当前关
    if (App.flags.play) ui.go('game', { level: App.flags.level > 0 ? App.flags.level : App.save.data.level });
    else if (App.flags.page) ui.go(App.flags.page);
    else ui.go('home');
    // 从脚本开始跑到第一页出来用了几秒：低端机加载慢会让人还没开局就走（docs/05 第 7 节）
    App.platform.track('app_ready', { seconds: Math.round((globalThis.performance?.now() ?? 0) / 100) / 10 });
    // 云存档：加载页里就换成了云端那份，进首页时说一声；之后再换的，说一声、重画当前页
    if (App.cloud.replacedEarly) ui.toast(tr('CLOUD_RESTORED'));
    App.cloud.onReplaced = () => {
      ui.toast(tr('CLOUD_RESTORED'));
      ui.refresh();
    };
    // 首页用不到的大图和卡面：首页出来以后在后台接着读，先读局内的，再读结算、开箱用的。
    // 读不下来的用到时再读（进关前 gameView 会等局内的图）
    const later = (keys: string[]) => loadFrames(keys).catch((e: unknown) => console.warn('后台读图没读完，用到时再读', e));
    // 收藏卡面（几十张大图）不预读：收藏页、开卡用到时再读（开卡前 revealCards 先读要翻的那几张）
    void later(gameFrames(language())).then(() => later(rewardFrames()));
    // 顶栏的生命倒计时、无限生命每秒走一次
    tween(this.node)
      .repeatForever(tween(this.node).delay(1).call(() => ui.topbar.node.active && ui.topbar.refresh()))
      .start();
  }

  private camera: Camera | null = null;

  private createCanvas(): Node {
    const canvasNode = new Node('Canvas');
    canvasNode.layer = Layers.Enum.UI_2D;
    canvasNode.addComponent(UITransform);
    this.node.scene.addChild(canvasNode);
    const cameraNode = new Node('UICamera');
    cameraNode.layer = Layers.Enum.UI_2D;
    cameraNode.setPosition(0, 0, 1000);
    canvasNode.addChild(cameraNode);
    const camera = cameraNode.addComponent(Camera);
    camera.projection = Camera.ProjectionType.ORTHO;
    camera.visibility = Layers.Enum.UI_2D;
    camera.clearFlags = Camera.ClearFlag.SOLID_COLOR;
    // 主题表读出来之前（加载页底下）先用中性的暖灰；读到主题后换成主题背景色（load 第 2 步）
    camera.clearColor = new Color(120, 96, 92, 255);
    this.camera = camera;
    camera.near = 1;
    camera.far = 2000;
    const canvas = canvasNode.addComponent(Canvas);
    canvas.cameraComponent = camera;
    const widget = canvasNode.addComponent(Widget);
    widget.isAlignTop = widget.isAlignBottom = widget.isAlignLeft = widget.isAlignRight = true;
    widget.top = widget.bottom = widget.left = widget.right = 0;
    return canvasNode;
  }

  /** 调试构建：没接住的错误画在屏幕顶上，截图就能看到 */
  private errorOverlay(canvas: Node): void {
    const n = new Node('errors');
    n.layer = Layers.Enum.UI_2D;
    const t = n.addComponent(UITransform);
    t.setContentSize(Screen.W - 20, 10);
    t.setAnchorPoint(0.5, 1);
    canvas.addChild(n);
    n.setPosition(0, Screen.H / 2 - 10, 0);
    const l = n.addComponent(Label);
    l.fontSize = 20;
    l.lineHeight = 24;
    l.color = new Color(255, 60, 60, 255);
    l.overflow = Label.Overflow.RESIZE_HEIGHT;
    l.enableWrapText = true;
    l.string = '';
    const lines: string[] = [];
    setErrorSink((msg) => {
      lines.push(msg);
      l.string = lines.slice(-4).join('\n');
      n.setSiblingIndex(canvas.children.length - 1);
    });
    const g = globalThis as unknown as { addEventListener?: (t: string, f: (e: { error?: unknown; reason?: unknown; message?: string }) => void) => void };
    g.addEventListener?.('error', (e) => reportError('error', e.error ?? e.message));
    g.addEventListener?.('unhandledrejection', (e) => reportError('promise', e.reason));
  }
}

let tickErrors = 0;
/**
 * 每帧兜底：一帧里任何一处抛错（例如离开这一关时还在飞的特效回调碰到已销毁的节点），Cocos 的帧循环就整个停掉，
 * 画面冻住、点什么都没反应（喷喷小龙 2026-12-02 实测）。这里接住、报错（调试版屏幕上能看到），下一帧照常跑。只报前 5 次
 */
function guardTick(): void {
  const tick = director.tick.bind(director);
  director.tick = (dt: number) => {
    try {
      tick(dt);
    } catch (e) {
      if (tickErrors++ < 5) reportError('frame', e);
    }
  };
}
