# Ant Parade / 糖画小蚂蚁

像素画颜色排序解谜：点颜色盒放出同色蚂蚁，蚂蚁从画的边上往里把方糖一块块搬回家，搬空过关。基于腾达底座 v3（Cocos Creator 3.8.8）；旧版 0.2.x 在 `legacy/`。

- **外壳**定版：主页、地图、选关、商城、任务、转盘、收藏、每日挑战、设置、弹窗；局内顶栏、道具栏、连击、卡住、复活、失败、过关庆祝、结算；金币、生命、星级、宝箱、签到等外围系统；平台层（AdMob、UMP、云存档、统计）；打包脚本；关卡导入、校验、挑候选、game-tuner 体检、录屏。
- **玩法块**整块可换：默认 `sort`（排序，果园 Flower Sort 的规则和 160 关出题参数），模板 `tapclear`（点消）。
- **主题表**一张 JSON 管整套界面的颜色、部件立体感、按钮手感、弹窗动效；默认值照糖果屋实测（奶油面板、粉框、棕字、圆头果冻按钮）。
- **特效**照果园：连击发烧、夸奖、收成飞行、闪白放射光彩纸烟花的过关庆祝、桂冠结算。

## 文档

| 文档 | 内容 |
|---|---|
| [`docs/new-game.md`](docs/new-game.md) | 从 v3 做新游戏 |
| [`docs/gameplay-block.md`](docs/gameplay-block.md) | 换玩法块 |
| [`docs/theme.md`](docs/theme.md) | 换主题 |
| [`docs/levels-format.md`](docs/levels-format.md) | 关卡和数值的数据格式 |
| [`docs/polish.md`](docs/polish.md) | 质感与动效 |
| [`CLAUDE.md`](CLAUDE.md) | 规矩、文档索引、常用命令 |

## 上手

```bash
cd client && npm ci && cd ..
./run.sh check                 # 类型检查 + 单测 + 资源检查
./run.sh level-verify          # 关卡都能过
./run.sh                       # Mac：构建网页版并打开试玩
```
