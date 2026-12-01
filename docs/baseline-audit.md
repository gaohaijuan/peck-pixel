# 工作室统一基线自查

- 自查日期:2026-11-29
- 对照的基线:`game-studio-pipeline/references/12-studio-baseline.md`,标题为「12 工作室统一基线(所有项目必须达到,不分引擎)」,2026-11-29 定,第 1 节共 47 条;另参考同一技能的 11 第 4 节(最少弹窗方案)、08 第 2 节(Firebase 资格公司表)和第 5 节(事件名)。
- Firebase 资格按 2026-11-29 的更正执行:没答年龄、12 岁及以下、不回答 → 关;13–17 只给 `analytics_storage`,而且只在项目已开放的地区;18+ 欧洲随 UMP,其它地区默认允许;**不弹窗**;设置里要有“数据统计”开关,随时可以撤回;资格判定写成规则层纯函数并配测试。“默认关,18+ 自己在设置里打开”只是 Candy House 的做法,不是全工作室默认。
- 项目版本:`package.json` 的 `version` = **0.1.7**。git 上最后一次提交是 0.1.2(`4f5e16d`),0.1.3–0.1.7 的改动都还没提交(见第 3、20 条)。
- 项目概况(核对过):TypeScript + 一张 Canvas 2D,不用引擎;先做网页版,目标渠道是微信小游戏;另有 Capacitor App 版(安卓/苹果,AdMob + UMP + Firebase Analytics)。App 版代码已经写了,但没有 Firebase 项目和配置文件,也没在真机上跑过,包名暂定 `com.peckpixel.game`。不是 Godot,Godot 专属的做法不适用。
- 检查结果:`npm run check` 类型检查通过,测试 21/21 通过(2026-11-29 本机,约 25 秒)。

结论只有三种:**达标 / 不达标 / 不适用**。没法确认的写“未验证”,并写明怎么验证。

## 1. 逐条表

| # | 条目(简写) | 结论 | 依据 |
|---|---|---|---|
| 1 | 根目录 CLAUDE.md + AGENTS.md | 不达标 | `CLAUDE.md` 有,内容齐全(游戏名、玩法、平台、硬规矩、命令);根目录**没有 `AGENTS.md`** |
| 2 | docs/ 八类文档 + `docs/ux/` | 不达标 | 现在有 GAMEPLAY、ARCHITECTURE、ROADMAP、DIFFICULTY、LEVEL_STANDARD、LEVEL_FORMAT。玩法、关卡难度、技术架构有;美术规范只是 `ARCHITECTURE.md:124-132` 里的一节;**缺开工清单、开发规范、平台发布文档和 `docs/ux/` 界面规格** |
| 3 | 文档是唯一事实来源,文档和代码同一个提交 | 不达标 | 规矩写了(`CLAUDE.md:23`“改规则必须同时改 GAMEPLAY.md”),文档也跟着改了(`ROADMAP.md:31-69` 记到 0.1.7)。但 0.1.3–0.1.7 的代码和文档全没提交:`git log` 只有 0.1.2 一条,`android/`、`ios/`、`src/platform/capacitor.ts` 等还是未跟踪文件 |
| 4 | 一个身份文件,构建脚本从它生成平台配置 | 不达标 | 版本号只有 `package.json` 一处,`tools/build.ts:97-111` 会把它同步进 gradle 和 pbxproj。但其它信息散在各处:名字在 `strings.ts:5`、`web/index.html:6`、`capacitor.config.json`、`android/.../strings.xml`;包名在 `capacitor.config.json:2`、`android/app/build.gradle`;广告位在 `appIds.ts:8`、`wechat.ts:37-47`;隐私网址和各开关没有 |
| 5 | 多平台一个主干,差异只放平台层 | 达标 | 三个入口 `src/main.{web,wx,app}.ts`;平台差异只在 `src/platform/*`;不开平台分支 |
| 6 | 规则层纯逻辑(不读时钟、不用全局随机、不碰存储) | 达标 | `src/core/*` 只 import core 内部的文件;在 core 里查 `Date.now` / `Math.random` / `storage`,一处都没有;随机统一用 `core/rng.ts`(带种子的 mulberry32);时间只按 tick 算(`ARCHITECTURE.md:93-94`) |
| 7 | 依赖只向下;平台 SDK 只在平台层;按能力分支 | 达标 | 依赖方向:app→core/platform,gen→core(`CLAUDE.md:21`,核对 import 一致);AdMob/Firebase/wx 只出现在 `src/platform/`;app 层不按 `p.name` 分支。注意:没有 `hasCapability`,“现在有没有广告”也没暴露给界面(见第 32 条) |
| 8 | 确定性状态机 + 事件列表,视图只播事件,连点不丢 | 达标 | 固定步长 `Game.step()`;事件写进 `events`,界面每帧取走(`ARCHITECTURE.md:96-99`);测试“每次打都一模一样”(`tests/core.test.ts:174`);拿盒子在规则层立即生效 |
| 9 | 关卡、经济、频控、手感都在配置里;激励每日上限写进数据 | 不达标 | 手感在 `core/config.ts`,关卡在 `levels/src` + `levels.json`;经济数值写在界面代码里(`progress.ts:9-11` 的 BOOSTER_UNLOCK/GIFT、`HINT_GIFT`);激励入口**没有每日上限**,只有每日礼包一天一次(`gameScreen.ts:223-226`),广告窝每关 2 个(`config.ts:6`) |
| 10 | 玩家可见文字走翻译键 + 缺词检查 + 配置对齐 | 不达标 | 文字集中在 `strings.ts`(达到“一个源文件”),但只有中文,没有翻译键和多语言;缺词检查目前只有“字体缺字”(`tests/fonts.test.ts`)。另外 `wechat.ts:133` 的分享标题直接写在代码里,还用了半角逗号。微信版只要中文,这是项目规则;App 版面向海外商店(`ARCHITECTURE.md:157`),所以对 App 版不达标 |
| 11 | 快速级测试(规则、确定性、全部关卡可解、外围、配置对齐、存档迁移) | 不达标 | 已有:规则用例(`core.test.ts:29-170`)、出题确定性(`:199`)、全部关卡按参考解重放(`:174`,`levels.json` 里 30 关都带 `solution`)、字体、配色。缺:外围系统主路径(存档、礼包、道具库存)、存档迁移、配置对齐。没有 CI,只靠 `npm run check`(约 25 秒) |
| 12 | 出包门禁级(资格假桥、开关、按钮文字、多屏比、存档往返、正式包配置) | 不达标 | 只有正式包配置门禁的一部分:`tools/build.ts:76-95` 拦测试广告 ID、缺 Firebase 文件、占位包名。缺:**广告/统计资格的假桥测试**(`tests/appServices.test.ts` 只测打点清洗和广告加载流程)、设置开关测试、按钮文字门禁、多屏比布局测试、存档往返和 .bak。门禁也没拦 `UNLOCK_ALL = true`(`progress.ts:14`)和微信版“没填广告单元直接给奖励”(`wechat.ts:109`) |
| 13 | 修 bug 先写会失败的测试;连跑防抖;全量跑用干净目录 | 未验证 | 这一条是做事习惯,代码里看不出来。测试本身不写文件,不存在“复用目录造成假失败”的问题。验证办法:之后修 bug 时,在提交里能看到“先加测试、后改代码” |
| 14 | 不做覆盖率和快照测试;不加构建矩阵 | 达标 | 没有覆盖率和快照;也没有 CI |
| 15 | 进包关卡可解:带参考解,逐关重放 | 达标 | 出题“按解构造”(`src/gen/generator.ts:3-12`);`tools/build-levels.ts:38-43` 每关用 `solve()` 验证;`core.test.ts:174` 重放每一关的 `solution`。没有 CI,由 `npm run check` 跑 |
| 16 | 难度按不用道具测;尺子是只看屏幕的“会打的玩家” | 不达标 | 不用道具达标(`LEVEL_STANDARD.md:7,18`)。主尺子“谨慎型”只看最前排(`bots.ts:24-30`),但它只是“能搬的里面随便挑”,不是打分式的“会打的玩家”;文档也承认“机器人比真人弱得多”(`LEVEL_STANDARD.md:28`)。“推演型”用 `g.clone()` 往后试(`bots.ts:41-55`),能看到还没翻开的问号盒,不算只看屏幕 |
| 17 | 节奏默认表(02 第 3b 节) | 达标(按项目节奏) | 用户定的节奏:每 5 关一个机关 → 下一个 → 融合(`DIFFICULTY.md:46-61`、`LEVEL_STANDARD.md:50-54`),5 档难度,逢 5 难关、之后放松一关(`DIFFICULTY.md:25`)。冰块第 21 关才出现,超过了“20 关内出完”;基线允许用户按项目改,记在第 4 节冲突里 |
| 18 | 挑候选代替逐关收紧;分批生成;量产方案 A | 不达标 | 分批生成达标(现在 30 关);验收换一批种子(`LEVEL_STANDARD.md:30`)。但出题是“按埋深挑最近的,再随机微调爬山”(`generator.ts:12-13`),属于逐关收紧;每关一幅不同的画,没用模板复用(方案 A 里底图 + 换皮这一部分对本项目意义不大) |
| 19 | 经济原则 + 经济模拟 | 不达标 | 没有经济模拟;也没算过“一天挣多少、花多少、看几次广告” |
| 20 | 一个问题一个版本、末位 0–9、只在身份文件改、打包前提交、versionCode 只增、送审打 tag | 不达标 | 规则达标:`CLAUDE.md:31`,版本号不到 10(用户定);versionCode = a×10000+b×100+c(`build.ts:97-100`),只要末位不到 10 就只增。但 **0.1.3–0.1.7 发了试玩版却没提交**;`android/app/build.gradle` 里还停在 0.1.3/103(只有跑 `build:app` 才会同步);没有 tag(还没送审,tag 这一项暂不适用) |
| 21 | 同源出 QA/正式包;只有正式包用真广告;清单对比、SHA-256、签名指纹、16 KB 对齐 | 不达标 | 开发包强制用测试广告(`capacitor.ts:31,56` 的 `isTesting: !RELEASE`),正式包才用真 ID(`build.ts:51`)。缺:两包清单/依赖对比、SHA-256、签名证书指纹、16 KB 页对齐检查;正式签名也还没做(`ARCHITECTURE.md:156`) |
| 22 | 密钥、签名、google-services.json 不进仓库 | 不达标 | `android/.gitignore:65` 的 `# google-services.json` 被注释掉了,`*.jks` / `*.keystore` 也是注释状态;`git check-ignore android/app/google-services.json` 和 `ios/App/App/GoogleService-Info.plist` 都返回“不忽略”;根目录 `.gitignore` 也没写 |
| 23 | Play 国家/地区“除中国外全开” | 不适用 | 还没建 Play 应用;建商店资料时照做(列进待办提醒) |
| 24 | Play 正式包 R8、appCategory、硬件 feature、BILLING | 不达标 | `android/app/build.gradle` 里 release 是 `minifyEnabled false`,用的是 `proguard-android.txt`(不是 `-optimize`);`AndroidManifest.xml` 没有 `android:appCategory="game"`;合并清单没检查过 BILLING 等(现在没有内购依赖) |
| 25 | 海外版不弹首启隐私同意;隐私政策、用户协议、联系方式放设置页 | 不达标 | 不弹首启同意,这一点达标。但**没有设置页**(`ROADMAP.md:79`),暂停页只有继续、重来、上下关、收藏册、声音(`gameScreen.ts:1193-1222`);没有隐私政策、用户协议、联系方式 |
| 26 | 第一次可能出广告前问一次中性年龄题;答之前广告 SDK 不运行;≤12/不回答不出广告不开统计 | 不达标 | 没有年龄题;`capacitor.ts:75` 平台一创建就 `initAds()`,启动时直接初始化 AdMob、弹 UMP;所有人都出广告、都上报 |
| 27 | 欧洲用 UMP;iOS 在 UMP 之后弹 ATT;设置里有“隐私选项”;同意表后不加提示 | 不达标 | 已有:UMP(`capacitor.ts:57-58`)、ATT 在 UMP 之后(`:59-62`,`Info.plist:69-70` 有说明文字)、同意表后没有多余提示。缺:年龄题之后才跑 UMP;设置里的“隐私选项”入口(插件有 `showPrivacyOptionsForm()` 和 `privacyOptionsRequirementStatus`,没用上);AdMob 后台的“欧洲法规”消息没建,也没用 curl 验证过(`ARCHITECTURE.md:156`) |
| 28 | 大陆版(微信)隐私授权弹窗、隐私保护指引、健康游戏忠告;分享不给奖励 | 不达标 | 分享不给奖励达标(`wechat.ts:133` 只调分享)。缺:隐私授权弹窗(`wx.requirePrivacyAuthorize` / `onNeedPrivacyAuthorization`)、用户隐私保护指引、健康游戏忠告,都要按渠道(`main.wx.ts`)判断 |
| 29 | 隐私政策 ⇔ 数据安全 ⇔ 广告 ID 声明 ⇔ 合并清单 ⇔ 申报依据表五者一致 | 不达标 | 五样都还没有(没有隐私政策页,没有申报依据表,没检查过合并清单) |
| 30 | 随机奖励的概率公示 | 不适用 | 没有转盘、开卡、宝箱;每日礼包按日期轮换,不随机(`gameScreen.ts:214-220`);弹弓“随机打掉 12 格”是道具效果,不是奖励 |
| 31 | 默认只用激励视频 | 达标 | 只有激励视频;插屏和横幅没接(`GAMEPLAY.md:134`) |
| 32 | 只在 earned 后发奖、结算幂等;没填充时入口隐藏或变灰;失败重试 15 秒起加倍;app-ads.txt | 不达标 | 已有:看完才发奖(`gameScreen.ts:422-430` `withAd`;`capacitor.ts:39-45` 只有拿到奖励才返回 true;微信看 `isEnded`);防重复:`busy`(`gameScreen.ts:423`)和 `showing`(`appServices.ts:63`)。缺:没广告时入口照常显示,点了只提示“广告没看完”(`strings.ts:98`,说法也不对);没有 15 秒→5 分钟的退避重试;没有 app-ads.txt;网页版和没填 ID 的微信版直接给奖励(`web.ts:125`、`wechat.ts:109`),现在这样方便试玩,上线前必须改 |
| 33 | Firebase 资格按公司表、不弹窗、设置可撤回、清单默认关、同意模式四项默认拒绝、不设用户 ID 等 | 不达标(待办见 2.1 第 1、2、2b 项;2b 是用户 2026-11-29 定的统计同意新规则) | `capacitor.ts:101-106` 对所有人无条件 `FirebaseAnalytics.logEvent`,不看年龄和同意;core 里没有资格判定函数和测试;没有“数据统计”开关;`AndroidManifest.xml` 里没有 `firebase_analytics_collection_enabled=false`、`google_analytics_adid_collection_enabled=false` 和四项 `google_analytics_default_allow_*=false`,iOS `Info.plist` 也没有对应的键;没有 `setConsent`;没有 Crashlytics。不设用户 ID 达标(代码里没调 `setUserId`);Google 信号和保留 2 个月是后台设置,还没建项目 |
| 34 | 统一事件口径 | 不达标 | 现在打的点(`gameScreen.ts`):`level_start`(:194)、`level_win`(:548)、`level_stuck`(:515)、`pick`(:397)、`booster`(:418)、`ad`(:427,带 `ok`)、`hint`(:477)、`daily_gift`(:237)。缺 `level_end`(`level_name`/`success`/`result`)、`tutorial_begin`/`tutorial_complete`(第 1 关有引导)、`rewarded_ad_complete`/`rewarded_ad_skipped`、`reward_granted`、`ad_offer`、`ad_load_fail` |
| 35 | 参数类型口径(success 整数 1/0,维度参数发字符串);脚本错误按非致命上报 | 不达标 | `level` 发的是数字(应该发字符串 `level_name`,比如 `"L007"`);`ad` 的 `ok` 是布尔,被 `toAnalyticsParams` 转成 1/0(`appServices.ts:19`),不能当维度用;没有 `success` / `result`;没有非致命错误上报 |
| 36 | 默认英文,首发 12 种语言 | 不达标(App 版) | 只有中文(`strings.ts`)。微信版按项目规则不出现英文,不算不达标;App 版面向海外商店(`ARCHITECTURE.md:157`),按基线不达标 |
| 37 | 同类字字号固定、缩字记录为 0;字体按文案裁子集;RTL | 不达标 | 裁子集达标(`tools/build-font.ts`)。但 `text()` 放不下就自动缩小(`draw.ts:325-329`,最小 8 号),没有记录也没有门禁;多语言和 RTL 暂时不适用 |
| 38 | 新界面先写规格,用户确认后再写代码;按 04 第 7 节验收 | 达标(按项目做法) | 项目规则是“新页面先出效果图给用户看,通过了再做”(`CLAUDE.md:28`),界面又全部用代码画,所以用截图确认代替书面规格;没有 `docs/ux/`(见第 2 条)。04 第 7 节审查清单没有逐条对过 |
| 39 | 安全区和窗口变化自动重排;验证 16:9、19.5:9、21:9、4:3、挖孔屏 | 未验证 | 自动重排有:`app.ts:20-23` 窗口变了重新 `layout()`;安全区在 `capacitor.ts:77-94`、`wechat.ts:73-77`;网页版宽度最多到高度的 0.62(`web.ts:34`)。五种屏比没有验证记录。验证办法:Playwright 按 5 种尺寸各截一张,检查有没有重叠和越界,然后补一个布局测试 |
| 40 | 原创:只借鉴品类玩法 | 达标 | `CLAUDE.md:34` 禁用参考原型的素材、数据和代码;画来自 Twemoji(CC-BY 4.0,`tools/twemoji/`),署名在暂停页(`gameScreen.ts:1221`、`strings.ts:78`) |
| 41 | 位图美术用 Codex image_gen;代码画界面是项目例外,要用户同意并写进项目规则 | 达标(项目例外) | 用户 2026-11-17 定“界面全部代码画,不再切图”(`ARCHITECTURE.md:130`、`GAMEPLAY.md:157`) |
| 42 | 透明底还原、PNG 压缩、文字不烘进图 | 不适用 | 游戏里没有位图(`ARCHITECTURE.md:125`)。注意:App 图标和启动图还是 Capacitor 默认的(`ARCHITECTURE.md:156`),做的时候适用这一条 |
| 43 | 对应文档已更新 | 不达标(轻微) | 大体是新的。小漂移:`ARCHITECTURE.md:56` 目录里只列了 `tests/core.test.ts`,漏了 `appServices/fonts/palette` 三个测试、`tools/build-font.ts`、`src/fonts/`;包体积一处写 56 KB(`:7`),一处写 65 KB(`:131`) |
| 44 | 快速级测试全过(写数量);出包时门禁级也全过 | 达标 | 21/21 通过;门禁级还没有(第 12 条),现在也还没出正式包 |
| 45 | 在目标环境实际跑过;没验证的写明 | 达标 | 网页版每次用 Playwright 截图自检(`CLAUDE.md:29`);微信版和 App 版都在文件头写明没在真机验证过(`wechat.ts:2`、`capacitor.ts:4`、`ROADMAP.md:82-83`) |
| 46 | 没有魔法数字、硬编码文案、跨层调用;版本号各处一致 | 不达标 | 没有跨层调用。硬编码文案:`wechat.ts:133`。魔法数字:`gameScreen.ts` 里的时长和阈值(比如 `:509` 的 3 秒、`:512` 的 0.7 秒、`:524` 的 4.5 秒)没放进 `config.ts`。版本号:`android/app/build.gradle` 停在 0.1.3,和 `package.json` 的 0.1.7 不一致 |
| 47 | 给用户的汇报用中文,写原因 / 改动 / 检查结果 / 还没处理的 | 达标 | `CLAUDE.md:30`“和用户用中文沟通”;用户记忆里有“回复用中文”“只要结果” |
| 48 | 应用图标正式公开上架前按 03 第 6 节重做并过关(48px 下 1 秒看出是游戏、是什么玩法、有想点的东西;背景不用白 / 米 / 浅灰) | 不达标 | `android/app/src/main/res/mipmap-*/ic_launcher*.png` 还是 Capacitor 默认图标;没有 `docs/store/icon.md`。2026-11-29 新增条目 |
| 49 | 取名按 10b「C0 取名」:品牌名 / 商店标题(“品牌名: 关键词”)/ 包名分开定,公开上架前过关 | 不达标 | 只有中文暂定名「糖画小蚂蚁」(`strings.ts` 的 `gameName`,微信版用);App 版面向海外还没有英文品牌名和商店标题;包名 `com.peckpixel.game` 是占位(代号式包名符合要求,但要在首发前定死);没有 `docs/store/naming.md`。撞名查询要把名字发给 App Store 等外部服务,先问用户。2026-11-29 新增条目 |
| 51 | 界面质感按 03 第 4b 节:先风格探索并由用户选定(style.md + 锚图)再做页面;每页过“界面质感验收 10 条”;里程碑出全页面总览图 | 不达标 | 2026-11-30 对 0.1.7 全部 9 个页面出了总览图并逐条评:过 3 条(②厚度落影、⑤部件同一套组件、⑩动效基本有),一半 4 条(④“堵住了”弹窗 3 个主按钮、⑥道具图标细节不一、⑦字号约 10 档、⑨对竞品不掉档但对 Candy House 标杆差场景和材质),不过 3 条(①没做风格探索、③背景只是蓝天渐变不是场景、⑧没按 8px 网格)。另外没有主页。要不要改用 Codex 部件图,用户 11-30 选了完全按基线走,风格探索已派出(`docs/art/style-explore.md`) |
| 52 | 制作顺序按阶段与门禁(玩法+风格探索 → 游戏页+部件库 → 页面结构定稿 → 量产 → 定版 → 多语言 → 上架);开发期只维护英文 + 简体中文,文字走 key,伪翻译守排版 | 部分达标 | 2026-11-30 评:现在在 **P1**(玩法已多轮试玩;风格探索 11-30 刚派出)。做早了的下游:30 关已量产(P4,关卡数据不受风格影响,保留)、6 个弹窗已做(P3/P4,换风格时要跟着重画,用组件拼的一次换完)、App 打包和 AdMob/Firebase 代码(P7,先放着不动)。多语言没做早:只有简体中文;但**缺英文**——文字已全部走 `strings.ts` 的 key,还没有英文版和伪翻译测试,排版也没留 30–40% 伸长余量 |

统计:达标 14 条(其中 3 条是按项目做法:第 17、38、41 条),不达标 28 条,不适用 3 条,未验证 2 条(第 13、39 条),合计 47 条。

## 2. 待办(按 合规 > 发布 > 测试 > 其余 排序)

### 2.1 合规(第 25–29、33 条:**上架前必须改完**)

> 依赖方向按项目规则:platform 不能 import core。所以资格判定放在 `src/core`,由 app 层算好结果,再通过 `Platform` 接口告诉平台层。

0. **年龄题新基准(用户 2026-11-29 定,替换下面第 1 项里“未答 / 不回答 / 13–15 / 16–17、逐地区开放青少年”的写法;技能 11 第 4.2/4.4 节、07 第 2–3 节、08 第 2 节、12 第 26/33 条)【上架前必须改完】**
   - 年龄题只分三档:12 岁及以下 / 13–17 岁 / 18 岁及以上。三个按钮同样大小、同样颜色,没有默认选项,**不能跳过**(没有“暂不回答”);只问一次,设置里不放修改入口;必须在第一次可能出广告之前问。用画布画,先出效果图。
   - **未满 18 岁(含 13–17)一律儿童待遇广告**,不分地区:广告请求设 CHILD(`tagForChildDirectedTreatment`)+ 内容分级 G;UMP 请求设 TFUA=true(不弹同意表);欧洲没有 TCF 第 1 项同意也照常请求(谷歌出“有限广告”)。激励入口照常显示。**不做**逐国规则表和读 SIM / 网络判断地区。
   - 未满 18 岁不开统计。12 岁及以下不自动弹限时礼包、倒计时促销(本项目现在没有这类东西,以后加也要遵守)。
   - 18 岁及以上:欧洲经济区 / 英国 / 瑞士先弹 UMP;统计按下面 2b;iOS 再弹 ATT,统计问一次。
   - Play 后台目标受众:本项目画风可爱卡通,按“吸引儿童”填——勾 9–12、13–15、16–17、18+,“是否吸引儿童”选是 → 进家庭政策:广告只用认证 SDK(AdMob 在名单里),中介只用认证网络,隐私政策加儿童一节。还没提交过,首次提交就填对。
1. **年龄题 + 资格判定(第 26、33 条)【上架前必须改完】**
   - 新建 `src/core/eligibility.ts`(纯函数,不碰时钟和存储):输入年龄档(未答 / ≤12 / 13–15 / 16–17 / 18+ / 不回答)、地区(是否欧洲经济区/英国/瑞士、是否在“已开放青少年”的地区表里)、UMP 结果、“数据统计”开关;输出 `{ ads: 'none' | 'teen' | 'adult', analytics: boolean, consent: { analytics_storage, ad_storage, ad_user_data, ad_personalization } }`。规则:未答 / ≤12 / 不回答 → 都关;13–17 → 只在已开放的地区给受限广告(儿童待遇 + G 级)和 `analytics_storage`,广告类信号一律拒绝,默认一个地区都不开放;18+ → 欧洲按 UMP,其它地区默认允许;“数据统计”开关关掉 → `analytics=false`。
   - `tests/eligibility.test.ts`:钉死每一格。另写假桥测试:拒绝分支里 `logEvent` / `initialize` 调用 0 次,`setConsent` 在 `setEnabled(true)` 之前。
   - 年龄题用画布画,不用 DOM,要先出效果图给用户看。时机由用户定(必须在第一次可能出广告之前,不在点广告按钮那一刻问)。改 `gameScreen.ts`(或新页面)、`draw.ts`、`strings.ts`;存档 `progress.ts` 加 `ageBand`、`analyticsOn`。
   - `src/platform/types.ts` 加 `setPrivacy(state)`。`capacitor.ts`:删掉启动时的 `void initAds()`(`:75`),改成拿到“可以出广告”的状态后才 `initialize`(带 `tagForChildDirectedTreatment` / `tagForUnderAgeOfConsent` / `maxAdContentRating`),再走 UMP → ATT;`track()` 先看资格,不合格直接丢,不排队。
   - 地区判断现在还没有。13–17 默认不开放,所以起步阶段可以只区分“欧洲 / 其它”,由 UMP 的 `isConsentRequired` 等信号来定;以后要开放青少年地区,先问用户。
2. **Firebase 默认关 + 同意模式(第 33 条)【上架前必须改完】**
   - `android/app/src/main/AndroidManifest.xml` 加 08 第 3 节那组 meta-data(采集默认关、不收广告 ID、同意四项默认拒绝);`ios/App/App/Info.plist` 加对应的 `FIREBASE_ANALYTICS_COLLECTION_ENABLED=false`、`GOOGLE_ANALYTICS_DEFAULT_ALLOW_*=false`、`GOOGLE_ANALYTICS_ADID_COLLECTION_ENABLED=false`。
   - `capacitor.ts`:资格合格时 `FirebaseAnalytics.setConsent(...)` → `setEnabled({ enabled: true })`;失去资格或关掉开关时 `setEnabled(false)`,同意全部拒绝;回到前台重新判定。
   - 设置里加“数据统计”开关(在第 3 项的设置页里)。
   - Crashlytics 要加新依赖 `@capacitor-firebase/crashlytics`,不在 2026-11-28 批准的范围里,**先问用户**。
   - 建 Firebase 项目时:Google 信号关、数据保留 2 个月、数据共享全关(后台操作,不在本次范围)。
2b. **统计同意新规则(用户 2026-11-29 定,所有项目执行;技能 08 第 2 节、11 第 4 节、12 第 33 条)【上架前必须改完】** —— 下面这条优先于上面第 1、2 项里和它不一致的地方:
   - **安卓,欧洲经济区 / 英国 / 瑞士以外**:合格玩家(18+;按年龄题新基准,未满 18 岁一律不开)自动开统计,不弹窗;设置里“数据统计”开关**默认开**、随时可关。没答年龄题之前、未满 18 岁一律不收集(所以要先有年龄题)。
   - **安卓,欧洲经济区 / 英国 / 瑞士**:不另加弹窗,跟随已有的 Google UMP 表。AdMob 后台「隐私权和消息」打开“同意模式”;UMP SDK ≥ 3.2(核对 `@capacitor-community/admob` 8.5.1 带的版本);**先初始化 Firebase 再调 UMP**,由 UMP 把 `analytics_storage` 等四项写给 Firebase;这些地区代码里**不要自己授予** `analytics_storage`。
   - **iOS**(App Store 5.1.1(ii)):年龄题之后,只问合格玩家一次“允许统计游戏数据以改进关卡吗？”,“允许 / 不允许”两个按钮同样大小、同样醒目,允许才开;欧洲 iOS 以 UMP 为准,不重复问;设置里可改。这个问题用画布画,先出效果图。
   - **禁止拿奖励换同意**:不能用道具、金币、去广告等换取开启统计或同意(苹果 5.1.1(iv)/5.1.2、GDPR 自由同意、加州 CCPA 经济激励),也不写诱导文案。
   - **拒绝和同意一样容易**:拒绝后游戏功能和奖励不变。撤回 = `FirebaseAnalytics.setEnabled({ enabled: false })`(插件里对应 setAnalyticsCollectionEnabled)+ 同意四项全拒。
   - 隐私政策和数据安全表同一版一起改。新依赖(如 Crashlytics)按项目规则先问用户。
   - 资格判定(`src/core/eligibility.ts`)按上面四种情况写成纯函数并逐格测试;`capacitor.ts` 的初始化顺序改成 Firebase → UMP → ATT → AdMob。
3. **设置页:隐私政策 / 用户协议 / 联系我们 / 隐私选项(第 25、27 条)【上架前必须改完】**
   - 新页面,先出效果图。内容:隐私政策、用户协议、联系邮箱(可复制)、“隐私选项”(只在 `privacyOptionsRequirementStatus === REQUIRED` 时显示,调 `AdMob.showPrivacyOptionsForm()`)、“数据统计”开关、统计 ID(删除凭据,见 11 第 4.7 节)。
   - 链接地址集中放一处(建议放进第 4 项的身份文件),地址为空就不显示链接。App 里打开外部链接:先试 `window.open`;要用 `@capacitor/browser` 的话属于新插件,先问用户。
   - 改动的文件:`gameScreen.ts`(或新页面 + `app.ts` 页面切换)、`draw.ts`、`strings.ts`、`types.ts`(`openUrl`、`showPrivacyOptions`)、`capacitor.ts`、`web.ts`、`wechat.ts`。
   - AdMob 后台建好并发布“欧洲法规”消息,用 curl 验证返回 `COLLECT_CONSENT`(07)。后台操作,不在本次范围。
4. **微信版合规(第 28 条)【上架前必须改完】**
   - `wechat.ts` / `main.wx.ts`:首次启动的隐私授权(`wx.onNeedPrivacyAuthorization` + 画布上画的授权弹窗,`wx.requirePrivacyAuthorize`);健康游戏忠告(启动页三行字)。只在微信入口加,按渠道判断,不按语言。
   - 在微信公众平台填好“用户隐私保护指引”。
   - `strings.ts` 加对应文字,`draw.ts` 加画法。
5. **申报五件套(第 29 条)【上架前必须改完】**
   - 写隐私政策和用户协议(中英两版),放到工作室法律站 `game-legal/<slug>/`(11 第 6 节);写一份申报依据表(数据安全表各行、广告 ID 声明、合并清单里的权限,对照 08 第 8 节和 07);核对 `android/app/build/.../merged_manifests` 的权限。
   - 以后 SDK 或数据流有变化,这五样在同一个提交里一起改。

### 2.2 发布

6. **密钥和配置文件不进仓库(第 22 条)**:~~`android/.gitignore` 取消 `google-services.json`、`*.jks`、`*.keystore` 的注释~~(2026-11-29 已改,未提交);还要`ios/.gitignore` 或根目录 `.gitignore` 加 `GoogleService-Info.plist`。下载 `google-services.json` 之前就要改好。
7. **把 0.1.3–0.1.7 提交,以后打包前先提交(第 3、20 条)**:当前工作区有大量没提交的改动(含 `android/`、`ios/`)。以后每出一个试玩版:改 `package.json` 版本 → 提交 → 打包;送审时打 tag。gradle 和 pbxproj 里的版本号随这次提交一起同步(跑一次 `build:app`)。
8. **正式包门禁补全(第 12、21、32 条)**:`tools/build.ts` 的 `checkRelease()` 加检查:`UNLOCK_ALL` 必须是 false(`progress.ts:14`);App 正式包没有调试入口。微信打包时,`AD_UNITS` 没填全就不许打正式包(或者没有广告时不给奖励)。另加:打印 APK/AAB 的 SHA-256、核对签名证书指纹、16 KB 页对齐检查、开发包和正式包的清单/依赖对比。
9. **Play 正式包设置(第 24、23 条)**:`android/app/build.gradle` 的 release 打开 `minifyEnabled true`,改用 `proguard-android-optimize.txt`;`AndroidManifest.xml` 的 `<application>` 加 `android:appCategory="game"`;检查合并清单里的硬件 feature 和 BILLING。建 Play 应用时,国家/地区选“除中国外全开”。
10. **广告流程(第 32 条)**:`types.ts` 加“广告现在能不能放”(比如 `rewardedReady()`),`gameScreen.ts` 里没有广告时入口变灰;`appServices.ts` 的 `createRewardedRunner` 加失败退避(15 秒起加倍,最长 5 分钟)并补测试;`strings.ts` 区分“没看完”和“暂时没有广告”;网页版和微信版没有广告时的行为改成上线安全的(试玩开关只在开发包里)。app-ads.txt 放到商店填写的开发者网站根目录。在 core 或 app 数据里定好激励入口的每日上限(第 9 条)。
11. **统一事件名和参数(第 34、35 条)**:`gameScreen.ts`:`level_win` / `level_stuck` 合并成 `level_end`(`level_name` 用字符串,如 `"L007"`;`success` 整数 1/0;`result` = `"win"` / `"stuck"` / `"quit"`;可以带 `seconds`);第 1 关引导记 `tutorial_begin` / `tutorial_complete`;`ad` 拆成 `rewarded_ad_complete` / `rewarded_ad_skipped`(`placement`),发奖时另记 `reward_granted`(`placement`、`source`);加 `ad_offer`、`ad_load_fail`(在 `capacitor.ts` 里,同一错误码一次启动只记一次)。`pick` 每步都记,上 Firebase 前先评估量(500 种事件名不受影响,但事件数会很多),可以只在本机留。同步改 `ARCHITECTURE.md` 第 8 节的表;参数在 GA 自定义定义里登记。非致命错误:要 Crashlytics,见第 2 项。
12. **App 海外版多语言(第 10、36、37 条)**:如果 App 版真要上海外商店,`strings.ts` 改成翻译键 + 每种语言一份,首发 12 种;字体子集按语言分别生成(站酷快乐体没有日文假名、韩文和西里尔字母,要另选 OFL 字体);`text()` 自动缩字改成“记录并报警”,发布前缩字记录为 0;加缺词检查测试。这件事比较大,先和用户确认 App 版的上架范围(只上中文地区还是全球)。
13. **身份文件(第 4 条)**:建议新建一个身份文件(比如根目录 `game.json`:名字、包名、版本、语言、广告位、隐私网址、开关),由 `tools/build.ts` 生成 `capacitor.config.json`、`strings.xml` 和微信的 `project.config.json`;`strings.ts` 的 `gameName` 也从它来。版本号还是以 `package.json` 为准,或者搬过去,要先和用户商量(项目规则写的是 `package.json` 唯一)。

8. **应用图标(第 48 条,公开上架前必须完成)**:竞品墙(同品类前 20–30 个,只做内部对比)→ 4–6 个概念 → 新开 Windows Codex(gpt-6.2-astra xhigh)用 image_gen 出图(任务单模板 templates/icon-brief.md)→ `tools/icon_shelf.mjs` 做货架检查 → 给用户一张货架图选正选 + 备选 → 精修出各规格 → 上线后 Play「商品详情实验」对测。交付 `docs/store/icon.md` + 各规格文件。和项目规则的关系:项目规定“游戏界面由会话用代码画、不派 Codex 出图切图”;图标是商店插画,不属于游戏界面,但开工前要问用户同不同意用 Codex 出图,并先告诉用户概念方向。

9. **取名(第 49 条,公开上架前必须完成)**:关键词表(同品类前 20–30 个竞品标题 + Play 搜索联想词)→ 20–30 个英文品牌名候选筛到 8 个 → `tools/name_check.mjs` 撞名初筛 + 人工看 Google Play 和商标库(第 9、41 类)→ 每个品牌名配 2–3 个商店标题 → 给用户一张 3 个决赛名的表定夺 → 记进 `docs/store/naming.md`。微信版的中文名「糖画小蚂蚁」另按微信重名规则查。包名首发前定死(代号,不跟品牌名绑)。

### 2.3 测试

14. **快速级补齐(第 11 条)**:存档读写和迁移测试(`progress.ts`:旧档缺字段、坏档、`v1` → 下一版);外围主路径(道具解锁时送的道具、每日礼包一天一次、广告窝上限);配置对齐(每种道具都有名字、说明、图标,每个广告位都有名字)。
15. **门禁级(第 12 条)**:资格假桥(见第 1 项);声音和“数据统计”开关“关掉不触发、打开触发”;按钮文字门禁(墨迹居中、不溢出、对比度,可以复用 `draw.ts` 的 `text()` 测量);多屏比布局(第 39 条,5 种尺寸下各区域不重叠、点击区 ≥ 屏宽 11.7%);存档往返和 .bak 恢复。
16. **CI(第 11 条)**:仓库在 GitHub 上,可以加一个最简单的 workflow 跑 `npm run check`(不加矩阵,第 14 条)。

### 2.4 其余

17. **AGENTS.md(第 1 条)**:根目录加一句“见 CLAUDE.md”。
18. **文档补齐(第 2、43 条)**:按现在的文档对应:开工清单和平台发布可以从 `ARCHITECTURE.md` 第 7 节和 `ROADMAP.md` D 段拆出来;美术规范从 `ARCHITECTURE.md` 第 6 节拆出来;`docs/ux/` 放每个页面通过的效果图说明。修正 `ARCHITECTURE.md:7/56/131` 的漂移。
19. **经济数值进数据 + 经济模拟(第 9、19 条)**:`BOOSTER_UNLOCK`、`BOOSTER_GIFT`、`HINT_GIFT` 和激励每日上限挪进 `core/config.ts`(或单独的经济配置);写一个模拟脚本,算有广告和没广告各一种情况下的道具收支。
20. **难度尺子(第 16、18 条)**:加一个打分式的“会打的玩家”机器人(只看屏幕:最前排、窝里的、露出来的颜色,不看没翻开的问号盒),作为主尺子或和谨慎型对照;出题改成“多种子候选 + 复量挑选”。改了要把 `GEN_VERSION` 加一并重算(项目规则)。
21. **魔法数字和硬编码文案(第 46 条)**:`gameScreen.ts` 里的时长和阈值挪进 `config.ts`(或者界面层集中一处);`wechat.ts:133` 的分享标题挪进 `strings.ts`,改成全角逗号。

## 3. 和本项目规则冲突的地方(按项目规则)

| 议题 | 基线 | 本项目 | 处理 |
|---|---|---|---|
| 界面美术来源(第 41 条,03) | 位图用 Codex image_gen,效果图通过后切图 | 界面全部由会话用代码画,不派 Codex 出图切图(用户 2026-11-17 定,`ARCHITECTURE.md:130`) | 按项目规则;基线已承认这是项目例外 |
| 新界面先写规格(第 38 条) | 先写书面规格,用户确认 | 先出效果图(代码画的截图)给用户看,通过了再做(`CLAUDE.md:28`) | 按项目规则 |
| 语言(第 10、36 条) | 默认英文,首发 12 种 | 所有文字在 `strings.ts`,界面不出现英文,玩家看得到的文字用全角标点(为了微信审核,`CLAUDE.md:26`) | 微信版按项目规则;App 海外版要做多语言,和用户确认范围(待办第 12 项) |
| 注释语言(基线第 2 节最后一行) | 用源码扫描生成 CJK 字体子集的 TS 项目,注释和提交用英文,避免计划外的汉字进字体 | 注释用中文(`CLAUDE.md:30`);`neededChars()` 读的是整个 `strings.ts`,包括注释(`tools/build-font.ts:20-24`),所以 `strings.ts` 里注释用到的字也会进字体 | 按项目规则;影响只是字体大一点。要更省,可以在 `neededChars()` 里先去掉注释再扫 |
| 只用一张画布,不用 DOM | 基线没有要求 | 整个游戏只画在一张画布上(`CLAUDE.md:27`) | 年龄题、设置页、隐私授权弹窗都用画布画;UMP、ATT 是系统原生弹窗,不受影响 |
| 版本号(第 20 条) | 只在身份文件里改,不在构建时临时改 | `package.json` 是唯一来源,打包时注入画面;`build:app` 时把它写进 gradle 和 pbxproj;每个试玩版加一个子版本,不到 .10;Windows 桌面快捷方式名字带版本号 | 规则一致。构建时写原生工程是从唯一来源生成,不算临时改,但要随提交同步(待办第 7 项) |
| 关卡节奏(第 17 条) | 20 关内出完玩法,第 41 关起持平,难关四关一轮 | 用户定:每个机关 5 关 → 下一个 → 两两融合;逢 5 难关,之后放松一关;冰块第 21 关才出现(`DIFFICULTY.md:46-61`) | 按项目规则(基线允许用户按项目改) |
| 关卡美术来源(第 40 条) | 原创 | 画从 Twemoji 转来(CC-BY 4.0),暂停页署名不能删(`CLAUDE.md:22`、`strings.ts:78`) | 按项目规则;授权允许,署名在 |
| 字体 | 基线只说“按文案裁子集” | 游戏自带站酷快乐体 + Lilita One(OFL 1.1,授权在 `tools/fonts/`),只留用到的字 | 一致,而且项目做得更严(见第 4 节) |
| 新依赖 | 基线要求 Crashlytics | 不引入新的运行时依赖;例外只有 App 版的 Capacitor、AdMob、Firebase Analytics(`CLAUDE.md:35`) | Crashlytics、`@capacitor/browser` 都要先问用户 |

## 4. 本项目有、技能里没有的好做法(都已在代码里核对过)

1. **字体只留用到的字,测试和打包时拦漏字**:`tools/build-font.ts` 从 `strings.ts` + 关卡名 + 档位名里收集字符,生成约 75 KB 的子集;字体里没有的字直接报错(`:35-39`);`tests/fonts.test.ts` 比对 `src/fonts/chars.txt`;`tools/build.ts:34-39` 发现漏字就不让打包。
2. **显示配色在 OKLab 里自动拉开,逐关测试**:`draw.ts:104-111,167` 的 `displayPalette()` 在 OKLab 里一点一点挪颜色,直到同一关任意两色差 ≥ `PALETTE_GAP`(带限制:色相最多转 22 度、暖色不往绿转、黄色不变暗);关卡数据保持原色。`tests/palette.test.ts` 逐关检查两两 ≥ 0.135、和底色 ≥ 0.07、有纯黑轮廓。
3. **core 纯逻辑 + 机器人测难度 + 出题版本号**:机器人、出题、真实游戏、游戏里的“提示”都跑同一份 `src/core`(`ARCHITECTURE.md:9,110`);`GEN_VERSION`(`src/gen/standard.ts:18`)和源文件一起参与缓存哈希(`tools/build-levels.ts:127`),改了规则就加一并全部重算;测试每个 tick 都查 `checkInvariant()`(`tests/core.test.ts:22-25`,“盒里蚂蚁 + 路上蚂蚁 = 画上剩下的块数”)。
4. **防“无脑点法”的难度门槛**:除了谨慎型和推演型,还要求乱点通关率 ≤ 目标 × 0.4,6 种呆板点法(死盯一列 ×4、一排一排扫 ×2)一种都不能过(`DIFFICULTY.md:37-38`、`src/gen/standard.ts:33-41`);推演型不能明显低于谨慎型(“多想反而输 = 靠运气”)。这条来自 0.1.1 用户试玩“一直点同一列能过”的教训。
5. **打包前检查广告 ID 和 Firebase 文件,没填就不让打正式包**:`tools/build.ts:76-95` 检查激励单元 ID、AdMob 应用 ID 是不是谷歌测试 ID、`google-services.json` / `GoogleService-Info.plist` 有没有、包名是不是占位;开发包强制用测试广告(`capacitor.ts:31,56`)。
6. **原生版本号从唯一来源生成**:`tools/build.ts:97-111` 把 `package.json` 的版本写进 gradle 和 Xcode 工程,versionCode = a×10000+b×100+c,配合“末位不到 10”,保证只增。
7. **出题和验收用两批种子**:调难度用一批,验收换另一批,不过就自动换种子重排,最多 6 次(`LEVEL_STANDARD.md:30`、`tools/build-levels.ts:24`),避免碰巧的那几局让难度看起来对。
8. **Twemoji → 像素画的自动转换**:`tools/emoji-art.ts` 自动描深色轮廓、颜色不够时加暗边和高光、把小于 6 格的颜色并进旁边的颜色、保证颜色之间分得清;配 `npm run preview` 出总览图,看画认不认得出来。

## 5. 不确定、需要后续确认的地方

- 第 13 条(修 bug 先写测试)是做事习惯,代码里看不出来;第 39 条(五种屏比)没有截图记录。
- `@capacitor-community/admob` 8.5.1 有 `showPrivacyOptionsForm()` 和 `tagForUnderAgeOfConsent` 等选项(核对过类型定义),但没在真机上验证过;地区判断(欧洲/青少年开放地区)要靠 UMP 信号还是另写原生桥,还没定。
- `@capacitor-firebase/analytics` 能不能完整覆盖 iOS 那边的默认同意键,要在建好 Firebase 项目后到 DebugView 里实测(08 第 7 节的必测矩阵)。
- 合并清单(第 24、29 条)没生成过 release 包,没看到实际的权限和 feature。
- App 版到底上哪些商店、哪些语言,决定了第 10、36、37 条的工作量,要先问用户。
