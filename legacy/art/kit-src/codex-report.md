# 糖画小蚂蚁 · C 彩绘木头部件交付报告

五组原始 PNG 共含 35 个部件、状态、变体或场景。厨房背景组通过本轮自检。其余四组达到部件数量与间距要求，精确品红项未通过。按钮状态几何也有偏差。

任务单 `peck-kit-wood.md` 共 70 行，SHA256 为 `317D73F368D1F2487C7C7808E9A21D1E8BB750A40D431E77EE2726B231862D05`。规格见 `ref/kit.json` 和 `ref/style.md`。每次调用内置 `image_gen` 均传入 `anchor.png`、`anchor-game.png`、`anchor-win.png`，顺序为主页、游戏页、通关页。

## 交付清单

| 文件 | 原图像素 | 生成轮数 | 生成张数 | 入选候选 |
| --- | ---: | ---: | ---: | --- |
| [set1.png](set1.png) · 框和牌子 | 1491×1055 | 6 | 9 | `s1r5v1` |
| [set2.png](set2.png) · 按钮 | 1536×1024 | 6 | 9 | `s2r6v1` |
| [set3.png](set3.png) · 图标 | 1254×1254 | 6 | 9 | `s3r4v1` |
| [set4.png](set4.png) · 装饰和小物件 | 1536×1024 | 6 | 9 | `s4r6v1` |
| [set5.png](set5.png) · 厨房背景 | 852×1846 | 1 | 4 | `s5r1v2` |

每组第一轮以同一提示词独立生成 4 次。前四组针对底色、形状或状态逐轮修订提示词，各追加 5 次。共 40 张，根目录保存 5 张入选图，`raw/` 保存其余 35 张。候选名称中 s、r、v 依次为组号、轮次、同轮序号。所有交付 PNG 均保留生成器原始字节。

## 逐项自检

| 检查项 | 框和牌子 | 按钮 | 图标 | 装饰和小物件 | 背景 |
| --- | --- | --- | --- | --- | --- |
| 部件齐全、数量与状态 | 过 · 8 件 | 过 · 2＋3＋3 个状态 | 过 · 13 个 | 过 · 5 件，含镜像变体 | 过 · 1 张场景 |
| 部件分离、间距及精确品红 | 不过 · 43 px，底色偏差 | 不过 · 44 px，底色偏差 | 不过 · 43 px，底色偏差 | 不过 · 92 px，底色偏差 | 不适用 · 全幅场景 |
| 无文字、字母、数字（300%） | 过 · 虚线误识已目核 | 过 | 过 | 过 | 过 |
| 材质、色系、光向和圆角 | 过 · 蓝橙漆及浅木 | 过 · 蓝、橙、灰漆 | 过 · 亮漆木玩具 | 过 · 视觉同套，灰盒微偏色 | 过 · 柔焦暖木桌 |
| 九宫边框一致、中段无装饰 | 过 · 木钉在两端 | 过 · 中段平直 | 不适用 | 过 · 灰盒中段连续 | 不适用 |
| 同组状态尺寸和正面对齐 | 不适用 | 不过 · 像素尺寸、基线及行程有差 | 不适用 | 不适用 · 左右花是镜像变体 | 不适用 |
| 无落地阴影、无毛边 | 过 · 目检 | 过 · 目检 | 过 · 目检 | 过 · 方糖有颗粒轮廓 | 不适用 · 场景保留自然光影 |

间距按原图像素测量。以 R>215、G<38、B>215 找到接近品红的区域，再将其余显著色块按实际部件合并，计算不同部件外接矩形间的最短距离。底色严格按 RGB(255,0,255) 判定。下表的中位数取自近品红区域每五个像素的网格采样，命中数为逐像素统计。部件边缘包含抗锯齿过渡。

| 文件 | 空白点 (2,2) 的 RGB | 近品红区域 RGB 中位数 | 精确命中像素 / 近品红像素 |
| --- | --- | --- | ---: |
| set1.png | 251, 3, 252 | 251, 3, 250 | 0 / 945309 |
| set2.png | 250, 3, 252 | 250, 3, 250 | 0 / 1071209 |
| set3.png | 250, 3, 252 | 250, 3, 250 | 10 / 1045572 |
| set4.png | 250, 4, 252 | 249, 3, 249 | 0 / 988102 |

整张入选图都经过视觉核对和 300% 内存放大文字识别。第 1 组识别器把锁定窝的顶部虚线识成字符，按返回坐标在 300% 视图复查，为五段橙色短划。其余四张没有识别出文字。九宫检查针对原画的边框、端部与可写面；本轮未在游戏引擎中执行九宫拉伸或状态切换。

## 第 1 组 · 框和牌子

- 第 1 行　`panel_blue`、`well_orange`、`well_locked`
- 第 2 行　`plaque_top`
- 第 3 行　`progress_track`、`progress_fill`
- 第 4 行　`tag_badge`、`label_pill`

第五轮的面板基本为正方形，关卡牌上下边平直，两根进度条各自独立，长标签的比例较接近规格。关卡牌实测 763×172，宽高比 4.44，规格为 3.60。进度槽实测 674×69，宽高比 9.77，规格为 11.43。画板木纹比游戏页更规整，留给可写区的浅木面清楚。

原图 SHA256 为 `264E07FB2B863F0BAB6B00B08232002CE17D5D6A6C75028E8CE40B8624B489A0`。

### 入选图实际提示词全文

```text
Use the three supplied images as style references: home, gameplay, victory. Make a production sprite atlas for this exact lacquer-painted wooden toy game. Replicate the fine horizontal wood fibers, softly rounded milled edges, single soft reflected highlight, clean rich colored rims and slightly darker lower lip. Orthographic front elevation; light from upper left. No writing of any kind, no numbers, no outlines of cells, no guide marks, logos or watermarks. Absolutely uniform digital chroma magenta RGB(255,0,255) in all the negative space up to each silhouette, edge to edge. No gradients or shading of the background, no cast shadows, glows, halos, reflected magenta or white fringes. Internal bevel shading only. Distinct separate entire silhouettes with at least 40 image pixels of space between them and from the canvas edges. Blank unobstructed faces. No decoration except specifically listed. Use ample large canvas and the exact width/height proportions listed in design pixels, with uniform scaling as needed. Straight stretchable middles with uniform thickness throughout, decoration only at specified ends. Primary face blue #1A72DB, highlight #4C9BF0, deep lip #02428F, frame #2275C5, orange #F29B31 with #C96F12 lower edge, pale maple #FBD9AB. All relief below the writing platform.
Design a clear eight-piece atlas. Layout in four ordered horizontal rows, arranged centrally on landscape or square canvas. Top row: one large square blue board (360x360, blue outer rim 22, bottom lip 12, corner radius 28, quiet blank light maple center), one smaller square recessed well (180x180, rounded orange rim, pale wooden recessed floor), one small empty locked well of the same square proportion made ONLY of an orange dashed rounded-square outline with the same pure magenta background inside. Omit the camera, locking symbol and any solid panel from the dashed outline. Row two: one wide blue-framed level plaque (540x150); straight horizontal stretchable center, smooth maple face and exactly one orange peg at each extreme end, pegs confined to outer 90/540 of width, no crown or flowers. Row three: two separate very slim horizontal capsules alongside one another on one line, equal width/height ratio 480:42 each. Left is an EMPTY pale peach #F7D0A1 recessed track with thin orange rim. Right is a solid glossy #FEA201 orange fill alone, one top highlight, no track around it. Bottom row: a small blank orange-rim maple rounded rectangular badge (96x66, no pegs), then a longer blank orange-rim maple nameplate (240x66, orange peg at each end within 42px endcaps). Nine-slice fixed edge bands left/top/right/bottom, in design units for the eight objects respectively: 72/72/72/84, 54/54/54/60, 54/54/54/54, 90/60/90/66, 24/21/24/21, 24/21/24/21, 30/30/30/36, 42/30/42/36. Corresponding writable rectangles (x1,y1,x2,y2): (30,30,330,318), (24,24,156,150), (24,24,156,156), (40,30,500,108), (6,6,474,36), (0,0,480,42), (12,10,84,52), (36,10,204,52). These dimensions and instructions are never visible text. Exactly eight silhouettes/groups; nothing nested inside other sprites.
Keep all eight assets. Make the wood nameplate a plain rectangle with quarter-round corners, its width exactly 3.6 times its height. No curved crown, completely straight top edge for the central two thirds. Make track and fill very thin, each 11.43 times its height, and allow a full 80px gutter between rows. Locked compartment exactly as square as the orange compartment. Layout correction: in row 2 the level plaque only occupies about HALF the canvas width. Keep it roughly as tall as the small square well. Leave a wide band of magenta either side; do not span the whole sheet. The two progress strips below together span more width than the plaque. In row four the long label is 3.64:1, with a little more height and only two tiny end pegs. Placement on a 1448-wide sheet: target plaque outer size 650 wide by 180 high, each progress element 600 wide by 52 high, quantity badge 192 wide by 132 high, long lower label 480 wide by 132 high. Space all individual pieces 75 pixels apart.
Use opaque hot fuchsia full saturation and full brightness, exact six digit hex FF00FF in EVERY negative-space pixel, like an unlit solid swatch in a paint program. No dither, surface, light, noise or atmospheric layer. All edges crisp and fully separated.
```

### 第六轮最终尝试的提示词全文

```text
Use the three supplied images as style references: home, gameplay, victory. Make a production sprite atlas for this exact lacquer-painted wooden toy game. Replicate the fine horizontal wood fibers, softly rounded milled edges, single soft reflected highlight, clean rich colored rims and slightly darker lower lip. Orthographic front elevation; light from upper left. No writing of any kind, no numbers, no outlines of cells, no guide marks, logos or watermarks. Absolutely uniform digital chroma magenta RGB(255,0,255) in all the negative space up to each silhouette, edge to edge. No gradients or shading of the background, no cast shadows, glows, halos, reflected magenta or white fringes. Internal bevel shading only. Distinct separate entire silhouettes with at least 40 image pixels of space between them and from the canvas edges. Blank unobstructed faces. No decoration except specifically listed. Use ample large canvas and the exact width/height proportions listed in design pixels, with uniform scaling as needed. Straight stretchable middles with uniform thickness throughout, decoration only at specified ends. Primary face blue #1A72DB, highlight #4C9BF0, deep lip #02428F, frame #2275C5, orange #F29B31 with #C96F12 lower edge, pale maple #FBD9AB. All relief below the writing platform.
Design a clear eight-piece atlas. Layout in four ordered horizontal rows, arranged centrally on landscape or square canvas. Top row: one large square blue board (360x360, blue outer rim 22, bottom lip 12, corner radius 28, quiet blank light maple center), one smaller square recessed well (180x180, rounded orange rim, pale wooden recessed floor), one small empty locked well of the same square proportion made ONLY of an orange dashed rounded-square outline with the same pure magenta background inside. Omit the camera, locking symbol and any solid panel from the dashed outline. Row two: one wide blue-framed level plaque (540x150); straight horizontal stretchable center, smooth maple face and exactly one orange peg at each extreme end, pegs confined to outer 90/540 of width, no crown or flowers. Row three: two separate very slim horizontal capsules alongside one another on one line, equal width/height ratio 480:42 each. Left is an EMPTY pale peach #F7D0A1 recessed track with thin orange rim. Right is a solid glossy #FEA201 orange fill alone, one top highlight, no track around it. Bottom row: a small blank orange-rim maple rounded rectangular badge (96x66, no pegs), then a longer blank orange-rim maple nameplate (240x66, orange peg at each end within 42px endcaps). Nine-slice fixed edge bands left/top/right/bottom, in design units for the eight objects respectively: 72/72/72/84, 54/54/54/60, 54/54/54/54, 90/60/90/66, 24/21/24/21, 24/21/24/21, 30/30/30/36, 42/30/42/36. Corresponding writable rectangles (x1,y1,x2,y2): (30,30,330,318), (24,24,156,150), (24,24,156,156), (40,30,500,108), (6,6,474,36), (0,0,480,42), (12,10,84,52), (36,10,204,52). These dimensions and instructions are never visible text. Exactly eight silhouettes/groups; nothing nested inside other sprites.
Keep all eight assets. Make the wood nameplate a plain rectangle with quarter-round corners, its width exactly 3.6 times its height. No curved crown, completely straight top edge for the central two thirds. Make track and fill very thin, each 11.43 times its height, and allow a full 80px gutter between rows. Locked compartment exactly as square as the orange compartment. Layout correction: in row 2 the level plaque only occupies about HALF the canvas width. Keep it roughly as tall as the small square well. Leave a wide band of magenta either side; do not span the whole sheet. The two progress strips below together span more width than the plaque. In row four the long label is 3.64:1, with a little more height and only two tiny end pegs. Placement on a 1448-wide sheet: target plaque outer size 650 wide by 180 high, each progress element 600 wide by 52 high, quantity badge 192 wide by 132 high, long lower label 480 wide by 132 high. Space all individual pieces 75 pixels apart. A shorter and taller plaque is important: leave space around the plaque. Give it the height of four progress bars stacked, with a working aspect ratio 3.6.
Final production pass. Hold camera, toy rendering and item order. The background is a direct digital sRGB primary-red-plus-primary-blue color plate, exact (255,0,255) at corners, margins and gutters. Render only the objects with lighting. Use clipped pure channels in the full magenta plane, never near-magenta or a lit backdrop.
```

## 第 2 组 · 按钮

- 第 1 行　`btn_round.normal`、`btn_round.pressed`，右侧空格
- 第 2 行　`btn_primary.normal`、`btn_primary.pressed`、`btn_primary.disabled`
- 第 3 行　`btn_secondary.normal`、`btn_secondary.pressed`、`btn_secondary.disabled`

第六轮的六个横按钮宽度相差至多 1 px，三个系列都有可见的按压变化，灰漆状态可辨。圆钮压下态外框宽 273 px，常态为 270 px，两者底线差 4 px。主按钮压下态外框上沿比常态低 3 px、底线高 3 px。对应设计的 8 / 10 px 行程未精确复现。蓝漆高光接近主页主按钮，次按钮的木纹更直。

原图 SHA256 为 `2E54BEF59857EEEB8A624592825DAC73262FE72742C9DE2889AAFD89A033AC85`。

### 入选图实际提示词全文

```text
Use the three supplied images as style references: home, gameplay, victory. Make a production sprite atlas for this exact lacquer-painted wooden toy game. Replicate the fine horizontal wood fibers, softly rounded milled edges, single soft reflected highlight, clean rich colored rims and slightly darker lower lip. Orthographic front elevation; light from upper left. No writing of any kind, no numbers, no outlines of cells, no guide marks, logos or watermarks. Absolutely uniform digital chroma magenta RGB(255,0,255) in all the negative space up to each silhouette, edge to edge. No gradients or shading of the background, no cast shadows, glows, halos, reflected magenta or white fringes. Internal bevel shading only. Distinct separate entire silhouettes with at least 40 image pixels of space between them and from the canvas edges. Blank unobstructed faces. No decoration except specifically listed. Use ample large canvas and the exact width/height proportions listed in design pixels, with uniform scaling as needed. Straight stretchable middles with uniform thickness throughout, decoration only at specified ends. Primary face blue #1A72DB, highlight #4C9BF0, deep lip #02428F, frame #2275C5, orange #F29B31 with #C96F12 lower edge, pale maple #FBD9AB. All relief below the writing platform.
Landscape sheet of exactly eight blank button sprites in a regular three-column, three-row grid, high resolution. All cells identical invisible dimensions, identically registered centers and bottom baselines within each row; top right cell EMPTY magenta. Leave a minimum 60 raw pixels between adjacent silhouettes; generous 60px outside. Row one: TWO round button bases only. Left is a 180x192 circular blue rim, pale maple front, clearly visible navy body thickness below, clear center circle (90,84;r=60). Middle an otherwise identical duplicate in pressed state: shift the face down 8 design pixels keeping the silhouette width and baseline fixed and revealing a visibly thinner lower wall. Row two: three copies of a wide primary capsule, all 420x156 design units, 2.69:1. First vivid glossy lacquer blue normal with blue lower wall. Second exactly the same width and face with a 10 design pixel downward travel and much thinner lower wall; duplicate the same master face. Third disabled, identical geometry to normal, entire front and body painted neutral grey. Row three: three secondary capsules, same dimensions and same arrangement, first normal with pale maple center, orange rim and orange lower edge; second identical button pressed with thinner lower wall; third entirely desaturated grey with light grey wooden center and darker grey rim. On the wide buttons writable flat face [24,18] to [396,120]; keep 78px at either end, 60 above and 78 below for nine-slicing. Top and bottom rims completely straight across middle. Soft 25–30% corner radius. Upper-left edge highlight. No icons on the round bases; all eight faces blank. The round bases must keep the same scale in both columns; all six capsules must be the same scale in all columns. No pin heads on any buttons.
Reduce sprite scale to 75% of the grid cells leaving generous gutters near 80 pixels throughout. Register every state on the same baseline; preserve the face width and height of the master and move only the pressed face down. Make the 8/10 design pixel press legible, the lower lip should all but disappear in the middle column. Keep all six wide buttons at 2.69:1. Lower the entire face in column two, including its highlight, in the direction of gravity; its bottom should almost meet the baseline. Normal and gray body bottom walls should read as 10% of height. Substantially thicken the normal wall, then depress the center-column face straight down onto the same base. Match state widths exactly. On a 1536-wide landscape sheet use 3 invisible cells each 512 pixels wide, centers at x=256,768,1280. Every capsule exactly 420 pixels wide in those cells, leaving a 92px inter-button gap. Three bottom lips meet the same horizontal registration line per row. Show a visible slender straight edge underneath the middle button and a taller end grain edge underneath the left. Increase the landscape sheet's horizontal breathing room. Deliberately make each horizontal button occupy only the middle 4/5 of its slot, giving substantial blank gutters greater than 60 pixels. The lower baseline must line up within its row.
Final production pass. Hold camera, toy rendering and item order. The background is a direct digital sRGB primary-red-plus-primary-blue color plate, exact (255,0,255) at corners, margins and gutters. Render only the objects with lighting. Use clipped pure channels in the full magenta plane, never near-magenta or a lit backdrop.
```

## 第 3 组 · 图标

- 第 1 行　`pause`、`skip`、`video`、`bulb`
- 第 2 行　`slot_plus`、`hand`、`sling`、`chomper`
- 第 3 行　`lock`、`gear`、`album`、`gift`
- 第 4 行　`star`，其余三格为空

第四轮有完整的 13 个图标，灯泡保留了锚图的小光芒，手套清楚呈白色，紫色怪物为双眼、张口造型。狭长的暂停条和横向摄像机在格内的留白更多，未达到每个图标四边都约 4% 的一致性。礼物蝴蝶结比主页锚图更大。

原图 SHA256 为 `FBDE46F9F30E84E5BB521C1321ECFAECFC2FF09403160DCC6D662314A9E2B98C`。

### 入选图实际提示词全文

```text
Use the three attached images in order as material/style reference: home screen, gameplay and victory. Deliver one standalone square atlas of precisely THIRTEEN miniature carved, brightly lacquer-painted wooden toy icons for that game. Match the chunky rounded carving, tangible fine wood fibers and one upper-left highlight on the real icons in the anchors. Each icon a freestanding silhouette without backing medallion, base, cell border, panel or plaque. All viewed from the same mostly frontal camera, consistent thickness and scale. Each fits in its own imaginary 150x150 design square with about 6 units of margin on all four sides; use extra gutters of at least 60 image pixels between imaginary cells. Align to an invisible FOUR-column, FOUR-row grid. Equal scale and optical centering throughout. Last row has a star in first column, all other cells empty. Uniform unlit chroma key #FF00FF RGB(255,0,255), solid flat digital fill in all negative spaces. Hard clean silhouettes; material shading stays within the wooden pieces. No cast shadows, no floor, no white fringe, no typography, numbers, branding or ornamental filler. No labels or sheet title. Render only this reading order:
Row 1: pause = two parallel orange vertical rounded wooden bars; skip = pair of right-pointing orange fast-forward triangles; video = small red camcorder symbol like the red camera in gameplay; bulb = cheerful yellow carved lightbulb.
Row 2: slot_plus = open brown wooden crate bearing a chunky GREEN plus on its front; hand = a WHITE GLOVED cartoon hand pointing upward with one index finger and BLUE cuff; sling = classic Y shaped brown wood slingshot with RED rubber band; chomper = plump purple toy monster with TWO clearly visible separate eyes above one huge open mouth, little ivory teeth, pink tongue.
Row 3: lock = small golden padlock with curved shackle; gear = one orange cogwheel with a circular open center; album = an open wooden picture book with unmarked pale pages and blue binding; gift = bright red parcel, yellow ribbon and bow.
Row 4: star = one plump golden five-point wooden reward star matching the victory reference. Exactly thirteen; all objects wholly inside their own cells.
Repaint hand glove in bright neutral WHITE, unambiguously white even under the key light, blue cuff; keep all thirteen icons equally sized. Both eyes on chomper, no extra horns or accessories. Leave the area of the final three cells exactly solid fuchsia. Make the camcorder and pause symbol optically as prominent as the star. Keep the open book pages free of any marks except at most two soft page ridges.
Render this as a lossless game sprite sheet with a hard flat RGB color-key channel, as in a classic chroma keyed game texture. Background is brighter than prior drafts: red and blue to the full maximum, green zero. Leave all shading and texture strictly on the painted objects. Lock the outer margin and all gutters to the same synthetic color chip #ff00ff.
```

### 第六轮最终尝试的提示词全文

```text
Use the three attached images in order as material/style reference: home screen, gameplay and victory. Deliver one standalone square atlas of precisely THIRTEEN miniature carved, brightly lacquer-painted wooden toy icons for that game. Match the chunky rounded carving, tangible fine wood fibers and one upper-left highlight on the real icons in the anchors. Each icon a freestanding silhouette without backing medallion, base, cell border, panel or plaque. All viewed from the same mostly frontal camera, consistent thickness and scale. Each fits in its own imaginary 150x150 design square with about 6 units of margin on all four sides; use extra gutters of at least 60 image pixels between imaginary cells. Align to an invisible FOUR-column, FOUR-row grid. Equal scale and optical centering throughout. Last row has a star in first column, all other cells empty. Uniform unlit chroma key #FF00FF RGB(255,0,255), solid flat digital fill in all negative spaces. Hard clean silhouettes; material shading stays within the wooden pieces. No cast shadows, no floor, no white fringe, no typography, numbers, branding or ornamental filler. No labels or sheet title. Render only this reading order:
Row 1: pause = two parallel orange vertical rounded wooden bars; skip = pair of right-pointing orange fast-forward triangles; video = small red camcorder symbol like the red camera in gameplay; bulb = cheerful yellow carved lightbulb.
Row 2: slot_plus = open brown wooden crate bearing a chunky GREEN plus on its front; hand = a WHITE GLOVED cartoon hand pointing upward with one index finger and BLUE cuff; sling = classic Y shaped brown wood slingshot with RED rubber band; chomper = plump purple toy monster with TWO clearly visible separate eyes above one huge open mouth, little ivory teeth, pink tongue.
Row 3: lock = small golden padlock with curved shackle; gear = one orange cogwheel with a circular open center; album = an open wooden picture book with unmarked pale pages and blue binding; gift = bright red parcel, yellow ribbon and bow.
Row 4: star = one plump golden five-point wooden reward star matching the victory reference. Exactly thirteen; all objects wholly inside their own cells.
Repaint hand glove in bright neutral WHITE, unambiguously white even under the key light, blue cuff; keep all thirteen icons equally sized. Both eyes on chomper, no extra horns or accessories. Leave the area of the final three cells exactly solid fuchsia. Make the camcorder and pause symbol optically as prominent as the star. Keep the open book pages free of any marks except at most two soft page ridges. From cell to cell keep the margins symmetric and uniform, entirely clean pure magenta.
Final production pass. Hold camera, toy rendering and item order. The background is a direct digital sRGB primary-red-plus-primary-blue color plate, exact (255,0,255) at corners, margins and gutters. Render only the objects with lighting. Use clipped pure channels in the full magenta plane, never near-magenta or a lit backdrop.
```

## 第 4 组 · 装饰和小物件

- 第 1 行　`deco_flower`（叶向左）、`deco_flower`（叶向右）、`deco_sugar`
- 第 2 行　`nest_mound`、`box_neutral`

第六轮的花叶方向相反，两朵花外框同为 327×240，宽高比 1.36，目标 1.20。灰盒实测 507×373，宽高比 1.36，目标 1.40。灰盒正面内区 RGB 中位数为 (193,191,192)，外观为浅灰，通道仍有 2 级差。蚁窝宽高比 1.70，较接近 1.67 的规格。拱口和木槛清楚，方糖颗粒较锚图更粗。

原图 SHA256 为 `F18549618A8640B1F885316BBEA6A6F0497F942F54E1FC109982790ED592BDD0`。

### 入选图实际提示词全文

```text
Use the three attached home/game/win screens only as the exact style reference for a game asset sheet. Generate a compact atlas of FIVE individual freestanding objects, no base plates, arranged in two neatly aligned rows with at least 80 pixels pure magenta between all silhouettes. Opaque completely flat digital chroma key backing RGB 255,0,255 / #ff00ff across the canvas. Absolutely no surface or cast shadow, noise, gradient, halo, embellishment, lettering, watermark, gray backdrop or other silhouette. Keep the upper-left studio light confined to objects; softly reflected top edge, lower darkened thickness only beneath each face. Crisp finished outlines. Use the realistic finely grained lacquered carved maple toy materials, gentle roundovers, colors and camera angle seen in the supplied art.
Top row left: one corner sprig of exactly ONE five-petalled white blossom, round #F7B924 center and exactly TWO #5DAA3C green leaves extending toward the left of the blossom. Top row middle: the matching opposite-handed, horizontally mirrored shape of that very same sprig; leaves now extending toward the right, same sizes, still lit from upper left. Each flower sprig 120 wide : 100 high. Top row right: just ONE freestanding white sugar cube, 90:90 silhouette, softly rounded, visibly crystalline #FFF8EE fine granulated surface, one cube only, no spilled grains.
Bottom row left: a wider honey-colored carved wooden anthill mound 300:180 in silhouette, dome with concentric carved growth lines matching the distant home-screen anthill; one centered pitch-black arched entry in the front with its threshold 18 design units above the bottom of the object's bounding box, above a plain wooden sill. No ants, rocks, flowers, grass or extra objects on the mound. Bottom row right: single solid 210:150 front-facing rectangular lacquered wooden color block with rounded corners like the front boxes on the gameplay screen, about 25% radius. Entire box including rim and edge is NEUTRAL LIGHT GREY in equal RGB, no brown wood anywhere; soft grey grain, neutral white upper-left highlight, darker grey bottom lip. Blank uninterrupted, broad flat face from (18,12) to (192,120); nine-slice fixed bands 60 left /48 top /60 right /60 bottom. No lid, keyhole, nails, handle, hole, or edge ornament. Preserve individual asset proportions. The space between the two lower objects is open magenta.
The flower clusters are rather wide; adjust the leaf angles for each outline to measure 1.2 times its height. Strictly achromatic light gray tintable block, including underside. The gray rounded block's width is exactly 1.40 times its total height. Make the sugar surface fine-grained instead of pebbly. The grey block silhouette should be distinctly TALLER and closer to square than the mound. Its intended width-to-height is seven to five; move the left/right walls closer together to achieve that ratio. The sprig should fit inside a nearly square cell, two leaves pointing diagonally. On a 1536-wide sheet paint each flower 240x200 image pixels, the cube 180x180, the mound 600x360, the grey block only 420x300. Its width is 70% the width of the mound. The cube is near-white fine table sugar. Put both leaves partly BEHIND the flower with just their tips visible; make more vertical and less horizontal room. Box appears almost square, squat four-to-three silhouette. Gray is cool-neutral with absolutely no colored paint or tint anywhere on the gray block.
Final production pass. Hold camera, toy rendering and item order. The background is a direct digital sRGB primary-red-plus-primary-blue color plate, exact (255,0,255) at corners, margins and gutters. Render only the objects with lighting. Use clipped pure channels in the full magenta plane, never near-magenta or a lit backdrop.
```

## 第 5 组 · 厨房背景

- 全幅　`bg_game`

首轮第 2 张左侧糖罐、蓝格布和右侧蜂蜜罐均可辨，窗户、盆栽集中于顶部。中间 80% 宽、从上 12% 到下 90% 的区域只有木桌纹理与柔光。和游戏页相比，桌面更整齐，左侧略亮。原图 852×1846，与 1080×2340 的宽高比完全相同，按任务单允许的近似大竖图交付。

原图 SHA256 为 `D85311D9751CB4EFBD828643E2B8235C58A6EC45BCA202C8B8E036AC93A5318B`。

### 入选图实际提示词全文

```text
Create one full-bleed background painting for the mobile game shown in the three attached reference images (home, gameplay, victory). Extract only the warm kitchen environment. Tall portrait aspect exactly 1080x2340, around 0.462 wide per high; if this resolution is unavailable choose nearest large extra-tall portrait. Camera pitched down onto a spacious pale honey-maple kitchen table. The table's far edge and distant sunlit window with softly blurred green potted foliage are confined to the TOP 10% strip. The timber fills the rest of the picture edge to edge. At the EXTREME left edge near the very top, an identifiable glass sugar jar full of white cubes and a little soft blue-and-white gingham, both largely cropped by the left edge. At the EXTREME right edge near the very top, a cropped glass honey jar with amber honey. These side props must stay almost entirely within the outermost 10% width each side, or above the 12% height line. Precisely the region from x=10% to 90%, y=12% through 90% must be uninterrupted softly lit wood, since transparent game graphics will be laid there. Quiet fine grain, diffuse light patches from upper left; no big knots, strong seams, checker pattern, center objects or hard-edged diagonal shadows within that zone. Wood table near color #F6B985, far #E6A371. Slightly dimmer, softer and lower contrast than the lacquered foreground toys of the anchor screens. Natural atmospheric depth, warm storybook toy-kitchen realism. No game UI or widgets, frames, boards, plaques, floating items, foreground toys, buttons, ants or other creatures, pixel art, strawberries, text, symbols, logos, designs on the wood, or magenta backdrop. The whole image is solely the continuous kitchen scene.
```

