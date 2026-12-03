# 项目暂停(2026-12-01)

主人定:暂停。原因是 0.2.7(207)在红米上严重卡顿、发烫，判断是代码写法问题。性能修复没做，208 没出。

## 现在的状态
- **版本**:0.2.7,versionCode 207(`package.json`)。分支 `wip/0.2.6-frames-ads-cache`,已推送。
- **Google Play**:207 在**内部测试**轨道;正式版(production)**没建**。商店资料、数据安全、图标、宣传图都已交(素材在 `docs/store/`、`art/approved/icon/`,Windows 上 `C:\work\peck-pixel-builds\store`)。
- **签名**:上传密钥在 `C:\Vault\…\com.tengdagames.antparade`,密码只在 Windows DPAPI 里，不进仓库。`tools/release/sign_aab.ps1` 默认路径已改成 `C:\Vault`、`C:\work`(207 用新路径签过，证书 SHA256 `E1:D7:22:58…`)。
- `android/app/google-services.json` 不在仓库，备份在 `~/secrets/antparade/`。

## 红米实测(Redmi,o7wsgup77px47dea)
**207(狗腿子测)**:
- 主进程 CPU 约 197%,WebView 渲染进程约 116%,surfaceflinger 约 50%
- gfxinfo:20743 帧,卡帧 99%;帧时 p50 23ms / p90 29ms / p99 57ms;GPU p50 14ms
- 机身表面 49°C;剩余内存约 1.6GB,swap 2GB 用着

**205(我测)**:
- 图形内存(GL mtrack)约 407MB,PSS 525MB
- 帧时 p50 29ms / p90 36ms / p99 44ms,卡帧 85%;GPU p99 4950ms(清缓存后整批重画)
- 手机上同时开着别的应用，内存几乎满

## 我认为的卡顿原因(按可能性排)
1. **主循环每帧都整屏重画**:`requestAnimationFrame` 一直跑，静止画面(选关页、暂停、没人动的游戏页)也 60 帧全画，所以 CPU 永远高、手机一直热。
2. **按设备像素比全分辨率画**:红米 DPR ≈ 2.75,画布像素是 CSS 尺寸的 7.5 倍多。
3. **每帧画的东西多**:几百个糖块 + 蚂蚁 + 粒子，各自 drawImage/路径，没分层。
4. **阴影/滤镜**:`shadowBlur`、`filter` 在 WebView 上每次都是全量软件模糊，很贵。
5. **离屏缓存抖动**(0.2.6 起已改):以前存满 600 张就全清，清完整批重画 → 图形内存涨到 400MB、偶发长帧。现在 `src/app/spriteCache.ts` 按像素封顶 LRU,但 207 仍卡，说明主因是 1–4。

## 恢复时第一步
按顺序改，每步都在红米上量一次(`adb shell dumpsys gfxinfo com.tengdagames.antparade` + `top`):
1. 静止时停掉渲染循环(只在有动画/输入/状态变化时请求下一帧)
2. DPR 封顶 2
3. 去掉每帧的 `shadowBlur`/`filter`,改成预渲染到缓存图
4. 静态层(画框、背景、没动的糖块)画到离屏画布，每帧只贴一张
5. 蚂蚁批量画(同一图集连续 drawImage)
6. 用 Chrome 远程调试(chrome://inspect)抓 Performance 看剩下的热点

**验收线**:游戏中帧时 p90 ≤ 17ms、卡帧 < 10%、CPU < 100%;静止画面 CPU 接近 0;连玩 10 分钟机身 ≤ 42°C。
过了再出 0.2.8(versionCode 208),上内部测试。

## 还挂着的事
- **第 1 关草莓配色**:主人说 0.2.7 这版草莓“颜色丑爆了”。三个改法已做好没给他看:`art/review/2026-12-01/strawberry-variants/abc.png`(A 不加明暗 / B 右边加暗边 / C 原图缩小)，源文件 `001/002/003.json` 同目录，选定后替换 `levels/src/001-strawberry.json` 的画，再 `npm run levels`。
- 画框四关(1/6/11/21,蓝天 `u` + 木框 `w`)已在 0.2.6 做完。
- 年龄/广告(规则 C):UMP 已改成先于 AdMob 初始化，模拟器上欧洲/其他/儿童三种都验过。

## Windows 252 上 E 盘里还要用的东西(没动、没删)
`C:\work` 是指向 `E:\work` 的目录链接。
| 路径 | 大小 | 用途 |
|---|---|---|
| `E:\work\peck-pixel-builds\0.2.7` | — | 已签名 207 AAB + 符号，内部测试在用 |
| `E:\work\peck-pixel-builds\0.2.6` | 69.8MB | 206 签名包 + 符号(已被 207 取代，可留作回退) |
| `E:\work\peck-pixel-builds\store` | 1.5MB | 商店最终素材(512 图标、宣传图、数据安全表、文案) |
| `E:\work\peck-pixel-builds\0.2.0` + `browser-profile`(460MB)+ `lnk-backup` | — | 桌面试玩版「糖画小蚂蚁 0.2.0」快捷方式和存档 |
| `E:\work\android\jdk` | 303MB | 签名用 JDK |
| `E:\work\android\tools` | 31MB | bundletool |
| `E:\work\android\sdk` | 7.4GB | 模拟器(`C:\Android\sdk` 有一份) |
| `E:\work\peck-pixel-art` + `E:\work\gen_q.ps1` | 57.7MB | Codex 出图提示词/风格/原图和出图脚本(要紧的已进仓库) |
| `E:\Vault\…\com.tengdagames.antparade` | — | 已复制到 `C:\Vault` |

不用的:`peck-art`(576MB)、`peck-ref`(148MB)、空的 `briefs-*`;`E:\Releases` 里没有本项目的东西。

## 已停掉的
- 红米:游戏已退出，回桌面，常亮设置恢复为 0;adb logcat 已关;没有动 adb server。
- Windows 上我开的终端全部关闭;本机没有我起的服务器、定时任务。
