$ErrorActionPreference='Stop'
$engineRoot=Split-Path -Parent $PSScriptRoot
$wvCache=Join-Path $engineRoot '.cache/webview2'
$cab=Join-Path $wvCache 'Microsoft.WebView2.FixedVersionRuntime.157.0.4341.57.x64.cab'
New-Item -ItemType Directory -Path $wvCache -Force | Out-Null
if(-not(Test-Path -LiteralPath $cab)){Invoke-WebRequest -UseBasicParsing 'https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/1a76b522-6d76-4107-955b-8eea7dc5068d/Microsoft.WebView2.FixedVersionRuntime.157.0.4341.57.x64.cab' -OutFile $cab}
$extract=Join-Path $wvCache 'fixed-x64'
if(-not (Test-Path -LiteralPath $extract)){New-Item -ItemType Directory -Path $extract | Out-Null; & expand.exe $cab '-F:*' $extract | Out-Null; if($LASTEXITCODE -ne 0){throw 'WebView2 extraction failed'}}
$wvExe=Get-ChildItem -LiteralPath $extract -Recurse -Filter msedgewebview2.exe | Select-Object -First 1
if(-not $wvExe){throw 'Fixed WebView2 executable not found'}
$signature=Get-AuthenticodeSignature -LiteralPath $wvExe.FullName
if($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Microsoft'){throw 'WebView2 signature invalid'}
$nodeCache=Join-Path $engineRoot '.cache/node';New-Item -ItemType Directory -Path $nodeCache -Force | Out-Null
$index=Invoke-RestMethod 'https://nodejs.org/dist/index.json'
$release=$index | Where-Object {$_.lts -and $_.files -contains 'win-x64-zip'} | Select-Object -First 1
$name='node-'+$release.version+'-win-x64.zip';$zip=Join-Path $nodeCache $name
if(-not (Test-Path -LiteralPath $zip)){Invoke-WebRequest -UseBasicParsing ('https://nodejs.org/dist/'+$release.version+'/'+$name) -OutFile $zip}
$sums=(Invoke-WebRequest -UseBasicParsing ('https://nodejs.org/dist/'+$release.version+'/SHASUMS256.txt')).Content
$expected=($sums -split "`n" | Where-Object {$_ -match ([regex]::Escape($name)+'\s*$')}).Trim().Split(' ')[0]
if((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected){throw 'Node checksum mismatch'}
$nodeFolder=Join-Path $nodeCache ('node-'+$release.version+'-win-x64')
if(-not(Test-Path -LiteralPath $nodeFolder)){Expand-Archive -LiteralPath $zip -DestinationPath $nodeCache}
@{webviewPath=$wvExe.Directory.FullName;webviewVersion=$wvExe.VersionInfo.FileVersion;webviewCabSha256=(Get-FileHash -LiteralPath $cab).Hash;nodePath=$nodeFolder;nodeVersion=$release.version;nodeZipSha256=$expected} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $engineRoot '.cache/bundled-runtimes.json')
Write-Output 'Official fixed WebView2 and portable Node prepared and verified.'
