# 玩法块：怎么换掉玩法

腾达底座 v3 把一款游戏拆成两半：

- **外壳**（一行不改）：主页、地图、选关、商城、任务、转盘、收藏、设置、所有弹窗；局内的顶栏、道具栏、暂停、连击、卡住、复活、失败、过关庆祝、结算页；金币 / 生命 / 星级 / 宝箱等外围系统；导入、校验、挑候选、game-tuner 体检、录屏这些工具。
- **玩法块**（整块换）：规则、关卡、场地、玩法自己的图和手感数值。

仓库里有两个玩法块：

| 玩法块 | 位置 | 用途 |
|---|---|---|
| **`antsort` 蚂蚁搬糖（本作，Boot 登记的就是它）** | `game/antsort/`（规则 `rules/` 纯逻辑、场地 `view.ts`）、`config/game/antsort/`、出题 `tools/level/antsort/gen.ts`、图 `tools/art/svg/antsort.ts` | 0.2.x 的规则、机器人、出题器搬来（`legacy/src/core`、`legacy/src/gen`），规则见 `docs/01` 第 1–3 节；底座的 sort、tapclear 下面两行只留作对照，接完首页等页面后删 |
| `sort` 排序（**默认**） | `client/assets/scripts/game/sort/`、`core/sort/`、`config/game/sort/` | 果园 Flower Sort 的规则、出题器、160 关的出题参数、场地和手感原样搬来（只改了 import 和类型）。规则见 `docs/01` 第 1–3 节，发行关卡顺序见 `docs/campaign-sort-order.md` |
| `tapclear` 点消（模板） | `game/tapclear/`、`config/game/tapclear/` | 最小的完整玩法块（点同色块消除、步数、目标、炸弹、木箱、30 关），**照它写新玩法**；不再加新功能 |

## 1. 一个玩法块由什么组成

```
client/assets/scripts/
  core/<玩法>/            纯逻辑（可选，规则大时放这里；不 import cc）
  game/<玩法>/
    rules.ts 或 rules/    GameRules 实现：读题、出题、走一步、胜负、机器人、复活（纯逻辑，Node 里也能跑）
    index.ts              GameplayModule：把规则、场地、道具、首页主视觉、说明配图、失败文案交给外壳
    view.ts / view/       GameView 实现：场地（cc 节点、触摸、动画）
client/assets/resources/config/game/<玩法>/
  levels.json             关卡索引（总数、每关类型、目标过关率、机制）——外壳读
  levels/level_XXXX.json  题面（每关一个文件）
  tuning.json             手感数值（场地尺寸、动画时长……玩法自己解释，host.tuning 给到场地）
  <其它>.json             GameplayModule.configFiles 列出的（排序玩法：gen.json 出题参数、special.json 特殊挑战）
client/assets/resources/ui/game/   玩法的图（./run.sh theme 按主题表画占位；新游戏换成 Codex 出的同名图）
client/tests/<玩法>.test.ts        规则、出题的单测
levels/<玩法>/                      给主人填的样例：数值表 params.csv、像素图 pixel/*.png（docs/levels-format.md）
```

## 2. 接口（两层）

### 2.1 规则层 `GameRules`（`core/gameplay.ts`）

纯逻辑，工具在 Node 里直接跑它；局内、导入、校验、挑候选、体检、录屏机器人调的是同一份，数字才对得上。

| 成员 | 做什么 |
|---|---|
| `id`、`version` | 玩法 id（存档块、配置目录都按它）；出题规则改了加一 |
| `fromParams(row, seed)` | 数值表一行 → 一关（同一行同一种子每次一样） |
| `parseLevel(raw)` / `serialize(level)` | 关卡 JSON ↔ 关卡；`serialize` 的结果 `parseLevel` 能原样读回 |
| `fromPixels(grid, opts)` | 像素图（已量化成格子）→ 一关；格子太多要报错，不要硬算 |
| `newState` / `status` / `legalMoves` / `apply` | 开局、胜负、能走哪些、走一步（返回事件，界面按事件播动画） |
| `bot(level, skill, seed)` | 机器人打一局：`casual` 随手玩（定难度）、`expert` 高手（判可解）、`random` 乱点（防无脑过关） |
| `paceSeconds(level, run)` | 估一局多少秒（单局时长上限、体检的时长） |
| `revive(s)` / `result(s)` | 复活给的余量；一局的结果（输的原因、星级、结算数字） |
| `reroll?(level, k)` | 同一关的第 k 种摆法（level-pick 换摆法用；不给 = 换 `seed`） |

关卡至少有 `LevelBase` 的字段：`id`、`kind`（normal / hard / boss）、`seed`，可选 `pass`（目标过关率，随手玩机器人）、`solution`（参考解）、`reward.coins`、`mechanics`。注意目标过关率叫 **`pass`**（玩法自己常有 `target` 字段，比如排序的“收几盆”）。

### 2.2 界面层 `GameplayModule` / `GameView`（`ui/gameHost.ts`）

`GameplayModule`（`game/<玩法>/index.ts` 导出）：

| 成员 | 做什么 |
|---|---|
| `rules`、`saveCodec` | 规则层；玩法自己的存档块（和外壳存档分开、各带版本，换玩法旧块自动作废） |
| `counter` | 顶栏计数器：`moves` 步数 / `time` 秒数 / `none` 没有（排序：进度画在场地里） |
| `configFiles`、`onConfig` | 另外要读的配置文件；读完回调（排序把出题参数交给规则层） |
| `skills` | 道具（顺序 = 道具栏顺序，和 `economy.json` 的 `skills.order` 一致；图标 `icon/skill_<id>`） |
| `createView(host, level)` | 建场地 |
| `goalsOf(level)` | 开局目标（顶栏目标面板）；空数组 = 玩法自己在场地里画目标 |
| `resultItems?(view)` | 结算页飞上花环的东西（图键）；不给 = 用金币 |
| `homeHero(parent, w, h)` | 首页中间的主视觉（用玩法元素拼一小幅会动的画） |
| `homeFrames?` | 主视觉要用的玩法图（`game/...` 图键）：随启动一起载。玩法图默认在主页出来后才后台载，`frame()` 同步取不到就是空的（排序：横杆、绳、盆、元素） |
| `tipKey?(mechanic)` | 关卡里的机制名 → 玩法说明的文案键（`null` = 这个机制没有说明）；不给 = `TIP_<机制名大写>`（排序：`bag` → `TIP_HIDDEN`、`vine` → `TIP_LOCK`） |
| `tipArt(parent, key)` | 玩法说明弹窗（`TIP_<键>`）的配图 |
| `loseKey` / `reviveKey` | 失败原因、复活说明的文案键 |

`GameView`（场地）要实现：`start`、`status`、`counter`、`goals`、`result`、`revive`、`useSkill`（返回 null / `'target'` / `'busy'` / 提示文案键）、`cancelSkill`、`hint`、`botStep`、`busy`、`snapshot` / `restore`（续局现场）、`steps`、`cleared`、`destroy`；可选 `canRevive`（复活了也走不动时返回 false，外壳不弹复活页）、`tick`、`skillOff`、`comboSteps`、`rescueSkills` / `resume` / `restuck`（有“卡住了”这回事的玩法）。

外壳给场地一个 `GameHost`：场地区域 `area`、震屏的 `stage`、垫底层 `under`、飞行层 `fly`、手感数值 `tuning`、目标锚点 `goalAnchor` / `goalHit`、`onEvents(ev, move)`（每步的事件：外壳据此判胜负、存续局、扣命）、`hit(world, size)`（连击）、`isPaused`、`targetHint`、`deadEnd`、`skillsChanged`、`levelId`。

**特效一律用 `ui/fx.ts`**（果园的特效主线，见 `docs/polish.md`），往 `host.fly` / `host.under` 上放；不要在玩法块里另写粒子库。

## 3. 换玩法的步骤

1. 玩法写进 `docs/01` 第 1–3 节，用户确认。
2. 复制 `game/tapclear/` 为 `game/<新玩法>/`，改 `rules/`（规则 + 机器人 + 出题），写 `tests/<新玩法>.test.ts`。规则层不 import `cc`、不碰时间和 `Math.random`（用传入种子的 `Rng`）。
3. 在 `client/tools/level/common.ts` 的 `GAMES` 表加一行（规则入口、题面是否写成一行）。
4. 出关：自带出题器就放 `client/tools/level/<新玩法>/gen.ts`（`./run.sh level-gen` 会找它）；否则主人填数值表 / 关卡 JSON / 像素图，`GAME=<新玩法> ./run.sh level-import levels/<新玩法>/params.csv --pick`（`docs/levels-format.md`）。
5. 写场地 `view/`、`index.ts`（GameplayModule），`config/game/<新玩法>/tuning.json`。
6. `Boot.ts` 里换一行：`import { gameplay } from './game/<新玩法>/index';`。
7. `economy.json` 的 `skills`（道具顺序、价格、解锁关）、`shell_ui.json` 的 `tips`（第几关弹哪条说明），文案 `TIP_*`、`UI_LOSE_*`、`REVIVE_*`、`H_SKILL_*`（`i18n/strings.csv`）。
8. 图：玩法元素放 `ui/game/`，先在 `client/tools/art/svg/` 写占位画法（`./run.sh theme` 会画），再让 Codex 出正式图同名替换；道具图标在 `svg/icons.ts`。
9. 工具链：`GAME=<新玩法> ./run.sh level-verify`、`level-pick --probe`、`tuner audit`（game-tuner 配置 `client/tools/tuner.json`）、`./run.sh record 1`。
10. 旧玩法块不用了就整块删（`game/<旧>/`、`core/<旧>/`、`config/game/<旧>/`、`ui/game/<旧前缀>_*`、测试、`GAMES` 那一行）；`./run.sh check` 通过再提交。

## 4. 两个玩法块的对照（照着写）

| | sort（默认） | tapclear（模板） |
|---|---|---|
| 一步 | `[从哪根, 第几个起, 到哪根]` | `[x, y]` 点一格 |
| 计数器 | `none`（盆的进度在场地里） | `moves` 步数 |
| 目标 | 场地里的盆（`goalsOf` 返回 []） | 顶栏目标面板（颜色 × 块数、木箱） |
| 出关 | 出题器 `tools/level/sort/gen.ts`（gen.json 的段落和定制关） | 数值表导入 + `--pick` |
| 卡住 | 有（`rescueSkills`：撤销、加绳、收篮） | 没有（没步数就输） |
| 道具 | undo、hint、rope、fill | hammer、shuffle、moves |
| 额外配置 | `gen.json`、`special.json`（特殊挑战，默认关） | 无 |
| 可选系统 | 特殊挑战、计时无尽、存钱罐、IQ 分、主题轮换（逻辑和测试都在，`economy.json` 里默认关；界面入口新游戏要用再加） | 无 |
