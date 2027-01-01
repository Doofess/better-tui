param([Parameter(Mandatory)][string]$Token, [string]$Temp = [IO.Path]::GetTempPath())
# Stops one live-check demo: the claude.exe whose command line carries this run's settings file, livecheck-<token>.json,
# then sends WM_CLOSE to its window and deletes that file, also when the demo has already exited. Exit 0 unless the
# token is wrong, more than one process carries it, or the stop was denied. capture.ps1 calls it too, and capture-mark.ps1
# for a killed capture's demo, so a demo is stopped one way only. That an agent stops a demo only through this script is
# an instruction in the live-check skill, not a guard: no hook enforces it (Doofess/claude-setup#286).
# -Temp is the temp folder of the capture that made the demo, where it is not this process's: its files lie there.
# Why one process and nothing else: Windows Terminal hosts every window, its OpenConsole and conhost serve them, and the
# user's own session is a claude.exe. So this never stops a parent or any process but the one claude.exe, and, for a
# hidden demo, the Terminal started for that demo alone from its own copy.
# Why a literal token: shell state does not carry between tool calls, so a $token there is empty, and livecheck- alone
# would match every demo on the PC.
$ErrorActionPreference = 'Stop'
if ($Token -cnotmatch '^livecheck-[0-9a-f]{32}$') {
  Write-Output "refused: -Token must be the literal token capture.ps1 printed: livecheck- and 32 lowercase hex characters, not '$Token'."
  exit 1
}
if (-not ('LiveStop' -as [type])) {
  Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class LiveStop {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  public static IntPtr Find(string t) { IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => { var s = new StringBuilder(256); GetWindowText(h, s, 256); if (s.ToString() == t) { found = h; return false; } return true; }, IntPtr.Zero);
    return found; }
}
"@
}

$settings = "$Token.json"
$settingsFile = Join-Path $Temp $settings  # capture.ps1 writes the demo's settings here
$demos = @(Get-CimInstance Win32_Process -Filter "Name='claude.exe'" |
  Where-Object { $_.CommandLine -and $_.CommandLine.Contains($settings) })
if ($demos.Count -gt 1) {
  # Touches nothing, the window included: closing it would take the processes in it along.
  Write-Output ("refused: {0} claude.exe processes carry {1} (ids {2}); stopping none. Report it." -f $demos.Count, $settings, (($demos | ForEach-Object { $_.ProcessId }) -join ', '))
  exit 1
}
# The window capture.ps1 titled LIVECHK<first 8 hex>: found before the stop, closed after it.
$title = 'LIVECHK' + $Token.Substring('livecheck-'.Length, 8)
$window = [LiveStop]::Find($title)
$failed = $false
if ($demos.Count -eq 0) { Write-Output "no demo running with $settings" }
else {
  $id = $demos[0].ProcessId
  # Why caught: the demo can exit between the lookup and the stop, or the stop can be denied. Either way the window
  # and the settings file still go.
  try {
    Stop-Process -Id $id -Force -ErrorAction Stop
    Write-Output "stopped claude.exe $id, the demo with $settings"
  } catch {
    if (Get-Process -Id $id -ErrorAction SilentlyContinue) {
      Write-Output "could not stop claude.exe ${id}: $($_.Exception.Message)"
      $failed = $true
    } else { Write-Output "claude.exe $id had already exited, the demo with $settings" }
  }
  Start-Sleep -Milliseconds 500
}
# Why always: a demo that exited on its own leaves its window open and its settings file behind.
if ($window -ne [IntPtr]::Zero) {
  [void][LiveStop]::SendMessage($window, 0x10, [IntPtr]::Zero, [IntPtr]::Zero)   # WM_CLOSE to the demo's window only
  Write-Output "closed its window, $title"
}
# A hidden demo (Doofess/better-tui#89), told by its Terminal's portable copy: its window on its own desktop, which the
# look above cannot see, then that Terminal and the copy. Why any process at all is stopped here: the Terminal is the
# capture's own, started for this one demo, and closing its window ends it; one that stays is stopped by its pid, and
# only when it runs from this token's copy, so never the user's Terminal.
. (Join-Path $PSScriptRoot 'hidden-desktop.ps1')
$copy = Get-HiddenCopy $Token $Temp
if (Test-Path -LiteralPath $copy) {
  $desk = [LiveDesk]::Open($Token)
  $closed = $false
  if ($desk -ne [IntPtr]::Zero) {
    $closed = [LiveDesk]::CloseWindow($desk, $title)
    if ($closed) { Write-Output "closed its window, $title, on its hidden desktop" }
    [LiveDesk]::Close($desk)
  }
  $clock = [Diagnostics.Stopwatch]::StartNew()
  # Only a Terminal whose window was closed ends by itself.
  while ($closed -and (Get-HiddenProcesses $Token).Count -and $clock.Elapsed.TotalSeconds -lt 10) { Start-Sleep -Milliseconds 200 }
  foreach ($process in Get-HiddenProcesses $Token) {
    try { Stop-Process -Id $process.Id -Force -ErrorAction Stop; Write-Output "stopped $($process.Name).exe $($process.Id), its own Terminal's" }
    catch { Write-Output "could not stop $($process.Name).exe $($process.Id), its own Terminal's: $($_.Exception.Message)" }
  }
  # Why tried for 10 s: Windows frees a program's file a moment after its process ends.
  $clock.Restart()
  while ((Test-Path -LiteralPath $copy) -and $clock.Elapsed.TotalSeconds -lt 10) {
    Remove-Item -LiteralPath $copy -Recurse -Force -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $copy) { Start-Sleep -Milliseconds 200 }
  }
  if (Test-Path -LiteralPath $copy) { Write-Output "could not remove $copy, its Terminal's copy"; $failed = $true }
  else { Write-Output "took away its Terminal's copy" }
}
Remove-Item -LiteralPath $settingsFile -ErrorAction SilentlyContinue
# A demo's markers, which its hooks write while it runs, so a kept demo's stay until this stop: a -Then one's turn marker,
# and every one's start marker, its sign that it started, which a second demo of the same capture gives afresh; and a -Tools
# demo's hold marker (hold.mjs), whose wait the settings file's removal above ends; and a -Profile or -Font demo's
# profile marker (profile-id.mjs), so a second tab of the same capture reports afresh; and a -Shell demo's list file,
# whose gate (shell-gate.mjs) then refuses every call.
foreach ($ext in '.turns', '.start', '.hold', '.profile', '.shell') {
  Remove-Item -LiteralPath ([IO.Path]::ChangeExtension($settingsFile, $ext)) -ErrorAction SilentlyContinue
}
if ($failed) { exit 1 }
exit 0
