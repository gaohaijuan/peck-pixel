# win-orca 打包进程优先级：重活脚本 dot-source 本文件，用 try/finally 包住：
#   . (Join-Path $PSScriptRoot 'heavy-lock.ps1')
#   Enter-HeavyWork; try { ...重活... } finally { Exit-HeavyWork }
# Enter 把本进程降到 BelowNormal（之后起的 Cocos、Gradle、Java 子进程继承），Exit 恢复。
# 2026-11-30 主人解除了打包排队（原来先拿 E:\work\_tools\buildlock.ps1 的锁），这里不再拿锁。
$script:HeavyPriorityBefore = $null

function Enter-HeavyWork {
    $me = Get-Process -Id $PID
    $script:HeavyPriorityBefore = $me.PriorityClass
    $me.PriorityClass = 'BelowNormal'
}

function Exit-HeavyWork {
    try {
        if ($script:HeavyPriorityBefore) { (Get-Process -Id $PID).PriorityClass = $script:HeavyPriorityBefore }
    } catch { Write-Warning "恢复进程优先级失败：$($_.Exception.Message)" }
}
