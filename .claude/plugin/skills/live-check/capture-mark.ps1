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
# Who wrote a theme file is told by one rule: whatever is written from a demo's launch until its start is over is the
# demo's, and anything later the user's. The demo itself says when its start is over (Get-StartOver). With no such sign
# the capture stays Looking: nothing is known to be the user's, so the saved copies win, and the put-back says so. What
# this costs: a change the user makes inside a demo's start is lost.
#
# mark.json: Folders, the themes folders saved; Files, each theme file's Path, its Copy beside the mark and that copy's
# print (Was), both '' where there was no file, and the prints of what demos Wrote there; Captures, one entry for each
# demo launched: its capture's Name, process's Pid and Start time and Temp folder, the Themes folder its demo writes in,
# whether it has a Demo to close should it be killed (a -Keep one's stays), when its demo's start is Over (UTC ticks, ''
# until the demo gave its sign), whether it is still Looking, what its demo wrote by then not all noted, and whether it
# Ended: by itself, or killed and cleared.
#
# LIVECHECK_MARK names another folder for the mark and the copies (the tests' own).
$markDir = if ($env:LIVECHECK_MARK) { $env:LIVECHECK_MARK } else { Join-Path $env:LOCALAPPDATA 'better-tui-live-check\themes' }
$markFile = Join-Path $markDir 'mark.json'
$markUnseen = Join-Path $markDir 'unseen.txt'   # what hidden-clean.ps1 did, which nobody saw it say
$unclosed = '!'        # the line there, never printed, that says a demo could not be closed
$markFailed = $false   # whether the last Clear-Captures could not put the themes back or save them, as it said
$demoUnclosed = $false # whether a killed capture's demo could not be closed, as was said
$markOthers = 0        # the captures it found still running, this one left out
$markName = ''         # this capture's name while it is under way, livecheck-<token>
$markThemes = ''       # the folder its demo writes its themes in
$markSeen = ''         # what this capture saw when it last looked: $startOver, and the theme files there with their prints
$startOver = $null     # when its demo's start is over, once the demo has given its sign
$demoSettled = $false  # whether it has looked at what that demo wrote for the last time
$killedOver = $null    # the same of the killed capture Clear-LeftDemo cleared last
# The seconds from a demo's sign to the end of its start (Get-StartOver). Why any: the sign is the marker of a SessionStart
# hook in its settings, and its better-tui writes the themes at the end of its own session.start hook, which the engine
# may run after that one or beside it (claude-code.d.ts, 2.1.358, 'session.start': a SessionStart hook registered there
# hears the start it missed) and which reads a few files first. Why 15: in a run on 2027-01-01 the write came 1.2 s after
# claude.exe started; a starved PC delays the sign alike, and a write missed would leave the user's theme in the demo's
# colours. Later the plugin writes only where Terminal's settings change the demo's background, as the user's own
# sessions then do (plugin/hooks/theme.ts, themeFor).
$startGrace = 15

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
# When the start of the demo of the capture $name, whose temp folder is $temp, is over (UTC): $startGrace s after its
# sign, its marker $name.start, which turn-end.mjs writes at SessionStart; $null while it has given none.
function Get-StartOver([string]$name, [string]$temp) {
  $sign = New-Object IO.FileInfo (Join-Path $temp "$name.start")
  if (-not $sign.Exists) { return $null }
  return $sign.LastWriteTimeUtc.AddSeconds($startGrace)
}
# When the demo of the capture $name was last launched (UTC), or $null where nothing of one is in $temp: its settings file
# and its Terminal's copy are each made just before its launch, and stop-demo.ps1 removes them last.
function Get-Launched([string]$name, [string]$temp) {
  . (Join-Path $PSScriptRoot 'hidden-desktop.ps1')
  @(@(Get-Item -LiteralPath (Join-Path $temp "$name.json") -ErrorAction SilentlyContinue | ForEach-Object { $_.LastWriteTimeUtc }) +
    @(Get-Item -LiteralPath (Get-HiddenCopy $name $temp) -ErrorAction SilentlyContinue | ForEach-Object { $_.CreationTimeUtc }) |
    Sort-Object)[-1]
}
# Waits until the start of a demo that stays open is over, launched at $launched, and returns when that was; or $null where
# it gave no sign within 60 s of its launch. Why bounded: a demo that stopped on a dialog never gives one.
function Wait-StartOver([string]$name, [string]$temp, [DateTime]$launched) {
  $tries = 60 - [int]([DateTime]::UtcNow - $launched).TotalSeconds   # counted, as the tests' Start-Sleep returns at once
  while ($null -eq ($over = Get-StartOver $name $temp) -and $tries-- -gt 0) { Start-Sleep -Seconds 1 }
  if ($null -eq $over) { return $null }
  $more = ($over - [DateTime]::UtcNow).TotalMilliseconds
  if ($more -gt 0) { Start-Sleep -Milliseconds ([int]$more) }
  return $over
}
# What is said of a demo that stays open, named $name, and gave no sign.
function Get-NoSignLine([string]$name) {
  "no sign that the start of the demo $name is over came within 60 s of its launch, so it may still write the generated themes after they are put back: report it"
}
# Notes in $mark, as a demo's, what is in the theme files of $folder now, but for a file written after $until, when that
# demo's start was over ($null: it is not known to be). Why the content is read before the time: should the user write
# between the two, the time says so and nothing is noted.
function Add-Written($mark, [string]$folder, $until) {
  $records = @(Get-ThemeRecords $mark)
  foreach ($record in $records) {
    if ((Split-Path -Parent $record.Path) -ne $folder) { continue }
    $now = Get-Print (Read-Theme $record.Path)
    if ($now -cin '', 'empty', $record.Was -or @($record.Wrote) -ccontains $now) { continue }
    if ($null -ne $until -and [IO.File]::GetLastWriteTimeUtc($record.Path) -gt $until) { continue }
    $record.Wrote = @($record.Wrote) + $now
  }
  $mark.Files = @($records | Where-Object { $_.Copy -or $_.Wrote })
}
# Whose a theme file is that now has the print $now: 'as before', a 'demo' wrote it, or the 'user' changed it. While a
# capture of the mark is Looking every change counts as a demo's, its own unseen write among them.
# Why an empty file is a demo's: it is one whose writing was cut off, a put-back's own too, and no theme of anyone's.
function Get-Writer($mark, $record, [string]$now) {
  if ($now -ceq $record.Was) { return 'as before' }
  if ($now -ceq 'empty' -or @($record.Wrote) -ccontains $now -or (Test-Looking $mark)) { return 'demo' }
  return 'user'
}
# Whether the start of some demo of $mark is not known to be over.
function Test-Looking($mark) { [bool]@($mark.Captures | Where-Object { $_.Looking }).Count }
# This capture's entry in $mark. Why not by the name alone: one that opened a second demo has an ended entry too.
function Get-OwnCapture($mark) { @($mark.Captures | Where-Object { $_.Name -ceq $markName -and -not $_.Ended })[0] }
# Whether the mark's capture $capture still runs. Why not by this process alone: one PowerShell session may run captures
# one after the other, so of its own only the one under way does.
function Test-CaptureRuns($capture) {
  if ($capture.Ended) { return $false }
  if ($capture.Pid -eq $PID) { return $capture.Name -ceq $markName }
  return Test-SameProcess $capture.Pid $capture.Start
}
# Closes the demo of the killed capture $name, launched at $launched, by its own token, through stop-demo.ps1, past the
# fullscreen boot canary. Its files are in $temp, that capture's temp folder, maybe not this process's.
function Close-LeftDemo([string]$name, [string]$temp, [DateTime]$launched) {
  Write-Output "closing the demo a killed capture left, ${name}:"
  # Why held: a launch killed within 10 s of its first frame is a strike, and two turn fullscreen off on this machine
  # (capture.ps1's Wait-BootCanary); 20 s from the launch is past it. Why with no look for the demo first: one that fell
  # back to the user's desktop runs from no copy, and one just launched may have no process yet.
  $hold = 20 - ([DateTime]::UtcNow - $launched).TotalSeconds
  if ($hold -gt 0) { Start-Sleep -Milliseconds ([int]($hold * 1000)) }
  $script:killedOver = Get-StartOver $name $temp   # before the stop, which removes the sign
  $stop = Join-Path $PSScriptRoot 'stop-demo.ps1'
  $done = $false
  try { & $stop -Token $name -Temp $temp; $done = $LASTEXITCODE -eq 0 } catch { Write-Output "stop-demo.ps1 failed: $($_.Exception.Message)" }
  if (-not $done) {
    $script:demoUnclosed = $true
    # Why with no \ at its end: Windows PowerShell hands pwsh 'C:\a b\' as C:\a b", a folder that is not there.
    Write-Output "the demo $name could not be closed, and no later capture tries again: report it to the lead. Its stop is pwsh -NoProfile -File '$stop' -Token $name -Temp '$($temp.TrimEnd('\'))'"
  }
}
# Clears the demo the killed capture $capture left: closes it, or for a -Keep one waits until its start is over, as it may
# write the themes until then. $killedOver then says when that was, $null where no sign of it came.
function Clear-LeftDemo($capture) {
  $script:killedOver = $null
  $launched = Get-Launched $capture.Name $capture.Temp
  if ($null -eq $launched) {
    # Why said: where its files were lost, its window may still be open, and nothing else would tell of it.
    if ($capture.Demo) { Write-Output "the killed capture $($capture.Name) left nothing of a demo in $($capture.Temp), so none was closed: it was killed before its demo's launch or after its stop, or those files were removed" }
  } elseif ($capture.Demo) { Close-LeftDemo $capture.Name $capture.Temp $launched }
  else {
    Write-Output "the demo of a killed -Keep capture, $($capture.Name), stays open: waiting until its start is over"
    $script:killedOver = Wait-StartOver $capture.Name $capture.Temp $launched
    if ($null -eq $killedOver) { Get-NoSignLine $capture.Name }
  }
}
# Puts each theme file of $mark back as it was before the demos, but for one the user changed, and drops the mark, one
# printed line a file. A file that could not be put back stays in the mark, for the next try, and sets $markFailed.
# Why WriteAllBytes, not Write-Whole: the engine is seen to redraw on a file written in place; Get-Writer knows a cut one.
function Restore-Themes($mark) {
  $left = @()
  $guess = if (Test-Looking $mark) { '. No sign came that the demo''s start was over, so a change of the user''s since its launch, if any, is gone too' } else { '' }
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
  $records = @(Get-ThemeRecords $mark)
  foreach ($path in $paths) {
    $bytes = Read-Theme $path
    $now = Get-Print $bytes
    $record = @($records | Where-Object { $_.Path -eq $path })[0]
    if ($known -and (Get-Writer $mark $record $now) -cne 'user') { continue }
    # Why the time in its name: a capture's second demo saves afresh, and until the mark is written it names the first copy.
    $copy = ''
    if ($now) { $copy = "$name-$([DateTime]::UtcNow.Ticks)-$(Split-Path -Leaf $path)"; Write-Whole (Join-Path $markDir $copy) $bytes }
    $mark.Files = @($mark.Files | Where-Object { $_.Path -ne $path }) + (New-ThemeRecord $path $copy $now)
  }
  if (-not $known) { $mark.Folders = @($mark.Folders) + $folder }
  $mark.Captures = @($mark.Captures) + [pscustomobject]@{ Name = $name; Pid = $PID
    Start = "$((Get-Process -Id $PID).StartTime.ToUniversalTime().Ticks)"; Temp = [IO.Path]::GetTempPath(); Themes = $folder
    Demo = -not $keep; Over = ''; Looking = $true; Ended = $false }
  Save-Mark $mark   # last, so a mark never names a copy that is not there
  $script:markName = $name; $script:markThemes = $folder; $script:markSeen = ''
  $script:startOver = $null; $script:demoSettled = $false
}
# Settles each capture of $mark whose demo's start is over: what the demo wrote is noted, and it is no longer Looking.
# $cleared holds the killed captures cleared, each name with when that was ($null: no sign came), and these have Ended.
# Why a running capture's too: another about to save the themes has to tell the user's changes since. Why Over is kept in
# the mark: a demo's stop takes its sign away, and two processes may clear one killed capture at once.
function Complete-Starts($mark, $cleared) {
  foreach ($capture in @($mark.Captures | Where-Object { -not $_.Ended })) {
    $done = $cleared.ContainsKey($capture.Name)
    $over = if ($done) { $cleared[$capture.Name] } else { Get-StartOver $capture.Name $capture.Temp }
    if ($null -ne $over) { $capture.Over = "$($over.Ticks)" } elseif ($capture.Over) { $over = [DateTime][long]$capture.Over }
    if ($capture.Looking -and $null -ne $over -and ($done -or [DateTime]::UtcNow -ge $over)) {
      Add-Written $mark $capture.Themes $over
      $capture.Looking = $false
    }
    if ($done) { $capture.Ended = $true }
  }
}
# Clears what killed captures left: their demos (Clear-LeftDemo), then, unless another capture runs, whose end does it,
# puts the themes back. With -Join, it then names a capture under way, in the same hold of the lock; with -Leave, this
# process's capture has ended. It prints what it did, and $markFailed says whether any of it failed.
# Why the demos are cleared between holds of the lock: that takes up to a minute, and a running capture notes what its
# demo wrote under the lock. Two that close one demo at once do no harm.
function Clear-Captures([string]$Join, [string]$Themes, [switch]$Keep, [switch]$Leave) {
  $script:markFailed = $false
  $cleared = @{}
  try {
    while ($true) {
      $left = @()
      $lock = Lock-Mark
      try {
        if ([IO.File]::Exists($markUnseen)) {
          foreach ($line in [IO.File]::ReadAllLines($markUnseen)) { if ($line -ceq $unclosed) { $script:demoUnclosed = $true } else { $line } }
          [IO.File]::Delete($markUnseen)
        }
        $mark = Read-Mark
        if ($Leave) {
          $me = Get-OwnCapture $mark
          if (-not $me) { throw "$markFile no longer names this capture, so the generated themes were not put back" }
          $me.Ended = $true
          $Leave = $false   # done, for the next round
        }
        if ($mark) {
          Complete-Starts $mark $cleared
          $ended = @($mark.Captures | Where-Object { -not (Test-CaptureRuns $_) })
          $left = @($ended | Where-Object { -not $_.Ended })
          $script:markOthers = @($mark.Captures).Count - $ended.Count
          if (-not $left.Count -and -not $markOthers) { Restore-Themes $mark; if ($markFailed) { return }; $mark = $null }
          else { Save-Mark $mark }
        } else { $script:markOthers = 0 }
        if (-not $left.Count) {
          if ($Join) { Add-Capture $mark $Join $Themes $Keep }
          return
        }
      } finally { $lock.Dispose() }
      foreach ($capture in $left) { Clear-LeftDemo $capture; $cleared[$capture.Name] = $killedOver }
    }
  } catch {
    $script:markFailed = $true
    Write-Output "could not put back what an ended capture left: $($_.Exception.GetBaseException().Message). Report it to the lead."
  }
}
# Keeps $lines, what hidden-clean.ps1 did and said with no window to say it in, for the next Clear-Captures to print: a
# change of the user's that was lost, or a demo still open, would otherwise go unsaid. That a demo could not be closed is
# kept too, as a line of its own, so put-back.ps1 fails for it as for one it could not close itself.
function Save-Unseen([string[]]$lines) {
  if ($demoUnclosed) { $lines += $unclosed }
  try {
    $lock = Lock-Mark
    try { [IO.File]::AppendAllLines($markUnseen, $lines) } finally { $lock.Dispose() }
  } catch { }   # the themes are put back all the same
}
# Looks at what this capture's demo wrote and notes it in the mark; once the demo's start is over, or with -Stopped the
# demo is stopped, that look is the last, and a change not noted is the user's from then on. A demo that gave no sign
# stays Looking, stopped or not.
function Watch-Demo([switch]$Stopped) {
  if ($demoSettled) { return }
  try {
    if ($null -eq $startOver) { $script:startOver = Get-StartOver $markName ([IO.Path]::GetTempPath()) }
    $last = $null -ne $startOver -and ($Stopped -or [DateTime]::UtcNow -ge $startOver)   # told before the look
    $seen = @("$startOver"; Get-ThemePaths $markThemes | ForEach-Object { "$_ $(Get-Print (Read-Theme $_))" }) -join "`n"
    if ($seen -ceq $markSeen -and -not $last) { return }
    $lock = Lock-Mark
    try {
      $mark = Read-Mark
      $me = Get-OwnCapture $mark
      if ($me.Looking) {   # not where another capture's start settled it meanwhile (Complete-Starts)
        Add-Written $mark $markThemes $startOver
        if ($null -ne $startOver) { $me.Over = "$($startOver.Ticks)" }
        if ($last) { $me.Looking = $false }
        Save-Mark $mark
      }
    } finally { $lock.Dispose() }
    $script:markSeen = $seen
    $script:demoSettled = $last
  } catch { }   # the next look tries again; after the last, it stays Looking, and the put-back takes the saved copies
}
