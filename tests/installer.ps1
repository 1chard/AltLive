$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$out = Join-Path $root 'build/out'
$installer = Join-Path $out 'AltLive-Installer.ps1'
$exe = Join-Path $out "AltLive-v$version-Nativo.exe"
$checks = Join-Path $out 'SHA256SUMS.txt'
$called = New-Object 'System.Collections.Generic.List[string]'
function Get-Process { param($Name,$ErrorAction) }
function Start-Process {
    param($FilePath,$ArgumentList,[switch]$Wait,[switch]$PassThru)
    if (!(Test-Path -LiteralPath $FilePath -PathType Leaf) -or !$Wait -or !$PassThru) {throw 'Processo inesperado'}
    $called.Add($ArgumentList)
    [pscustomobject]@{ExitCode=0}
}
function Invoke-RestMethod {
    param($Uri,$Headers,$TimeoutSec)
    $url = "https://github.com/1chard/AltLive/releases/download/v$version"
    $assets = foreach ($item in (Get-ChildItem -LiteralPath $out -File)) {
        [pscustomobject]@{name=$item.Name;browser_download_url="$url/$($item.Name)";digest=('sha256:'+(Get-FileHash -LiteralPath $item.FullName).Hash)}
    }
    [pscustomobject]@{tag_name="v$version";assets=$assets;draft=$false;prerelease=$false}
}
function Invoke-WebRequest {
    param($Uri,$OutFile,[switch]$UseBasicParsing,$TimeoutSec)
    $leaf=([uri]$Uri).Segments[-1]
    if ($leaf -notin @('SHA256SUMS.txt',"AltLive-v$version-Nativo.exe")) {throw 'Download inesperado'}
    Copy-Item -LiteralPath (Join-Path $out $leaf) -Destination $OutFile
}
foreach ($line in (Get-Content -LiteralPath $checks)) {
    $hash,$name = $line -split '  ',2
    if ((Get-FileHash -LiteralPath (Join-Path $out $name)).Hash -ne $hash) {throw "Hash invalido $name"}
}
& $installer -Mode InstallNative -NativePath $exe -Yes
& $installer -Mode UninstallNative -NativePath $exe -Yes
& $installer -Mode InstallNative -Yes
if (($called -join ',') -ne '--install,--uninstall,--install') {throw 'Operacoes nativas inesperadas'}
Write-Host 'Instalador PowerShell e hashes verificados com execucao e rede simuladas.'
