# 任务：Ant Parade 0.3.0 网页构建 + 三张截图（给 Codex）

1. **先等机器空**：252 上别的项目 CPU>80% 的进程都停了、`awk '/MemAvailable/{print $2/1048576}' /proc/meminfo` ≥ 8 再开跑；Windows 上没有 CocosCreator 在跑。
2. Windows（Orca 环境 win-orca，自己开 powershell 终端，不开窗口）：仓库 `E:\work\antparade`（C:\work 是联接，构建用 E:）。
   `git -C E:\work\antparade fetch origin; powershell -NoProfile -ExecutionPolicy Bypass -File E:\work\antparade\tools\windows\build-web-dev.ps1 -Ref origin/antparade-v3`（最后一行 BUILD_RESULT=OK）。
   结果 `E:\work\antparade\client\build\web-mobile` 拷到 `C:\work\antparade-qa\web`（脚本最后会 checkout，注意先拷；或看脚本）。
3. `qa-edge.ps1 -Port 8776 -Cdp 9336`（窗口最小化、340×736、不加 force-device-scale-factor）。252 上 `cd /home/dev/orca/workspaces/peck-pixel/antparade-v3 && CDP_PORT=9336 node tools/cocos/cdp.mjs keepalive`，再用 `eval` 调 `window.__game`（`playLevel(1)`、`view().botStep('expert')`、`state()`），`snap` 截图。
4. 交三张图到 `/tmp/antparade-qa/`：开局、玩到一半、过关结算（第 1 关；能的话第 2 关也截）。控制台报错一并存 `errors.txt`。
5. 收尾：`qa-edge.ps1 -Stop`、关终端；然后 `orca` 给「小龙喷喷喷项目开发负责人」发一句「糖画小蚂蚁构建完了」（Claude 会话，用 SendMessage 不了的话写进回复让 Claude 转）。
6. 不改仓库文件；发现游戏画面问题（版式错位、点不动、过不了关）写清现象和截图路径，回给 Claude。
