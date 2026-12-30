param([Parameter(Mandatory)][int]$CapturePid, [Parameter(Mandatory)][string]$CaptureStart,
      [Parameter(Mandatory)][string]$Name, [Parameter(Mandatory)][string]$WtFile)
# Takes away what a killed hidden capture leaves (Doofess/better-tui#89). hidden-desktop.ps1 starts it with each hidden
# capture, by its name, livecheck-<token>; it waits for that capture's process to end, however it ends, and does what
# the capture's own end did not: its demo, Terminal, portable copy and temp files through stop-demo.ps1, and its entries
# in Terminal's settings file, $WtFile. After a capture that ended by itself there is nothing left, and it ends at once.
# Why: nobody sees a hidden desktop, so a Terminal left there would run unseen until the PC restarts.
# Why PowerShell, not Node: stop-demo.ps1 and the settings' functions are PowerShell.
$ErrorActionPreference = 'Stop'
# Why refused: the name becomes the paths taken away below, so nothing but one capture's own name may make them.
if ($Name -cnotmatch '^livecheck-[0-9a-f]{32}\z') { exit 1 }
$capture = Get-Process -Id $CapturePid -ErrorAction SilentlyContinue
# The start time, as a pid is used again.
if ($capture -and "$($capture.StartTime.ToUniversalTime().Ticks)" -ceq $CaptureStart) { $capture.WaitForExit() }
. (Join-Path $PSScriptRoot 'hidden-desktop.ps1')
# When the demo's settings file and its Terminal's copy were made, those that are there: each just before its launch.
$made = @(@(Get-Item -LiteralPath (Join-Path ([IO.Path]::GetTempPath()) "$Name.json") -ErrorAction SilentlyContinue |
    ForEach-Object { $_.LastWriteTime }) +
  @(Get-Item -LiteralPath (Get-HiddenCopy $Name) -ErrorAction SilentlyContinue | ForEach-Object { $_.CreationTime }))
if ($made.Count) {
  # Why held: a launch killed within 10 s of its first frame is a strike, and two turn fullscreen off on this machine
  # (capture.ps1's Wait-BootCanary); 20 s from the later of the two is past it. Why with no look for the demo first: one
  # that fell back to the user's desktop runs from no copy, and one just launched may have no process yet.
  $hold = 20 - ((Get-Date) - @($made | Sort-Object)[-1]).TotalSeconds
  if ($hold -gt 0) { Start-Sleep -Milliseconds ([int]($hold * 1000)) }
  try { & (Join-Path $PSScriptRoot 'stop-demo.ps1') -Token $Name } catch { }
}
$token = $Name.Substring('livecheck-'.Length)   # wt-settings.ps1 names the lock's caller by it
. (Join-Path $PSScriptRoot 'wt-settings.ps1')
$kinds = @((Get-LeftByNote $Name).Left)
if ($kinds.Count -and -not (Lock-Terminal (Get-LockWait))) {
  try {
    $records = @($kinds | ForEach-Object { New-StrandedRecord $_ $Name })
    [void](Update-WtFile { param($t) Remove-WtEntries $t $records })
    Remove-Item -LiteralPath (Get-OwnerNote $Name) -ErrorAction SilentlyContinue
  } catch { }   # the note stays, so the next capture that edits the settings takes them out
  finally { Unlock-Terminal }
}
exit 0
