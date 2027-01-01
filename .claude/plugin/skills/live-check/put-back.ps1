# Puts back what a killed capture left (Doofess/better-tui#122): closes its demo's window and puts the user's generated
# themes back as they were before it, as the next start of capture.ps1 would (capture-mark.ps1 says how). For when none
# follows: the live checker runs it after a capture of its own was killed, the lead when the checker itself is gone.
# It also prints what hidden-clean.ps1 did since, unseen, for a killed hidden capture.
# Exit 0 when nothing is left to put back, or a capture still runs, whose end does it; exit 1 when a theme could not be
# put back or a demo not closed, by it or by hidden-clean.ps1 before it.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'capture-mark.ps1')
$said = 0
Clear-Captures | ForEach-Object { $said++; $_ }
if ($markFailed -or $demoUnclosed) { exit 1 }
if ($markOthers) { Write-Output "$markOthers capture(s) under way: the last to end puts the generated themes back" }
elseif (-not $said) { Write-Output 'nothing to put back' }
exit 0
