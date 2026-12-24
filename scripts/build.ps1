$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
Set-Location (Split-Path $PSScriptRoot -Parent)
$version=(Get-Content package.json -Raw|ConvertFrom-Json).version
if($version -notmatch '^\d+\.\d+\.\d+$'){throw 'Versão inválida'}
if($env:GITHUB_REF_TYPE -eq 'tag' -and $env:GITHUB_REF_NAME -cne "v$version"){throw 'Tag incompatível'}
if(!(Select-String -Quiet -SimpleMatch $version plugin/index.tsx)){throw 'Confira a versão da interface'}
if((git -C Vencord rev-parse HEAD) -ne '69557744dcd57933f60172bb725d8967eb2b1b9f'){throw 'Base inesperada'}
if(Test-Path build){throw 'Use uma árvore limpa, sem build/'}
New-Item -Type Directory build/package/dist,build/out | Out-Null
New-Item -ItemType Directory Vencord/src/userplugins -Force | Out-Null
if(Test-Path Vencord/src/userplugins/altLive){throw "Use uma cópia limpa do Vencord"}
Copy-Item plugin Vencord/src/userplugins/altLive -Recurse
Push-Location Vencord
try {
    pnpm install --frozen-lockfile
    pnpm build --standalone
    .\node_modules\.bin\tsc.cmd --noEmit --skipLibCheck
} finally {Pop-Location}
$vs=& "$([Environment]::GetFolderPath('ProgramFilesX86'))\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if(!$vs){throw 'Instale MSVC x64 e Windows SDK'}
$vc=Join-Path $vs 'VC\Auxiliary\Build\vcvars64.bat'
@("#define ALT_NUM $($version.Replace('.',',')),0",('#define ALT_STR "'+$version+'\0"')) | Set-Content build/version.h -Encoding ascii
$dest='build/package/dist'
$bin="$dest/VdoWindowAudio.exe"
& cmd.exe /d /c "call ""$vc"" && rc /nologo /I build /fo build\version.res audio\version.rc && cl /nologo /O2 /MT /EHsc /std:c++17 /DUNICODE /D_UNICODE /Fo:build\window.obj /Fe:build\package\dist\VdoWindowAudio.exe audio\window.cpp build\version.res ole32.lib mmdevapi.lib user32.lib /link /DYNAMICBASE /NXCOMPAT /HIGHENTROPYVA"
if((Get-Item $bin).VersionInfo.ProductVersion -ne $version){throw 'Metadados inválidos'}
foreach($name in 'patcher.js','renderer.js','preload.js','renderer.css','patcher.js.LEGAL.txt','renderer.js.LEGAL.txt'){
    Copy-Item -LiteralPath "Vencord/dist/$name" -Destination $dest
}
Copy-Item audio/vdo-audio.js,audio/vdo-cinema.js,audio/vdo-viewer.js $dest
'{}' | Set-Content "$dest/package.json" -Encoding ascii
Copy-Item LICENSE,SECURITY.md,README.md,NOTICE.md build/package
$zip="AltLive-v$version-Windows-x64.zip"
Compress-Archive build/package/* "build/out/$zip"
$hash=(Get-FileHash "build/out/$zip").Hash.ToLower()
"$hash  $zip" | Set-Content build/out/SHA256SUMS.txt -Encoding ascii
Write-Host "$zip $hash"

node desktop/build.mjs
if($LASTEXITCODE -ne 0){throw "Falha no instalador nativo"}

foreach($file in 'AltLive-Installer.ps1','AltLive-Installer.bat'){
    Copy-Item "installer/$file" build/out
    $sha=(Get-FileHash "build/out/$file").Hash.ToLower()
    "$sha  $file" | Add-Content build/out/SHA256SUMS.txt -Encoding ascii
}

& ./tests/installer.ps1
