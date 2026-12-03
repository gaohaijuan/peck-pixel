# 取名(按基线第 49 条、技能 10b「C0 取名」)

状态:**候选,等用户定**(2026-11-29)。用户定了“英文名、中文名都按基准重新取,之前定的作废”。

三个名字分开定:
- **品牌名**(英文,游戏内 Logo、桌面图标下的字,定了不改)
- **商店标题**(`品牌名: 关键词`,含空格 ≤30 字符,关键词部分以后可以调)
- **包名**(用代号,发布后永远不能改,不跟品牌名绑定;现在占位的是 `com.peckpixel.game`,首发前定死)

中国大陆版(微信小游戏)的中文名单独起:微信平台内不能重名,要和软著名称一致。

## 1. 关键词表

App Store(美国区)同品类前 40 个游戏标题的用词统计(搜索词:ant sort puzzle、ant colony puzzle、pixel art sort、color sort puzzle、pixel puzzle color、ants pixel art、color block jam、sort puzzle game):

sort ×28、puzzle ×19、color ×13、block ×8、jam ×8、water ×6、goods ×6、sorting ×4、ball ×4、nut ×3、pixel ×2、flow ×2、ants ×2

选用的关键词(按强弱排序):**sort / color sort**、**puzzle**、**pixel**、**ant**、sugar。
Play 搜索联想词还没看(要人工在 Play 搜索框里输 ant sort、pixel sort、color sort 看下拉),上架前补。

同类直接竞品(蚂蚁 + 像素画):Colony Flow!、Sugar Ants: Food Puzzle、Busy Ants: Pixel Color Puzzle、Ant Rescue: Sugar Rush、Ants Haul: Cube Smash、Ant Loop: Pixel Puzzle、Food Hunt: Pixel Puzzle。

## 2. 品牌名候选与初筛

| 候选 | 字数 | App Store 同名 | Google Play 同名 | 8 条结论 |
|---|---|---|---|---|
| Sugar Ants | 10 | 无 | **有**(Sugar Ants: Food Puzzle,同品类) | 第 4 条不过 |
| Busy Ants | 9 | 无 | **有**(Busy Ants: Pixel Color Puzzle,同品类) | 第 4 条不过 |
| Sugar Trail | 11 | 无 | **有**(Sugar Trail) | 第 4 条不过 |
| Ant Feast | 9 | **有** 2 个 | — | 第 4 条不过 |
| Candy Ants / Candy Haul / Candy Crumbs | 10–12 | 无 | — | 第 5 条风险:King 在欧盟注册过 “CANDY” 商标(游戏类),不用 Candy 开头的品牌名 |
| Ant Bakery / Ant Treats / Ant Snack / Ant Pantry / Ant Parlor | 9–10 | 无 | 无 | 第 2 条不过:游戏里没有烘焙、零食店、储藏室 |
| Nibble Ants / Crumb Ants / Gummy Ants | 10–11 | 无 | 无 | 第 2 条弱:蚂蚁是搬糖块,不是啃、不是碎屑、不是软糖 |
| Sugar Scouts | 12 | 无 | 无 | 第 5 条风险:Scouts + 甜食容易联想到童子军饼干 |
| Sugar March | 11 | 无 | 无 | March 也是“三月”,有歧义 |
| Sugar Cube Ants / Ant Treat Trail | 15 | 无 | 无 | 太长(第 1 条到上限) |
| **Sugar Haul** | 10 | 无 | 无 | 过 |
| **Ant Parade** | 10 | 无 | 无 | 过 |
| **Sugar Parade** | 12 | 无 | 无 | 过 |

“无”= App Store 美 / 英 / 德区和 Google Play 美区搜索结果里没有同名或包含这个名字的应用(2026-11-29 查)。

**商标库还没查**:WIPO 全球品牌库(第 9、41 类)要人工看,网址见第 3 节。工具结果干净不等于没有商标风险。

## 3. 决赛 3 个(给用户选)

| 品牌名 | 中文意思 | 为什么合适 | 商店标题(2–3 个,字数) | 配对的中文名 |
|---|---|---|---|---|
| **Sugar Haul** | 搬糖 | 直接说出玩法:蚂蚁把糖搬回家 | Sugar Haul: Ant Color Sort(26)/ Sugar Haul: Pixel Ant Puzzle(28) | 小蚁搬糖 / 蚂蚁搬糖 |
| **Ant Parade** | 蚂蚁大游行 | 蚂蚁排成队往里搬是游戏里最好看的画面;两个词都很简单 | Ant Parade: Pixel Sort Puzzle(29)/ Ant Parade: Sugar Color Sort(28) | 蚂蚁排排队 / 搬糖小分队 |
| **Sugar Parade** | 糖果大游行 | 既有糖又有“排队游行”的热闹感 | Sugar Parade: Ant Color Sort(28)/ Sugar Parade: Pixel Ant Puzzle(30) | 甜甜搬糖队 / 搬糖小分队 |

中文名候选在苹果中国区商店都没有同名应用(2026-11-29 查):蚂蚁搬糖、小蚁搬糖、搬糖小分队、蚂蚁排排队、甜甜搬糖队、蚁起搬糖、方糖蚂蚁、糖块搬家、蚂蚁游行 等。**微信小游戏内是否重名查不到公开接口**,要在微信公众平台注册时输入名字看。

人工核对网址(每个决赛名都要看):
- Google Play:`https://play.google.com/store/search?q=<名字>&c=apps`
- WIPO 全球品牌库:`https://branddb.wipo.int/en/quicksearch?by=brandName&v=<名字>`

## 4. 定名以后
- 用户定了以后记在这里;有苹果开发者账号的话尽早在 App Store Connect 建应用占名。
- `src/app/strings.ts` 的 `gameName`(中文名)、`web/index.html` 标题、`capacitor.config.json` 的 `appName`、商店资料一起改;包名另定代号。
- 每种语言一个商店标题:品牌名保持英文,关键词换成当地玩家搜的说法。
