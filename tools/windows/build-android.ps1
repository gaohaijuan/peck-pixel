# 构建调试签名的 QA APK 或未签名的 Play 候选 AAB。签名另由 sign-android.ps1 做。
# powershell -NoProfile -ExecutionPolicy Bypass -File tools\windows\build-android.ps1 -Mode qa
param([Parameter(Mandatory)][ValidateSet('qa', 'aab')][string]$Mode)
$ErrorActionPreference = 'Stop'
# 打包进程降到 BelowNormal（heavy-lock.ps1）
. (Join-Path $PSScriptRoot 'heavy-lock.ps1')
$utf8 = [Text.UTF8Encoding]::new($false)
$engine = 'C:\ProgramData\cocos\editors\Creator\3.8.8\CocosCreator.exe'
# 构建暂存和产物放 C:\work（现在是 E:\work 的联接，E 盘清空后改成真文件夹）；按真实路径用，Cocos 经联接导入会漏脚本
$work = 'C:\work'

function Step([string]$Message) { Write-Host "build-android STEP $Message" }

# Resolve-Path 会保留联接名。Cocos 3.8.8 经 C:\work 联接导入会漏脚本。
function Physical-Path([string]$Path) {
    $resolved = & node -e "process.stdout.write(require('fs').realpathSync.native(process.argv[1]))" -- $Path
    if ($LASTEXITCODE -ne 0 -or !$resolved) { throw "无法取得真实路径：$Path" }
    return $resolved
}
function Find-Root($Candidates, [string]$Marker, [string]$Name) {
    foreach ($dir in $Candidates) {
        if ($dir -and (Test-Path -LiteralPath (Join-Path $dir $Marker))) { return Physical-Path $dir }
    }
    throw "找不到 $Name（需要 $Marker）：$($Candidates -join ' ')"
}
function One-File([string]$Pattern) {
    $files = @(Get-Item -Path $Pattern -ErrorAction SilentlyContinue | Where-Object { !$_.PSIsContainer })
    if ($files.Count -ne 1) { throw "需要唯一文件，实际 $($files.Count) 个：$Pattern" }
    return $files[0].FullName
}
function Remove-BuildDirectory([string]$Parent, [string]$Relative) {
    $path = [IO.Path]::GetFullPath((Join-Path $Parent $Relative))
    if (!(Test-Path -LiteralPath $path)) { return }
    if (!$path.StartsWith(($Parent + '\'), [StringComparison]::OrdinalIgnoreCase) -or (Physical-Path $path) -ne $path) {
        throw "清理路径越出构建目录或经过联接：$path"
    }
    # Gradle 中间文件可能超过 Windows PowerShell 5.1 的 MAX_PATH。
    & node -e "require('fs').rmSync(process.argv[1], {recursive:true, force:true, maxRetries:6, retryDelay:500})" -- $path
    if ($LASTEXITCODE -ne 0) { throw "无法清理 $path" }
}
function Check-Package([string]$Archive, [string]$Expected, [string]$Evidence) {
    $manifest = & $aapt2 dump xmltree --file AndroidManifest.xml $Archive
    if ($LASTEXITCODE -ne 0) { throw "aapt2 读清单失败：$Archive" }
    $pkg = @($manifest | Select-String '^\s*A: package="([^"]+)"')
    if ($pkg.Count -ne 1 -or $pkg[0].Matches[0].Groups[1].Value -cne $Expected) {
        throw "清单包名与 $Expected 不一致"
    }
    [IO.File]::WriteAllLines($Evidence, [string[]]$manifest, $utf8)
    Write-Host "PACKAGE=$Expected MANIFEST=$Evidence"
}
function Check-Bundle([string]$Aab, [string]$Expected, [string]$Evidence) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    Add-Type -AssemblyName System.IO.Compression
    $archive = [IO.Compression.ZipFile]::OpenRead($Aab)
    $scratch = [IO.Path]::GetTempFileName()
    try {
        if ($archive.Entries.FullName -match '^META-INF/(?:[^/]+\.(?:SF|RSA|DSA|EC)|SIG-[^/]+)$') {
            throw '候选 AAB 含签名'
        }
        # aapt2 识别 APK 格式。在临时 ZIP 的根目录放入 AAB 里原样取出的 protobuf 清单和资源表。
        $module = [IO.Compression.ZipFile]::Open($scratch, [IO.Compression.ZipArchiveMode]::Update)
        try {
            foreach ($name in @('base/manifest/AndroidManifest.xml', 'base/resources.pb')) {
                $entry = $archive.GetEntry($name)
                if (!$entry) { throw "AAB 缺 $name" }
                $src = $entry.Open()
                try {
                    $dst = $module.CreateEntry($entry.Name).Open()
                    try { $src.CopyTo($dst) } finally { $dst.Dispose() }
                } finally { $src.Dispose() }
            }
        } finally { $module.Dispose() }
        Check-Package $scratch $Expected $Evidence

        $readelf = Join-Path $ndk 'toolchains\llvm\prebuilt\windows-x86_64\bin\llvm-readelf.exe'
        $libs = @($archive.Entries | Where-Object { $_.FullName -cmatch '^base/lib/arm64-v8a/[^/]+\.so$' })
        if (!$libs.Count) { throw 'AAB 没有 arm64-v8a 原生库' }
        foreach ($lib in $libs) {
            [IO.Compression.ZipFileExtensions]::ExtractToFile($lib, $scratch, $true)
            $headers = & $readelf -lW $scratch
            if ($LASTEXITCODE -ne 0) { throw "llvm-readelf 读不了 $($lib.FullName)" }
            $loads = @($headers | Where-Object { $_ -cmatch '^\s*LOAD\s' })
            if (!$loads.Count -or ($loads -notmatch '\s0x(4000|8000|10000)\s*$')) {
                throw "16 KB 检查失败：$($lib.FullName) 的 LOAD 段为空或未对齐。$loads"
            }
        }
        Write-Host "16KB=OK arm64_libs=$($libs.Count) UNSIGNED=OK"
    } finally {
        $archive.Dispose()
        Remove-Item -LiteralPath $scratch -Force
    }

    $rules = One-File "$proj\build\*\outputs\mapping\release\configuration.txt"
    if ((Get-Item -LiteralPath $rules).Length -eq 0) { throw "R8 配置为空：$rules" }
    $broad = Select-String -LiteralPath $rules -Pattern '^\s*-keep[a-z,]*\s+(public\s+)?class\s+(com\.google|com\.android|androidx|google\.[a-z]+)\.\*\*\s*(\{|$)'
    if ($broad) { throw "R8 仍整包保留 Google / androidx 库：$($broad.Line -join ', ')" }
    Write-Host 'R8=OK'
}

$work = Physical-Path $work
Step '1 检查工作区'
$repo = Physical-Path (Join-Path $PSScriptRoot '..\..')
$dirty = git -C $repo status --porcelain --untracked-files=no
if ($LASTEXITCODE -ne 0) { throw 'git status 失败' }
if ($dirty) { throw "已跟踪文件有改动，停止构建：$dirty" }
$game = Get-Content -Raw -Encoding UTF8 -LiteralPath "$repo\game.json" | ConvertFrom-Json
$commit = git -C $repo rev-parse --short HEAD
if ($LASTEXITCODE -ne 0) { throw 'git rev-parse 失败' }
Write-Host "MODE=$Mode VERSION=$($game.version) COMMIT=$commit"

Step '2 检查 SDK、NDK、JDK'
# 2026-12-01 起 SDK 用 C:\Android\sdk（E 盘要清空）；JDK 先找 C:\Android\jdk，没挪过去前还用 C:\work 下的
$sdk = Find-Root @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, 'C:\Android\sdk') 'platforms' 'Android SDK'
$jdk = Find-Root @($env:JAVA_HOME, 'C:\Android\jdk\jdk-17.0.21+9', 'C:\work\android\jdk\jdk-17.0.21+9') 'bin\javac.exe' 'JDK'
$versions = @(Get-ChildItem -LiteralPath "$sdk\ndk" -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '^\d+(\.\d+){1,3}$' -and (Test-Path -LiteralPath "$($_.FullName)\source.properties") } |
    Sort-Object { [version]$_.Name } -Descending)
if (!$versions.Count) { throw "SDK 中没有 NDK：$sdk\ndk。此工程的 16 KB 构建建议使用 Windows NDK r28c（28.2.13676358）。" }
$ndk = Physical-Path $versions[0].FullName
Write-Host "SDK=$sdk NDK=$ndk JDK=$jdk"
if (!(Test-Path -LiteralPath $engine)) { throw "找不到 Cocos Creator 3.8.8：$engine" }

$buildRoot = $repo
$stage = $null
$restoreClient = $false
$gsCopy = $null
$envBefore = @{}
$buildEnv = @{
    ANDROID_HOME = $sdk; ANDROID_SDK_ROOT = $sdk; NDK_ROOT = $ndk; ANDROID_NDK_HOME = $ndk; ANDROID_NDK_ROOT = $ndk
    JAVA_HOME = $jdk; PATH = "$jdk\bin;$env:PATH"; GAME_PLATFORM = 'android'; GAME_WEB_RELEASE = '0'
    GAME_RELEASE = $(if ($Mode -eq 'aab') { '1' } else { '0' })
}
$out = Join-Path $work "$($game.codeName)-android\$($game.version)"
$log = Join-Path $out ("logs\{0}-{1}" -f $Mode, (Get-Date -Format yyyyMMdd-HHmmss-fff))
New-Item -ItemType Directory -Force -Path (Split-Path $log), "$out\evidence" | Out-Null

Enter-HeavyWork
try {
    foreach ($key in $buildEnv.Keys) {
        $envBefore[$key] = [Environment]::GetEnvironmentVariable($key)
        [Environment]::SetEnvironmentVariable($key, $buildEnv[$key])
    }
    # 仓库不在 $work 下面（Orca 的检出在 C:\Users\…，路径长）：从干净提交导出到 $work 下的短路径，避免 CMake 的长路径限制。
    # 和 package.sh 一样，难度调试数据不进包；有这些数据时也用独立导出，保留工作区原件。
    if (!$repo.StartsWith($work + '\', [StringComparison]::OrdinalIgnoreCase) -or
        (Test-Path -LiteralPath "$repo\client\assets\resources\config\levels_lab")) {
        $stageName = 'ob-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
        $buildRoot = Join-Path $work $stageName
        New-Item -ItemType Directory -Path $buildRoot | Out-Null
        $stage = $stageName
        $tar = Join-Path $buildRoot 'source.tar'
        git -C $repo archive --format=tar "--output=$tar" HEAD -- client game.json tools/native ':(exclude)client/assets/resources/config/levels_lab' ':(exclude)client/assets/resources/config/levels_lab.meta'
        if ($LASTEXITCODE -ne 0) { throw '导出构建源文件失败' }
        & tar.exe -xf $tar -C $buildRoot
        if ($LASTEXITCODE -ne 0) { throw '展开构建源文件失败' }
        Remove-Item -LiteralPath $tar
    } else {
        $restoreClient = $true
    }
    $client = Join-Path $buildRoot 'client'
    Write-Host "PROJECT=$client LOG=$log.stdout.log"

    Step '3 根据 game.json 写 Android 配置'
    & node "$buildRoot\tools\native\apply.mjs"
    if ($LASTEXITCODE -ne 0) { throw 'apply.mjs 拒绝构建，请检查以上配置错误' }
    # Firebase 客户端配置不进仓库（工作室基线第 22 条），从本机密钥目录拷进这次构建，结束时删掉
    $gsSource = "C:\work\secrets\$($game.codeName)\google-services.json"
    if (Test-Path -LiteralPath $gsSource) {
        $gsCopy = Join-Path $client 'native\engine\android\app\google-services.json'
        Copy-Item -LiteralPath $gsSource -Destination $gsCopy -Force
    } elseif ($Mode -eq 'qa') {
        # 还没建 Firebase 项目时也能出 QA 包：app/build.gradle 见不到这个文件就不套 Firebase 插件，包里不记统计、不报崩溃
        Write-Warning "缺 $gsSource：这个 QA 包不带 Firebase 统计和崩溃上报"
    } else {
        throw "缺 $gsSource（本作 Firebase 项目的 google-services.json，含正式包和 .qa 包；不进仓库，docs/new-game.md 第 1 步）"
    }

    Step '4 清理缓存，构建 Cocos Android 工程'
    foreach ($dir in 'library', 'temp', 'build\android') { Remove-BuildDirectory $client $dir }
    $cfg = Join-Path $client 'build-config\.android.local.json'
    $settings = Get-Content -Raw -Encoding UTF8 -LiteralPath "$client\build-config\android.json" | ConvertFrom-Json
    foreach ($setting in @{sdkPath=$sdk; ndkPath=$ndk; javaHome=$jdk}.GetEnumerator()) {
        $settings.packages.android | Add-Member -NotePropertyName $setting.Key -NotePropertyValue $setting.Value -Force
    }
    [IO.File]::WriteAllText($cfg, ($settings | ConvertTo-Json -Depth 32), $utf8)
    $arguments = '--project "' + $client + '" --build "configPath=' + $cfg + '"'
    $proc = Start-Process -FilePath $engine -ArgumentList $arguments -WorkingDirectory $buildRoot -Wait -PassThru -WindowStyle Hidden -RedirectStandardOutput "$log.stdout.log" -RedirectStandardError "$log.stderr.log"
    Write-Host "COCOS_EXIT=$($proc.ExitCode)"
    if ($proc.ExitCode -ne 36) { throw "Cocos 需要退出码 36，详见 $log.stdout.log 和 $log.stderr.log" }
    $broken = Get-ChildItem -LiteralPath "$client\assets" -Recurse -File -Filter '*.meta' | Select-String '"importer"\s*:\s*"\*"' -List | Select-Object -First 1
    if ($broken) { throw "Cocos 资源导入失败：$($broken.Path)" }

    Step '5 设置最低 SDK 和 R8，运行 Gradle'
    $proj = Join-Path $client 'build\android\proj'
    # Ninja 默认按 CPU 数并行；28 核 Windows 机编译引擎 Release 时曾报 LLVM ERROR: out of memory。
    # cfg.cmake 在创建引擎目标前加载，只限制这次构建的 C++ 编译并发。
    $pool = @('set_property(GLOBAL APPEND PROPERTY JOB_POOLS orchard_compile=6)', 'set(CMAKE_JOB_POOL_COMPILE orchard_compile)')
    [IO.File]::AppendAllText((Join-Path $proj 'cfg.cmake'), ([Environment]::NewLine + ($pool -join [Environment]::NewLine) + [Environment]::NewLine), $utf8)
    $props = Join-Path $proj 'gradle.properties'
    $content = [IO.File]::ReadAllText($props)
    $properties = @{'PROP_MIN_SDK_VERSION'=$game.android.minSdk; 'android.r8.optimizedShrinking'='true'}
    $workers = 4
    if ($Mode -eq 'aab') {
        # R8 的线程数也取决于 JVM 看到的核心数；和 NDK 串行，避免耗尽 Windows 提交内存。
        $properties['org.gradle.jvmargs'] = '-Xmx4096m -XX:ActiveProcessorCount=4 -Dfile.encoding=UTF-8'
        $workers = 1
    }
    foreach ($setting in $properties.GetEnumerator()) {
        $pattern = '(?m)^' + [regex]::Escape($setting.Key) + '=[^\r\n]*'
        $line = "$($setting.Key)=$($setting.Value)"
        if ($content -match $pattern) { $content = [regex]::Replace($content, $pattern, $line) }
        else { $content = $content.TrimEnd() + [Environment]::NewLine + $line + [Environment]::NewLine }
    }
    [IO.File]::WriteAllText($props, $content, $utf8)
    $buildTools = [regex]::Match($content, '(?m)^PROP_BUILD_TOOLS_VERSION=([^\r\n]+)').Groups[1].Value.Trim()
    $aapt2 = One-File "$sdk\build-tools\$buildTools\aapt2.exe"
    [string[]]$target = if ($Mode -eq 'qa') { @('assembleDebug', '-PgameQa=true') } else { 'bundleRelease' }
    Push-Location -LiteralPath $proj
    try {
        # Gradle / javac 会往 stderr 写警告（如「某些输入文件使用了已过时的 API」）。PowerShell 5 在 Stop 模式且输出被重定向时
        # 会把每行 stderr 当成致命错误、整条命令直接中断（2026-12-03 1.4.3 实测；javac 有缓存时不出警告，所以以前没碰到）。
        # 这里临时改成 Continue、把 stderr 并进普通输出，成败只看退出码
        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try { & .\gradlew.bat @target '-PgameUnsigned=true' '--console=plain' '--no-daemon' "--max-workers=$workers" 2>&1 | ForEach-Object { "$_" } }
        finally { $ErrorActionPreference = $prevEap }
        if ($LASTEXITCODE -ne 0) { throw "Gradle $target 失败，退出码 $LASTEXITCODE" }
    } finally { Pop-Location }

    Step '6 检查产物和合并清单'
    $name = "$($game.codeName)-v$($game.version)"
    $evidence = "$out\evidence\manifest_$Mode.xml"
    if ($Mode -eq 'qa') {
        $artifact = One-File "$proj\build\*\outputs\apk\debug\*.apk"
        Check-Package $artifact "$($game.android.packageName).qa" $evidence
        $dest = "$out\$name-qa.apk"
    } else {
        $artifact = One-File "$proj\build\*\outputs\bundle\release\*.aab"
        Check-Bundle $artifact $game.android.packageName $evidence
        $label = if ($env:ALLOW_PLACEHOLDER -eq '1') { '-placeholder' } else { '' }
        $dest = "$out\$name-play-candidate$label-unsigned.aab"
    }
    Copy-Item -LiteralPath $artifact -Destination $dest -Force
    Write-Host "RESULT file=$dest bytes=$((Get-Item -LiteralPath $dest).Length) sha256=$((Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash)"
} finally {
    try {
        Step '7 还原构建写过的文件'
        foreach ($key in $envBefore.Keys) { [Environment]::SetEnvironmentVariable($key, $envBefore[$key]) }
        if ($gsCopy -and (Test-Path -LiteralPath $gsCopy)) { Remove-Item -LiteralPath $gsCopy -Force }
        if ($restoreClient) {
            git -C $repo checkout -- client
            if ($LASTEXITCODE -ne 0) { throw '还原 client 失败' }
        }
        if ($stage) {
            try { Remove-BuildDirectory $work $stage }
            catch { Write-Warning "临时目录清理失败：$buildRoot（$($_.Exception.Message)）" }
        }
    } finally { Exit-HeavyWork }
}
Write-Host 'build-android DONE'
