<#
    AltLive - instalador nativo e para Vencord (Windows x64)

    Baixa a ultima release oficial do AltLive no GitHub Releases, valida o
    SHA-256 e oferece instalacao nativa ou como plugin do Vencord.

    Uso:
      .\AltLive-Installer.ps1
      .\AltLive-Installer.ps1 -Mode InstallNative
      .\AltLive-Installer.ps1 -Mode UninstallNative
      .\AltLive-Installer.ps1 -Mode Install
      .\AltLive-Installer.ps1 -Mode Update
      .\AltLive-Installer.ps1 -Mode CheckUpdate
      .\AltLive-Installer.ps1 -Mode Restore
      .\AltLive-Installer.ps1 -Mode Status
      .\AltLive-Installer.ps1 -Mode Install -Yes
      .\AltLive-Installer.ps1 -VencordDir "C:\caminho\Vencord"
      .\AltLive-Installer.ps1 -ZipPath ".\AltLive-v0.0.5-Windows-x64.zip"
#>

[CmdletBinding()]
param(
    [ValidateSet('Menu', 'InstallNative', 'UninstallNative', 'Install', 'Update', 'CheckUpdate', 'Restore', 'Status')]
    [string] $Mode = 'Menu',

    [string] $VencordDir = '',

    [string] $ZipPath = '',

    [string] $NativePath = '',

    [switch] $Yes
)

$script:PrevErrorAction = $ErrorActionPreference
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12



$script:GitHubRepo = '1chard/AltLive'
$script:GitHubApi = "https://api.github.com/repos/$($script:GitHubRepo)"
$script:DiscordNames = @('Discord', 'DiscordPTB', 'DiscordCanary', 'Vesktop', 'VdoWindowAudio')
$script:RequiredDistFiles = @(
    'patcher.js',
    'renderer.js',
    'preload.js',
    'renderer.css',
    'vdo-audio.js',
    'vdo-cinema.js',
    'vdo-viewer.js',
    'VdoWindowAudio.exe',
    'package.json'
)
$script:ManagedPlugins = @('ChatInputButtonAPI', 'AltLive')
$script:BackupPrefix = 'AltLiveBackup-'
$script:LegacyBackupPrefix = 'VdoBackup-'
$script:LogMaxBytes = 256 * 1024

function Write-Step($text) { Write-Host "  [*] $text" -ForegroundColor DarkGray }
function Write-Ok($text)   { Write-Host "  [OK] $text" -ForegroundColor Green }
function Write-Warn($text) { Write-Host "  [!] $text" -ForegroundColor Yellow }
function Write-Err($text)  { Write-Host "  [X] $text" -ForegroundColor Red }

function Get-EffectiveLocalApp {
    if ($env:LOCALAPPDATA -and (Test-Path -LiteralPath $env:LOCALAPPDATA)) { return $env:LOCALAPPDATA }
    try {
        $shell = [Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)
        if ($shell -and (Test-Path -LiteralPath $shell)) { return $shell }
    } catch { }
    if ($env:USERPROFILE) { return (Join-Path $env:USERPROFILE 'AppData\Local') }
    return $env:LOCALAPPDATA
}

function Get-EffectiveAppData {
    if ($env:APPDATA -and (Test-Path -LiteralPath $env:APPDATA)) { return $env:APPDATA }
    try {
        $shell = [Environment]::GetFolderPath([Environment+SpecialFolder]::ApplicationData)
        if ($shell -and (Test-Path -LiteralPath $shell)) { return $shell }
    } catch { }
    if ($env:USERPROFILE) { return (Join-Path $env:USERPROFILE 'AppData\Roaming') }
    return $env:APPDATA
}

function Get-InstallerLogFile {
    return (Join-Path (Join-Path (Get-EffectiveLocalApp) 'AltLive') 'installer.log')
}

function Write-InstallerLog([string]$level, [string]$event, [string]$message) {
    try {
        $file = Get-InstallerLogFile
        $dir = Split-Path -Parent $file
        if ($dir -and -not (Test-Path -LiteralPath $dir)) {
            [IO.Directory]::CreateDirectory($dir) | Out-Null
        }
        $safeMsg = [regex]::Replace([string]$message, '[\r\n\t]+', ' ')
        if ($safeMsg.Length -gt 300) { $safeMsg = $safeMsg.Substring(0, 300) }
        $record = [ordered]@{
            ts      = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
            level   = $level
            event   = $event
            mode    = $Mode
            message = $safeMsg
        }
        $line = (ConvertTo-Json -InputObject $record -Compress) + [Environment]::NewLine
        $utf8 = New-Object Text.UTF8Encoding($false)
        if (Test-Path -LiteralPath $file) {
            $bytes = [IO.File]::ReadAllBytes($file)
            if ($bytes.Length -gt $script:LogMaxBytes) {
                $keep = [int][Math]::Floor($script:LogMaxBytes / 2)
                $start = [Math]::Max(0, $bytes.Length - $keep)
                $tail = [Text.Encoding]::UTF8.GetString($bytes, $start, $bytes.Length - $start)
                $nl = $tail.IndexOf("`n")
                $tail = if ($nl -lt 0) { '' } else { $tail.Substring($nl + 1) }
                [IO.File]::WriteAllText($file, $tail, $utf8)
            }
        }
        [IO.File]::AppendAllText($file, $line, $utf8)
    } catch { }
}

function Remove-SilentPath([string]$path) {
    if (-not $path) { return }
    try {
        $full = [IO.Path]::GetFullPath($path)
        if ([IO.File]::Exists($full)) { [IO.File]::Delete($full); return }
        if ([IO.Directory]::Exists($full)) { [IO.Directory]::Delete($full, $true) }
    } catch { }
}

function Assert-NoReparsePoint([string]$path) {
    if (-not $path) { return }
    if ((Test-Path -LiteralPath $path)) {
        $attrs = [IO.File]::GetAttributes($path)
        if (($attrs -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw "Pasta ou arquivo redirecionado detectado ($path). Operacao cancelada por seguranca."
        }
    }
}

function Save-Text([string]$path, [string]$text) {
    $dir = Split-Path -Parent $path
    if ($dir -and -not (Test-Path -LiteralPath $dir)) {
        [IO.Directory]::CreateDirectory($dir) | Out-Null
    }
    [IO.File]::WriteAllText($path, $text, (New-Object Text.UTF8Encoding($false)))
}

function Show-Banner {
    Write-Host ''
    Write-Host '  AltLive' -ForegroundColor Cyan
    Write-Host '  Instalador nativo e para Vencord (Windows x64)' -ForegroundColor DarkGray
    Write-Host "  https://github.com/$($script:GitHubRepo)" -ForegroundColor DarkGray
    Write-Host ''
}

function Read-Choice([string]$prompt) {
    try {
        return (Read-Host $prompt)
    } catch {
        throw 'Este console nao aceita entrada de teclado. Rode o AltLive-Installer.bat ou abra uma janela normal do PowerShell.'
    }
}

function Confirm-Action([string]$question) {
    if ($Yes) { return $true }
    return (Read-Choice "  $question [s/N]") -match '^[sSyY]'
}

function Test-TransientWindow {
    try {
        $current = Get-CimInstance Win32_Process -Filter "ProcessId=$PID" -ErrorAction Stop
        $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($current.ParentProcessId)" -ErrorAction Stop
        return $parent.Name -eq 'explorer.exe'
    } catch {
        return $false
    }
}

function Wait-BeforeClose {
    if ($Yes) { return }
    if (-not (Test-TransientWindow)) { return }
    Write-Host ''
    Write-Host '  Pressione Enter para fechar esta janela.' -ForegroundColor DarkGray
    try { [void][Console]::ReadLine() } catch { }
}

# =========================================================================== TUI

function Test-TuiAnsi {
    try {
        if (-not ('Win32.AltLiveConsole' -as [type])) {
            Add-Type -Namespace Win32 -Name AltLiveConsole -MemberDefinition @'
[DllImport("kernel32.dll", SetLastError = true)]
public static extern IntPtr GetStdHandle(int nStdHandle);
[DllImport("kernel32.dll", SetLastError = true)]
public static extern bool GetConsoleMode(IntPtr hConsoleHandle, out uint lpMode);
[DllImport("kernel32.dll", SetLastError = true)]
public static extern bool SetConsoleMode(IntPtr hConsoleHandle, uint dwMode);
'@ -ErrorAction Stop
        }
        $h = [Win32.AltLiveConsole]::GetStdHandle(-11)
        if ($h -eq [IntPtr]::Zero) { return $false }
        $mode = [uint32]0
        if (-not [Win32.AltLiveConsole]::GetConsoleMode($h, [ref]$mode)) { return $false }
        if (($mode -band 0x0004) -eq 0x0004) { return $true }
        [void][Win32.AltLiveConsole]::SetConsoleMode($h, ($mode -bor 0x0004))
        return $true
    } catch {
        return $false
    }
}

function Test-TuiInteractive {
    if ($Yes) { return $false }
    if ([Console]::IsInputRedirected -or [Console]::IsOutputRedirected) { return $false }
    return (Test-TuiAnsi)
}

$script:Esc = [char]27
$script:TuiAccent = "$($script:Esc)[38;5;75m"
$script:TuiDim    = "$($script:Esc)[38;5;242m"
$script:TuiBold   = "$($script:Esc)[1m"
$script:TuiReset  = "$($script:Esc)[0m"

function Read-TuiKey {
    if ([Console]::KeyAvailable) {
        $sw = [Diagnostics.Stopwatch]::StartNew()
        while ([Console]::KeyAvailable -and $sw.ElapsedMilliseconds -lt 80) {
            [void][Console]::ReadKey($true)
        }
    }
    try {
        $k = [Console]::ReadKey($true)
        switch ($k.Key) {
            'UpArrow'   { return 'up' }
            'DownArrow' { return 'down' }
            'Enter'     { return 'enter' }
            'Escape'    { return 'esc' }
            default {
                if ($k.KeyChar -eq 'j') { return 'down' }
                if ($k.KeyChar -eq 'k') { return 'up' }
                if ($k.KeyChar -eq 'q') { return 'esc' }
                return 'other'
            }
        }
    } catch { return 'other' }
}

function Show-TuiMenu([string]$title, [string[]]$items) {
    $sel = 0
    $n = $items.Count
    $w = 62
    $boxTL = [char]0x250C
    $boxBL = [char]0x2514
    $boxBR = [char]0x2518
    $boxH  = [char]0x2500
    $boxV  = [char]0x2502
    $dotOn = [char]0x25CF
    $dotOff = [char]0x25CB
    $arrowU = [char]0x2191
    $arrowD = [char]0x2193

    $startTop = [Console]::CursorTop
    Write-Host "$($script:Esc)[?25l" -NoNewline
    try {
        while ($true) {
            [Console]::SetCursorPosition(0, $startTop)
            $topLine = ([string]$boxH) * [Math]::Max(2, ($w - 6 - $title.Length))
            Write-Host "$($script:TuiDim)$boxTL$boxH$($script:TuiReset) $($script:TuiAccent)$title$($script:TuiReset) $($script:TuiDim)$topLine$($script:TuiReset)$($script:Esc)[K"
            for ($i = 0; $i -lt $n; $i++) {
                $txt = $items[$i]
                $pad = ' ' * [Math]::Max(0, ($w - 6 - $txt.Length))
                if ($i -eq $sel) {
                    Write-Host "$($script:TuiDim)$boxV$($script:TuiReset) $($script:TuiAccent)$dotOn$($script:TuiReset) $($script:TuiBold)$txt$($script:TuiReset)$pad $($script:TuiDim)$boxV$($script:TuiReset)$($script:Esc)[K"
                } else {
                    Write-Host "$($script:TuiDim)$boxV$($script:TuiReset) $($script:TuiDim)$dotOff$($script:TuiReset) $txt$pad $($script:TuiDim)$boxV$($script:TuiReset)$($script:Esc)[K"
                }
            }
            Write-Host "$($script:TuiDim)$boxBL$(([string]$boxH) * ($w - 2))$boxBR$($script:TuiReset)$($script:Esc)[K"
            Write-Host "  $($script:TuiDim)[$arrowU$arrowD] navegar  [Enter] escolher  [Esc] sair$($script:TuiReset)$($script:Esc)[K" -NoNewline
            $key = Read-TuiKey
            switch ($key) {
                'up'    { if ($sel -gt 0) { $sel-- } }
                'down'  { if ($sel -lt $n - 1) { $sel++ } }
                'enter' { Write-Host ''; return ($sel + 1) }
                'esc'   { Write-Host ''; return 0 }
            }
        }
    } finally {
        Write-Host "$($script:Esc)[?25h" -NoNewline
    }
}

# =========================================================================== Versionamento

function ConvertTo-AltLiveVersion($value) {
    if ($null -eq $value) { return $null }
    $text = ([string]$value).Trim()
    $m = [regex]::Match($text, '^[vV]?([0-9]+)\.([0-9]+)\.([0-9]+)$')
    if (-not $m.Success) { return $null }
    return [version]("$($m.Groups[1].Value).$($m.Groups[2].Value).$($m.Groups[3].Value)")
}

function Compare-AltLiveVersion([string]$left, [string]$right) {
    $a = ConvertTo-AltLiveVersion $left
    $b = ConvertTo-AltLiveVersion $right
    if (-not $b) { return 0 }
    if (-not $a) { return -1 }
    return $a.CompareTo($b)
}

# =========================================================================== Deteccao

function Get-VencordPaths {
    $root = if ($VencordDir) {
        [IO.Path]::GetFullPath($VencordDir)
    } else {
        Join-Path (Get-EffectiveAppData) 'Vencord'
    }
    return [pscustomobject]@{
        Root     = $root
        Dist     = Join-Path $root 'dist'
        Settings = Join-Path $root 'settings\settings.json'
    }
}

function Get-DiscordAppResources {
    try {
        $folder = Join-Path (Get-EffectiveLocalApp) 'Discord'
        if (-not (Test-Path -LiteralPath $folder -ErrorAction SilentlyContinue)) { return $null }
        $app = Get-ChildItem -LiteralPath $folder -Directory -ErrorAction SilentlyContinue |
            Where-Object {
                $_.Name -match '^app-[0-9]' -and
                (Test-Path -LiteralPath (Join-Path $_.FullName 'resources\app.asar') -ErrorAction SilentlyContinue)
            } |
            Sort-Object -Descending -Property @{ Expression = {
                try { [version]($_.Name -replace '^app-', '') } catch { [version]'0.0.0' }
            } } |
            Select-Object -First 1
        if (-not $app) { return $null }
        return (Join-Path $app.FullName 'resources')
    } catch {
        return $null
    }
}

function Get-DiscordInjectionTarget([string]$resources) {
    if (-not $resources) { return $null }
    $candidates = @()
    $asar = Join-Path $resources 'app.asar'
    if (Test-Path -LiteralPath $asar) {
        $item = Get-Item -LiteralPath $asar
        if ($item -is [IO.FileInfo] -and $item.Length -lt 65536) {
            try { $candidates += [IO.File]::ReadAllText($asar, [Text.Encoding]::UTF8) } catch { }
        }
    }
    $index = Join-Path $resources 'app\index.js'
    if (Test-Path -LiteralPath $index) {
        try { $candidates += [IO.File]::ReadAllText($index, [Text.Encoding]::UTF8) } catch { }
    }
    foreach ($text in $candidates) {
        if (-not $text) { continue }
        $m = [regex]::Match($text, 'require\("(.+?)"\)')
        if ($m.Success) { return ($m.Groups[1].Value -replace '\\\\', '\' -replace '/', '\') }
    }
    return $null
}

function Test-VencordEnvironment([pscustomobject]$paths) {
    Assert-NoReparsePoint $paths.Root
    Assert-NoReparsePoint $paths.Dist
    Assert-NoReparsePoint (Split-Path -Parent $paths.Settings)
    Assert-NoReparsePoint $paths.Settings

    $patcher = Join-Path $paths.Dist 'patcher.js'
    $renderer = Join-Path $paths.Dist 'renderer.js'
    if (-not (Test-Path -LiteralPath $patcher -PathType Leaf) -or
        -not (Test-Path -LiteralPath $renderer -PathType Leaf) -or
        -not (Test-Path -LiteralPath $paths.Settings -PathType Leaf)) {
        throw "Nao encontrei o Vencord padrao em $($paths.Root). Instale pelo site vencord.dev, abra o Discord uma vez e feche pela bandeja."
    }

    if ($VencordDir) { return }

    $resources = Get-DiscordAppResources
    if (-not $resources) {
        throw 'Discord Desktop Stable nao encontrado em %LOCALAPPDATA%\Discord.'
    }
    $target = Get-DiscordInjectionTarget $resources
    $expectedPatcher = [IO.Path]::GetFullPath($patcher)
    if (-not $target) {
        throw 'O Discord nao parece estar carregando o Vencord. Instale o Vencord padrao pelo vencord.dev e tente novamente.'
    }
    $normalizedTarget = $target.Replace('/', '\')
    $normalizedExpected = $expectedPatcher.Replace('/', '\')
    $expectedDist = ([IO.Path]::GetFullPath($paths.Dist)).Replace('/', '\').TrimEnd('\')
    $matchesPatcher = $normalizedTarget.Equals($normalizedExpected, [StringComparison]::OrdinalIgnoreCase) -or
        $normalizedTarget.TrimEnd('\').Equals($expectedDist, [StringComparison]::OrdinalIgnoreCase) -or
        $normalizedTarget.IndexOf($normalizedExpected, [StringComparison]::OrdinalIgnoreCase) -ge 0
    if (-not $matchesPatcher) {
        throw "O Discord carrega o Vencord de outro local ($target), diferente de $($paths.Dist). Nenhum arquivo foi alterado. Use -VencordDir se for intencional."
    }
}

function Get-ActiveBackup([string]$root) {
    if (-not (Test-Path -LiteralPath $root)) { return $null }
    foreach ($prefix in @($script:BackupPrefix, $script:LegacyBackupPrefix)) {
        $dir = Get-ChildItem -LiteralPath $root -Directory -Filter "$prefix*" -ErrorAction SilentlyContinue |
            Sort-Object -Descending Name |
            Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'ativo') -PathType Leaf } |
            Select-Object -First 1
        if ($dir) { return $dir.FullName }
    }
    return $null
}

function Get-InstalledAltLiveVersion([pscustomobject]$paths) {
    $helper = Join-Path $paths.Dist 'VdoWindowAudio.exe'
    if (Test-Path -LiteralPath $helper -PathType Leaf) {
        try {
            $pv = (Get-Item -LiteralPath $helper).VersionInfo.ProductVersion
            $ver = ConvertTo-AltLiveVersion $pv
            if ($ver) { return $ver.ToString() }
        } catch { }
    }
    $backup = Get-ActiveBackup $paths.Root
    if ($backup) {
        $marker = Join-Path $backup 'ativo'
        try {
            $raw = ([IO.File]::ReadAllText($marker)).Trim()
            $ver = ConvertTo-AltLiveVersion $raw
            if ($ver) { return $ver.ToString() }
        } catch { }
    }
    $audioJs = Join-Path $paths.Dist 'vdo-audio.js'
    if (Test-Path -LiteralPath $audioJs -PathType Leaf) {
        return 'desconhecida'
    }
    return $null
}

# =========================================================================== Processos

function Get-RunningDiscordProcesses {
    $found = @()
    foreach ($name in $script:DiscordNames) {
        $found += @(Get-Process -Name $name -ErrorAction SilentlyContinue)
    }
    return $found
}

function Test-FileUnlocked([string]$path) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { return $true }
    try {
        $fs = [IO.File]::Open($path, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
        $fs.Close()
        return $true
    } catch {
        return $false
    }
}

function Stop-DiscordForInstall([pscustomobject]$paths) {
    $procs = @(Get-RunningDiscordProcesses)
    if ($procs.Count -gt 0) {
        $names = ($procs | Select-Object -ExpandProperty ProcessName -Unique) -join ', '
        if (-not (Confirm-Action "Processos em execucao ($names). Fechar automaticamente para continuar?")) {
            throw 'Feche o Discord pela bandeja do sistema (inclusive chamadas e transmissoes) e tente novamente.'
        }
        Write-Step "Fechando processos: $names"
        foreach ($p in $procs) {
            try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch { }
        }
        for ($i = 0; $i -lt 30; $i++) {
            Start-Sleep -Milliseconds 300
            $procs = @(Get-RunningDiscordProcesses)
            if ($procs.Count -eq 0) { break }
            foreach ($p in $procs) {
                try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch { }
            }
        }
        if ((Get-RunningDiscordProcesses).Count -gt 0) {
            throw 'Nao foi possivel encerrar o Discord. Feche pelo icone na bandeja e tente novamente.'
        }
    }

    $checkFiles = @('VdoWindowAudio.exe', 'patcher.js', 'renderer.js') | ForEach-Object { Join-Path $paths.Dist $_ }
    for ($i = 0; $i -lt 15; $i++) {
        $locked = @($checkFiles | Where-Object { -not (Test-FileUnlocked $_) })
        if ($locked.Count -eq 0) { return }
        Start-Sleep -Milliseconds 400
    }
    $locked = @($checkFiles | Where-Object { -not (Test-FileUnlocked $_) })
    if ($locked.Count -gt 0) {
        throw "Um arquivo do Vencord ainda esta em uso ($($locked[0])). Feche o Discord e tente novamente."
    }
}

# =========================================================================== GitHub Releases

function Resolve-LatestTagFromWeb {
    $req = [Net.WebRequest]::Create("https://github.com/$($script:GitHubRepo)/releases/latest")
    $req.Method = 'HEAD'
    $req.UserAgent = 'AltLive-Installer'
    $req.Timeout = 15000
    $resp = $req.GetResponse()
    try {
        return ($resp.ResponseUri.AbsolutePath -split '/')[-1]
    } finally {
        $resp.Close()
    }
}

function Get-LatestRelease {
    $headers = @{
        'User-Agent' = 'AltLive-Installer'
        'Accept'     = 'application/vnd.github+json'
    }
    try {
        $rel = Invoke-RestMethod -Uri "$($script:GitHubApi)/releases/latest" -Headers $headers -TimeoutSec 15
        if (-not $rel -or $rel.draft -ne $false -or $rel.prerelease -ne $false -or -not $rel.tag_name) {
            throw 'Metadados da release invalidos.'
        }
        $tag = [string]$rel.tag_name
        $verObj = ConvertTo-AltLiveVersion $tag
        if (-not $verObj) { throw "Tag de release inesperada: $tag" }
        $version = $verObj.ToString()
        $zipName = "AltLive-v$version-Windows-x64.zip"
        $zipAsset = @($rel.assets) | Where-Object { $_.name -eq $zipName } | Select-Object -First 1
        $shaAsset = @($rel.assets) | Where-Object { $_.name -eq 'SHA256SUMS.txt' } | Select-Object -First 1
        if (-not $zipAsset -or -not $shaAsset) {
            throw "Release $tag nao contem $zipName e SHA256SUMS.txt."
        }
        if ($zipAsset.browser_download_url -notmatch '^https://' -or $shaAsset.browser_download_url -notmatch '^https://') {
            throw 'URLs de download nao usam HTTPS.'
        }
        $nativeAsset = @($rel.assets) | Where-Object { $_.name -eq "AltLive-v$version-Nativo.exe" } | Select-Object -First 1
        $nativeDigest = ''
        if ($nativeAsset -and $nativeAsset.digest -match '^sha256:([0-9a-fA-F]{64})$') { $nativeDigest = $Matches[1].ToLowerInvariant() }
        $apiDigest = ''
        if ($zipAsset.PSObject.Properties['digest'] -and $zipAsset.digest -match '^sha256:([0-9a-fA-F]{64})$') {
            $apiDigest = $Matches[1].ToLowerInvariant()
        }
        return [pscustomobject]@{
            Tag       = $tag
            Version   = $version
            ZipName   = $zipName
            ZipUrl    = [string]$zipAsset.browser_download_url
            ShaUrl    = [string]$shaAsset.browser_download_url
            NativeDigest = $nativeDigest
            ApiDigest = $apiDigest
            HtmlUrl   = [string]$rel.html_url
        }
    } catch {
        $reason = $_.Exception.Message
        Write-InstallerLog 'warn' 'release_api_failed' $reason
        Write-Warn "API do GitHub indisponivel ($reason). Tentando redirecionamento direto..."
        $tag = Resolve-LatestTagFromWeb
        $verObj = ConvertTo-AltLiveVersion $tag
        if (-not $verObj) { throw "Nao consegui resolver a ultima release ($tag)." }
        $version = $verObj.ToString()
        $zipName = "AltLive-v$version-Windows-x64.zip"
        $base = "https://github.com/$($script:GitHubRepo)/releases/download/$tag"
        return [pscustomobject]@{
            Tag       = $tag
            Version   = $version
            ZipName   = $zipName
            ZipUrl    = "$base/$zipName"
            ShaUrl    = "$base/SHA256SUMS.txt"
            NativeDigest = ''
            ApiDigest = ''
            HtmlUrl   = "https://github.com/$($script:GitHubRepo)/releases/tag/$tag"
        }
    }
}

function Get-ExpectedHashFromSums([string]$content, [string]$fileName) {
    foreach ($line in ($content -split "\r?\n")) {
        $trimmed = $line.Trim()
        if (-not $trimmed) { continue }
        $m = [regex]::Match($trimmed, '^([0-9a-fA-F]{64})\s+\*?(.+)$')
        if ($m.Success -and $m.Groups[2].Value.Trim() -eq $fileName) {
            return $m.Groups[1].Value.ToLowerInvariant()
        }
    }
    return $null
}

function Assert-FileSha256([string]$filePath, [string]$expectedHash, [string]$label) {
    if (-not $expectedHash -or $expectedHash -notmatch '^[0-9a-f]{64}$') {
        throw "Hash SHA-256 esperado invalido para $label."
    }
    $actual = (Get-FileHash -LiteralPath $filePath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actual -ne $expectedHash.ToLowerInvariant()) {
        throw "SHA-256 nao confere para ${label}: esperado $expectedHash, obtido $actual."
    }
    Write-Ok "SHA-256 verificado ($($actual.Substring(0, 12))...)"
}

function Expand-AltLiveDist([string]$zipFile, [string]$destDist) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Directory]::CreateDirectory($destDist) | Out-Null

    $zip = [IO.Compression.ZipFile]::OpenRead($zipFile)
    try {
        $extracted = 0
        foreach ($entry in $zip.Entries) {
            $normalized = $entry.FullName.Replace('\', '/')
            if ($normalized.EndsWith('/')) { continue }
            if ($normalized.StartsWith('/') -or $normalized.Contains(':') -or $normalized -match '(^|/)\.\.(/|$)') {
                throw "Entrada invalida no ZIP: $($entry.FullName)"
            }
            if ($normalized -match '^dist/([a-zA-Z0-9_.-]+)$') {
                $name = $Matches[1]
                if ($name -eq 'sala.json') { throw "Entrada nao permitida no ZIP: $name" }
                $outFile = Join-Path $destDist $name
                $inStream = $entry.Open()
                $outStream = [IO.File]::Create($outFile)
                try { $inStream.CopyTo($outStream) } finally {
                    $outStream.Dispose()
                    $inStream.Dispose()
                }
                $extracted++
            } elseif ($normalized -notin @('README.md', 'SECURITY.md', 'LICENSE', 'NOTICE.md')) {
                throw "Arquivo inesperado no ZIP: $($entry.FullName)"
            }
        }
        if ($extracted -eq 0) {
            throw 'O ZIP nao contem a pasta dist/ esperada.'
        }
    } finally {
        $zip.Dispose()
    }

    foreach ($req in $script:RequiredDistFiles) {
        $p = Join-Path $destDist $req
        if (-not (Test-Path -LiteralPath $p -PathType Leaf) -or (Get-Item -LiteralPath $p).Length -eq 0) {
            throw "Compilacao incompleta no ZIP: arquivo ausente ou vazio ($req)."
        }
    }
}

# =========================================================================== Settings

function Read-JsonObject([string]$path) {
    if (-not (Test-Path -LiteralPath $path)) { return [pscustomobject]@{} }
    try {
        $raw = [IO.File]::ReadAllText($path, [Text.Encoding]::UTF8)
        if (-not $raw.Trim()) { return [pscustomobject]@{} }
        return ($raw | ConvertFrom-Json)
    } catch {
        return $null
    }
}

function Get-OrCreateObjectProperty($obj, [string]$name) {
    $prop = $obj.PSObject.Properties[$name]
    if (-not $prop -or $null -eq $prop.Value -or $prop.Value -is [string] -or $prop.Value -is [array]) {
        $child = [pscustomobject]@{}
        $obj | Add-Member -NotePropertyName $name -NotePropertyValue $child -Force
        return $child
    }
    return $prop.Value
}

function Build-UpdatedSettings([string]$settingsPath) {
    $obj = Read-JsonObject $settingsPath
    if ($null -eq $obj) { return $null }
    $plugins = Get-OrCreateObjectProperty $obj 'plugins'
    foreach ($name in $script:ManagedPlugins) {
        $entry = Get-OrCreateObjectProperty $plugins $name
        $entry | Add-Member -NotePropertyName 'enabled' -NotePropertyValue $true -Force
    }
    return ($obj | ConvertTo-Json -Depth 100)
}

function Build-RestoredSettings([string]$currentPath, [string]$backupPath) {
    $now = Read-JsonObject $currentPath
    $prior = Read-JsonObject $backupPath
    if ($null -eq $now -or $null -eq $prior) { return $null }
    $nowPlugins = Get-OrCreateObjectProperty $now 'plugins'
    $priorPlugins = if ($prior.PSObject.Properties['plugins']) { $prior.plugins } else { $null }
    foreach ($name in $script:ManagedPlugins) {
        $oldProp = if ($priorPlugins) { $priorPlugins.PSObject.Properties[$name] } else { $null }
        if ($oldProp) {
            $nowPlugins | Add-Member -NotePropertyName $name -NotePropertyValue $oldProp.Value -Force
        } elseif ($nowPlugins.PSObject.Properties[$name]) {
            $nowPlugins.PSObject.Properties.Remove($name)
        }
    }
    return ($now | ConvertTo-Json -Depth 100)
}

# =========================================================================== Acoes

function Get-NativeVersion {
    $dir = Join-Path (Get-EffectiveAppData) 'AltLiveDesktop\programa'
    $marker = Join-Path $dir 'altlive.txt'
    if ((Test-Path -LiteralPath $marker -PathType Leaf) -and (Test-Path -LiteralPath (Join-Path $dir 'main.js') -PathType Leaf)) {
        return [IO.File]::ReadAllText($marker).Trim()
    }
}

function Invoke-NativeSetup([switch]$Uninstall) {
    if ($ZipPath -or $VencordDir) { throw 'Para a versao nativa use -NativePath ou a release oficial.' }
    if (Get-Process -Name Discord -ErrorAction SilentlyContinue) { throw 'Feche o Discord pela bandeja antes de continuar.' }
    $action = if ($Uninstall) { 'Desinstalar a versao nativa e restaurar o carregador anterior' } else { 'Instalar ou atualizar a versao nativa no Discord Stable' }
    if (-not (Confirm-Action "$($action)?")) { return }
    $temp = $null
    try {
        if ($NativePath) {
            $file = (Get-Item -LiteralPath $NativePath).FullName
            $name = Split-Path -Leaf $file
            if ($name -notmatch '^AltLive-v\d+\.\d+\.\d+-Nativo\.exe$') { throw 'Nome de instalador nativo invalido.' }
            $sums = Join-Path (Split-Path -Parent $file) 'SHA256SUMS.txt'
        } else {
            $release = Get-LatestRelease
            $name = "AltLive-v$($release.Version)-Nativo.exe"
            $url = "https://github.com/$($script:GitHubRepo)/releases/download/v$($release.Version)"
            $temp = Join-Path ([IO.Path]::GetTempPath()) ('AltLive-native-' + [guid]::NewGuid().ToString('N'))
            [IO.Directory]::CreateDirectory($temp) | Out-Null
            $file = Join-Path $temp $name
            $sums = Join-Path $temp 'SHA256SUMS.txt'
            Invoke-WebRequest -Uri "$url/SHA256SUMS.txt" -OutFile $sums -UseBasicParsing -TimeoutSec 20
        }
        Assert-NoReparsePoint $sums
        if (-not (Test-Path -LiteralPath $sums -PathType Leaf)) { throw 'Coloque SHA256SUMS.txt da mesma release ao lado do instalador.' }
        $expected = Get-ExpectedHashFromSums ([IO.File]::ReadAllText($sums)) $name
        if (-not $expected) { throw "SHA256SUMS.txt nao contem $name. Confira a versao da release." }
        if ($temp) {
            if ($release.NativeDigest -and $release.NativeDigest -ne $expected) { throw 'Hash nativo divergente da API do GitHub.' }
            Invoke-WebRequest -Uri "$url/$name" -OutFile $file -UseBasicParsing -TimeoutSec 60
        }
        Assert-NoReparsePoint $file
        Assert-FileSha256 $file $expected $name
        $operation = if ($Uninstall) { '--uninstall' } else { '--install' }
        $process = Start-Process -FilePath $file -ArgumentList $operation -Wait -PassThru
        switch ($process.ExitCode) {
            0 { Write-Ok 'Operacao concluida. Abra o Discord normalmente.' }
            2 { throw 'Feche o Discord pela bandeja e tente novamente.' }
            3 { throw 'Ja existe uma instancia do instalador aberta.' }
            4 { throw 'A versao nativa nao esta instalada.' }
            default { throw 'Nao foi possivel concluir. Abra o instalador nativo para ver os detalhes.' }
        }
    } finally {
        if ($temp) {
            foreach ($entry in @($file,$sums)) {
                if ($entry -and (Split-Path -Parent $entry) -eq $temp) { Remove-Item -LiteralPath $entry -Force -ErrorAction SilentlyContinue }
            }
            if (Test-Path -LiteralPath $temp) { [IO.Directory]::Delete($temp,$false) }
        }
    }
}

function Show-Status {
    $paths = Get-VencordPaths
    $resources = Get-DiscordAppResources
    $installed = Get-InstalledAltLiveVersion $paths
    $backup = Get-ActiveBackup $paths.Root
    $vencordOk = (Test-Path -LiteralPath (Join-Path $paths.Dist 'patcher.js')) -and (Test-Path -LiteralPath $paths.Settings)

    Write-Host '  Estado atual:' -ForegroundColor White
    if ($resources) { Write-Host '    Discord   encontrado (Stable)' -ForegroundColor DarkGray }
    else { Write-Host '    Discord   nao encontrado' -ForegroundColor Yellow }

    if ($vencordOk) { Write-Host "    Vencord   $($paths.Root)" -ForegroundColor DarkGray }
    else { Write-Host "    Vencord   nao encontrado em $($paths.Root)" -ForegroundColor Yellow }

    $nativeVersion = Get-NativeVersion
    if ($nativeVersion) { Write-Host "    Nativo    instalado (v$nativeVersion)" -ForegroundColor Green }
    else { Write-Host '    Nativo    nao instalado' -ForegroundColor DarkGray }
    if ($installed) { Write-Host "    Plugin    instalado (v$installed)" -ForegroundColor Green }
    else { Write-Host '    Plugin    nao instalado' -ForegroundColor DarkGray }

    if ($backup) { Write-Host "    Backup    $(Split-Path -Leaf $backup)" -ForegroundColor DarkGray }
    else { Write-Host '    Backup    nenhum backup ativo' -ForegroundColor DarkGray }
    Write-Host ''
}

function Invoke-CheckUpdate {
    $paths = Get-VencordPaths
    $installed = Get-InstalledAltLiveVersion $paths
    Write-Step 'Consultando ultima release no GitHub...'
    $release = Get-LatestRelease
    Write-Host "    Instalado : $(if ($installed) { "v$installed" } else { 'nao instalado' })" -ForegroundColor DarkGray
    Write-Host "    Ultima    : v$($release.Version)" -ForegroundColor DarkGray
    Write-Host "    Release   : $($release.HtmlUrl)" -ForegroundColor DarkGray
    Write-Host ''

    if (-not $installed -or $installed -eq 'desconhecida') {
        Write-Warn "Ha uma release disponivel (v$($release.Version)). Rode -Mode Install para instalar."
        return
    }
    switch (Compare-AltLiveVersion $installed $release.Version) {
        0  { Write-Ok "Voce ja esta na versao mais recente (v$installed)." }
        1  { Write-Warn "Versao local (v$installed) e mais nova que a ultima release (v$($release.Version))." }
        -1 { Write-Warn "Nova versao disponivel: v$($release.Version). Rode -Mode Update para atualizar." }
    }
}

function Invoke-InstallOrUpdate([switch]$UpdateOnly) {
    $paths = Get-VencordPaths
    Test-VencordEnvironment $paths

    $installed = Get-InstalledAltLiveVersion $paths
    $versionLabel = ''
    $workDir = Join-Path ([IO.Path]::GetTempPath()) ("AltLive-install-" + [guid]::NewGuid().ToString('N').Substring(0, 10))
    [IO.Directory]::CreateDirectory($workDir) | Out-Null

    try {
        $zipFile = ''
        $release = $null

        if ($ZipPath) {
            if (-not (Test-Path -LiteralPath $ZipPath -PathType Leaf)) {
                throw "ZIP local nao encontrado: $ZipPath"
            }
            $zipFile = [IO.Path]::GetFullPath($ZipPath)
            $zipName = Split-Path -Leaf $zipFile
            $m = [regex]::Match($zipName, '^AltLive-v([0-9]+\.[0-9]+\.[0-9]+)-Windows-x64\.zip$')
            $versionLabel = if ($m.Success) { $m.Groups[1].Value } else { 'local' }

            $sumsLocal = Join-Path (Split-Path -Parent $zipFile) 'SHA256SUMS.txt'
            if (Test-Path -LiteralPath $sumsLocal -PathType Leaf) {
                $expected = Get-ExpectedHashFromSums ([IO.File]::ReadAllText($sumsLocal, [Text.Encoding]::UTF8)) $zipName
                Assert-FileSha256 $zipFile $expected $zipName
            } elseif (-not (Confirm-Action "SHA256SUMS.txt nao encontrado ao lado do ZIP local. Continuar sem verificar hash?")) {
                throw 'Instalacao cancelada.'
            }
        } else {
            Write-Step 'Consultando ultima release no GitHub...'
            $release = Get-LatestRelease
            $versionLabel = $release.Version
            Write-Ok "Ultima release encontrada: v$versionLabel"

            if ($UpdateOnly -and $installed -and $installed -ne 'desconhecida') {
                $cmp = Compare-AltLiveVersion $installed $versionLabel
                if ($cmp -eq 0) {
                    Write-Ok "Voce ja esta na versao mais recente (v$installed)."
                    return
                }
                if ($cmp -gt 0) {
                    Write-Warn "Versao local (v$installed) e mais nova que v$versionLabel; nenhum downgrade foi feito."
                    return
                }
            }
        }

        Write-Host ''
        Write-Host '  Aviso de seguranca:' -ForegroundColor Yellow
        Write-Host '    - Substitui a pasta dist inteira do Vencord (apos backup automatico).' -ForegroundColor DarkGray
        Write-Host '    - Outros plugins personalizados podem ficar indisponiveis.' -ForegroundColor DarkGray
        Write-Host '    - O auxiliar de audio opcional (VdoWindowAudio.exe) nao tem assinatura Authenticode.' -ForegroundColor DarkGray
        Write-Host '    - Modificacoes no cliente podem violar os termos do Discord.' -ForegroundColor DarkGray
        Write-Host "    - Politica: https://github.com/$($script:GitHubRepo)/blob/main/SECURITY.md" -ForegroundColor DarkGray
        Write-Host ''

        $actionMsg = if ($installed -and $installed -ne 'desconhecida') {
            "Instalar AltLive v$versionLabel sobre v$installed em $($paths.Root)?"
        } else {
            "Instalar AltLive v$versionLabel em $($paths.Root)?"
        }
        if (-not (Confirm-Action $actionMsg)) {
            Write-Host '  Operacao cancelada.' -ForegroundColor DarkGray
            return
        }

        if (-not $ZipPath) {
            $zipFile = Join-Path $workDir $release.ZipName
            $sumsFile = Join-Path $workDir 'SHA256SUMS.txt'

            Write-Step "Baixando $($release.ZipName)..."
            Invoke-WebRequest -Uri $release.ZipUrl -OutFile $zipFile -UseBasicParsing -TimeoutSec 60

            Write-Step 'Baixando SHA256SUMS.txt...'
            Invoke-WebRequest -Uri $release.ShaUrl -OutFile $sumsFile -UseBasicParsing -TimeoutSec 15

            $sumsText = [IO.File]::ReadAllText($sumsFile, [Text.Encoding]::UTF8)
            $expected = Get-ExpectedHashFromSums $sumsText $release.ZipName
            if (-not $expected) {
                throw "SHA256SUMS.txt nao contem entrada para $($release.ZipName)."
            }
            if ($release.ApiDigest -and $release.ApiDigest -ne $expected) {
                throw 'Divergencia entre o digest da API do GitHub e o SHA256SUMS.txt. Instalacao abortada.'
            }
            Assert-FileSha256 $zipFile $expected $release.ZipName

            if (Get-Command 'gh' -ErrorAction SilentlyContinue) {
                Write-Step "Dica: voce pode conferir a atestacao com: gh attestation verify `"$($release.ZipName)`" --repo $($script:GitHubRepo)"
            }
        }

        $stageDir = Join-Path $paths.Root ("AltLiveStage-" + [guid]::NewGuid().ToString('N').Substring(0, 10))
        $stageDist = Join-Path $stageDir 'dist'
        $backupDir = Join-Path $paths.Root ($script:BackupPrefix + (Get-Date).ToUniversalTime().ToString('yyyyMMddHHmmssfff') + '-' + [guid]::NewGuid().ToString('N').Substring(0, 6))
        $backupDist = Join-Path $backupDir 'dist'
        $backupSettings = Join-Path $backupDir 'settings.json'
        $markerFile = Join-Path $backupDir 'ativo'
        $tempSettings = Join-Path $stageDir 'settings.new'
        $oldSettingsCopy = Join-Path $stageDir 'settings.previous'

        try {
            Write-Step 'Validando e extraindo arquivos...'
            Expand-AltLiveDist $zipFile $stageDist

            $updatedJson = Build-UpdatedSettings $paths.Settings
            if ($null -eq $updatedJson) {
                Write-Warn "Nao consegui ler $($paths.Settings). Ele sera preservado; ative AltLive manualmente nas configuracoes do Vencord."
            } else {
                Save-Text $tempSettings $updatedJson
            }

            Stop-DiscordForInstall $paths

            Write-Step "Criando backup em $(Split-Path -Leaf $backupDir)..."
            [IO.Directory]::CreateDirectory($backupDir) | Out-Null
            [IO.File]::Copy($paths.Settings, $backupSettings, $true)

            $movedOld = $false
            $movedNew = $false
            $replacedSettings = $false
            try {
                [IO.Directory]::Move($paths.Dist, $backupDist)
                $movedOld = $true
                [IO.Directory]::Move($stageDist, $paths.Dist)
                $movedNew = $true
                if ($null -ne $updatedJson) {
                    [IO.File]::Replace($tempSettings, $paths.Settings, $oldSettingsCopy)
                    $replacedSettings = $true
                }
                Save-Text $markerFile $versionLabel
            } catch {
                if ($replacedSettings -and (Test-Path -LiteralPath $oldSettingsCopy)) {
                    try { [IO.File]::Replace($oldSettingsCopy, $paths.Settings, $null) } catch { }
                }
                if ($movedNew -and (Test-Path -LiteralPath $paths.Dist)) {
                    try { [IO.Directory]::Move($paths.Dist, $stageDist) } catch { }
                }
                if ($movedOld -and (Test-Path -LiteralPath $backupDist)) {
                    try { [IO.Directory]::Move($backupDist, $paths.Dist) } catch { }
                }
                Remove-SilentPath $backupDir
                throw
            }

            Remove-SilentPath $stageDir
            Write-InstallerLog 'info' 'install_ok' "AltLive v$versionLabel instalado em $($paths.Root)"
            Write-Host ''
            Write-Ok "AltLive v$versionLabel instalado e ativado!"
            Write-Host "    Backup salvo em: $backupDir" -ForegroundColor DarkGray
            Write-Host '    Abra o Discord, entre em uma chamada e clique em AltLive.' -ForegroundColor DarkGray
        } catch {
            Remove-SilentPath $stageDir
            throw
        }
    } finally {
        Remove-SilentPath $workDir
    }
}

function Invoke-Restore {
    $paths = Get-VencordPaths
    Assert-NoReparsePoint $paths.Root
    Assert-NoReparsePoint $paths.Dist
    Assert-NoReparsePoint $paths.Settings

    $backupDir = Get-ActiveBackup $paths.Root
    if (-not $backupDir) {
        throw "Nenhum backup ativo do AltLive encontrado em $($paths.Root)."
    }

    Assert-NoReparsePoint $backupDir
    $savedDist = Join-Path $backupDir 'dist'
    $savedSettings = Join-Path $backupDir 'settings.json'
    $markerFile = Join-Path $backupDir 'ativo'
    Assert-NoReparsePoint $savedDist
    Assert-NoReparsePoint $savedSettings
    Assert-NoReparsePoint $markerFile

    if (-not (Test-Path -LiteralPath (Join-Path $savedDist 'patcher.js') -PathType Leaf) -or
        -not (Test-Path -LiteralPath $savedSettings -PathType Leaf)) {
        throw "Backup incompleto em $backupDir."
    }

    if (-not (Confirm-Action "Restaurar a versao anterior do Vencord a partir de $(Split-Path -Leaf $backupDir)?")) {
        Write-Host '  Operacao cancelada.' -ForegroundColor DarkGray
        return
    }

    $stageDir = Join-Path $paths.Root ("AltLiveStage-" + [guid]::NewGuid().ToString('N').Substring(0, 10))
    $previousDist = Join-Path $stageDir 'dist'
    $tempSettings = Join-Path $stageDir 'settings.new'
    $oldSettingsCopy = Join-Path $stageDir 'settings.previous'

    try {
        [IO.Directory]::CreateDirectory($stageDir) | Out-Null
        $restoredJson = Build-RestoredSettings $paths.Settings $savedSettings
        if ($null -eq $restoredJson) {
            Write-Warn "Nao consegui mesclar $($paths.Settings). Ele sera preservado."
        } else {
            Save-Text $tempSettings $restoredJson
        }

        Stop-DiscordForInstall $paths

        $movedCurrent = $false
        $movedSaved = $false
        $replacedSettings = $false
        try {
            if (Test-Path -LiteralPath $paths.Dist) {
                [IO.Directory]::Move($paths.Dist, $previousDist)
                $movedCurrent = $true
            }
            [IO.Directory]::Move($savedDist, $paths.Dist)
            $movedSaved = $true
            if ($null -ne $restoredJson) {
                [IO.File]::Replace($tempSettings, $paths.Settings, $oldSettingsCopy)
                $replacedSettings = $true
            }
            [IO.File]::Move($markerFile, (Join-Path $backupDir 'restaurado'))
        } catch {
            if ($replacedSettings -and (Test-Path -LiteralPath $oldSettingsCopy)) {
                try { [IO.File]::Replace($oldSettingsCopy, $paths.Settings, $null) } catch { }
            }
            if ($movedSaved -and (Test-Path -LiteralPath $paths.Dist)) {
                try { [IO.Directory]::Move($paths.Dist, $savedDist) } catch { }
            }
            if ($movedCurrent -and (Test-Path -LiteralPath $previousDist)) {
                try { [IO.Directory]::Move($previousDist, $paths.Dist) } catch { }
            }
            throw
        }

        $removedDest = Join-Path $backupDir 'versao-retirada'
        if (-not (Test-Path -LiteralPath $removedDest)) {
            [IO.Directory]::Move($stageDir, $removedDest)
        } else {
            Remove-SilentPath $stageDir
        }
        Write-InstallerLog 'info' 'restore_ok' "Backup restaurado de $backupDir"
        Write-Host ''
        Write-Ok 'Versao anterior do Vencord restaurada! Abra o Discord.'
    } catch {
        Remove-SilentPath $stageDir
        throw
    }
}

function Show-MainMenu {
    while ($true) {
        Show-Status
        $items = @(
            'Instalar ou atualizar a versao nativa',
            'Desinstalar a versao nativa',
            'Instalar ou atualizar o plugin do Vencord',
            'Verificar atualizacao do plugin',
            'Restaurar Vencord anterior (remover AltLive)',
            'Sair'
        )
        $choice = 0
        if (Test-TuiInteractive) {
            $choice = Show-TuiMenu 'O que voce quer fazer?' $items
        } else {
            Write-Host '  O que voce quer fazer?' -ForegroundColor White
            Write-Host ''
            for ($i=0; $i -lt $items.Count-1; $i++) { Write-Host "    [$($i+1)] $($items[$i])" }
            Write-Host '    [0] Sair' -ForegroundColor Gray
            Write-Host ''
            $raw = Read-Choice '  Escolha'
            switch ($raw) {
                '1' { $choice = 1 }
                '2' { $choice = 2 }
                '3' { $choice = 3 }
                '4' { $choice = 4 }
                '5' { $choice = 5 }
                default { $choice = 0 }
            }
        }
        switch ($choice) {
            1 { Invoke-NativeSetup; return }
            2 { Invoke-NativeSetup -Uninstall; return }
            3 { Invoke-InstallOrUpdate; return }
            4 { Invoke-CheckUpdate; Write-Host ''; continue }
            5 { Invoke-Restore; return }
            default { Write-Host '  Ate mais.' -ForegroundColor DarkGray; return }
        }
    }
}

# =========================================================================== Main

Show-Banner
$script:ExitCode = 0
try {
    switch ($Mode) {
        'InstallNative' { Invoke-NativeSetup }
        'UninstallNative' { Invoke-NativeSetup -Uninstall }
        'Install'     { Invoke-InstallOrUpdate }
        'Update'      { Invoke-InstallOrUpdate -UpdateOnly }
        'CheckUpdate' { Invoke-CheckUpdate }
        'Restore'     { Invoke-Restore }
        'Status'      { Show-Status }
        default       { Show-MainMenu }
    }
} catch {
    $script:ExitCode = 1
    Write-Host ''
    Write-Err $_.Exception.Message
    $info = $_.InvocationInfo
    if ($info -and $info.ScriptLineNumber) {
        Write-Host "      linha $($info.ScriptLineNumber): $($info.Line.Trim())" -ForegroundColor DarkGray
    }
    Write-Host "      Log local: $(Get-InstallerLogFile)" -ForegroundColor DarkGray
    Write-InstallerLog 'error' 'installer_failed' $_.Exception.Message
} finally {
    $ErrorActionPreference = $script:PrevErrorAction
}

Write-Host ''
Wait-BeforeClose
if ($script:ExitCode -ne 0 -and $PSCommandPath) {
    exit $script:ExitCode
}
