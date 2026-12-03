# 新游戏提示词

做新游戏时，把下面「提示词」整段复制给 AI（Claude Code、Codex 等），把 `【】` 里的内容换成这款游戏的。AI 会从这个仓库克隆出新仓库，读完文档，按 `docs/new-game.md` 一步步做。

---

## 提示词（复制这一段）

```text
我们要做一款新的竖屏休闲手游，基于腾达底座 v3（【底座仓库地址】）来做（不要在底座仓库里改）。

新游戏：
- 名字：【中文名 / 英文名】
- 代号：【小写英文，例如 candysort】
- 一句话玩法：【例如：把困在格子里的糖果按颜色送进罐子，三个一样的装满一罐】
- 主题和画风：【例如：甜品店，明亮可爱】
- 新仓库：【GitHub 地址，或者「帮我在 crazyniu 下建一个私有仓库」】
- 包名前缀：【例如 com.xxx】
- 发行平台：只上海外的 Google Play（Android）和 App Store（iOS）。
- 和底座不一样的地方：【没有就写「没有」；例如：不要转盘 / 要加体力以外的第二种货币】

请这样做：
1. 克隆底座到新目录，换成新仓库的远程地址，先跑 `cd client && npm ci && cd .. && ./run.sh check` 确认底座是好的。
2. 依次读 CLAUDE.md、docs/new-game.md、docs/gameplay-block.md、docs/theme.md、docs/levels-format.md、docs/polish.md，其余文档用到时再读。
3. 按 docs/new-game.md 的步骤做：先改身份（game.json、代号、CLAUDE.md、README），然后把玩法规则写进 docs/01 第 1–3 节给我确认；我确认以后再换玩法代码。
4. 界面、外围系统（金币、生命、技能、签到、任务、转盘、收藏、每日挑战、连击、商城、地图、设置、结算）、平台层、打包脚本都照底座用，不重写、不重新设计版式；要改先问我。
5. 数值（经济、难度）先讲方案、跑 ./run.sh eco-sim 给我看，我确认再改。主题表（config/theme.json）换成新画风的颜色、./run.sh theme 重画部件；玩法元素、图标、背景写出图需求给 Codex，按 docs/new-game.md 第 5 步的清单换掉占位。
6. 每一步做完跑 ./run.sh check；能在 Mac 上试玩时用 ./run.sh lan 把内网地址发给我测。
7. 回复用中文；每次汇报末尾写「还有哪些没处理」。
```

---

## 只换皮（玩法不变）时用这一段

```text
基于腾达底座 v3 做一款换皮游戏：玩法就用底座的默认玩法块 sort（排序），只换主题表、玩法元素的图、名字和文案。
名字【】，代号【】，主题【】，新仓库【】，包名前缀【】。
按 docs/new-game.md 做，第 2 步只换元素的叫法、第 3 步沿用排序的关卡，其余照做；先读 CLAUDE.md。回复用中文。
```

## 给底座本身加功能时用这一段

```text
在腾达底座 v3 本身上改：【要加的通用功能或要修的 bug】。
先读 CLAUDE.md、docs/gameplay-block.md（外壳和玩法块的分界），改完同步更新相关文档，./run.sh check 通过后提交。
```

---

## AI 拿到提示词后会做什么

| 步骤 | 谁 | 结果 |
|---|---|---|
| 克隆、改身份、`native-apply` | AI 直接做 | 新仓库能跑，名字和包名换好 |
| 写玩法规则 | AI 写、**你确认** | `docs/01` 第 1–3 节 |
| 换玩法代码、测试、关卡校验 | AI 直接做 | `./run.sh check`、`level-verify` 通过 |
| 数值 | AI 讲方案、**你确认** | `economy.json`、`levels.json` |
| 美术 | AI 写需求、Codex 出图、**你验收** | 占位图全部换掉 |
| 文案 12 种语言 | AI 直接做 | `i18n/strings.csv` |
| 试玩 | AI 在 Mac 上跑，**你测** | `./run.sh lan` 的内网地址 |
| 上架 | **你办资质**，AI 打包 | `./package.sh` 出 IPA / AAB |
