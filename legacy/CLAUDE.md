# Ant Parade(中文代号:糖画小蚂蚁)

像素画颜色排序解谜小游戏:题材是蚂蚁搬糖:每关一幅彩色糖块拼成的像素画,点颜色盒放出这种颜色的蚂蚁,从画的边上往里一块一块把糖搬回家,把画搬空过关。

**首发只上 Google Play**(2026-12-01 大总管定):商店名「Ant Parade: Pixel Sort Puzzle」,包名 `com.tengdagames.antparade`(开发包 `.qa`),法律页 slug `antparade`。不上中国区、不做微信;微信相关代码(`src/platform/wechat.ts`、`build:wx`)原样留着,不再维护。

## 先读
1. `docs/GAMEPLAY.md` —— 规则的正本
2. `docs/ARCHITECTURE.md` —— 代码怎么组织、怎么加东西
3. `docs/DIFFICULTY.md` + `docs/LEVEL_STANDARD.md` + `docs/LEVEL_FORMAT.md` —— 做关卡之前必读(难度、画多大、机关全按公式)
4. `docs/ROADMAP.md` —— 做到哪了、下一步做什么、容易踩的坑

## 命令
- `npm run dev` —— 试玩(5173 端口;`?level=N` 直接进第 N 关)
- `npm run levels` —— 出题 + 验证 + 测难度(加 `-- --force` 全部重算)
- `npm run check` —— 类型检查 + 测试。**每次改完都要过**
- 难度验收:`python3 /home/dev/game-tuner/game_tuner/tuner.py audit|check|report -c tools/tuner.json`(漏斗、尖峰、开局输;说明见 `docs/DIFFICULTY.md` 第 7 节)
- `npm run build` —— 打网页包(`build:wx` 微信包已停用)
- `npm run build:app` / `npm run apk` —— App 版(安卓/苹果,Capacitor):打包进原生工程 / 编安卓调试包,输出到 `dist/apk/`(说明见 `ARCHITECTURE.md` 第 7 节“App 版”)
- `npm run font` —— 改了界面文字、关卡名字之后重新生成字体(只留用到的字;不跑的话 `check` 和打包会报错)
- `npm run kit` —— Codex 出的部件图(`art/kit-src/`)拆成游戏用的图集 `src/art/`(风格和部件清单见 `docs/art/style.md`、`art/kit.json`)
- `npm run draw` / `npm run preview` —— Twemoji 图案转成关卡源文件 / 关卡总览图

## 硬规矩
- 依赖方向:`src/app → src/core`、`src/app → src/platform`、`src/gen → src/core`。
- 部分关卡的画从 Twemoji 改编(CC-BY 4.0),暂停页底部的署名不能删,用户协议里也写着。`src/core` 是纯逻辑,不碰浏览器、不碰平台、没有随机和真实时间。
- 改规则必须同时改 `docs/GAMEPLAY.md` 并补测试。
- 改了规则、机器人或出题算法:`src/gen/standard.ts` 的 `GEN_VERSION` 加一,`npm run levels -- --force`,逐关确认还在自己的难度档里。
- 每一关必须不用道具能通关,并通过 `npm run levels` 的全部检查。不要手改 `src/levels/levels.json`。
- 所有文字在 `src/app/strings.ts`,所有外观在 `src/app/draw.ts`,所有手感数值在 `src/core/config.ts`。**首版界面只有英文**(大总管 12-01 定),文字一律走 key;旧的简体中文表在 `strings.zh.ts`,没接进游戏,以后加语言再接。
- 整个游戏只画在一张画布上,不用 DOM。
- **年龄和广告(规则 C,技能 07 第 2–3 节)**:三档年龄题(12 及以下 / 13–17 / 18+),不能跳过;答之前不启动任何 SDK、不显示广告入口。未满 18 一律 CHILD+G、UMP 带 TFUA、不收统计和崩溃报告;成人分级上限 T,欧洲按 UMP 同意。改这块要按 07 第 58 行矩阵重新验收。QA 包可用 `files/qa_ump.json` 模拟地区(见 `PrivacyBridge.java`)。
- `android/app/google-services.json` 不进仓库(备份在 `~/secrets/antparade/`)。
- 新机关、新页面先出效果图给用户看,通过了再做。新机关规则要一句话讲得清。
- 改了界面要实际打开游戏看一遍(无窗口截图自检),不能只跑测试。
- 和用户用中文沟通;注释用中文,标识符用英文,风格跟着周围的代码走。
- **版本号**:`package.json` 的 `version` 是唯一来源,打包时注入,显示在暂停页底部和窗口标题。从 0.1.0 开始,每出一个给用户的试玩版加一个子版本(0.1.0 → 0.1.1 → 0.1.2 …),一个问题一个版本,不要攒;x.y.9 之后是 x.(y+1).0。Windows 桌面快捷方式名字带版本号(「Ant Parade 0.2.3」),每次更新时跟着改名,用户靠它判断是不是新版。

## 不要做
- 不要用参考原型(「蚂蚁搬画」)的任何素材、关卡数据或代码;只借鉴玩法类型。
- 不要引入游戏引擎、界面框架或新的运行时依赖。例外:App 版的 Capacitor、AdMob、Firebase Analytics 插件(2026-11-28 用户批准)和 Firebase Crashlytics(2026-12-01 大总管批准),只进 App 包。
