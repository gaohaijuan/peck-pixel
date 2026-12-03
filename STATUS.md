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
