param([Parameter(Mandatory)][string]$Installed, [Parameter(Mandatory)][string]$Cache,
      [string]$Releases = 'https://github.com/microsoft/terminal/releases/download')
# The portable Windows Terminal a hidden capture opens (Doofess/better-tui#89): the official build of exactly the version
# in the installed package's folder, -Installed, fetched once into -Cache and checked against that package each time.
# Prints the build's folder, last, and exits 0; or prints why there is none and exits 1. capture.ps1 runs it.
# Why a portable build: a second start of the installed Terminal hands its window to the one already running, on the
# user's desktop, and a copy of the package's folder shows no window (the wiki's
# shared/notes/claude-code/2026-12-28-live-check-windows-on-hidden-desktop.md). Why checked each time: the picture
# stands for the installed Terminal only while every file they share is the same, and the build is downloaded code.
# Why PowerShell, not Node: it checks a Microsoft signature, which Node cannot.
$ErrorActionPreference = 'Stop'
# Why by path: a 5.1 whose parent is pwsh finds pwsh's copies of these first, and has then no Get-FileHash.
if ($PSVersionTable.PSEdition -ceq 'Desktop') {
  foreach ($module in 'Utility', 'Security') { Import-Module "$PSHOME\Modules\Microsoft.PowerShell.$module" }
}
$package = Split-Path -Leaf $Installed
if ($package -cnotmatch '^Microsoft\.WindowsTerminal_(\d+(?:\.\d+){3})_(x64|x86|arm64)__8wekyb3d8bbwe\z') {
  Write-Output "$Installed is no installed package of Windows Terminal, the stable one, so its version has no portable build here"
  exit 1
}
$build = "Microsoft.WindowsTerminal_$($Matches[1])_$($Matches[2])"
$url = "$Releases/v$($Matches[1])/$build.zip"
$kept = Join-Path $Cache $build
# Why these may differ or be extra (1.25.3551.0, compared file by file on 2026-12-29; the other 54 of the build's 57
# files were the same): the build's index of its resources is its own, and it brings the interface library, WinUI
# 2.8, which the package takes from a package of its own, here in an older release (2.8.2305 against 2.8.2511). That
# library draws the tab row, never the terminal's cells, and is held to Microsoft's signature instead.
$ownIndex = 'resources.pri'
$library = 'Microsoft.UI.Xaml.dll'
$libraryAsset = 'Microsoft.UI.Xaml\Assets\NoiseAsset_256x256_PNG.png'
# Each file under $folder, by its path from there.
function Get-Files([string]$folder) {
  $root = (Get-Item -LiteralPath $folder -Force).FullName.TrimEnd('\') + '\'
  Get-ChildItem -LiteralPath $folder -Recurse -File -Force | ForEach-Object { $_.FullName.Substring($root.Length) }
}
function Get-Sha([string]$path) { (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash }
# Why the build in $folder does not stand for the installed package, or '' where it does.
function Test-Build([string]$folder) {
  $theirs = @(Get-Files $Installed)
  $ours = @(Get-Files $folder)
  # The kinds of file the package alone has in the real pair are its manifest, its signature and .winmd types.
  $lacks = @($theirs | Where-Object { $_ -match '\.(exe|dll|ttf|json)$' -and $ours -notcontains $_ })
  if ($lacks.Count) { return "the portable build has no $($lacks[0]), which the installed package has" }
  foreach ($file in $ours) {
    $path = Join-Path $folder $file
    if ($file -eq $ownIndex -or $file -eq $libraryAsset) { continue }
    if ($theirs -contains $file) {
      if ((Get-Sha $path) -cne (Get-Sha (Join-Path $Installed $file))) { return "its $file differs from the installed package's" }
    } elseif ($file -eq $library) {
      $signed = Get-AuthenticodeSignature -LiteralPath $path
      if ("$($signed.Status)" -cne 'Valid' -or $signed.SignerCertificate.Subject -cnotmatch '(^|, )O=Microsoft Corporation(,|$)') {
        return "its $file is not signed by Microsoft"
      }
    } else { return "its $file is not in the installed package" }
  }
  return ''
}
# Fetches the build into $kept: '' once it is there and checked, else why not.
# Why in a folder of its own, moved whole: another capture never sees half a build, and the first of two that fetch
# together gives it to both.
function Get-Build {
  $work = Join-Path $Cache "$build.fetch-$([guid]::NewGuid().ToString('N'))"
  try {
    [void](New-Item -ItemType Directory -Path $work)
    $zip = Join-Path $work 'build.zip'
    # Why curl.exe: one timeout over the whole download, in both PowerShells; it is part of Windows. Why no redirect
    # but to https: the release's address redirects to GitHub's file host.
    $ErrorActionPreference = 'Continue'   # 5.1 makes a native command's stderr an error
    $said = "$(& "$env:SystemRoot\System32\curl.exe" -fsSL --proto-redir '=https' --max-time 120 -o $zip $url 2>&1)"
    if ($LASTEXITCODE -ne 0) { return "$url could not be downloaded: $said" }
    # Why Windows' own tar.exe, not Expand-Archive: a 5.1 started from pwsh finds pwsh's copy of that module, and fails.
    $files = Join-Path $work 'files'
    [void](New-Item -ItemType Directory -Path $files)
    $said = "$(& "$env:SystemRoot\System32\tar.exe" -xf $zip -C $files 2>&1)"
    $ErrorActionPreference = 'Stop'
    if ($LASTEXITCODE -ne 0) { return "$url could not be unpacked: $said" }
    $folders = @(Get-ChildItem -LiteralPath $files -Force)
    if ($folders.Count -ne 1 -or -not $folders[0].PSIsContainer) { return "$url does not hold one folder" }
    $why = Test-Build $folders[0].FullName
    if ($why) { return "${url}: $why" }
    # Why .NET's move: Move-Item puts the build inside a folder that is there, and says nothing; this one throws.
    try { [IO.Directory]::Move($folders[0].FullName, $kept) } catch {
      if (-not (Test-Path -LiteralPath $kept)) { throw }
      return (Test-Build $kept)   # another capture's fetch came first
    }
    return ''
  } catch { return "${url}: $($_.Exception.Message)" }
  finally { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
}
# Takes away what is old in the cache, by its exact name, as anything else there is not ours: a fetch folder an hour old,
# which a killed capture left (a younger one's may be running), and with -Builds the builds of other versions.
function Clear-Cache([switch]$Builds) {
  foreach ($old in @(Get-ChildItem -LiteralPath $Cache -Directory -Force -ErrorAction SilentlyContinue)) {
    if ($old.Name -cnotmatch '^Microsoft\.WindowsTerminal_\d+(\.\d+){3}_(x64|x86|arm64)(\.fetch-[0-9a-f]{32})?\z') { continue }
    $stale = if ($Matches[3]) { $old.CreationTime -le (Get-Date).AddHours(-1) } else { $Builds -and $old.Name -cne $build }
    if ($stale) { Remove-Item -LiteralPath $old.FullName -Recurse -Force -ErrorAction SilentlyContinue }
  }
}
Clear-Cache
if (Test-Path -LiteralPath $kept) {
  $why = try { Test-Build $kept } catch { $_.Exception.Message }
  if (-not $why) { Write-Output $kept; exit 0 }
  Write-Output "the kept build is fetched again: $why"
  # Why renamed, then removed: a rename takes the whole folder or none of it, while a removal that fails halfway, on a
  # file in use, would leave half a build to be handed out as the checked one. What stays of it goes as a fetch folder.
  $aside = "$kept.fetch-$([guid]::NewGuid().ToString('N'))"
  try { [IO.Directory]::Move($kept, $aside) } catch {
    if (Test-Path -LiteralPath $kept) {   # else another capture took it away first
      Write-Output "the kept build cannot be taken away: $($_.Exception.GetBaseException().Message)"
      exit 1
    }
  }
  Remove-Item -LiteralPath $aside -Recurse -Force -ErrorAction SilentlyContinue
}
$why = try { [void](New-Item -ItemType Directory -Path $Cache -Force); Get-Build } catch { $_.Exception.Message }
if ($why) { Write-Output $why; exit 1 }
Clear-Cache -Builds
Write-Output "fetched $url"
Write-Output $kept
exit 0
