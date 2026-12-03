# 关卡与数值的数据格式

主人可以用三种东西交关卡：**玩法数值表**（CSV，一行一关）、**关卡数据**（JSON，一关一个对象）、**像素图**（PNG，按颜色转成格子）。都用同一条命令导入：

```bash
./run.sh level-import <文件> [--pick] [--dry] [--from N]           # 默认玩法块 sort
GAME=tapclear ./run.sh level-import levels/tapclear/params.csv --pick   # 换玩法块
```

- 导入时逐关校验，**每关都要找到参考解**（高手机器人打得过）才写；有一处错误整批不写，打印全部问题（哪一关、哪一列、怎么改）。
- `--dry` 只校验不写；`--pick` 导入后按目标过关率挑种子（同 `level-pick`）；`--from N` 把表里的关号整体挪到从 N 开始。
- 写到 `client/assets/resources/config/game/<玩法>/levels/level_XXXX.json`，并把这几关并进关卡索引 `levels.json`（关号要从 1 起连续）。
- 导完照常跑 `./run.sh level-verify`（CI 也跑），再 `./run.sh level-pick --probe` 或 `./run.sh tuner audit` 看难度。

样例放在仓库根目录 `levels/<玩法>/`：

| 文件 | 内容 |
|---|---|
| `levels/sort/params.csv` | 排序玩法的数值表（5 行） |
| `levels/sort/pixel/mix5x4.png` | 排序玩法的像素图（5 列 × 4 行，四种颜色） |
| `levels/tapclear/params.csv` | 点消模板的数值表（30 行，就是包里那 30 关的来源） |
| `levels/tapclear/sample-levels.json` | 点消模板的关卡数据（手摆的一关） |
| `levels/tapclear/pixel/heart.png`、`heart_x24.png` | 点消模板的像素图（一格一像素、放大 24 倍的同一张） |

## 1. 玩法数值表（CSV）

- 第一行是列名，`#` 开头的行是注释（写说明用），空行跳过。
- 支持双引号字段（里面可以有逗号、换行）；也认制表符分隔（从表格软件直接复制粘贴）。
- 空格子 = 没给（用默认值）；数字列给数字，`true` / `false` 给布尔，其余原样交给玩法。
- 每个玩法都认的列：

| 列 | 含义 |
|---|---|
| `id` | 关号（必填） |
| `kind` | `normal` / `hard` / `boss`；不填按索引的 hardEvery / bossEvery 排 |
| `pass` | 目标过关率（随手玩机器人，0–1）；不填按 5 档默认（前 5 关教学 95%、普通 60%→40%、难关 45%→25%、超难 15%） |
| `coins` | 首次过关金币；不填按关卡类型给 `economy.json` 的默认值（排序玩法配了 `coinsPerPot` 时按盆数） |
| `seed` | 摆法种子；不填用关号（`--pick` 会换） |
| `note` | 备注，不进游戏 |

其余列是玩法自己的参数：

### 1.1 排序玩法（sort）

列名就是出题参数（`core/sort/config.ts` 的 `LevelParams`，含义见 `docs/01` 第 1–2 节）：

| 列 | 必填 | 含义 |
|---|---|---|
| `ropes` | ✓ | 开局几根绳（含 1 根白绳） |
| `cap` | ✓ | 每根容量 |
| `colors` | ✓ | 几种颜色（1–10） |
| `target` | ✓ | 过关收几盆 |
| `free` | ✓ | 开局一共空几格 |
| `hidden` | ✓ | 开局几个问号 |
| `locks` | ✓ | 开局几根藤蔓锁 |
| `emptyPark` | | 白绳开局是空的（true / false） |
| `waveHidden`、`emptyPots`、`fullRopes`、`capVary`、`ice`、`frozenPots`、`ties`、`tieMixed`、`waveTies`、`legal`、`breaks`、`rows`、`swap`、`parkWaves` | | 进阶机制（见 LevelParams 注释） |

数组参数（`countLocks`、`lockSizes`）写不进 CSV，用 JSON 的 `params` 写法（第 2 节）。整条发行线（160 关）不靠导入，是 `config/game/sort/gen.json` 的段落 + 定制关由 `./run.sh level-gen` 出的；导入适合补关、做活动关。

### 1.2 点消模板（tapclear）

| 列 | 含义 |
|---|---|
| `w`、`h` | 棋盘宽高 |
| `colors` | 颜色数 |
| `moves` | 步数 |
| `goals` | 目标：`颜色:块数` 空格隔开，木箱写 `crate:数量`（`0:16 3:14`） |
| `crates` | 随机撒几个木箱 |
| `special` | 一次消几块生炸弹（0 = 没有） |

## 2. 关卡数据（JSON）

三种写法都认：

```jsonc
[ { "id": 1, ... }, { "id": 2, ... } ]          // 数组：一关一个对象
{ "levels": [ { "id": 1, ... } ] }               // 同上，外面包一层（可以加 "_comment"）
{ "params": [ { "id": 1, "ropes": 5, ... } ] }   // 数值表的 JSON 写法（可以写数组参数）
```

一关的对象就是题面文件的格式（`rules.serialize` 写出来的样子），`rules.parseLevel` 校验：

- **排序**：`{ id, colors, target, ropes: [{cap, pot, f: [颜色…], lock?…}], waves: [], kind, ref: [[从, 第几个起, 到]…], pass?, reward? }`。`pot` 是盆的颜色（-1 = 白绳），`f` 从上到下。`ref` 是参考解（没有就导入时找）。
- **点消**：`{ id, kind, w, h, colors, moves, goals: [{color, count} | {crate}], layout: ["..???..", …], special, coins, pass }`。`layout` 一行一个字符串：`0–5` 或 `r b y g p o` 颜色、`#` 木箱、`*` 炸弹、`.` 空洞、`?` 随机。

## 3. 像素图（PNG）

```bash
./run.sh level-import levels/sort/pixel/mix5x4.png --id 41 [--cols C --rows R] [--merge 48] [--moves M --goals "0:20 1:15" --pass 0.4 --kind hard]
```

1. 按 `--cols × --rows` 分块（不给 = 一像素一格），每块取出现最多的颜色；alpha < 128 算透明（空洞）。
2. 相近的颜色并成一种（RGB 距离 < `--merge`，默认 48），调色板按格子数从多到少排。
3. 交给玩法的 `fromPixels`：
   - **排序**：一列 = 一根绳（从上往下），最多 12 列 × 8 行（大图用 `--cols / --rows` 缩小，不然直接报“图太大”）；容量 = 最高那一列；凑得满一盆的颜色各配一个盆（不重复），另加一根空白绳；求解器找参考解。
   - **点消**：一格一块，透明 = 空洞，很暗的颜色（亮度 < 40）= 木箱，其余归到最近的方块颜色；`--goals` 不给 = 出现最多的两种颜色各收开局块数、木箱全砸，`--moves` 不给 = 格子数 ÷ 3。

## 4. 关卡索引（`levels.json`）

外壳只读索引：

```jsonc
{ "game": "sort", "total": 40, "hardEvery": 4, "bossEvery": 20,
  "pace": { "normal": 120, "hard": 150, "boss": 180 },     // 单局时长上限（秒），level-verify 查
  "levels": [ { "id": 1, "kind": "normal", "pass": 0.95, "mechanics": [] }, … ] }
```

导入、出题器都会重写它（每关一行，diff 好看）。`pass` 是目标过关率，`level-pick` 和 game-tuner 都按它判偏难偏易。

## 5. 数值表（经济、界面手感）

不是关卡的数值都在 `client/assets/resources/config/`（JSON，带 `_comment` 说明）：

| 文件 | 内容 |
|---|---|
| `economy.json` | 金币、生命、道具价格与解锁、宝箱、签到、任务、转盘、收藏、每日挑战、连击档位、功能开放关；可选系统开关（特殊挑战、计时无尽、存钱罐、IQ 分、主题轮换） |
| `ads.json` | 广告位与频控 |
| `shell_ui.json` | 外壳的界面数值：开局横幅、闲置提示、开局说明、结算演出时间点、失败停顿、机器人代打的节奏 |
| `theme.json` | 主题表（颜色、形状、按钮手感、弹窗动效，`docs/theme.md`） |
| `game/<玩法>/tuning.json` | 玩法场地的手感（尺寸、动画时长、连击特效强度…） |
| `game/sort/gen.json` | 排序玩法的出题参数（段落、定制关、分档、求解预算） |

改经济数值后跑 `./run.sh eco-sim`（有广告、`--no-ads` 各一次）看“一天挣多少、花多少、看几次广告”。


## 本作：蚂蚁搬糖的关卡（2026-12-03）

蚂蚁搬糖不走数值表 / 像素图导入，走出题器：格子画放 `levels/pixel/figures_XX/<造型>_<格数>.txt`（`client/tools/art/pixel_sheet.py` 从 Codex 总图转），`config/game/antsort/gen.json` 写每关用哪幅、目标过关率和出题参数，`./run.sh level-gen`（默认玩法块已是 antsort）生成题面、索引和实测表 `levels/antsort/report.md`。题面字段见 `docs/01` 2.1。
