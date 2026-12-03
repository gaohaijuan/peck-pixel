# 架构

## 1. 技术选型和理由

| 选择 | 理由 |
|---|---|
| TypeScript,不用游戏引擎 | 这个游戏只有格子、盒子和小动物,用不着引擎;包体小(现在整个游戏 56 KB),微信小游戏首包限制很宽裕 |
| 只用一张 Canvas 2D 画布,界面全部自己画 | 微信小游戏没有 DOM。从第一天起就不用 DOM,搬进微信时不用重写界面 |
| 规则层(`src/core`)是纯逻辑、固定步长 | 机器人、出题工具、真实游戏跑的是同一份规则,“机器人测出来的就是玩家玩到的”;同样的操作永远得到同样的结果,可以回放 |
| 平台差异收在 `src/platform` 一个接口里 | 网页、微信各一个实现;以后上抖音小游戏或套壳上应用商店,再加一个实现 |
| 开发依赖只有 esbuild(打包)、typescript(检查类型)、resvg(出关卡时把 Twemoji 图案渲染成像素) | 测试用 Node 自带的测试运行器直接跑 `.ts`,不装测试框架 |
| App 版用 Capacitor 套壳 + AdMob + Firebase Analytics 插件(2026-11-28 用户批准的例外) | 安卓/苹果应用商店渠道:统计用 Firebase、广告用 AdMob,只能走原生插件。这些依赖只进 App 包(`src/main.app.ts`),网页版和微信版不打进去 |

要求 Node 24 以上(直接运行 TypeScript)。因此代码里不能用 `enum`、构造函数参数属性这类需要编译的写法(`tsconfig.json` 里的 `erasableSyntaxOnly` 会拦住),导入路径要写 `.ts` 后缀。

## 2. 目录

```
docs/                 文档(本文件、玩法、关卡标准、关卡格式、接力清单)
levels/src/*.json     关卡源文件(人写的:画 + 出题参数)        ← 加关卡改这里
levels/cache.json     出题结果缓存(自动生成,要提交)
src/core/             规则层:纯逻辑,不依赖浏览器
  config.ts             所有手感数值(速度、间隔、窝的数量……)
  types.ts              关卡数据结构、运行时结构、事件
  board.ts              画板:哪些格子露在外面、蚂蚁走哪条路
  game.ts               一局游戏:拿盒子、派蚂蚁、道具、过关/堵住、倒流、克隆
  level.ts              关卡文件 → 运行时数据;校验
  bots.ts               两种机器人、求解器(也是游戏里“提示”的来源)
  rng.ts                可复现的随机数
src/gen/              出题:只在工具里用,不会打进游戏包
  generator.ts          给一幅画排出托盘
  standard.ts           关卡标准里能用程序检查的部分
src/app/              界面层
  app.ts                主循环
  gameScreen.ts         游戏页:排版、输入、动画、弹窗
  draw.ts               外观:所有“长什么样”(全部代码画)
  ui.ts                 点击区域登记
  strings.ts            所有文字
  progress.ts           存档
src/platform/         平台层
  types.ts              Platform 接口
  web.ts                网页实现
  wechat.ts             微信小游戏实现(骨架,未在真机验证)
  capacitor.ts          App 壳实现(安卓/苹果,AdMob + Firebase;未在真机验证)
  appServices.ts        App 版广告、打点的纯逻辑(有测试)
  appIds.ts             App 版广告 ID(留空 = 谷歌测试 ID)
android/ ios/           Capacitor 生成的原生工程(要提交;网页包是 cap sync 拷进去的,不提交)
src/levels/levels.json  打进游戏包的关卡(自动生成,要提交)
src/main.web.ts / main.wx.ts / main.app.ts   三个入口(网页 / 微信 / App 壳)
tools/build.ts        打包、开发服务
tools/build-levels.ts 出题 + 验证 + 测难度
tools/emoji-levels.ts 关卡用哪个图案(npm run draw 写出 levels/src)
tools/emoji-art.ts    Twemoji 图案 → 像素画(描轮廓、补明暗、颜色分得清)
tools/twemoji/        图案 SVG 和授权说明(CC-BY 4.0,游戏里要署名)
tools/preview-levels.ts 关卡总览图(npm run preview)
tests/core.test.ts    规则层测试
web/index.html        网页版外壳
```

依赖方向只能是:`app → core`、`app → platform`、`gen → core`。**`core` 不能引用 `app`、`platform`、`gen`,也不能碰 `window` / `document` / `wx`。**

## 3. 命令

| 命令 | 作用 |
|---|---|
| `npm run dev` | 打包并在 5173 端口起服务(改代码自动重新打包)。同一网络的手机用 `http://<本机IP>:5173` 试玩;加 `?level=5` 直接进第 5 关 |
| `npm run build` | 生成 `dist/web`(可直接部署的静态文件) |
| `npm run build:wx` | 生成 `dist-wx`(微信小游戏工程目录) |
| `npm run build:app` | 生成 `dist/app` 并拷进 `android/`、`ios/`(加 `-- --release` 打正式包,会先检查广告 ID 和 Firebase 配置) |
| `npm run apk` | `build:app` 后编安卓调试包到 `dist/apk/`(不能放 `dist/app/`:那是 App 的网页目录,会被打进下一个包) |
| `npm run kit` | 把 `art/kit-src/` 的部件图拆成游戏用的图集 `src/art/`(见第 6 节“美术”) |
| `npm run draw` | 按 `tools/emoji-levels.ts` 把图案转成关卡源文件 `levels/src/*.json` |
| `npm run preview` | 关卡总览图 `levels/preview.png` |
| `npm run levels` | 出题 + 验证 + 测难度,写 `src/levels/levels.json`。有一关不合格就以失败退出 |
| `npm test` | 规则层测试 |
| `npm run check` | 类型检查 + 测试。**每次改完都要过** |

## 4. 规则层怎么工作

### 4.1 一局的数据(`Game`)
- `board`:画板(见 4.2)
- `tray[列][排]`:托盘,下标 0 是最前排
- `slots[]`:窝里的盒子,按进来的先后排;前面的走了,后面的往前补(连体盒因此总是相邻)
- `critters[]`:在路上的蚂蚁(去 → 搬 → 回)
- `status`:`playing` / `won` / `stuck`
- `events[]`:发给界面的事件(见 4.4)

### 4.2 画板(`Board`)
在 w×h 的画外面套两圈:最外圈是墙(只为了邻居下标不越界),第二圈是跑道(永远能走)。每一格记:颜色、还要搬几次、通不通、露没露、有没有被认领、离门口几步。
- 一格被搬空 → 标成“通的” → 更新它周围格子的“露没露”和距离(增量更新,不整盘重算)。
- `avail[颜色]` 随时记着“这种颜色现在有几格能搬”,所以“这个盒子现在能不能派蚂蚁”是 O(1)。
- 蚂蚁的路线:沿“离门口几步”从目标往回走到门口,再反过来。

### 4.3 时间
`Game.step()` 推进一个 tick(1/60 秒)。真实游戏每帧按倍速调若干次;机器人用 `runUntilQuiet()` 一口气跑到“不操作就不会再变”。**规则只认 tick,不认真实时间。**

### 4.4 界面怎么知道发生了什么
`Game` 把发生的事写进 `events`(拿了盒子、翻开问号、派出蚂蚁、搬了一口、盒子离开、道具打掉一格、过关、堵住……),界面每帧取走,用来放音效和特效。规则本身不依赖事件;机器人跑的时候 `emit = false`。

盒子的移动不靠事件:界面给每个盒子记一个“现在画在哪”,每帧朝“应该在哪”靠过去。所以拿盒子、托盘前移、窝里补位都自动有过渡,倒流之后也不会错位。

### 4.5 克隆和倒流
`Game.clone()` 复制一局(机器人往后推演用)。每次拿盒子前自动存一个存档点(最多 6 个),`undo(n)` 退回去。

### 4.6 自检
`Game.checkInvariant()`:每种颜色“盒子里的蚂蚁 + 去的路上的蚂蚁”必须等于画上还要搬的块数。测试里每个 tick 都查。加新机关、新道具后第一件事就是确认它还成立。

## 5. 机器人和出题

- **谨慎型**:只放马上能搬的颜色,没有才随便拿一个。
- **推演型**:每个能拿的盒子都往后试两手,挑结果最好的。游戏里的“提示”就是它。
- **求解器** `solve()`:深度优先找一套不用道具的通关顺序。
- **出题** `generateTray()`:先在真实规则里造一套“顺着拿就能过”的顺序 → 按“埋深”发成 4 列 → 加问号盒、连体盒 → 让谨慎型机器人打 200 局,朝这一档难度的目标通关率调整。详见 `LEVEL_FORMAT.md`。

`npm run levels` 会缓存:源文件和 `GEN_VERSION` 都没变的关不重算。**改了规则、机器人或出题算法,只要会让同一份源文件排出不同的托盘或测出不同的通关率,就把 `src/gen/standard.ts` 里的 `GEN_VERSION` 加一**,然后重跑,并检查每一关还在自己的难度档里。

## 6. 界面层

- `gameScreen.ts` 每帧:推进规则 → 处理事件 → 更新盒子位置 → 从下往上画一遍。
- 画的同时登记点击区域(`ui.hit(id, 区域, 回调)`);弹窗用 `ui.pushModal()` 挡住下面的区域。
- **所有文字**在 `strings.ts`,**所有外观**在 `draw.ts`,**所有数值**在 `core/config.ts`。界面代码里不要散落写死的文字和颜色。
- 排版在 `GameScreen.layout()`:按屏幕宽高算出各区域的位置;画框占用标题和窝之间剩下的全部空间,所以不同长宽比的手机都能用。顶部按 `Platform.safeArea()` 让开刘海和微信右上角的胶囊按钮。
- 调试:网页版把游戏页挂在 `window.__screen` 上,控制台里可以直接看 `__screen.game`,也可以 `__screen.load(5)` 跳关。自动化测试(Playwright)就是这么驱动的。

### 美术:部件图 + 代码拼(2026-11-30 起,工作室基线 51)
- **风格 C 彩绘木头**(`docs/art/style.md`,锚图 `art/style/anchor*.png`):厨房木桌背景、蓝漆框的浅木画板和托盘、橙漆框的等待窝、上漆木头的颜色盒和圆按钮、木头玩具图标。
- **部件库**:清单 `art/kit.json`(每个部件的尺寸、九宫边、可写区)→ Codex 按清单出部件图(品红底,原图存 `art/kit-src/set1..5.png`,任务单和自检报告见 `art/kit-src/codex-report.md`)→ `npm run kit`(`tools/kit-cut.ts`)抠底、拆件、缩放、打包成 `src/art/kit.jpg`(颜色)+ `kit-a.png`(白色 + 透明通道)+ `kit.json`(位置、九宫边、可写区)+ `bg_game.jpg`。**不手改 `src/art/`,改了部件图重跑 `npm run kit`**;`tests/kit.test.ts` 检查代码里用到的部件都在。
- **运行时**:`app.ts` 把图片和 `kit.json` 交给 `kit.ts` 的 `loadKit()`(经 `Platform.loadImage`:网页 / App 是打进 game.js 的 data URL,微信是 `art/` 下的文件),启动时合成一张离屏图集;读好前和读不到时 `hasKit()` 为 false,`draw.ts` 里每个函数退回原来的代码画法。`drawPart()` 九宫拉伸贴图,`drawTinted()` 给颜色盒着色(灰木头 × 颜色,再乘回 `tintGain` 让颜色和色板一样鲜),`drawSceneBg()` 铺背景。
- **画板上的糖块**仍是代码画:一颗颗凸起的豆子(`paintFace`:同色压暗的缝 + 圆角豆面上亮下暗 + 左上小高光)。蚂蚁、文字、粒子也是代码画。
- **字体**:游戏自带两款字体(都是 SIL OFL 1.1,可免费商用,授权文件在 `tools/fonts/`):站酷快乐体管中文,Lilita One 管数字和字母。完整字体不进包,`npm run font`(`tools/build-font.ts`)按 `strings.ts` + 关卡名字 + 档位名字挑出用到的字,生成 `src/fonts/ui.ttf`、`num.ttf`(共约 75 KB)和 `chars.txt`(字的清单)。**改了文字就要重跑 `npm run font`**,不然新字会掉回系统字体——`npm run check`(`tests/fonts.test.ts`)和打包都会检查。网页版 / App 版把字体当字节打进 game.js(`platform/webFonts.ts`,入口等字体装好再开始画);微信版打包时拷到 `fonts/` 下用 `wx.loadFont`(没在真机上验证过)。这两款字体只有一种粗细,`setFont()` 不再用加粗。
- **文字上下居中**:`text()` 按这行字实际占的墨迹居中,不按行框;放进按钮、盒子里的字不用再手调偏移。要量字宽先 `setFont()`。
- 画的颜色显示时整套重新配色(`displayPalette()`):深而发灰的变纯黑、近白的变纯白、彩色提鲜;再在 OKLab 颜色空间里把同一关挤得太近的颜色一点一点挪开,直到任意两种差 ≥ `PALETTE_GAP` 附近(测试卡 0.135)。关卡数据和出题的颜色检查仍用原色。**颜色看着发乌或分不清先查这里,不要去改关卡数据。**(以后手画的关卡按原配色显示,见 `docs/art/level-art-standard.md`,还没接。)
- 性能:代码画的大件用 `cached()` 画一次存成小图;糖块、蚂蚁先画进离屏小画布,每帧直接贴;整幅画也缓存成一张,格子变了才重画(`BoardPainter`,`gameScreen` 的 `boardVer`)。着色后的颜色盒按颜色和尺寸缓存。棋盘格子下标一律用 `board.index(x, y)`(四周有跑道和墙,不是 `y*w+x`)。
- 包大小:网页版 game.js 约 1 MB(图片约 0.6 MB 以 data URL 打进去);微信包约 0.84 MB。

## 7. 平台层

`Platform` 接口提供:画布、屏幕尺寸、安全区、触摸、每帧回调、存储、声音、激励视频、分享、数据打点、震动。

### 搬进微信的清单(都还没做)
1. 注册小游戏,拿到 appid,填进 `tools/build.ts` 生成的 `project.config.json`(现在是游客号)。
2. `npm run build:wx`,用微信开发者工具打开 `dist-wx`。逐项确认:画面清晰度(像素比)、触摸坐标、右上角胶囊不挡标题、存档能存能读。
3. 声音:微信里没有网页的合成音,要准备音频文件,在 `wechat.ts` 的 `audio.play` 里用 `wx.createInnerAudioContext()` 播放。
4. 广告:流量主开通后建激励视频广告单元,把 ID 填进 `wechat.ts` 的 `AD_UNITS`。没填 ID 的位置现在是“直接放行”。
5. 分享:`wx.shareAppMessage` 带 `level=N`;启动时读启动参数直接进那一关(现在只有网页版读 `?level=N`)。
6. 审核:界面不能出现英文;游戏里的名字和注册名一字不差;截图要在微信里截。

验证过一项,就把 `wechat.ts` 文件头的警告里对应的话删掉。

### App 版(安卓 / 苹果,2026-11-29 起)
- 技术:Capacitor 8 把 `dist/app`(网页包)装进原生壳;`src/platform/capacitor.ts` 在网页实现的基础上换掉安全区、激励视频(`@capacitor-community/admob`)、打点(`@capacitor-firebase/analytics`)。广告和打点的纯逻辑在 `appServices.ts`(有测试)。
- 命令:`npm run build:app` 打包并 `cap sync` 进 `android/`、`ios/`;`npm run apk` 再编一个安卓调试包到 `dist/apk/`(本机 JDK 21 在 `~/.local/opt/jdk-21`,安卓 SDK 在 `~/Android/Sdk`)。苹果包要在 Mac 上用 Xcode 编。
- **开发包一律用测试广告**(自己点自己的真广告会被 AdMob 封号);`npm run build:app -- --release` 才用真 ID,并且会检查下面这些都填好了,缺一项就不打:
  1. `src/platform/appIds.ts`:安卓、苹果的激励视频广告单元 ID(现在留空 = 谷歌测试单元)。
  2. `android/app/src/main/res/values/strings.xml` 的 `admob_app_id`、`ios/App/App/Info.plist` 的 `GADApplicationIdentifier`:AdMob 应用 ID(现在是谷歌测试 ID)。
  3. Firebase 配置文件:`android/app/google-services.json`;苹果的 `GoogleService-Info.plist` 放进 `ios/App/App/` 并在 Xcode 里加进工程。没放时游戏照常运行,只是不上报。
  4. `capacitor.config.json` 的 `appId`(包名,现在是占位的 `com.peckpixel.game`;上架后不能改,定了正式名字再改)。
- 还要做:应用图标和启动图(现在是 Capacitor 默认的);上架签名;欧洲用户的同意弹窗(代码里已经接了 UMP,要在 AdMob 后台建好“隐私和消息”);真机逐项验证(画面、触摸、安全区、存档、广告看完才给奖励、Firebase DebugView 里能看到事件)。
- 用户群提醒:国内安卓手机大多没有谷歌服务,Firebase 和 AdMob 在国内用不了;App 版面向的是海外商店。

### 正式包:打包、签名、冒烟(2026-12-01)
1. 252 上 `npm run aab`:正式包检查(广告 ID、Firebase 配置、法律页网址、R8)→ `--release` 打网页(`__APP_RELEASE__` 为 true:真广告单元、关卡不全解锁)→ gradle `bundleRelease`(R8 + 资源收缩)→ `dist/aab/AntParade-<版本>-<code>-unsigned.aab`。
2. 拷到 Windows 主机,跑 `tools/release/sign_aab.ps1 -Unsigned … -Version … -Code …`:用保险库里的上传密钥签名(密码 DPAPI,只在进程内存里),核证书 SHA-256、合并清单(包名、版本、非调试、targetSdk 36、appCategory game、正式 AdMob ID、Firebase 默认关、无 MobileAdsInitProvider/ADSERVICES/敏感权限)、包里没有密钥文件;输出 `antparade-v<版本>-<code>-play-upload-signed.aab` 和一个调试密钥签的通用 APK(只给模拟器冒烟)。
3. 模拟器装通用 APK:冷启动不初始化广告 → 过第 1 关 → 选 12 岁及以下(不发统计)→ 看 logcat 有广告请求、没崩溃。模拟器自动算测试设备,正式广告单元也只回测试广告。
4. 上传密钥只生成一次(`tools/release/new_upload_key.ps1`,已有就拒绝);证书指纹记在基准 00 第 4 节。

## 8. 数据

`Platform.track(事件, 属性)` 已经在这些地方打点:

| 事件 | 属性 | 用来看什么 |
|---|---|---|
| `level_start` | level, attempt | 多少人开始 |
| `level_win` | level, picks, boosters, stars, tick, attempt | 通关率、平均试几次 |
| `level_stuck` | level, picks, remaining, tick | 卡在哪一关、卡在这一关的什么阶段 |
| `pick` | level, col, n, tick | 每一步点了什么(加上关卡号就能回放整局) |
| `booster` / `hint` / `ad` | level, kind 或 placement | 道具和广告在哪里被用(广告位置名见 `GAMEPLAY.md` 第 6 节) |
| `daily_gift` | level | 每日礼包领了多少 |

网页版现在只是把这些存在 `window.__track` 里;统计后台还没有。后台要回答四个问题:每关多少人开始 / 通关;平均试几次才过;在哪一关流失最多;每一步点了什么。上线后用真人数据校准 `standard.ts` 里的难度档。

## 9. 怎么加东西

### 加一关
见 `LEVEL_FORMAT.md`。只动 `levels/src/`,然后 `npm run levels`。

### 加一个机关
1. 在 `GAMEPLAY.md` 里把规则写清楚(一句话能讲清)。
2. 数据:托盘上的机关加在 `CrateDef` / `Crate`(参考 `hidden`、`chain`);画上的机关加在关卡文件的遮罩或新字段 + `Board` 的每格数据(参考 `ice` / `hp`)。
3. 规则:改 `board.ts` / `game.ts`。保证 `checkInvariant()` 仍然成立;`snapshot()` / `restore()` / `clone()` 要带上新状态。
4. `level.ts` 的 `validateLevel()` 加校验;`generator.ts` 的 `decorate()` 和 `tidy()` 加摆放规则;`GenParams` 加数量参数。
5. 机器人:`bots.ts` 里“马上能不能搬”的判断如果受影响要一起改。
6. 界面:`draw.ts` 加画法;`gameScreen.ts` 处理新事件;`strings.ts` 加说明卡文字;关卡文件的 `intro` 加新的取值。
7. 测试:在 `tests/core.test.ts` 里用最小的画(3×3、5×5)把规则钉住。
8. `GEN_VERSION` 加一,重跑 `npm run levels`。

### 加一个页面(首页、选关页)
每个页面实现 `update(dt)` / `draw(ctx)` / `pointer(...)` / `layout()` 四个方法(`GameScreen` 就是这样),在 `app.ts` 里加“当前页面”的切换。页面之间只通过 `Progress`(存档)传数据。

### 加一个渠道
在 `src/platform/` 新写一个文件实现 `Platform`,加一个 `src/main.<渠道>.ts` 入口,在 `tools/build.ts` 里加一个打包目标。
