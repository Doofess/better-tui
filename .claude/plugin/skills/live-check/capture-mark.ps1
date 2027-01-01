# The mark of the captures under way, and what one that ended by being killed leaves: the user's generated theme files in
# its demo's colours, and its demo's window (Doofess/better-tui#122). capture.ps1, hidden-clean.ps1 and put-back.ps1
# dot-source it; it uses nothing of its caller's.
#
# A demo's better-tui writes the generated themes (themes\better-tui-*.json in the config folder, the user's own) for the
# demo's background, and every session of the user's on such a theme redraws in it. So before its demo starts a capture
# saves those files to disk and names itself in the mark, and while it runs it notes there what its demo wrote. The last
# capture to end puts the files back; should it be killed, the next start of capture.ps1, hidden-clean.ps1 or
# put-back.ps1 does. Why one mark for all, not each capture's own copies: a second capture would save the first one's
# demo colours as the user's (seen on 2027-01-01: the dark theme stayed in them for 20 minutes).
#
# mark.json: Folders, the themes folders saved; Files, each theme file's Path, its Copy beside the mark and that copy's
# print (Was), both '' where there was no file, and what demos Wrote there, each By a capture, as a print; Captures, each
# by its Name, its process's Pid and Start time, whether it has a Demo to close should it be killed, whether it is still
# Looking for what its demo writes, and whether it Ended by itself.
#
# LIVECHECK_MARK names another folder for the mark and the copies (the tests' own).
$markDir = if ($env:LIVECHECK_MARK) { $env:LIVECHECK_MARK } else { Join-Path $env:LOCALAPPDATA 'better-tui-live-check\themes' }
$markFile = Join-Path $markDir 'mark.json'
$markUnseen = Join-Path $markDir 'unseen.txt'   # what hidden-clean.ps1 did, which nobody saw it say
$markFailed = $false   # whether the last Clear-Captures could not put the themes back or save them, as it said
$markOpen = $false     # whether a killed capture's demo could not be closed, as was said
$markOthers = 0        # the captures it found still running, this one left out
$markName = ''         # this capture's name while it is under way, livecheck-<token>
$markSeen = @{}        # each theme file's path: its print when this capture last looked

# Whether the process $id is still the one started at $start (UTC ticks), as Windows uses a pid again.
function Test-SameProcess([int]$id, [string]$start) {
  try { return "$((Get-Process -Id $id -ErrorAction Stop).StartTime.ToUniversalTime().Ticks)" -ceq $start } catch { return $false }
}
# Takes the mark's own lock: a file opened for this process alone, until the returned handle is disposed.
# Why a handle: Windows closes it with the process, so a killed capture never leaves the lock taken. Why not the
# machine-wide lock: a merge holds that for minutes, and this one is held for a look at a few small files. Why .NET's
# Sleep: the tests stand in for Start-Sleep with one that returns at once.
function Lock-Mark {
  [void][IO.Directory]::CreateDirectory($markDir)
  $clock = [Diagnostics.Stopwatch]::StartNew()
  while ($true) {
    try { return [IO.File]::Open((Join-Path $markDir 'lock'), 'OpenOrCreate', 'ReadWrite', 'None') }
    catch { if ($clock.Elapsed.TotalSeconds -ge 30) { throw "$markDir\lock was not free within 30 s: $($_.Exception.GetBaseException().Message)" } }
    [Threading.Thread]::Sleep(50)
  }
}
# Writes $bytes to $path whole or not at all: to a file beside it first, then renamed, so a kill leaves no half of one.
# Why more than one try: a virus scanner holds a file for a moment after it is written.
function Write-Whole([string]$path, [byte[]]$bytes) {
  for ($try = 1; ; $try++) {
    try {
      [IO.File]::WriteAllBytes("$path.new", $bytes)
      if ([IO.File]::Exists($path)) { [IO.File]::Replace("$path.new", $path, [NullString]::Value) } else { [IO.File]::Move("$path.new", $path) }
      return
    } catch { if ($try -ge 5) { throw } }
    [Threading.Thread]::Sleep(200)
  }
}
# The mark, or $null where no capture is under way and none left anything.
function Read-Mark {
  if (-not [IO.File]::Exists($markFile)) { return $null }
  $mark = try { [IO.File]::ReadAllText($markFile) | ConvertFrom-Json } catch { $null }
  if ($null -eq $mark.Files -or $null -eq $mark.Captures) { throw "$markFile cannot be read" }
  return $mark
}
function Save-Mark($mark) {
  Write-Whole $markFile ((New-Object Text.UTF8Encoding $false).GetBytes(($mark | ConvertTo-Json -Depth 5)))
}
# The bytes of the theme file at $path, or $null where there is none. Why shared for writing and deleting: a session that
# writes it during this read would be refused, as a demo's hook was (Doofess/better-tui#25).
function Read-Theme([string]$path) {
  if (-not [IO.File]::Exists($path)) { return $null }
  $file = [IO.File]::Open($path, 'Open', 'Read', 'ReadWrite, Delete')
  try { $bytes = New-Object IO.MemoryStream; $file.CopyTo($bytes); return , $bytes.ToArray() } finally { $file.Dispose() }
}
# What tells $bytes from any other: their SHA-256, 'empty' where there are none, '' for no file.
function Get-Print($bytes) {
  if ($null -eq $bytes) { return '' }
  if (-not $bytes.Length) { return 'empty' }
  return [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([byte[]]$bytes)).Replace('-', '')
}
# The paths of the generated themes in $folder now.
function Get-ThemePaths([string]$folder) {
  @(Get-ChildItem -LiteralPath $folder -File -Force -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -like 'better-tui-*.json' } | ForEach-Object { $_.FullName })
}
# The record of the theme file at $path, with its saved $copy and that copy's print.
function New-ThemeRecord([string]$path, [string]$copy, [string]$was) {
  [pscustomobject]@{ Path = $path; Copy = $copy; Was = $was; Wrote = @() }
}
# The mark's records, and one for each theme file that came into its folders since: there was none before the demo.
function Get-ThemeRecords($mark) {
  $mark.Files
  foreach ($path in @($mark.Folders | ForEach-Object { Get-ThemePaths $_ })) {
    if (@($mark.Files | ForEach-Object { $_.Path }) -notcontains $path) { New-ThemeRecord $path '' '' }
  }
}
# Whose a theme file is that now has the print $now: 'as before', a 'demo' wrote it, the 'user' changed it, or 'unknown',
# as a capture of the mark never came to note what its demo wrote there.
# Why an empty file is a demo's: it is one whose writing was cut off, a put-back's own too, and no theme of anyone's.
function Get-Writer($mark, $record, [string]$now) {
  if ($now -ceq $record.Was) { return 'as before' }
  if ($now -ceq 'empty' -or @($record.Wrote | ForEach-Object { $_.Print }) -ccontains $now) { return 'demo' }
  $noted = @($record.Wrote | ForEach-Object { $_.By })
  if (@($mark.Captures | Where-Object { $_.Looking -and $noted -cnotcontains $_.Name }).Count) { return 'unknown' }
  return 'user'
}
# Whether the mark's capture $capture still runs. Why not by this process alone: one PowerShell session may run captures
# one after the other, so of its own only the one under way does.
function Test-CaptureRuns($capture) {
  if ($capture.Ended) { return $false }
  if ($capture.Pid -eq $PID) { return $capture.Name -ceq $markName }
  return Test-SameProcess $capture.Pid $capture.Start
}
# Closes the demo the killed capture $name left, by its own token, through stop-demo.ps1, past the fullscreen boot canary.
# Nothing where it left none: its settings file is written before its window opens, and stop-demo.ps1 removes it last.
function Close-LeftDemo([string]$name) {
  . (Join-Path $PSScriptRoot 'hidden-desktop.ps1')
  # When the demo's settings file and its Terminal's copy were made, those that are there: each just before its launch.
  $made = @(@(Get-Item -LiteralPath (Join-Path ([IO.Path]::GetTempPath()) "$name.json") -ErrorAction SilentlyContinue |
      ForEach-Object { $_.LastWriteTime }) +
    @(Get-Item -LiteralPath (Get-HiddenCopy $name) -ErrorAction SilentlyContinue | ForEach-Object { $_.CreationTime }))
  if (-not $made.Count) { return }
  Write-Output "closing the demo a killed capture left, ${name}:"
  # Why held: a launch killed within 10 s of its first frame is a strike, and two turn fullscreen off on this machine
  # (capture.ps1's Wait-BootCanary); 20 s from the later of the two is past it. Why with no look for the demo first: one
  # that fell back to the user's desktop runs from no copy, and one just launched may have no process yet.
  $hold = 20 - ((Get-Date) - @($made | Sort-Object)[-1]).TotalSeconds
  if ($hold -gt 0) { Start-Sleep -Milliseconds ([int]($hold * 1000)) }
  $stop = Join-Path $PSScriptRoot 'stop-demo.ps1'
  $done = $false
  try { & $stop -Token $name; $done = $LASTEXITCODE -eq 0 } catch { Write-Output "stop-demo.ps1 failed: $($_.Exception.Message)" }
  if (-not $done) {
    $script:markOpen = $true
    Write-Output "the demo $name could not be closed, and no later capture tries again: report it to the lead. Its stop is pwsh -NoProfile -File '$stop' -Token $name"
  }
}
# Puts each theme file of $mark back as it was before the demos, but for one the user changed, and drops the mark, one
# printed line a file. A file that could not be put back stays in the mark, for the next try, and sets $markFailed.
# Why WriteAllBytes, not Write-Whole: the engine is seen to redraw on a file written in place; Get-Writer knows a cut one.
function Restore-Themes($mark) {
  $left = @()
  foreach ($record in @(Get-ThemeRecords $mark)) {
    $folder = Split-Path -Parent $record.Path; $name = Split-Path -Leaf $record.Path
    try {
      $now = Get-Print (Read-Theme $record.Path)
      $writer = Get-Writer $mark $record $now
      if ($writer -ceq 'as before') { continue }
      if ($writer -ceq 'user') {
        Write-Output "left $name in $folder $(if ($now) { 'as it is' } else { 'taken out' }): that change is no demo's, so it is the user's own"
        continue
      }
      $guess = if ($writer -ceq 'unknown') { '. The capture ended before it noted what its demo wrote, so a change of the user''s since is gone too' } else { '' }
      if (-not $record.Copy) {
        Remove-Item -LiteralPath $record.Path -Force
        Write-Output "took out $name, which the demo wrote, from $folder$guess"
        continue
      }
      $was = Read-Theme (Join-Path $markDir $record.Copy)
      if ((Get-Print $was) -cne $record.Was) { throw "its saved copy, $markDir\$($record.Copy), is missing or changed" }
      [void][IO.Directory]::CreateDirectory($folder)
      [IO.File]::WriteAllBytes($record.Path, $was)
      Write-Output "put back $name in $folder as it was before the demo$guess"
    } catch {
      $left += $record
      $script:markFailed = $true
      Write-Output "could not put back $name in ${folder}: $($_.Exception.GetBaseException().Message). Report it to the lead."
    }
  }
  # Why no folder kept: the files named are then all that is left, and any other there is the user's from now on.
  if ($left.Count) { $mark.Files = $left; $mark.Folders = @(); Save-Mark $mark } else { [IO.File]::Delete($markFile); Remove-SavedThemes }
}
# Removes the saved copies. Only with no mark there, which would name them.
function Remove-SavedThemes {
  Get-ChildItem -LiteralPath $markDir -File -Filter 'livecheck-*' | ForEach-Object { try { $_.Delete() } catch { } }   # the next start tries again
}
# Names the capture $name in $mark ($null for a new one), its demo to be closed should it be killed unless $keep, with the
# themes in $folder saved. Why a folder already saved is not saved again: another capture's demo may have written it. But
# a file there that the user changed since is saved as it is now, as that is what this demo writes over.
function Add-Capture($mark, [string]$name, [string]$folder, [bool]$keep) {
  if (-not $mark) { Remove-SavedThemes; $mark = [pscustomobject]@{ Folders = @(); Files = @(); Captures = @() } }
  $known = @($mark.Folders) -contains $folder
  $paths = @(@(Get-ThemePaths $folder) + @($mark.Files | Where-Object { (Split-Path -Parent $_.Path) -eq $folder } | ForEach-Object { $_.Path }) | Sort-Object -Unique)
  $script:markSeen = @{}
  $records = @(Get-ThemeRecords $mark)
  foreach ($path in $paths) {
    $bytes = Read-Theme $path
    $now = Get-Print $bytes
    $script:markSeen[$path] = $now
    $record = @($records | Where-Object { $_.Path -eq $path })[0]
    if ($known -and (Get-Writer $mark $record $now) -cne 'user') { continue }
    $copy = ''
    if ($now) { $copy = "$name-$(Split-Path -Leaf $path)"; Write-Whole (Join-Path $markDir $copy) $bytes }
    $mark.Files = @($mark.Files | Where-Object { $_.Path -ne $path }) + (New-ThemeRecord $path $copy $now)
  }
  if (-not $known) { $mark.Folders = @($mark.Folders) + $folder }
  $mark.Captures = @($mark.Captures) + [pscustomobject]@{ Name = $name; Pid = $PID
    Start = "$((Get-Process -Id $PID).StartTime.ToUniversalTime().Ticks)"; Demo = -not $keep; Looking = $true; Ended = $false }
  Save-Mark $mark   # last, so a mark never names a copy that is not there
  $script:markName = $name
}
# Clears what killed captures left: closes their demos, then, unless another capture runs, whose end does it, puts the
# themes back. With -Join, it then names a capture under way, in the same hold of the lock; with -Leave, this process's
# capture has ended. It prints what it did, and $markFailed says whether any of it failed.
# Why the demos are closed between holds of the lock: a close takes up to half a minute, and a running capture notes what
# its demo wrote under the lock. Two that close one demo at once do no harm.
function Clear-Captures([string]$Join, [string]$Themes, [switch]$Keep, [switch]$Leave) {
  $script:markFailed = $false
  $closed = @()
  try {
    while ($true) {
      $open = @()
      $lock = Lock-Mark
      try {
        if ([IO.File]::Exists($markUnseen)) { [IO.File]::ReadAllLines($markUnseen); [IO.File]::Delete($markUnseen) }
        $mark = Read-Mark
        if ($Leave) {
          $me = @($mark.Captures | Where-Object { $_.Name -ceq $markName })[0]
          if (-not $me) { throw "$markFile no longer names this capture, so the generated themes were not put back" }
          $me.Ended = $true
        }
        if ($mark) {
          $ended = @($mark.Captures | Where-Object { -not (Test-CaptureRuns $_) })
          foreach ($capture in $ended) { if ($closed -ccontains $capture.Name -or $capture.Ended) { $capture.Demo = $false } }
          $open = @($ended | Where-Object { $_.Demo } | ForEach-Object { $_.Name })
          $script:markOthers = @($mark.Captures).Count - $ended.Count
          if (-not $open.Count -and -not $markOthers) { Restore-Themes $mark; if ($markFailed) { return }; $mark = $null }
          elseif ($closed.Count -or $Leave) { Save-Mark $mark }
        } else { $script:markOthers = 0 }
        if (-not $open.Count) {
          if ($Join) { Add-Capture $mark $Join $Themes $Keep }
          return
        }
      } finally { $lock.Dispose() }
      foreach ($name in $open) { Close-LeftDemo $name }
      $closed += $open
    }
  } catch {
    $script:markFailed = $true
    Write-Output "could not put back what an ended capture left: $($_.Exception.GetBaseException().Message). Report it to the lead."
  }
}
# Keeps $lines, what hidden-clean.ps1 did and said with no window to say it in, for the next Clear-Captures to print: a
# change of the user's that was lost, or a demo still open, would otherwise go unsaid.
function Save-Unseen([string[]]$lines) {
  try {
    $lock = Lock-Mark
    try { [IO.File]::AppendAllLines($markUnseen, $lines) } finally { $lock.Dispose() }
  } catch { }   # the themes are put back all the same
}
# Looks at the theme files in $folder and notes in the mark what the demo wrote there: each new content while other
# captures are under way, whose demos write too, and alone only a file's first, as a demo writes at its start and any
# later change is the user's. A file written after $until, when the demo's start was over, is the user's too.
# Whether the look could be done: one that could not leaves the files for the next.
function Add-Notes([string]$folder, $until) {
  try {
    $changed = @{}
    foreach ($path in Get-ThemePaths $folder) {
      $now = Get-Print (Read-Theme $path)
      if ($now -cne 'empty' -and $now -cne "$($markSeen[$path])") { $changed[$path] = $now }
    }
    if (-not $changed.Count) { return $true }
    $lock = Lock-Mark
    try {
      $mark = Read-Mark
      $records = @(Get-ThemeRecords $mark)
      foreach ($path in $changed.Keys) {
        $record = @($records | Where-Object { $_.Path -eq $path })[0]
        $late = $until -and [IO.File]::GetLastWriteTime($path) -gt $until
        $mine = @($record.Wrote | Where-Object { $_.By -ceq $markName }).Count -and @($mark.Captures).Count -eq 1
        if ($late -or $mine -or $changed[$path] -ceq $record.Was -or @($record.Wrote | ForEach-Object { $_.Print }) -ccontains $changed[$path]) { continue }
        $record.Wrote = @($record.Wrote) + [pscustomobject]@{ By = $markName; Print = $changed[$path] }
      }
      $mark.Files = @($records | Where-Object { $_.Copy -or $_.Wrote })
      Save-Mark $mark
    } finally { $lock.Dispose() }
    foreach ($path in $changed.Keys) { $script:markSeen[$path] = $changed[$path] }
    return $true
  } catch { return $false }
}
# Notes that this capture has seen all its demo writes, so a change not noted is the user's from now on.
function Complete-Notes {
  try {
    $lock = Lock-Mark
    try {
      $mark = Read-Mark
      foreach ($capture in $mark.Captures) { if ($capture.Name -ceq $markName) { $capture.Looking = $false } }
      Save-Mark $mark
    } finally { $lock.Dispose() }
  } catch { }   # still looking then: the put-back takes the saved copies, and says so
}
