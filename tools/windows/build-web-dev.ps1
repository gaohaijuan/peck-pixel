# 开发用网页构建（Windows，win-orca）：拉 252 上的提交 → Cocos 构建调试版 web-mobile → 还原 Cocos 改写的文件。
# 和 build-web-play.ps1 的区别：不碰桌面试玩目录和快捷方式，只为 Orca 浏览器点测（docs/10 第 4.1 节）。
# 用法：powershell -NoProfile -ExecutionPolicy Bypass -File tools\windows\build-web-dev.ps1 [-Ref origin/main] [-Clean]
# 结果：最后一行 BUILD_RESULT=OK|FAIL；日志在 <仓库>\client\temp-build-logs\。
param(
    [string]$Ref = 'origin/main',
    [string]$Engine = 'C:\ProgramData\cocos\editors\Creator\3.8.8\CocosCreator.exe',
    # 清掉 library / temp 重新导入（换了大量资源、构建结果不对时用；平时增量构建快得多）
    [switch]$Clean
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'heavy-lock.ps1')
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$client = Join-Path $repo 'client'
$logDir = Join-Path $client 'temp-build-logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$log = Join-Path $logDir "build_$stamp"
# git 把进度写到 stderr；PowerShell 5 在 ErrorActionPreference=Stop 下会把它当成异常，所以经 cmd 丢掉输出、只看退出码
function GitQ([string]$a) { cmd /c "git -C `"$repo`" $a >nul 2>nul"; return $LASTEXITCODE }
try {
    [void](GitQ 'checkout -- client')
    if ((GitQ 'fetch origin') -ne 0) { throw 'git fetch 失败' }
    if ((GitQ "checkout --detach $Ref") -ne 0) { throw "git checkout $Ref 失败" }
    $commit = (git -C $repo rev-parse --short HEAD).Trim()
    Write-Output "COMMIT=$commit"
    $drop = @('build\web-mobile')
    if ($Clean) { $drop += @('library', 'temp') }
    foreach ($d in $drop) { $p = Join-Path $client $d; if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Recurse -Force } }
    $argsLine = '--project "' + $client + '" --build "configPath=' + (Join-Path $client 'build-config\web-mobile.json') + '"'
    Enter-HeavyWork
    try {
        $proc = Start-Process -FilePath $Engine -ArgumentList $argsLine -Wait -PassThru -WindowStyle Hidden -RedirectStandardOutput "$log.stdout.log" -RedirectStandardError "$log.stderr.log"
    } finally { Exit-HeavyWork }
    Write-Output "COCOS_EXIT=$($proc.ExitCode) LOG=$log.stdout.log"
    # Cocos 成功的退出码是 36
    if ($proc.ExitCode -ne 36) { throw "Cocos 构建退出码 $($proc.ExitCode)，期望 36" }
    $build = Join-Path $client 'build\web-mobile'
    foreach ($f in 'index.html', 'index.js', 'application.js') { if ((Get-Item -LiteralPath (Join-Path $build $f)).Length -le 0) { throw "构建入口为空：$f" } }
    $broken = Get-ChildItem -LiteralPath (Join-Path $client 'assets') -Recurse -Filter *.meta | Select-String -SimpleMatch '"importer": "*"' -List
    if ($broken) { throw "资源导入坏了（importer *）：$($broken[0].Path)" }
    # Cocos 构建时会改写仓库里的文件（.meta、设置），还原回提交的样子
    [void](GitQ 'checkout -- client')
    Write-Output "BUILD_RESULT=OK $commit"
} catch {
    Write-Output "BUILD_ERROR=$($_.Exception.Message)"
    Write-Output 'BUILD_RESULT=FAIL'
    exit 1
}
