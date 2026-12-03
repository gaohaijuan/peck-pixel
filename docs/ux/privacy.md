# 设置 → 隐私与条款（privacyPopup）

> 2026-11-29 为工作室统一基线第 25、27、33 条加（用户层技能 game-studio-pipeline `references/12-studio-baseline.md`、`11-privacy-legal.md` 第 4 节）。版式照通用弹窗（`docs/09` 第 7 节「弹窗」，蜂蜜木框皮肤），不新增部件。

## 入口
设置弹窗（主页齿轮）原来的「隐私政策」「隐私选项」两个整行按钮合成一个「隐私与条款」（`UI_PRIVACY_LEGAL`），设置弹窗总高度不变或变矮。暂停弹窗里没有。

## 内容（从上到下，没有的项整行不出、弹窗跟着变矮）
| 行 | 出现条件 | 样子 | 点了 |
|---|---|---|---|
| 数据统计（`H_ANALYTICS`） | `App.platform.analyticsState().eligible`：年龄 13+、在开放地区、UMP 问过、GDPR 地区同意了 TCF 第 1 项 | 和设置里音乐、音效一样的开关行（行底 + 图标 + 字 + 开关），默认开 | 开 / 关；关 = 撤回，原生立即停止统计 |
| 隐私政策（`UI_PRIVACY_POLICY`） | 配了 `game.json` 的 `privacyPolicy` | 绿色整行按钮 | 系统浏览器打开；中文界面开 `/zh/` |
| 用户协议（`UI_TERMS`） | 配了 `terms` | 同上 | 同上 |
| 隐私选项（`UI_PRIVACY_OPTIONS`） | 有广告且 UMP 说这个用户需要（欧洲等地） | 同上 | 打开 Google 的同意表；打不开提示 `BOOT_FAIL` |
| 联系我们：邮箱（`UI_CONTACT`） | 配了 `contactEmail` | 26 号深棕字，居中，可折行 | — |
| 统计 ID + 删除说明（`UI_ANALYTICS_ID`、`UI_DELETE_HINT`） | 统计开着且拿到了 ID | 22 号字，各最多两行；统计关着时藏起来，弹窗下沿跟着收上去 120（上沿、标题不动） | — |

## 不做
- 不弹「统计是什么」的说明窗（统计按资格默认开，开关只用于撤回）。
- 不在关掉统计后追加提示。
