# 换主题（主题表）

整套界面的颜色、部件形状、按钮手感、弹窗动效都由一张表决定：`client/assets/resources/config/theme.json`。换主题 = 改这张表 + 跑一条命令，不改代码、不找 Codex。

```bash
# 改 client/assets/resources/config/theme.json
./run.sh theme              # 重画全部部件和占位图（约 15 秒），补 .meta
./run.sh theme --preview /tmp/skin.png   # 另出一张总览图看效果
./run.sh check              # 主题表改了没重画会报错（比对 client/tools/art/theme.stamp）
```

另一套完整的示例主题在 `docs/themes/sky.json`（蓝天白卡，v2 的默认）：复制过去覆盖 `theme.json`、`./run.sh theme`，整套界面就换了。

## 1. 主题表管什么

| 段 | 字段 | 用在哪 |
|---|---|---|
| `palette` | `bgTop`、`bgBottom`、`bgDeco` | 页面背景竖向渐变、背景上慢慢飘的装饰 |
| | `board`、`boardEdge`、`cell` | 局内盘面（深色：加亮混合的闪光在深色上才亮）、格子 |
| | `panel`、`panelEdge`、`panelInk`、`panelSub`、`inset` | 面板 / 弹窗的顶面、厚边（框）、正文字、次要字、内嵌格子 |
| | `hud`、`hudInk` | 顶栏胶囊、局内道具托盘、进度条槽，和上面的字。`hud` 浅（亮度 > 160，默认是糖果屋的奶油胶囊 `#FFF3E0`）：胶囊几乎不透明、字用 `hudInk` 不描边；深：半透明深色、白字描边 |
| | `outline` | 彩色底上白字的描边、字影 |
| | `shadow`、`dim` | 软影子、弹窗压暗的颜色（用背景色相的深色，不用纯黑） |
| | `accent`、`gold`、`good`、`bad` | 强调（金币数、标题）、金色、好 / 坏（对勾、红点） |
| `buttons` | `green` `blue` `yellow` `red` `gray` `purple` | 按钮顶面色；侧面、字影自动加深 |
| `rarity` | `common` … `legend` | 收藏卡框、开箱光 |
| `pieces` | 6 个颜色（本作 12 个：关卡方糖色，见 `art/briefs/level_figures.md`，最后一个纯黑是轮廓色） | 玩法元素的占位色（排序的糖果、点消的方块），目标图标、粒子也用 |
| `confetti` | 6 个颜色 | 过关彩纸 |
| `shape` | `radius` | 圆角 = 高 × radius（0.5 = 圆头药丸） |
| | `thick` | 下沿厚度 = 高 × thick（按下时顶面沉下去这么多） |
| | `bevel` | 倒角亮边 / 暗边宽 = 高 × bevel |
| | `shadow {blur, dx, dy, alpha}` | 软影子（× 高）；光从上方来，dx、dy 不能是负的 |
| | `gradient {top, bottom}` | 顶面渐变：顶部提亮、底部压暗 |
| | `highlight {soft, dot, gloss}` | 左上柔光、小亮点、顶部光泽带的不透明度 |
| `motion` | `press`、`pressIn`、`pressOut`、`overshoot` | 按钮按下缩到几倍、用几秒，松开几秒带回弹回到 1（`ui/kit.ts` 的 `onTap`） |
| | `popupFrom`、`popupIn`、`popupFade`、`dimAlpha` | 弹窗从几倍弹到 1、用几秒、淡入几秒、压暗多深（0–255）（`ui/popup.ts`） |
| `images` | `homeBg`、`logo` | 首页背景图、Logo 的图键（没有 = 用 palette 画渐变 + 装饰） |

`core/theme.ts` 的 `validateTheme` 会查：颜色格式、字段齐全、`shape` 的取值范围（影子不能朝上）、`motion` 的范围。

## 2. 一条命令画出来的东西

`./run.sh theme`（`client/tools/art/skin.ts`）按主题表重画这些目录里的**全部**图（重画前清掉旧图；`.meta` 按路径算 UUID，重画后引用不断）：

| 目录 | 内容 | 新游戏 |
|---|---|---|
| `ui/skin/` | 立体部件：按钮 `j_btn_*`、面板 / 弹窗 `f_popup`、丝带 `f_ribbon`、格子、进度条、开关、图标键、白色图标 `f_g_*`、数字 `j_dg_*`、引导手指 | 程序画，**一直用**（换主题色重跑即可） |
| `ui/kit/` | 粒子和特效用的白图（星、圆、光、彩纸） | 一直用 |
| `ui/icon/` | 金币、生命、星星、宝箱、入口、道具、关卡类型、桂冠… | 占位：能沿用就沿用，和新画风不搭的让 Codex 按同名同尺寸重画 |
| `ui/game/` | 玩法元素：排序 `s_*`（`svg/sort.ts`）、点消 `p_*` | 占位：换成 Codex 出的同名图 |
| `ui/bg/`、`card/` | 背景、章节背景、收藏卡 | 占位：换成 Codex 出的图 |

**换成美术出的图以后不会被冲掉**（2026-12-02 喷喷小龙踩过：重跑 theme 清掉了 Codex 的背景、启动页、角色切图）：插画走 `client/tools/art/import_art.py`，清单 `client/tools/art/art_manifest.json` 登记「输出路径 → 来源、显示宽」（`boot/` 开头的进 `assets/boot`，原图不够 3 倍不放大）；切图工具切出来的一组图把前缀写进清单的 `_keep`。登记了的路径 `./run.sh theme` 不删、不写。

九宫格边距写到 `client/tools/art/slices_skin.json`（`.meta` 按它切），影子外扩写到 `config/skin.json`（布局时扣掉）。图片规则照 `docs/03`：进包的 PNG 压成 256 色（部件和元素有大块渐变的保持真彩，`check` 会查）。

画法在 `client/tools/art/svg/`：`material.ts`（材质：渐变、倒角、高光、软影子）、`pieces.ts`（部件）、`icons.ts`（图标、卡、背景）、`sort.ts`（排序玩法元素）。改了画法把 `skin.ts` 的 `GENERATOR` 加一，戳跟着变，`check` 会提醒重画。

## 3. 运行时也跟着变的

`ui/theme.ts` 启动时读主题表，`ui/kit.ts` 的 `COLOR`、`MOTION` 从它来：文字颜色、描边、压暗色、按钮手感、弹窗动效、背景渐变、彩纸颜色。代码里不写死颜色——要新颜色就加到主题表（`core/theme.ts` 的类型、校验一起加）。

## 4. 换主题的步骤

1. 定调：主色（背景渐变）、面板色、框色、字色，按钮六色。先拿竞品或效果图取色。
2. 改 `theme.json`；形状参数先别动（糖果屋的圆头果冻已经验证过手感），要更扁平再降 `thick`、`highlight`。
3. `./run.sh theme --preview /tmp/skin.png` 看总览；`./run.sh check`。
4. 在 Windows / Mac 上构建看实际页面（`docs/10` 第 4 节），主页、局内、弹窗、结算各截一张，按 `docs/polish.md` 第 6 节的清单自查。
5. 提交：主题表、重画的图、`theme.stamp`、`slices_skin.json`、`skin.json` 一起。

## 5. 默认主题「candy」是怎么来的（糖果屋实测）

默认值照 **Sweet Candy House / Sweet Triple**（工作室的质感标杆，仓库 `/home/dev/sweet-triple`，只读）量出来，1080 宽画布：

| 项 | 糖果屋 | 主题表 |
|---|---|---|
| 正文字 | 棕 `#6B2404` | `palette.panelInk` |
| 字描边 | `#742507` | `palette.outline` |
| 面板 | 奶油 `#FFF6D5` | `palette.panel` |
| 面板框 / 强调粉 | `#F06292`（框深一档 `#E0457E`） | `palette.panelEdge` |
| 药丸按钮 | 粉 `#F0508A`、绿 `#7CC84A`、奶油 `#FFF1DC` | `buttons.red`、`buttons.green`、（奶油按钮用 panel） |
| 按钮形状 | 圆头（半径 = 高 / 2），上缘一条亮光带 + 左上小亮点，下缘深一档厚边（约 7% 高） | `shape.radius 0.42`、`thick 0.08`、`highlight.gloss 0.5 / dot 0.9` |
| 按钮字 | 彩色按钮 = 奶油字 + 棕描边；字号 0.42 × 按钮高 | `ui/kit.ts` 的按钮字 |
| 圆按钮影子 | rgba(128,64,51,0.3) 偏移 (0,6) 模糊 6 | `shape.shadow {blur .1, dx 0, dy .06, alpha .3}`、`palette.shadow` |
| 按下 | 0.06 秒缩到 0.93，松开 0.1 秒 back 回 1 | `motion.press 0.93`、`pressIn 0.06`、`pressOut 0.1`、`overshoot 1.7` |
| 弹窗出现 | 0.22 秒 scale 0.7→1（back ease-out）+ 0.15 秒淡入 | `motion.popupFrom 0.7`、`popupIn 0.22`、`popupFade 0.15` |
| 压暗 | rgba(47,11,0,0.6)（暖棕，不是蓝黑） | `palette.dim #2F0B00`、`motion.dimAlpha 153` |
| 弹窗面板 | 宽 84%，粉框 14，圆角 60；丝带标题压在上沿，奶油字 + 棕描边 | `ui/popup.ts`（`skin/f_ribbon`，`COLOR.cream` 字） |
| 价格字 | 黄 `#FFE45C` + 描边 `#8E1E12` | `palette.accent` |

量法：读糖果屋的 `scripts/ui/kit.gd`（颜色常量、按钮 / 弹窗的 tween 参数）、`assets/ui/*.png`（取色、量厚边和圆角）、`docs/store/promo/*.png`（整页比例）。底座画布 720 宽，像素值 × 0.667 换算。
