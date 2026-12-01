# 用上传密钥给正式 AAB 签名并核包(在 Windows 主机上跑;AAB 在 252 上用 npm run aab 打好,未签名)。
# 基准 06 第 4 节:密码只在这个进程的内存里,用完删掉环境变量;核对证书 SHA-256;
# 10b 第 13 节:对着构建出的合并清单查。另外生成一个用调试密钥签的通用 APK,只给模拟器冒烟用。
param(
    [Parameter(Mandatory = $true)][string]$Unsigned,
    [Parameter(Mandatory = $true)][string]$Version,
    [Parameter(Mandatory = $true)][int]$Code,
    [string]$Out = 'C:\work\peck-pixel-builds',
    [string]$Vault = 'C:\Vault\TengdaGames-PlayUpload\com.tengdagames.antparade',
    [string]$Alias = 'antparade-upload',
    [string]$Jdk = 'C:\work\android\jdk\jdk-17.0.21+9',
    [string]$Bundletool = 'C:\work\android\tools\bundletool-all-1.18.3.jar'
)
$ErrorActionPreference = 'Stop'
$keytool = Join-Path $Jdk 'bin\keytool.exe'; $jarsigner = Join-Path $Jdk 'bin\jarsigner.exe'; $java = Join-Path $Jdk 'bin\java.exe'
$fails = 0
function Check([string]$name, [bool]$ok, [string]$detail) {
    if ($ok) { Write-Host "OK   $name $detail" } else { Write-Host "FAIL $name $detail"; $script:fails++ }
}
$dir = Join-Path $Out $Version
New-Item -ItemType Directory -Force $dir | Out-Null
$base = "antparade-v$Version-$Code"
$aab = Join-Path $dir "$base-play-upload-signed.aab"
Remove-Item $aab -ErrorAction SilentlyContinue

# 1. 签名
try {
    $env:ANTPARADE_KS_PASS = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR((Get-Content (Join-Path $Vault 'passphrase.dpapi') | ConvertTo-SecureString)))
    & $jarsigner -keystore (Join-Path $Vault 'antparade-upload.p12') -storetype PKCS12 -storepass:env ANTPARADE_KS_PASS `
        -sigalg SHA256withRSA -digestalg SHA-256 -signedjar $aab $Unsigned $Alias | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "jarsigner failed ($LASTEXITCODE)" }
} finally {
    Remove-Item Env:ANTPARADE_KS_PASS -ErrorAction SilentlyContinue
}

# 2. 核签名
& $jarsigner -verify $aab | Out-Null
Check 'jarsigner verify' ($LASTEXITCODE -eq 0) ''
$want = ([regex]::Match((& $keytool -printcert -file (Join-Path $Vault 'antparade-upload-cert.der') | Out-String), 'SHA256:\s*([0-9A-F:]+)')).Groups[1].Value
$got = ([regex]::Match((& $keytool -printcert -jarfile $aab | Out-String), 'SHA256:\s*([0-9A-F:]+)')).Groups[1].Value
Check 'signed with upload key' ($want -and $got -eq $want) "SHA256 $got"

# 3. 核清单
$mf = Join-Path $dir "$base-manifest.xml"
& $java -jar $Bundletool dump manifest --bundle $aab | Set-Content -Encoding UTF8 $mf
$m = Get-Content $mf -Raw
Check 'package name' ($m -match 'package="com\.tengdagames\.antparade"') ''
Check "versionCode $Code" ($m -match "android:versionCode=""$Code""") ''
Check "versionName $Version" ($m -match "android:versionName=""$([regex]::Escape($Version))""") ''
Check 'not debuggable / testOnly' (($m -notmatch 'debuggable="true"') -and ($m -notmatch 'testOnly')) ''
Check 'targetSdk 36' ($m -match 'targetSdkVersion="36"') ''
Check 'appCategory game' ($m -match 'appCategory="(game|0)"') ''  # 编译后的清单里 game 是枚举值 0
# 清单里写的是 @string/admob_app_id:到资源表里解出实际值
$admob = (& $java -jar $Bundletool dump resources --bundle $aab --resource string/admob_app_id --values | Out-String)
Check 'real AdMob app id' (($m -match 'APPLICATION_ID') -and ($admob -match 'ca-app-pub-9619339310682073~1871415944') -and ($admob -notmatch '3940256099942544')) ''
Check 'analytics + crashlytics off by default' (($m -match 'firebase_analytics_collection_enabled"\s+android:value="false"') -and ($m -match 'firebase_crashlytics_collection_enabled"\s+android:value="false"')) ''
Check 'MobileAdsInitProvider removed' ($m -notmatch 'MobileAdsInitProvider') ''
Check 'no ACCESS_ADSERVICES permissions' ($m -notmatch 'ACCESS_ADSERVICES') ''
Check 'no cleartext traffic' ($m -notmatch 'usesCleartextTraffic="true"') ''
$perms = [regex]::Matches($m, 'uses-permission[^>]*android:name="([^"]+)"') | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique
Write-Host ('PERMISSIONS ' + ($perms -join ' '))
$bad = $perms | Where-Object { $_ -match 'SMS|CALL_LOG|READ_PHONE_STATE|LOCATION|CAMERA|RECORD_AUDIO|READ_MEDIA|STORAGE|QUERY_ALL_PACKAGES|SYSTEM_ALERT_WINDOW|SCHEDULE_EXACT_ALARM|USE_FULL_SCREEN_INTENT|BIND_ACCESSIBILITY|BILLING' }
Check 'no sensitive permissions' (-not $bad) ($bad -join ' ')

# 4. 包里不能有密钥文件
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($aab)
$secrets = $zip.Entries | Where-Object { $_.FullName -match '\.(jks|keystore|p12|pem|pk8)$' } | ForEach-Object { $_.FullName }
$zip.Dispose()
Check 'no keystores/private keys inside' (-not $secrets) ($secrets -join ' ')

# 5. 冒烟用的通用 APK(调试密钥签,别上传)
$apks = Join-Path $dir "$base-universal-debugsigned.apks"
Remove-Item $apks -ErrorAction SilentlyContinue
& $java -jar $Bundletool build-apks --bundle $aab --output $apks --mode=universal `
    --ks "$env:USERPROFILE\.android\debug.keystore" --ks-key-alias androiddebugkey --ks-pass pass:android --key-pass pass:android | Out-Null
Check 'universal APK for smoke test' (Test-Path $apks) ''

Write-Host ('SHA256 ' + (Get-FileHash $aab -Algorithm SHA256).Hash + ' ' + (Split-Path $aab -Leaf))
Write-Host ('SIZE ' + (Get-Item $aab).Length)
if ($fails) { Write-Host "SIGN_DONE with $fails FAIL" } else { Write-Host 'SIGN_DONE all OK' }
