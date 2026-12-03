# 0.3.0 进度（2026-12-03 收尾记录）

分支 `antparade-v3`（工作区 /home/dev/orca/workspaces/peck-pixel/antparade-v3），未推送。check 全绿（211 测试）。

## 做完
- 换底座：旧版挪 `legacy/`，身份 Ant Parade 0.3.0。
- 玩法块 `antsort`：规则层 + 12 条单测、出题器（`GAME=antsort ./run.sh level-gen`）、场地 `game/antsort/view.ts`、程序画的场地图。
- 关卡：第 1 关 bonbon（教学，随手玩 100%），第 2 关 gingerbread_house（普通，目标 70%、随手玩 63%、推演 97%、乱点 17%、呆板 0/6），level-verify 过。实测表 `levels/antsort/report.md`。
- 关卡画：3 批总图验收完（`art/briefs/level_figures.md`），难关能用 10 个；出图先停。验收靠 pixel_sheet 的三个数（藏色 / 最大色 / 碎块）。

## 没做完
1. **网页包 + 三张截图**（开局、玩到一半、过关结算，540×960 左右）：已交给项目美术师 Codex（任务单 `art/briefs/web_build_qa.md`）。场地画面还没在真页面看过，可能有版式 / 坐标问题要修。
2. 截图交「小龙喷喷喷项目开发负责人」审；构建完要给他发「构建完了」（他的 1.4.8 构建排在后面）。
3. 下一批出图时重画糖果店（实心圆糖）；风车出图单写「正十字」。
4. 道具只接了时光倒流、提示；加个窝 / 随手拿 / 弹弓 / 大胃王、问号盒 / 连体盒 / 冰块的画面没做；底座 sort、tapclear 玩法块还没删。

## 用户 2026-12-03 新定
**游戏页沿用 0.2.x 做好的那套**（蚂蚁、颜色盒、窝、画框、方糖的样子和动画都过了关，只是关卡画不过关）。
下一步：把 `legacy/src/app/draw.ts`、`legacy/src/app/gameScreen.ts`、`legacy/src/art/` 的画法和动画（尺寸、配色、蚂蚁动作、盒子进窝、搬糖节奏、庆祝）照原样搬进 Cocos 场地 `game/antsort/view.ts` 和 `tools/art/svg/antsort.ts`，替换现在程序画的占位图；关卡用新的格子画。同时守住性能（静止不重画，legacy/PAUSED.md）。
