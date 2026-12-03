# 桌面试玩包（Windows）：构建网页版 → 放进试玩目录 → 更新桌面快捷方式（文件名带版本号）。
# 由 Windows Codex 按任务单运行（用户层技能 game-studio-pipeline：打包交给 Codex 跑既定脚本）。
# 用法：powershell -NoProfile -ExecutionPolicy Bypass -File tools\windows\build-web-play.ps1 [-Ref origin/main] [-PlayRoot C:\work\antparade-play] [-NoShortcut]
# 只读仓库：构建前切到 -Ref 的分离提交，构建完还原 Cocos 写过的 .meta，不提交、不推送。
param(
    [string]$Ref = 'origin/main',
    [string]$PlayRoot = 'C:\work\antparade-play',
    [string]$Engine = 'C:\ProgramData\cocos\editors\Creator\3.8.8\CocosCreator.exe',
    [int]$Port = 8786,
    # 只验证构建、不碰桌面快捷方式（调脚本时用）
    [switch]$NoShortcut
)
$ErrorActionPreference = 'Stop'
# 打包进程降到 BelowNormal（heavy-lock.ps1）
. (Join-Path $PSScriptRoot 'heavy-lock.ps1')
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$client = Join-Path $repo 'client'
$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
New-Item -ItemType Directory -Force -Path $PlayRoot, (Join-Path $PlayRoot 'logs'), (Join-Path $PlayRoot 'archive') | Out-Null
$log = Join-Path $PlayRoot "logs\build_$stamp"
function Step([string]$m) { Write-Output "build-web-play STEP $m" }

Step '1 切到要构建的提交'
if (git -C $repo status --porcelain --untracked-files=no) { throw '仓库里有没提交的改动（已跟踪文件），先处理掉再构建。' }
git -C $repo fetch origin
if ($LASTEXITCODE -ne 0) { throw 'git fetch 失败' }
git -C $repo checkout --detach $Ref
if ($LASTEXITCODE -ne 0) { throw "git checkout $Ref 失败" }
$commit = (git -C $repo rev-parse --short HEAD).Trim()
$game = Get-Content -Raw -Encoding UTF8 (Join-Path $repo 'game.json') | ConvertFrom-Json
$version = $game.version
$name = $game.name.($game.languages.app[0])
$zhName = $game.name.zh_CN
Write-Output "VERSION=$version COMMIT=$commit NAME=$name"

Step '2 清缓存后构建 web-mobile（Cocos 成功的退出码是 36）'
foreach ($d in 'library', 'temp', 'build\web-mobile') { $p = Join-Path $client $d; if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Recurse -Force } }
$argsLine = '--project "' + $client + '" --build "configPath=' + (Join-Path $client 'build-config\web-mobile.json') + '"'
Enter-HeavyWork
try {
    $proc = Start-Process -FilePath $Engine -ArgumentList $argsLine -Wait -PassThru -WindowStyle Hidden -RedirectStandardOutput "$log.stdout.log" -RedirectStandardError "$log.stderr.log"
} finally { Exit-HeavyWork }
Write-Output "COCOS_EXIT=$($proc.ExitCode) LOG=$log.stdout.log"
if ($proc.ExitCode -ne 36) { throw "Cocos 构建退出码 $($proc.ExitCode)，期望 36（看 $log.stdout.log）" }
$broken = Get-ChildItem -LiteralPath (Join-Path $client 'assets') -Recurse -Filter *.meta | Select-String -SimpleMatch '"importer": "*"' -List
if ($broken) { throw "资源导入坏了（importer *）：$($broken[0].Path)" }
$build = Join-Path $client 'build\web-mobile'
foreach ($f in 'index.html', 'index.js', 'application.js') { if ((Get-Item -LiteralPath (Join-Path $build $f)).Length -le 0) { throw "构建入口为空：$f" } }
# 网页标题换成游戏名（Cocos 模板默认是「Cocos Creator | 工程名」）
$index = Join-Path $build 'index.html'
$html = [IO.File]::ReadAllText($index, [Text.Encoding]::UTF8)
$html = [Regex]::Replace($html, '<title>[^<]*</title>', "<title>$zhName $name $version</title>")
[IO.File]::WriteAllText($index, $html, [Text.UTF8Encoding]::new($false))

Step '3 放进试玩目录（旧版本挪进 archive，不删）'
$web = Join-Path $PlayRoot 'web'
$incoming = Join-Path $PlayRoot "incoming_$stamp"
Copy-Item -LiteralPath $build -Destination $incoming -Recurse
if (Test-Path -LiteralPath $web) { Move-Item -LiteralPath $web -Destination (Join-Path $PlayRoot "archive\web_$stamp") }
Move-Item -LiteralPath $incoming -Destination $web
foreach ($f in 'launch.ps1', 'start.bat', 'static-server.cjs', 'app.ico') { Copy-Item -LiteralPath (Join-Path $PSScriptRoot $f) -Destination (Join-Path $PlayRoot $f) -Force }
# 应用窗口（Edge --app）的图标：网页没有 favicon 时浏览器去要 /favicon.ico
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'app.ico') -Destination (Join-Path $web 'favicon.ico') -Force
Set-Content -LiteralPath (Join-Path $PlayRoot 'VERSION.txt') -Value "$version $commit $stamp" -Encoding UTF8

Step '4 桌面快捷方式「中文名 英文名 版本号」（旧的先备份再删，只动本游戏的；用户 2026-11-29 定只要一个试玩入口、12-02 定名字后面跟版本号；真实进度在网址加 ?real=1 或 start.bat --real）'
if (!$NoShortcut) {
$desktop = [Environment]::GetFolderPath('Desktop')
$shell = New-Object -ComObject WScript.Shell
$backup = Join-Path $PlayRoot 'lnk-backup'
New-Item -ItemType Directory -Force -Path $backup | Out-Null
# 以前还有「真实进度」快捷方式：备份后删掉，不再新建
foreach ($o in @(Get-ChildItem -LiteralPath $desktop -Filter "$zhName * 真实进度.lnk" -ErrorAction SilentlyContinue)) {
    Copy-Item -LiteralPath $o.FullName -Destination (Join-Path $backup "$($o.BaseName)_$stamp.lnk"); Remove-Item -LiteralPath $o.FullName
}
foreach ($kind in @(@{ Arg = '' })) {
    $old = Get-ChildItem -LiteralPath $desktop -Filter "$zhName *.lnk" -ErrorAction SilentlyContinue
    foreach ($o in $old) { Copy-Item -LiteralPath $o.FullName -Destination (Join-Path $backup "$($o.BaseName)_$stamp.lnk"); Remove-Item -LiteralPath $o.FullName }
    $lnk = $shell.CreateShortcut((Join-Path $desktop "$zhName $name $version.lnk"))
    $lnk.TargetPath = Join-Path $PlayRoot 'start.bat'
    $lnk.Arguments = $kind.Arg.Trim()
    $lnk.WorkingDirectory = $PlayRoot
    $lnk.WindowStyle = 7
    $ico = Join-Path $PlayRoot 'app.ico'
    if (Test-Path -LiteralPath $ico) { $lnk.IconLocation = "$ico,0" }
    $lnk.Save()
    Write-Output "SHORTCUT=$($lnk.FullName)"
}
}

Step '5 还原 Cocos 构建写过的文件'
git -C $repo checkout -- client
$hash = (Get-FileHash -LiteralPath (Join-Path $web 'index.html')).Hash
$files = (Get-ChildItem -LiteralPath $web -Recurse -File | Measure-Object -Sum Length)
Write-Output ("RESULT version={0} commit={1} files={2} bytes={3} index_sha256={4} url=http://127.0.0.1:{5}/" -f $version, $commit, $files.Count, $files.Sum, $hash, $Port)
Write-Output 'build-web-play DONE'
