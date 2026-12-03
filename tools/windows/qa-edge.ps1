# 本机测试（工作室基准 01 第 5.2 节，2026-12-02）：静音、最小化的 Edge 应用窗口开网页包，CDP 端口转到 252，252 上 CDP_PORT=<端口> node tools/cocos/cdp.mjs 操控。
# 用法（在仓库根目录）：
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\windows\qa-edge.ps1 [-Web <网页包目录>] [-Cdp 9335]   开
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\windows\qa-edge.ps1 -Stop                           收：关窗口、停服务、停转发
# 网页包一般是 build-web-dev.ps1 的结果拷到 C:\work\<代号>-qa\web（构建完仓库里 git checkout -- client 会删掉 build）；代号默认读 game.json 的 codeName。
# 几款游戏同时测时各用各的 -Port / -Cdp（每款固定一对，写进自己的 docs/10 第 9 节）；用户目录按代号分开。
# 窗口不隐藏、不用无头模式：出来后最小化，主人想看从任务栏点开。最后一行 QA_EDGE=OK|STOPPED|FAIL。
param(
    [string]$CodeName = '',
    [string]$Web = '',
    [int]$Port = 8775,
    [int]$Cdp = 9335,
    [string]$Query = 'debug=1',
    # 252 的 ssh（端口转发用）
    [string]$SshHost = 'dev@192.168.1.252',
    [int]$SshPort = 2222,
    [string]$SshKey = 'C:/Users/Administrator/.ssh/orca_claude_251',
    [switch]$Stop
)
$ErrorActionPreference = 'Stop'
if (!$CodeName) {
    $repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
    $CodeName = (Get-Content -Raw -Encoding UTF8 -LiteralPath "$repo\game.json" | ConvertFrom-Json).codeName
}
if (!$Web) { $Web = "C:\work\$CodeName-qa\web" }
$profileDir = "C:\work\_qa-profile\$CodeName"
$pidFile = Join-Path $profileDir 'qa-pids.txt'
New-Item -ItemType Directory -Force -Path $profileDir | Out-Null

function Stop-All {
    # 这次开的 Edge：按专用的用户目录认，不碰主人自己的 Edge
    Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($profileDir) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    if (Test-Path $pidFile) {
        foreach ($line in Get-Content $pidFile) { if ($line -match '^\d+$') { Stop-Process -Id ([int]$line) -Force -ErrorAction SilentlyContinue } }
        Remove-Item $pidFile -Force
    }
}

if ($Stop) { Stop-All; Write-Output 'QA_EDGE=STOPPED'; exit 0 }

try {
    if (!(Test-Path (Join-Path $Web 'index.html'))) { throw "没有网页包：$Web\index.html" }
    Stop-All
    $pids = @()
    # 静态服务（只听 127.0.0.1）
    $node = (Get-Command node.exe -CommandType Application -ErrorAction Stop).Source
    $srv = Start-Process -FilePath $node -ArgumentList ('"' + (Join-Path $PSScriptRoot 'static-server.cjs') + '" "' + $Web + '" ' + $Port) -WindowStyle Hidden -PassThru
    $pids += $srv.Id
    $deadline = [DateTime]::UtcNow.AddSeconds(10)
    while (!([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | Where-Object { $_.Port -eq $Port })) {
        if ($srv.HasExited) { throw "网页服务退出了（$($srv.ExitCode)）" }
        if ([DateTime]::UtcNow -ge $deadline) { throw "等端口 $Port 超时" }
        Start-Sleep -Milliseconds 120
    }
    # Edge 应用窗口：静音、调试端口、专用用户目录（固定这一个，不每次新建）、最小化后不降速；不同步、不自动登录（不加会弹「正在同步你的浏览数据」挡主人屏幕）
    $edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
    if (!$edge) { throw '找不到 msedge.exe' }
    $url = "http://127.0.0.1:$Port/?$Query"
    $edgeArgs = @("--app=$url", '--mute-audio', "--remote-debugging-port=$Cdp", "--user-data-dir=$profileDir", '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--window-size=340,736', '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-features=msImplicitSignin,msSignInPromo,msEdgeSyncConsent')
    Start-Process -FilePath $edge -ArgumentList $edgeArgs | Out-Null
    # 等窗口出来，最小化（ShowWindow 7 = 最小化且不抢焦点）
    Add-Type -Namespace QaWin -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int n);' -ErrorAction SilentlyContinue
    $hwnd = [IntPtr]::Zero
    $deadline = [DateTime]::UtcNow.AddSeconds(20)
    while ($hwnd -eq [IntPtr]::Zero) {
        if ([DateTime]::UtcNow -ge $deadline) { throw '等 Edge 窗口超时' }
        Start-Sleep -Milliseconds 150
        $ids = Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($profileDir) } | ForEach-Object { $_.ProcessId }
        foreach ($i in $ids) { $p = Get-Process -Id $i -ErrorAction SilentlyContinue; if ($p -and $p.MainWindowHandle -ne [IntPtr]::Zero) { $hwnd = $p.MainWindowHandle; break } }
    }
    [void][QaWin.U]::ShowWindow($hwnd, 7)
    # 调试端口转到 252（252 上 127.0.0.1:$Cdp）
    $ssh = Start-Process -FilePath 'ssh.exe' -ArgumentList @('-N', '-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes', '-o', 'StrictHostKeyChecking=no', '-i', $SshKey, '-p', "$SshPort", '-R', "${Cdp}:127.0.0.1:${Cdp}", $SshHost) -WindowStyle Hidden -PassThru
    $pids += $ssh.Id
    Start-Sleep -Seconds 2
    if ($ssh.HasExited) { throw "端口转发退出了（$($ssh.ExitCode)），252 上 $Cdp 是不是被占着" }
    Set-Content -Path $pidFile -Value $pids
    Write-Output "URL=$url CDP=$Cdp"
    Write-Output 'QA_EDGE=OK'
} catch {
    Write-Output "ERROR: $($_.Exception.Message)"
    Stop-All
    Write-Output 'QA_EDGE=FAIL'
    exit 1
}
