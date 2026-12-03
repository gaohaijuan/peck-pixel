# 质感与动效（polish）

底座 v3 的画面和手感照两份标杆定：**特效、连击、庆祝、结算**照果园（Orchard Bazaar，原样搬来、参数不动）；**界面部件、按钮手感、弹窗动效**照糖果屋（Sweet Candy House，实测参数进主题表，`docs/theme.md` 第 5 节）。新游戏照用，不自己另造一套；方法论见用户层技能 game-visual-polish。

## 1. 材质：一个光源

所有程序画的部件（按钮、面板、格子、图标键、条）共用一个光源：从上方照下来，**上亮下暗、影子落正下方**。参数全在主题表 `shape`：

- 顶面竖向渐变（`gradient`）+ 顶部光泽带（`highlight.gloss`）+ 左上小亮点（`highlight.dot`）；
- 下沿一圈深一档的厚边（`thick`，按下时顶面沉下去这么多）、倒角亮边 / 暗边（`bevel`）；
- 软影子（`shadow`），颜色用背景色相的深色（`palette.shadow`），不用纯黑；
- 圆角按高度比例（`radius`），同一套比例用在所有部件上。

画法在 `client/tools/art/svg/material.ts`，一条命令 `./run.sh theme` 重画；换主题时质感跟着走。

## 2. 动效库（只有一条主线）

| 文件 | 内容 |
|---|---|
| `ui/fx.ts` | **特效主线（果园原样）**：`popIn` / `popOut` / `fadeIn`（出现消失）、`breathe` / `wiggle` / `bob`（待机）、`shake` / `trauma`（震屏，trauma 叠加衰减）、`punch` / `squash`（打击形变）、`flyArc`（弧线飞行）、`countUp`（数字滚动）、`cannon` / `confetti` / `sparkle` / `fountain`（粒子）、`ripple` / `ring` / `rayBurst` / `glowPop` / `flash` / `rays`（光效）、`floatUp`（飘字）、`delay` |
| `ui/motion.ts` | 果园没有、外壳要的：弹簧（`press` / `release` 按压回弹、`land` 落地、`jiggle` 抖一下）、页面切换（`slideIn`、`fadeTo`）、错峰入场 `staggerIn`、每帧回调 `onTick` |
| `ui/kit.ts` 的 `onTap` | 按钮手感：按下 `motion.pressIn` 秒缩到 `motion.press`，松开 `motion.pressOut` 秒带过冲（`overshoot`）回到 1（糖果屋 0.93 / 0.06 / 0.1） |
| `ui/popup.ts` | 弹窗：压暗淡入（`dimAlpha`）、面板 `popupFrom → 1`（back ease-out，`popupIn` 秒）+ `popupFade` 秒淡入；丝带标题 |
| `core/fx/` | 纯数学（缓动、弹簧、错峰延时），有单测 |

不要再写第二套粒子 / 震屏库（v3 删掉了重复的 `ui/particles.ts`、`core/fx/shake.ts`）；玩法块的特效也用 `ui/fx.ts`，放在 `host.fly` / `host.under`。

时长和缓动的约定：出现 0.2–0.4 秒 backOut；消失 0.12–0.2 秒 quadIn；飞行 0.35–0.5 秒 quadIn 带弧（`arc` 80–160）；待机呼吸 1–2.5 秒一周期、幅度 3–6%；同一批东西错峰 0.04–0.09 秒。

## 3. 操作反馈链（局内）

每一步有效操作都给一串反馈（`pages/play.ts`，果园的连击系统）：

1. **当下**：元素被拿起 / 放下的形变（squash、punch）、点击音、轻振动；
2. **命中**：玩法调 `host.hit(world, size)` → 连击计数，连击条分四档颜色（`COMBO_COLORS`），档位上去时整屏“发烧”（`FEVER`：底下垫光、边框呼吸、往上飘的光点）；
3. **夸奖**：连击到档时出夸奖字（文案键）+ 星星爆开 + 小震屏（`praise` / `praiseImpact`）；
4. **完成一组**：收篮 / 消除时的光环、闪光、粒子飞向目标，目标计数器跳一下（`goalHit`），最后一个到时数字正好对上；
5. **断连**：一段时间没命中，连击条淡出（`fadeCombo` / `missCombo`）。

卡住、没效果时也要有反馈：道具键变灰（`skillOff`）、小手指指向能救场的道具（`skillsChanged(nudge)`）、提示文案。

## 4. 过关庆祝和结算

`celebrate()`（局内，约 1.2 秒）：闪白 → 放射光 → 光环 → 震屏 → 两角彩纸炮 → 四发错峰烟花 + 振动 + 胜利音。

结算页（`pages/result.ts`，果园原样，时间点在 `shell_ui.json` 的 `win`）：桂冠转进来（`wreathAt` / `wreathIn`）→ 吉祥物卡（`mascotAt`）→ 这一关收的东西沿弧线一个个飞上桂冠（`flowerAt`、`flowerGap`、`flowerFly`，玩法块 `resultItems` 给图）→ 收齐一鼓 → 丝带牌子落下（`plaqueDrop`）→ 星星一颗颗砸下（`starGap`）→ 金币滚动（`coinsRoll`）→ 按钮（最晚 `buttonsMaxAt` 秒）；常驻彩屑慢慢落。

## 5. 失败、卡住、复活

- 最后一步播完停 `lose.pause` 秒（让玩家看清怎么输的）→ 震屏 `lose.trauma` + 失败音；
- **卡住**（排序玩法：没步可走或死局）：先弹“卡住了”，给救场道具（`rescueSkills`）和重来，不直接判输；
- **复活页**：光球 + 跳动的心、复活说明（玩法块 `reviveKey`：再给几步 / 多一根空绳 / 加时间）；第一次看广告（`rv_revive`），之后 `reviveCoins` 金币（配了 `reviveCoinsBy` 就逐次涨价）；每局最多 `reviveMax` 次；救急礼包卡（有内购时，`docs/01` 4.22）；「放弃」先二次确认会扣一条命（有生命系统、不是每日挑战时）；
- **失败页**：扣命、重来 / 回主页。

## 6. 自查清单（每次改画面后）

按 game-visual-polish 的清单打分（每项 0–2）：

1. 一个光源：所有部件上亮下暗、影子同向，没有扁平色块；
2. 厚度与倒角：按钮、面板看得出厚度，按下会沉；
3. 颜色：背景、面板、按钮三层分得开；字在任何底上都清楚（描边 / 字影）；
4. 按钮手感：按下缩、松开回弹，有声音；
5. 弹窗：压暗 + 弹出 + 淡入，关闭有收回；
6. 页面切换：不硬切；
7. 待机：主页、结算有在动的东西（呼吸、飘、闪），但不抢主按钮；
8. 操作反馈：每一步都有形变 + 声音，命中有粒子；
9. 连击和夸奖：档位越高越热闹；
10. 过关庆祝：闪白、放射光、彩纸、烟花，结算有节奏地一样样出来；
11. 失败：先停顿再出页，有复活；
12. 加载 / 主页：不是静止的一张图。

截图和竞品并排（Royal Match、Pixel Flow 的商店图、糖果屋的宣传图）看差距，差的项改完再截一次。

## 7. 性能预算

- 帧率：目标 60fps，最低不低于 45fps（中端安卓）；
- Draw call：局内 ≤ 40，其它页 ≤ 60。合批靠**动态图集**：`Boot` 打开 `dynamicAtlasManager`（不清图片缓存），边长 ≤ 512 的小图（部件、元素、图标、卡）运行时拼到 4096 的大图上（最多 2 张，设备上限小于 4096 就用设备上限），字默认位图缓存（`kit.text` 的 `BITMAP`）也拼进去；小图的 `.meta` 不开 mipmap（`tools/cocos/meta.mjs`，Cocos 的动态图集不收带 mipmap 过滤的图），大图（背景、插画）照旧开。图集只加不回收（字换内容、页面重建都占新地方），换页时到了 2 张就清空重拼（`ui/atlas.ts` 的 `tidyAtlas`；标脏时要连 `renderData.textureDirty` 一起标，不然合批还认旧图集的哈希）。量字宽用 `kit.measure` / `textWidth`，不要 `updateRenderData(true)`（强制重画，每次在图集里占一块新地方）。打断合批的：`Graphics`、`Mask`、`grayscale`、自定义材质、大图夹在中间——层级里尽量把它们放在一起或放最上/最下；
- 粒子：每次爆发 ≤ 60 个，同时在场 ≤ 200 个；粒子节点用完就回收（`fx.ts` 里都是短命节点，结束自动销毁）；
- 不在每帧里新建节点或 `tween`；待机动画用一个 `tween.repeatForever`；
- 量法：调试构建里 `cc.director.root.device.numDrawCalls`、按 `requestAnimationFrame` 数帧（`docs/10` 第 4 节的 Windows 构建 + Orca 浏览器）。
