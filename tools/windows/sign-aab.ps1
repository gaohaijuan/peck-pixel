# 用上传密钥给正式 AAB 签名（docs/06）：密码从 DPAPI 文件解出来只放进本进程的环境变量，签完就清掉，不打印。
# 用法：powershell -File tools\windows\sign-aab.ps1 -Aab <未签名.aab> -Out <签好的.aab>
param(
    [Parameter(Mandatory)][string]$Aab,
    [Parameter(Mandatory)][string]$Out,
    [string]$Vault = ''
)
# 密钥目录按代号分开（game.json 的 codeName），几款游戏各用各的
$code = (Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $PSScriptRoot '..\..\game.json') | ConvertFrom-Json).codeName
if (!$Vault) { $Vault = "C:\Vault\$code-PlaySigning" }
$ErrorActionPreference = 'Stop'
# 签名进程降到 BelowNormal（heavy-lock.ps1）
. (Join-Path $PSScriptRoot 'heavy-lock.ps1')
Add-Type -AssemblyName System.Security
# keytool / jarsigner 把提示写到 stderr：Windows PowerShell 5 在 Stop 下会把它当错误中断，调原生命令时改成 Continue、只看退出码
function Invoke-Native([scriptblock]$b) { $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'; try { & $b } finally { $ErrorActionPreference = $old } }
$jdk = @($env:JAVA_HOME, 'C:\Android\jdk\jdk-17.0.21+9', 'C:\work\android\jdk\jdk-17.0.21+9') | Where-Object { $_ -and (Test-Path (Join-Path $_ 'bin\jarsigner.exe')) } | Select-Object -First 1
if (!$jdk) { throw '找不到 JDK（jarsigner）' }
$p12 = Join-Path $Vault "$code-upload.p12"
$dp = Join-Path $Vault 'passphrase.dpapi'
if (!(Test-Path $p12) -or !(Test-Path $dp)) { throw "没有上传密钥：$Vault" }
if (!(Test-Path $Aab)) { throw "没有 AAB：$Aab" }
New-Item -ItemType Directory -Force (Split-Path $Out) | Out-Null
$env:OB_UPLOAD_PASS = [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($dp), $null, 'CurrentUser'))
Enter-HeavyWork
try {
    Invoke-Native { & (Join-Path $jdk 'bin\jarsigner.exe') -keystore $p12 -storetype PKCS12 -storepass:env OB_UPLOAD_PASS -sigalg SHA256withRSA -digestalg SHA-256 -signedjar $Out $Aab upload 2>&1 | Out-Null }
    if ($LASTEXITCODE -ne 0) { throw "jarsigner 失败（$LASTEXITCODE）" }
} finally {
    Remove-Item Env:OB_UPLOAD_PASS -ErrorAction SilentlyContinue
    Exit-HeavyWork
}
# 系统是中文时 jarsigner 输出中文，校验和取指纹都强制英文输出再匹配
$v = Invoke-Native { & (Join-Path $jdk 'bin\jarsigner.exe') '-J-Duser.language=en' '-J-Duser.country=US' -verify -verbose:summary -certs $Out 2>&1 }
if (!($v -match 'jar verified')) { throw 'jarsigner -verify 没通过' }
$cert = Invoke-Native { & (Join-Path $jdk 'bin\keytool.exe') '-J-Duser.language=en' '-J-Duser.country=US' -printcert -jarfile $Out 2>&1 } | Select-String 'SHA256:|SHA1:' | ForEach-Object { $_.Line.Trim() }
$hash = (Get-FileHash $Out -Algorithm SHA256).Hash
Write-Output ($cert | ForEach-Object { "CERT $_" })
Write-Output "SIGNED file=$Out bytes=$((Get-Item $Out).Length) sha256=$hash"
