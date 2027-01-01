# The stand-ins tests/live-check-capture.test.mjs dot-sources before it runs capture.ps1, so a capture runs end to end
# with no real demo: Start-Process opens a small off-screen window titled as the demo's would be, which takes no focus
# and has no taskbar button (no claude.exe, so the demo has already exited), and Start-Sleep returns at once. Each
# FAKE_* variable the test sets adds one part of the engine or of Windows Terminal, as its comment says.
Add-Type -AssemblyName System.Windows.Forms
Add-Type -WarningAction SilentlyContinue -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
public class QuietForm : System.Windows.Forms.Form {
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override System.Windows.Forms.CreateParams CreateParams {
    get { var p = base.CreateParams; p.ExStyle |= 0x08000080; return p; } }  // no activation, no taskbar button
}
'@
# What the demo's engine writes as it starts. First its sign that it did, the marker its settings file's turn-end.mjs
# writes at SessionStart; none with FAKE_NO_SIGN. Then with FAKE_THEME_DIR, the generated themes its plugin writes there,
# each holding FAKE_THEME_TEXT, else 'demo', and from the capture's second demo on its number too, as that one may draw
# on another background. With FAKE_STARTED_AGO, the files' times say that it started that many seconds ago, or with a
# minus from now, and wrote its themes 10 s after its sign.
function Start-FakeEngine {
  $started = [DateTime]::UtcNow.AddSeconds(-[double]$env:FAKE_STARTED_AGO)
  if (-not $env:FAKE_NO_SIGN) {
    $file = [regex]::Match($global:demoLine, '--settings ("[^"]+"|\S+)').Groups[1].Value.Trim('"')
    $sign = @((Get-Content -Raw $file | ConvertFrom-Json).hooks.SessionStart | ForEach-Object { $_.hooks } |
      Where-Object { $_.command -like '*turn-end.mjs*' })[0].command
    if ($sign) {
      $sign = [regex]::Matches($sign, '"([^"]+)"')[1].Groups[1].Value
      [IO.File]::WriteAllText($sign, ''); [IO.File]::SetLastWriteTimeUtc($sign, $started)
    }
  }
  if (-not $env:FAKE_THEME_DIR) { return }
  $text = if ($env:FAKE_THEME_TEXT) { $env:FAKE_THEME_TEXT } else { 'demo' }
  if ($global:demos -gt 1) { $text += " $global:demos" }
  foreach ($kind in 'dark', 'light') {
    $theme = "$env:FAKE_THEME_DIR\better-tui-$kind.json"
    [IO.File]::WriteAllText($theme, $text)
    if ($env:FAKE_STARTED_AGO) { [IO.File]::SetLastWriteTimeUtc($theme, $started.AddSeconds(10)) }
  }
}
function Start-Process { [CmdletBinding()] param([Parameter(Position=0)]$FilePath, $ArgumentList)
  Write-Output "started: $ArgumentList"
  Write-Output "wt: $FilePath"
  Write-Output "demo NO_COLOR=[$env:NO_COLOR]"   # the environment wt hands the demo: capture.ps1's own
  Write-Output "demo FORCE_HYPERLINK=[$env:FORCE_HYPERLINK]"
  # The demo's engine starts at once, or with FAKE_START_WAITS at that wait of the capture's.
  $global:demos = 1 + $global:demos
  $global:demoLine = $ArgumentList
  $global:demoWaits = [int]$env:FAKE_START_WAITS
  if (-not $global:demoWaits) { Start-FakeEngine; Write-Output "the demo's engine started" }
  # With FAKE_WT_SETTINGS, Terminal's settings file as the tab finds it is kept beside it (.seen).
  if ($env:FAKE_WT_SETTINGS) { Copy-Item -LiteralPath $env:FAKE_WT_SETTINGS -Destination "$env:FAKE_WT_SETTINGS.seen" }
  # With FAKE_WT_TAB, the Terminal profile the tab opens in ('asked': the --profile given): the settings file's
  # profile-id.mjs hook runs with it as WT_PROFILE_ID, as the engine runs SessionStart.
  if ($env:FAKE_WT_TAB) {
    $tab = $env:FAKE_WT_TAB
    if ($tab -eq 'asked') { $tab = [regex]::Match($ArgumentList, '--profile ("[^"]+"|\S+)').Groups[1].Value.Trim('"') }
    $file = [regex]::Match($ArgumentList, '--settings ("[^"]+"|\S+)').Groups[1].Value.Trim('"')
    $note = @((Get-Content -Raw $file | ConvertFrom-Json).hooks.SessionStart | ForEach-Object { $_.hooks } |
      Where-Object { $_.command -like '*profile-id.mjs*' })[0].command
    if ($note) {
      $paths = [regex]::Matches($note, '"([^"]+)"')
      $env:WT_PROFILE_ID = $tab
      & node $paths[0].Groups[1].Value $paths[1].Groups[1].Value
      Remove-Item env:WT_PROFILE_ID
    }
  }
  # With FAKE_LOCK_PROBE, whether the machine-wide lock (the test's own, LEAD_MACHINE_LOCK) is free while the demo
  # runs: machine_lock.py runs a command at once when it is, and waits while another holds it.
  if ($env:FAKE_LOCK_PROBE) {
    $psi = New-Object Diagnostics.ProcessStartInfo 'python', ('-I -S "{0}" python -c pass' -f $env:FAKE_LOCK_PROBE)
    $psi.UseShellExecute = $false; $psi.RedirectStandardError = $true; $psi.CreateNoWindow = $true
    $probe = [Diagnostics.Process]::Start($psi)
    if ($probe.WaitForExit(5000)) { Write-Output 'lock during the demo: free' } else {
      Write-Output 'lock during the demo: held'; [void]$probe.WaitForExit(60000) }
  }
  if ($env:FAKE_CLAUDE) {
    # The engine's part: a cmd.exe named claude.exe, in a console of its own with no window, carrying the settings
    # file's name, and stop.cmd, which runs the settings file's Stop hook as the engine does at a turn's end; start.cmd
    # runs its SessionStart hook. The first turn ends at once.
    $settings = [regex]::Match($ArgumentList, '--settings ("[^"]+"|\S+)').Groups[1].Value.Trim('"')
    $hooks = (Get-Content -Raw $settings | ConvertFrom-Json).hooks
    $stop = Join-Path (Split-Path $env:FAKE_CLAUDE) 'stop.cmd'
    [IO.File]::WriteAllText($stop, "@$($hooks.Stop[0].hooks[0].command) < ""$env:FAKE_STOP_INPUT""" + [char]13 + [char]10)
    $psi = New-Object Diagnostics.ProcessStartInfo $env:FAKE_CLAUDE, "/d /k rem --settings $(Split-Path -Leaf $settings)"
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    [void][Diagnostics.Process]::Start($psi)
    if ($hooks.SessionStart) {
      $start = Join-Path (Split-Path $env:FAKE_CLAUDE) 'start.cmd'
      [IO.File]::WriteAllText($start, "@$($hooks.SessionStart[0].hooks[0].command) < ""$env:FAKE_STOP_INPUT""" + [char]13 + [char]10)
      & cmd.exe /d /c "call ""$start"""
    }
    & cmd.exe /d /c "call ""$stop"""   # the first turn ends
  }
  if (-not $env:QUIET_WINDOW) { return }
  $f = New-Object QuietForm
  $f.Text = [regex]::Match($ArgumentList, 'LIVECHK[0-9a-f]{8}').Value
  $f.StartPosition = 'Manual'; $f.Location = New-Object Drawing.Point(-3000, -3000); $f.Size = New-Object Drawing.Size(240, 120)
  # The window draws on FAKE_WINDOW_BACK (rrggbb), else on the capture's own scheme's #D0D0D0 when the tab asks for it.
  $back = if ($env:FAKE_WINDOW_BACK) { $env:FAKE_WINDOW_BACK } elseif ($ArgumentList -match '--colorScheme livecheck-') { 'D0D0D0' }
  if ($back) { $f.BackColor = [Drawing.ColorTranslator]::FromHtml("#$back") }
  # With FAKE_WINDOW_TEXT, the window shows that text in black, a row contrast.mjs measures.
  if ($env:FAKE_WINDOW_TEXT) {
    $l = New-Object Windows.Forms.Label
    $l.Text = $env:FAKE_WINDOW_TEXT; $l.ForeColor = [Drawing.Color]::Black; $l.AutoSize = $true
    $l.Location = New-Object Drawing.Point(10, 20); $f.Controls.Add($l)
  }
  $f.Show()
}
# With REAL_MS_SLEEP, a wait in milliseconds is real (a burst's frames keep their spacing); every other returns at once.
# With FAKE_SLEEP_MS, every wait takes that long, for a capture that waits for a real program's window. With FAKE_HOLD,
# no wait ends while the file it names is there, so a test can keep a capture under way.
function Start-Sleep { param($Seconds, $Milliseconds)
  if ($global:demoWaits -and -not --$global:demoWaits) { Start-FakeEngine }
  while ($env:FAKE_HOLD -and [IO.File]::Exists($env:FAKE_HOLD)) { [Threading.Thread]::Sleep(50) }
  if ($env:FAKE_SLEEP_MS) { Microsoft.PowerShell.Utility\Start-Sleep -Milliseconds ([int]$env:FAKE_SLEEP_MS); return }
  if ($env:REAL_MS_SLEEP -and $Milliseconds) { Microsoft.PowerShell.Utility\Start-Sleep -Milliseconds $Milliseconds } }
# With FAKE_SCRATCH, the standing scratch folder's subfolders exist, so no test makes or reads the real one.
function Test-Path { [CmdletBinding()] param([Parameter(Position=0)]$Path, $LiteralPath, $PathType)
  if ($env:FAKE_SCRATCH -and "$LiteralPath" -like 'C:\dev\livecheck-scratch\*') { return $true }
  Microsoft.PowerShell.Management\Test-Path @PSBoundParameters }
