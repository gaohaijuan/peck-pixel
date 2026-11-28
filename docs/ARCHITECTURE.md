# 架构

## 1. 技术选型和理由

| 选择 | 理由 |
|---|---|
| TypeScript,不用游戏引擎 | 这个游戏只有格子、盒子和小动物,用不着引擎;包体小(现在整个游戏 56 KB),微信小游戏首包限制很宽裕 |
| 只用一张 Canvas 2D 画布,界面全部自己画 | 微信小游戏没有 DOM。从第一天起就不用 DOM,搬进微信时不用重写界面 |
| 规则层(`src/core`)是纯逻辑、固定步长 | 机器人、出题工具、真实游戏跑的是同一份规则,“机器人测出来的就是玩家玩到的”;同样的操作永远得到同样的结果,可以回放 |
| 平台差异收在 `src/platform` 一个接口里 | 网页、微信各一个实现;以后上抖音小游戏或套壳上应用商店,再加一个实现 |
| 开发依赖只有 esbuild(打包)和 typescript(检查类型) | 测试用 Node 自带的测试运行器直接跑 `.ts`,不装测试框架 |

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
  draw.ts               外观:所有“长什么样”(现在是代码画的占位图)
  ui.ts                 点击区域登记
  strings.ts            所有文字
  progress.ts           存档
src/platform/         平台层
  types.ts              Platform 接口
  web.ts                网页实现
  wechat.ts             微信小游戏实现(骨架,未在真机验证)
src/levels/levels.json  打进游戏包的关卡(自动生成,要提交)
src/main.web.ts / main.wx.ts   两个入口
tools/build.ts        打包、开发服务
tools/build-levels.ts 出题 + 验证 + 测难度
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

### 美术:全部代码画
- 游戏里没有任何图片文件,所有东西都在 `draw.ts` 里用 Canvas 画(野餐布、木托盘、糖块、纸盒、探头的蚂蚁、饼干窝、按钮、图标)。
- 2026-11-17 用户决定:Codex 切的图不如代码画的好看,**不再用切图,界面全部由总指挥直接写代码**。之前接入过的切图(`assets/ui/`、`art.ts`)已经删掉。
- 好处:包很小(game.js 约 65 KB)、任何调色板都能用、微信里不用担心图片加载和染色。
- 改风格先改 `THEME`;每个“东西”一个函数,函数名就是它画的东西。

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

## 8. 数据

`Platform.track(事件, 属性)` 已经在这些地方打点:

| 事件 | 属性 | 用来看什么 |
|---|---|---|
| `level_start` | level, attempt | 多少人开始 |
| `level_win` | level, picks, boosters, stars, tick, attempt | 通关率、平均试几次 |
| `level_stuck` | level, picks, remaining, tick | 卡在哪一关、卡在这一关的什么阶段 |
| `pick` | level, col, n, tick | 每一步点了什么(加上关卡号就能回放整局) |
| `booster` / `hint` / `ad` | level, kind 或 placement | 道具和广告在哪里被用 |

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
