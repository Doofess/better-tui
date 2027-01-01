param([Parameter(Mandatory)][int]$CapturePid, [Parameter(Mandatory)][string]$CaptureStart,
      [Parameter(Mandatory)][string]$Name, [Parameter(Mandatory)][string]$WtFile)
# Takes away what a killed hidden capture leaves (Doofess/better-tui#89). hidden-desktop.ps1 starts it with each hidden
# capture, by its name, livecheck-<token>; it waits for that capture's process to end, however it ends, and does what
# the capture's own end did not: its demo, Terminal, portable copy and temp files through stop-demo.ps1, the user's
# generated themes (capture-mark.ps1), and its entries in Terminal's settings file, $WtFile. After a capture that ended
# by itself there is nothing left, and it ends at once.
# Why: nobody sees a hidden desktop, so a Terminal left there would run unseen until the PC restarts.
# Why PowerShell, not Node: stop-demo.ps1 and the settings' functions are PowerShell.
$ErrorActionPreference = 'Stop'
# Why refused: the name becomes the paths taken away below, so nothing but one capture's own name may make them.
if ($Name -cnotmatch '^livecheck-[0-9a-f]{32}\z') { exit 1 }
$capture = Get-Process -Id $CapturePid -ErrorAction SilentlyContinue
# The start time, as a pid is used again.
if ($capture -and "$($capture.StartTime.ToUniversalTime().Ticks)" -ceq $CaptureStart) { $capture.WaitForExit() }
. (Join-Path $PSScriptRoot 'capture-mark.ps1')
# Why its own demo by name too, once what the mark names is cleared: it goes even where the mark cannot be read, or where
# the capture ended by itself but could not stop it. Nothing is there after any other end. What cannot be put back stays
# in the mark, for the next start of capture.ps1.
$temp = [IO.Path]::GetTempPath()   # the capture's own, which started this
$said = @(Clear-Captures
  $launched = Get-Launched $Name $temp
  if ($null -ne $launched) { Close-LeftDemo $Name $temp $launched })
if ($said.Count) { Save-Unseen $said }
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
