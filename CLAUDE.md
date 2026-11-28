# 糖画小蚂蚁(暂定名)

像素画颜色排序解谜小游戏:题材是蚂蚁搬糖:每关一幅彩色糖块拼成的像素画,点颜色盒放出这种颜色的蚂蚁,从画的边上往里一块一块把糖搬回家,把画搬空过关。目标渠道是微信小游戏(先有网页版)。

## 先读
1. `docs/GAMEPLAY.md` —— 规则的正本
2. `docs/ARCHITECTURE.md` —— 代码怎么组织、怎么加东西
3. `docs/DIFFICULTY.md` + `docs/LEVEL_STANDARD.md` + `docs/LEVEL_FORMAT.md` —— 做关卡之前必读(难度、画多大、机关全按公式)
4. `docs/ROADMAP.md` —— 做到哪了、下一步做什么、容易踩的坑

## 命令
- `npm run dev` —— 试玩(5173 端口;`?level=N` 直接进第 N 关)
- `npm run levels` —— 出题 + 验证 + 测难度(加 `-- --force` 全部重算)
- `npm run check` —— 类型检查 + 测试。**每次改完都要过**
- `npm run build` / `npm run build:wx` —— 打网页包 / 微信包

## 硬规矩
- 依赖方向:`src/app → src/core`、`src/app → src/platform`、`src/gen → src/core`。`src/core` 是纯逻辑,不碰浏览器、不碰微信、没有随机和真实时间。
- 改规则必须同时改 `docs/GAMEPLAY.md` 并补测试。
- 改了规则、机器人或出题算法:`src/gen/standard.ts` 的 `GEN_VERSION` 加一,`npm run levels -- --force`,逐关确认还在自己的难度档里。
- 每一关必须不用道具能通关,并通过 `npm run levels` 的全部检查。不要手改 `src/levels/levels.json`。
- 所有文字在 `src/app/strings.ts`,所有外观在 `src/app/draw.ts`,所有手感数值在 `src/core/config.ts`。界面不出现英文,玩家看得到的文字用全角标点。
- 整个游戏只画在一张画布上,不用 DOM(微信小游戏没有 DOM)。
- 新机关、新页面先出效果图给用户看,通过了再做。新机关规则要一句话讲得清。
- 改了界面要实际打开游戏看一遍(截图自检),不能只跑测试。
- 和用户用中文沟通;注释用中文,标识符用英文,风格跟着周围的代码走。
- **版本号**:`package.json` 的 `version` 是唯一来源,打包时注入,显示在暂停页底部和窗口标题。从 0.1.0 开始,每出一个给用户的试玩版加一个子版本(0.1.0 → 0.1.1 → 0.1.2 …),一个问题一个版本,不要攒。Windows 桌面快捷方式名字带版本号(「糖画小蚂蚁 0.1.1」),每次更新时跟着改名,用户靠它判断是不是新版。

## 不要做
- 不要用参考原型(「蚂蚁搬画」)的任何素材、关卡数据或代码;只借鉴玩法类型。
- 不要引入游戏引擎、界面框架或新的运行时依赖。
