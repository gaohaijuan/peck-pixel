# Ant Parade（中文名：糖画小蚂蚁）

> 像素画颜色排序解谜：每关一幅彩色方糖拼成的像素画，点托盘里的颜色盒放出同色蚂蚁，蚂蚁从画的边上往里一块一块把糖搬回家，搬空过关。
>
> - **0.3.0 起基于腾达底座 v3**（scaffold `5d7f20c`，2026-12-03 用户定）：0.2.x 是自写 Canvas 引擎，红米上卡顿发烫、关卡画从 Twemoji 缩出来「颜色丑爆了」，整体换底座。旧代码、规则、机器人、出题器、关卡源文件、文档都在 `legacy/` 当参考（`legacy/PAUSED.md` 是暂停时的状态），**不进包、不再维护**。
> - 身份：代号 `antparade`，商店名「Ant Parade: Pixel Sort Puzzle」，包名 `com.tengdagames.antparade`（开发包 `.qa`），法律页 slug `antparade`。首发只上 Google Play（0.2.7 / versionCode 207 在内部测试轨道，正式版没建）。
> - 玩法块 **`antsort`**（`game/antsort/`，规则见 `docs/01` 第 1–3 节）；底座自带的 `sort`、`tapclear` 只留作对照，接好后删掉。
> - 下面是底座的规矩，本作照办；旧 `legacy/CLAUDE.md` 和底座冲突的以底座为准，差别记在本节末尾。

**本作额外的规矩（从 0.2.x 带过来、用户定过的）**
- 玩法不变：点颜色盒 → 蚂蚁从画的边上往里搬；5 个窝 + 2 个看广告解锁的窝；托盘 4 列、只能拿最前排；问号盒、连体盒、冰块（`docs/01` 第 1–3 节）。
- 画面：像素格画成一颗颗凸起的方糖，外轮廓纯黑，颜色鲜亮、黑要纯黑；界面是上漆彩绘木头的风格（`legacy/docs/art/style.md`、`legacy/docs/art/level-art-standard.md`）。质感对标 Colony Flow。
- 关卡画按 `docs/level-art.md`：Codex 出平涂总图 → `client/tools/art/pixel_sheet.py` 转格子；**不再从 Twemoji 缩**。部分 0.2.x 的画是 Twemoji 改编（CC-BY 4.0），只在 `legacy/` 里，进包的画都是新画的。
- 不要用参考原型（「蚂蚁搬画」）的任何素材、关卡数据或代码；只借鉴玩法类型。
- 年龄和广告（规则 C）：三档年龄题，答之前不启动 SDK；未满 18 一律 CHILD+G、UMP 带 TFUA、不收统计和崩溃报告。底座平台层已有，不另写。
- 性能：静止画面不重画；红米上帧时 p90 ≤ 17ms（0.2.7 卡顿的教训，`legacy/PAUSED.md`）。
- 版本号：`game.json` 的 `version` 是唯一来源，从 0.3.0 起每出一个给用户的试玩版加一个子版本，x.y.9 之后是 x.(y+1).0。
- 冲突处（以底座为准）：旧版「只有英文界面」→ 底座 12 种语言；旧版「只画在一张画布上、不用 DOM」→ Cocos 节点；旧版命令 `npm run …` → `./run.sh …`。

## 文档索引（动手前先读对应文档）

| 文档 | 内容 |
|---|---|
| `docs/new-game.md` | **从 v3 做新游戏的步骤**：身份、玩法、关卡、数值、主题和美术、文案、试玩、上架 |
| `docs/gameplay-block.md` | **玩法块**：外壳和玩法的接口（`GameRules`、`GameplayModule`、`GameView`、`GameHost`），换玩法的 10 步，sort / tapclear 对照 |
| `docs/theme.md` | **主题表**：`config/theme.json` 每个字段管什么、`./run.sh theme` 画哪些图、换主题的步骤、糖果屋实测参数 |
| `docs/levels-format.md` | **数据格式**：玩法数值表 CSV、关卡 JSON、像素图 PNG、关卡索引、经济和界面数值表；`./run.sh level-import` |
| `docs/level-art.md` | **关卡画和关卡难度**：Codex 出 4×4 平涂总图 → `client/tools/art/pixel_sheet.py` 转格子；题材按现实大小配难度；目标过关率曲线、出题器挑摆法、画不够难就改画（按部位藏色）；新手期 |
| `docs/polish.md` | **质感与动效**：材质（一个光源）、动效库（`ui/fx.ts` 一条主线）、反馈链、庆祝和结算、失败复活、自查清单、性能预算 |
| `docs/00-新游戏开工清单.md` | 旧版清单，指向 `docs/new-game.md` |
| `docs/01-玩法与外围系统.md` | 第 1–3 节是默认玩法（排序）的规则；后面是外围系统（4.22 内购）：金币、生命、技能、星级、宝箱、签到、任务、转盘、收藏、每日挑战、连击、关卡类型、广告位、可选系统 |
| `docs/02-玩法接入与关卡.md` | 关卡节奏与难度曲线（前 20 关出完玩法、第 41 关起持平、新鲜感靠收集）、难度怎么量（机器人、level-pick、game-tuner） |
| `docs/03-美术规范.md` | 画风与游戏内美术的制作、验收标准（第 1 节）、资源规格、Codex 出图流程和派图单模板、清晰度 |
| `docs/04-技术架构.md` | 目录、分层、启动流程、平台层、存档、包体与加载 |
| `docs/05-开发规范.md` | 代码、测试、CI、Git、性能、完成标准、开发机分工 |
| `docs/06-平台发布.md` | 两端资质、包体、合规、提审前检查、商店宣传图的制作与验收标准和派图单（第 7 节） |
| `docs/07-里程碑.md` | 新游戏的开发顺序和验收（模板） |
| `docs/08-界面规格流程.md` | 新界面先写规格、后写代码；审查清单 |
| `docs/09-界面设计系统.md` | 界面定版：部件（`ui/kit.ts`）、外壳、各页和弹窗的版式 |
| `docs/10-开发底座.md` | 底座和游戏内容的分界、两端打包、`game.json`、广告开关、多语言、Windows 网页构建 |
| `docs/campaign-sort-order.md` | 排序玩法 160 关的元素顺序（发行线） |

文档是唯一事实来源：改规则或数值时，先改文档再改代码，同一次提交里完成。

## 分工

- **AI（Claude）**：全部代码、配置表、关卡工具、文档；写出图需求。
- **Codex**：全部位图美术（玩法元素、角色、图标、场景、上架图）。AI 在 `art/briefs/` 写需求，Codex 产出到 `art/raw/`（`docs/03` 第 5 节）。界面部件不找 Codex：主题表 + `./run.sh theme` 程序画。
- **用户**：玩法和美术方向、界面验收、平台账号与资质、上架提交。

## 硬性约束

1. **外壳 / 玩法块分界**：外壳（`pages/`、`ui/`、`services/`、`core/meta/`、工具）不 import `game/`，只认 `ui/gameHost.ts` 的 `gameplay()`；换玩法 = 换 `game/<玩法>/` + `config/game/<玩法>/` + `Boot.ts` 的一行 import（`docs/gameplay-block.md`）。
2. **引擎**：Cocos Creator 3.8.8 + TypeScript 严格模式，工程在 `client/`。界面全部由代码生成（`ui/kit.ts`），不拖 prefab。
3. **分层**：`client/assets/scripts/core/` 是纯逻辑：不 import `cc`，不碰节点、存储、时间、`Math.random`（时间由调用方传入，随机用传入种子的 `Rng`）。依赖只能向下：`pages / game → ui → services → core`，`services → platform`。玩法块的规则层（`GameRules`）同样是纯逻辑，工具在 Node 里跑它。
4. **平台隔离**：原生桥等平台调用只允许出现在 `client/assets/scripts/platform/`；其它代码走 `App.platform`，按能力（`hasCapability`）而不是按平台 id 分支。
5. **数值不进代码**：关卡、经济、广告频控、界面手感全部放 `client/assets/resources/config/` 的 JSON；玩法的放 `config/game/<玩法>/`。
6. **颜色和手感走主题表**：颜色、部件形状、按钮手感、弹窗动效只在 `config/theme.json`；改完 `./run.sh theme` 重画，`check` 查戳。
7. **特效只有一条主线**：`ui/fx.ts`（果园原样）+ `ui/motion.ts`（弹簧、页面切换）；不另写粒子 / 震屏库（`docs/polish.md`）。
8. **文案不进代码**：玩家可见的文字都走 `tr('KEY')`；翻译在 `i18n/strings.csv`（每种语言一列），`node client/tools/i18n.mjs` 生成 `strings.json`；改了文案跑 `./run.sh font-subset`。
9. **关卡必须可解**：进包的关卡都要过 `./run.sh level-verify`。
10. **无自建服务器**：存档本地 + 平台云存档，排行榜用平台能力。
11. **变现 = 内购 + 广告**（用户 2026-12-01：工作室现在的游戏都是内购 + 广告，底座「不做内购」的写法已过时）：首版先接广告和「去广告」，留存达标再上金币包、失败礼包、新手礼包；经济、卡死 / 复活弹窗从现在起按带内购来设计（礼包位置预留），商品 ID 一经上线不改。支付走 `platform/`（Android Play 结算库 8、iOS StoreKit，iOS 必须有「恢复购买」），代码已接，总开关 `game.json` 的 `iap.enabled`，商品表 `config/offers.json`（`docs/01` 4.22、`docs/06`）；上架前要在真机上买一遍（Android 要内部测试轨道的包）。广告：总开关 `game.json` 的 `ads.enabled`。iOS、Android 接 AdMob（真实广告位只有上架包 IPA、AAB 用，其它包用 Google 测试广告位）。界面按 `hasCapability('ads')` 决定入口在不在、按 `adsAvailable()` 决定能不能点。金币按「不看广告不够用，看广告加倍」设计。
12. **语言**：App 带 12 种（英、简中、繁中、日、韩、德、法、西、葡（巴西）、意、俄、土耳其），见 `game.json` 的 `languages.app`。**每种语言按当地休闲游戏的说法写，不直译**；字号不缩，放不下就改短（`docs/10` 第 8 节）。
13. **界面不重新设计**：主页、商城、地图、局内、设置等的版式和组件照 `docs/09` 做，只换主题表、插画和文案；要改版式先问用户。
14. **测试与 CI 从简**：只给 `core/` 的规则、关卡生成、外围系统、玩法块的规则层、导入工具和配置对齐写测试（`client/tests/`）；界面、服务、平台层不写单测。CI 只有一条 PR 流水线，三分钟内。
15. **包体**：界面能用代码画的就不用图片；进包的 PNG 压成 256 色调色板（`./run.sh art-compress`，`check` 会查；程序画的部件和元素保持真彩）。
16. **两端一个仓库、一个主干**：不为平台开分支、不复制工程；平台差异只放 `platform/`、`client/native/engine/`、`game.json`。
17. **密钥和 Firebase 配置不进仓库**：签名密钥在 `C:\Vault\<代号>-PlaySigning\`，`google-services.json` 在 `C:\work\secrets\<代号>\`。

## 工作方式（用户 2026-12-02：「所有项目里，只有和你沟通是最顺畅和舒服的，希望可以延续」；照喷喷小龙项目的做法定下来）

**和用户说话**
- 用中文，先说结论。每段工作的最后一条回复固定三块：做了什么、结论（带实测数字或审过的图）、下一步。
- 用户把判断交给你（选题材、定朝向、选方案）时，直接拍板并讲清理由，不反过来问。大改动（难度、经济、核心规则、docs/11 以外的界面大改版）先讲方案，用户点头再做。
- 只在两种时候找用户：要他拍板；要他本人动手（手机上点「继续安装」、Play 后台操作、选图）。别的自己想办法。
- 做不到的直接说，并说清原因和替代办法（例：旁装包买不成 Play 内购，要内部测试轨道的包），不报喜不报忧。
- 被外部卡住时（出图窗口用量用完、等构建、等设备）不空等，先做不依赖它的活，再把卡在哪、什么时候能恢复告诉用户。

**做事的节奏**
1. 先文档后代码，同一次提交。规则和数值的唯一来源是 docs/ 和 config/。
2. 每改完一块就 `./run.sh check`，全绿了再提交。走标准 GitHub 流程（docs/05 第 5 节，主人 2026-12-04 定）：一件能单独验收的事一个 `claude/<主题>-<月日>` 分支、一个 PR，CI 绿了自己 squash 合并、删分支、拉回 `main`；不攒大 PR。仓库公开，密钥、账号、邮箱不进提交。
3. 自己测，不让用户点：功能用 `check`；画面用 Windows 网页包 + 静音最小化的 Edge + 调试接口 `window.__game` 跳页、跳关、截图，自己看图审（docs/10 第 9 节）；真机只抽样（新手、第 1–3 关、新机制首关、一个难关、本次改过的页面、付费和广告），上红米前先向大总管申请。
4. 发现问题顺手修掉，修完在汇报里说一句；改了就要验证（重新出包截图、真机复测），不写「应该好了」。
5. 用别的窗口干活（Codex 出图、打包）时：任务单写全（输入、参考图、输出路径、一次画几张、不用自查），用 `orca orchestration send` 发；回来的结果自己逐张看过、量过才交给用户；不合格附原因重做。
6. 机器资源守规矩：252 / win-orca 同一时间一个重活，开跑前看内存；开的窗口、服务、转发、模拟器测完都关掉。

**美术定方向的流程（喷喷小龙实测顺）**
1. 同一画面出 3 个题材的效果图 → 项目负责人按「题材和名字对不对得上、玩法读不读得懂、能不能长期出内容」选一个，讲理由。
2. 把选中的那张逐条挑问题（颜色和玩法对不对得上、动作是不是「收走」而不是破坏、背景抢不抢、主次清不清楚、界面和实际游戏一致不一致），写成下一版提示词，重画。
3. 用户看过点头，这张就是风格锚图；之后每批（角色整套 → 背景 → 图标和 Logo）都附它画，每批拼总览给用户看。

**真机和平台的坑（都踩过）**
- 小米安装：每次 `adb install` 手机上弹「USB 安装提示」，约 5 秒不点就拒绝。让用户点「继续安装」，脚本重试到成功为止。
- 安卓返回键：Cocos 3.8 没接手柄时不映射成 MOBILE_BACK，要认原始键码 4 和 BACKSPACE（docs/09）。
- 原生动态网格：新建后要 `updateSubMesh` + `onGeometryChanged`，不要开关挂网格的节点（用缩放到 0 藏起来），否则某些角度出乱三角面。
- Play 内购：旁装包就算账号是许可测试员也买不成，只有从 Play 测试轨道下载的包能买（docs/06）。
- 最小化的浏览器窗口里 Cocos 一帧不跑：测试前先 `cdp.mjs keepalive`（docs/10 第 9 节）。

## 开发流程

玩法先写进 `docs/01`、经用户确认 → 写规则层和测试 → 场地（玩法块界面）→ 关卡 → 数值（先讲方案）→ 主题表和美术 → 文案 → 试玩、截图审查 → 用户验收 → 打包上架。新界面先写 `docs/ux/` 规格（`docs/08`）。

大改（难度、经济、核心规则）自己想清楚并核对合理，讲给用户，用户确认后才动手；关卡生成、校验、工具这类实现细节自己定、直接做。

## 常用命令

```bash
# Mac 上（需要 Cocos Creator 3.8.8）
./run.sh                       # 拉最新代码 → 构建网页版 → 起本地服务 → 独立 Chrome 窗口打开（试玩模式：资源加满、所有关能点开）
./run.sh level 12              # 直接进第 12 关
./run.sh auto [起] [止]        # 机器人代打
./run.sh page shop             # 启动后直接打开某一页
./run.sh real                  # 按真实存档进度
./run.sh serve | lan | editor  # 不重新构建 / 开到内网给别的设备测 / 打开 Cocos Creator
./run.sh record 12 60 en       # 录广告视频素材：机器人快打，1080×1920 mp4 到 recordings/
./run.sh cdp logs | eval '<表达式>' | shot <文件> | burst <目录> <张数> <间隔毫秒> | watch
./package.sh                   # 打包：1 iOS · 2 Android · 3 网页版（docs/10 第 4 节）

# Linux 上（Node 22+）；GAME=tapclear 切到点消模板，默认 sort
./run.sh check                 # 类型检查 + .meta / 图片压缩 / 主题戳 / 存档前缀检查 + 单测（和 CI 相同）
./run.sh test                  # 只跑单测
./run.sh theme [--preview p]   # 按主题表重画全部部件和占位图（结果要提交）
./run.sh level-gen [起] [止]    # 排序玩法出题（config/game/sort/gen.json → levels/、levels.json；结果要提交）
./run.sh level-import <文件> [--pick] [--dry]   # 导入数值表 CSV / 关卡 JSON / 像素图 PNG（docs/levels-format.md）
./run.sh level-pick [起] [止] [--probe]          # 按目标过关率挑摆法
./run.sh level-verify          # 全部关卡按参考解能过
./run.sh tuner audit|check|report               # game-tuner 难度体检（client/tools/tuner.json）
./run.sh eco-sim               # 金币的账（--no-ads、--win=0.5 …）
./run.sh native-apply | native-icons | meta | art-compress | font-subset
node client/tools/i18n.mjs     # strings.csv → strings.json
```

## 测试环境分工

- **Linux 开发机（252）写代码**：检查、单测、关卡工具、金币模拟、game-tuner 在这里跑。
- **Windows（win-orca）网页构建 + Orca 浏览器点测**：代码走 git（Windows 那边把 252 当远程 fetch），`CocosCreator.exe --project <仓库>\client --build "configPath=<仓库>\client\build-config\web-mobile.json"`（退出码 36 = 成功，用真实盘符路径，不走联接），构建完 `git checkout -- client`；`node tools\windows\static-server.cjs <web 目录> <端口>` 隐藏窗口起服务，`orca tab create --environment win-orca …` 打开、`orca mouse` / `orca screenshot` / `orca eval` 点测，测完关标签、停服务（`docs/10` 第 4 节）。不抢主人桌面：能命令行就不开编辑器，窗口最小化或放后台，用完关掉。
- **Mac（Mac-Image-Worker）**：iOS 打包、`./run.sh` 试玩；除 git 同步、`./run.sh`、`./package.sh` 外不改文件、不装软件。
- **252 上的重活限量**（2026-12-01 定）：win-orca 和 252 是同一台机器（WSL），整台同一时间只跑 1 个重活（game-tuner 体检 / 调关 `--parallel` 最多 4、无窗口浏览器批量截图或试玩、Cocos 网页导出、大批量出图后处理）；开跑前看可用内存（`awk '/MemAvailable/{print $2/1048576}' /proc/meminfo`），低于 8GB 就等；跑完马上关浏览器、node 服务等子进程。内存每分钟记在 `/home/dev/memlog/`。
- **测试**：关卡难度交给 game-tuner，功能靠 `./run.sh check`；不让 AI 一关关点着玩、不长时间跑浏览器或模拟器。真玩只在红米上抽样（新手引导、第 1–3 关、每种新机制第一关、一个难关、中后期各一关），用前确认没人在用，测完卸载 QA 包。
- **汇报**：直接对接主聊天「狗腿子」；每段工作结束时最后一条回复写清做了什么、结论、下一步。要花钱、公司身份、过审 / 被拒、上架后台、跨项目协调、关键美术选图才直接发主聊天。
