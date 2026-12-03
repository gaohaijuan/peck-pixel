# 启动桌面试玩：本机 127.0.0.1 起一个静态网页服务（没有就起），用 Edge / Chrome 的应用窗口打开。
# start.bat 调它；--real 按真实存档进度玩，不带是试玩模式（金币、技能加满，所有关能点开；两种存档分开）。
param([switch]$Real, [switch]$ServerOnly, [int]$Port = 8766)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$web = Join-Path $root 'web'
$base = "http://127.0.0.1:$Port/"
function Test-Listener { [bool]([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | Where-Object { $_.Port -eq $Port }) }
try {
    $index = Get-Item -LiteralPath (Join-Path $web 'index.html')
    $deadline = [DateTime]::UtcNow.AddSeconds(10)
    $child = $null
    if (!(Test-Listener)) {
        $node = (Get-Command node.exe -CommandType Application -ErrorAction Stop).Source
        $start = [Diagnostics.ProcessStartInfo]::new($node, ('"' + (Join-Path $root 'static-server.cjs') + '" "' + $web + '" ' + $Port))
        $start.WorkingDirectory = $root
        $start.UseShellExecute = $true
        $start.WindowStyle = [Diagnostics.ProcessWindowStyle]::Hidden
        $child = [Diagnostics.Process]::Start($start)
    }
    while (!(Test-Listener)) {
        if ($child -and $child.HasExited) { throw "网页服务退出了（$($child.ExitCode)）" }
        if ([DateTime]::UtcNow -ge $deadline) { throw "等端口 $Port 超时" }
        Start-Sleep -Milliseconds 120
    }
    # 端口上必须是当前这一版（别的程序占着端口就停下）
    $req = [Net.HttpWebRequest]::Create($base); $req.Proxy = $null; $req.Timeout = 5000
    $resp = $req.GetResponse()
    try {
        $sha = [Security.Cryptography.SHA256]::Create()
        $remote = [BitConverter]::ToString($sha.ComputeHash($resp.GetResponseStream())).Replace('-', '')
        if ($remote -ne (Get-FileHash -LiteralPath $index.FullName).Hash) { throw "端口 $Port 上的内容不是当前试玩包" }
    } finally { $resp.Dispose() }
    if (!$ServerOnly) {
        $browser = foreach ($n in 'Microsoft\Edge\Application\msedge.exe', 'Google\Chrome\Application\chrome.exe') { foreach ($d in @([Environment]::GetEnvironmentVariable('ProgramFiles(x86)'), $env:ProgramFiles, $env:LOCALAPPDATA)) { if ($d -and (Test-Path -LiteralPath (Join-Path $d $n))) { Join-Path $d $n } } }
        $exe = $browser | Select-Object -First 1
        if (!$exe) { throw '找不到 Edge 或 Chrome' }
        $url = if ($Real) { $base + '?real=1' } else { $base }
        Start-Process -FilePath $exe -ArgumentList ("--app=$url --window-size=340,736 --user-data-dir=`"" + (Join-Path $root 'browser-profile') + "`" --no-first-run --no-default-browser-check")
    }
    exit 0
} catch {
    New-Item -ItemType Directory -Force -Path (Join-Path $root 'logs') | Out-Null
    Add-Content -LiteralPath (Join-Path $root 'logs\launch-errors.log') -Value ("{0:s} {1}" -f (Get-Date), $_.Exception.Message) -Encoding UTF8
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
