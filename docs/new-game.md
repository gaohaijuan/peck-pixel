# 用腾达底座 v3 做一款新游戏

v3 把游戏拆成**外壳**（不改）+ **玩法块**（换）+ **主题表**（换色）+ **身份**（换名）。新游戏通常只动四样：玩法块、主题表和 Codex 出的图、数值表、文案。每一步做完都 `./run.sh check`。标「问用户」的等用户确认。

先读：`CLAUDE.md`（硬性约束）、`docs/gameplay-block.md`（玩法块）、`docs/theme.md`（主题表）、`docs/levels-format.md`（关卡和数值的格式）、`docs/level-art.md`（关卡画怎么出、难度怎么定）、`docs/polish.md`（质感与动效）。

## 第 0 步：开新仓库

```bash
git clone <底座仓库> <代号> && cd <代号>
git remote rename origin scaffold          # 以后挑底座的修复 cherry-pick
cd client && npm ci && cd ..
./run.sh check                              # 底座应该全绿
```

## 第 1 步：身份（直接做）

| 改什么 | 在哪 |
|---|---|
| 代号（小写字母；存档键前缀、密钥目录都用它） | `game.json` 的 `codeName`；`platform/platform{Debug,Native,Wechat}.ts` 的 `const PREFIX = '<代号>.'`（`check` 查两边一致）；`client/package.json`、`client/build-config/*.json` 的 `name` |
| 游戏名（每种语言按当地叫法） | `game.json` 的 `name`；文案 `BOOT_NAME` |
| 包名 | `game.json` 的 `ios.bundleId`、`android.packageName`：`com.tengdagames.<英文名小写>`，到建 Play 应用时再定（定了不能改） |
| 广告 | `game.json` 的 `ads`、`ios.admobAppId`、`android.admobAppId`：现在是 Google 测试值；上架前在公司 AdMob 账号建应用和激励广告位再填（`store/app-ads.txt` 是公司发布商 ID，不用改） |
| 内购 | `game.json` 的 `iap.enabled`（默认开）；`config/offers.json` 的商品 ID 用通用名（`no_ads`、`starter_pack`、`coins_t1`…），建 Play / App Store 应用时在两边后台建同名商品，一经上线不改（`docs/01` 4.22、`docs/06`） |
| Firebase | `google-services.json` / `GoogleService-Info.plist` **不进仓库**，放 `C:\work\secrets\<代号>\`，打包脚本拷进去 |
| 法律 | `store/legal/*.md` 把【游戏名】【GAME NAME】【package】换掉，发布到工作室法律站，网址填 `game.json` 的 `privacyPolicy`、`terms` |
| 应用图标 | `art/approved/logo/logo_1024.png` → `./run.sh native-icons` |
| CLAUDE.md、README.md | 第一行游戏名、一句话玩法 |

然后 `./run.sh native-apply`，提交。

## 第 2 步：玩法（问用户）

和用户把玩法聊清楚，写进 `docs/01` 第 1–3 节（规则、胜负、事件、道具、失败原因、复活效果），按 `docs/02` 第 5 节排前 50 关（第几关出什么机制、难关在哪）。**用户确认后再写代码。**

- 和排序类似（挪、收、分类）：直接用 `sort` 玩法块，只换元素的图和文案；
- 别的玩法：照 `tapclear` 模板写新的玩法块（`docs/gameplay-block.md` 第 3 节的 10 步），写完删掉不用的块。

## 第 3 步：关卡（直接做）

- 有出题器（排序）：改 `config/game/<玩法>/gen.json` 的段落和定制关，`./run.sh level-gen`；
- 没有出题器：主人填数值表 / 关卡 JSON / 像素图，`./run.sh level-import <文件> --pick`（`docs/levels-format.md`）；
- 校验和难度：`./run.sh level-verify`（必须过）、`./run.sh level-pick --probe`、`./run.sh tuner audit` → `check` → `report`（252 上一次只跑一个重活）。

## 第 4 步：数值（先讲方案，用户确认后改）

`economy.json`（功能开放关、道具、生命、宝箱、签到、转盘、任务、连击、收藏；可选系统：特殊挑战、计时无尽、存钱罐、IQ 分、主题轮换，默认关）、`ads.json`、`shell_ui.json`。改完 `./run.sh eco-sim` 和 `./run.sh eco-sim --no-ads`，把“一天挣多少、花多少、看几次广告”讲给用户。内购的商品表 `config/offers.json`（礼包内容换成本作的道具、金币包按本作的金币价值定，还有「去广告」到底去掉什么，`docs/01` 4.22）一起讲。

## 第 5 步：主题和美术（用户验收）

先读 `docs/03` 第 1 节（游戏内美术的制作与验收标准）：风格在真实可玩局面上定，派图单照 `docs/03` 第 5 节的模板填，进包后用同一状态的新构建截图和定稿并排对。

1. **主题表**：`config/theme.json` 换成本作的颜色（`docs/theme.md` 第 4 节），`./run.sh theme`。部件、按钮、弹窗、白色图标全是程序画的，不用 Codex。
2. **Codex 出图**（`docs/03`；需求写在 `art/briefs/`，产出 `art/raw/`）：替换这些占位，**同名同尺寸**：

| 占位 | 位置 |
|---|---|
| 玩法元素 | `resources/ui/game/`（排序：元素 `s_item_*`、盆 `s_cup_*` / `s_full_*`、绳 `s_rope*`、横杆 `s_rail`、藤蔓锁 `s_vine`…；点消：`p_*`） |
| 金币、生命、星星、宝箱、入口、道具图标、桂冠 | `resources/ui/icon/`（和画风不搭的才换） |
| 主页 / 章节背景、Logo | `resources/ui/bg/`、`theme.json` 的 `images` |
| 收藏卡 | `resources/card/` + `config/cards.json` + 文案 `CARD_*` |
| 吉祥物（结算页、首页） | `pages/result.ts` 的吉祥物卡、玩法块 `homeHero` |
| 加载页 | `client/assets/boot/` |

进包后 `./run.sh art-compress`、`./run.sh meta`。注意：Codex 的图放进 `ui/icon` 等目录后，`./run.sh theme` 会重画这些目录——要保留的图从 `skin.ts` 的 `OWNED` 里拿掉那个目录，或者把它的画法换成“拷贝 art/approved 里的图”。

## 第 6 步：文案（直接做）

`i18n/strings.csv`（12 种语言，按当地休闲游戏的说法写，不直译，放不下改短）：游戏名、章节名、玩法说明 `TIP_*`、失败 / 复活 `UI_LOSE_*` / `REVIVE_*`、道具名 `H_SKILL_*`、任务名。改完 `node client/tools/i18n.mjs`、`./run.sh font-subset`（原字体放 `art/raw/fonts/`，见 `client/tools/font_subset.py` 开头）。

## 第 7 步：试玩和验收

- Mac：`./run.sh`、`./run.sh real`、`./run.sh auto`、`./run.sh page shop`、`./run.sh lan`（给用户测）；
- Windows（win-orca）：网页构建 + Orca 浏览器点测（`docs/10` 第 4 节）；
- 截图按 `docs/polish.md` 第 6 节自查，和竞品并排；上线前按 `docs/03` 第 1 节「交付与还原」逐项复测小屏、长屏、安全区、各语言和交互状态；
- 真机只在红米上抽样（新手引导、第 1–3 关、每种新机制第一关、一个难关、中后期各一关）；
- 广告视频素材：`./run.sh record 12 60 en`（机器人快打、1080×1920 mp4）。

## 第 8 步：上架

`docs/06` 的清单 → `game.json` 换真实 AdMob、包名、法律网址 → 商店文案和上架图（制作与验收标准、派图单见 `docs/06` 第 7 节，文件和工具见 `docs/10` 第 6 节）→ `./package.sh`。签名密钥放 `C:\Vault\<代号>-PlaySigning\`（`tools/windows/make-upload-key.ps1` 生成，不进仓库）。

## 不要做的事

- 不改外壳的版式和组件（`docs/09`）；要改先问用户。
- 不在玩法块里另写粒子、震屏、弹窗动效（用 `ui/fx.ts`、`ui/motion.ts`、主题表的 `motion`）。
- 不把数值、文案、颜色写进代码；不在 `core/` 里用 `cc`、时间、`Math.random`、存储。
- 不为平台开分支；平台差异只放 `platform/`、`client/native/`、`game.json`。
