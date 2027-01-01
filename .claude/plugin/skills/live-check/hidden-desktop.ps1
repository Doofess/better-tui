# A demo window on a hidden desktop (Doofess/better-tui#89): a Windows desktop of the capture's own, livecheck-<token>,
# which no screen shows and whose windows can never take the user's foreground, and on it a Windows Terminal of the
# capture's own, a portable copy in the temp folder. capture.ps1 dot-sources it for a hidden capture, stop-demo.ps1 for
# the stop of one, capture-mark.ps1 for what a killed one leaves. Initialize-Hidden and Start-HiddenTerminal, which only
# capture.ps1 calls, use its $token, the capture's 32 hex, its Find-WtSettings, and ConvertFrom-Wt of wt-settings.ps1,
# and set its $hiddenBuild, $hiddenSettings and $desk; the rest uses nothing of its caller's. The facts it rests on: the
# wiki's shared/notes/claude-code/2026-12-28-live-check-windows-on-hidden-desktop.md.
# Why a desktop, not a window started in the background: the installed Terminal's new window took the foreground
# however it was started (that note, "Other candidates").
if (-not ('LiveDesk' -as [type])) {
  Add-Type @"
using System; using System.ComponentModel; using System.Runtime.InteropServices; using System.Text; using System.Threading;
public static class LiveDesk {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct STARTUPINFO { public int cb; public string reserved, desktop, title;
    public int x, y, w, h, cols, rows, fill, flags; public short show, reserved2; public IntPtr reserved3, stdIn, stdOut, stdErr; }
  [StructLayout(LayoutKind.Sequential)] struct PROCESS_INFORMATION { public IntPtr process, thread; public int pid, tid; }
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool CreateProcessW(string app, StringBuilder line,
    IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string dir, ref STARTUPINFO si, out PROCESS_INFORMATION pi);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr CreateDesktopW(string name, IntPtr device, IntPtr mode, uint flags, uint access, IntPtr sa);
  [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr OpenDesktopW(string name, uint flags, bool inherit, uint access);
  [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr d);
  [DllImport("user32.dll", SetLastError=true)] static extern bool SetThreadDesktop(IntPtr d);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeoutW(IntPtr h, uint m, IntPtr w, IntPtr l, uint flags, uint ms, out IntPtr result);
  const uint ALL = 0x10000000;   // GENERIC_ALL
  public static IntPtr Create(string name) { IntPtr d = CreateDesktopW(name, IntPtr.Zero, IntPtr.Zero, 0, ALL, IntPtr.Zero);
    if (d == IntPtr.Zero) throw new Win32Exception(); return d; }
  // Zero where no desktop has that name: it goes with its last process and handle.
  public static IntPtr Open(string name) { return OpenDesktopW(name, 0, false, ALL); }
  public static void Close(IntPtr d) { CloseDesktop(d); }
  // Starts exe on the desktop, by its name in this window station, and returns its pid. With no desktop, starts it on
  // this one with no window of its console. Why no handle is inherited: the caller's output would stay open until the
  // started process ends.
  public static int Start(string exe, string args, string desktop) {
    var si = new STARTUPINFO(); si.cb = Marshal.SizeOf(typeof(STARTUPINFO)); if (desktop != null) si.desktop = "winsta0\\" + desktop;
    PROCESS_INFORMATION pi;
    if (!CreateProcessW(exe, new StringBuilder("\"" + exe + "\" " + args), IntPtr.Zero, IntPtr.Zero, false, desktop == null ? 0x08000000u : 0u,
      IntPtr.Zero, null, ref si, out pi)) throw new Win32Exception();
    CloseHandle(pi.process); CloseHandle(pi.thread); return pi.pid; }
  // Sends WM_CLOSE to the desktop's window titled so; whether there was one. Why on a thread of its own: a message
  // reaches only the windows of the sending thread's desktop. Why with a timeout: a hung window would hold the stop.
  public static bool CloseWindow(IntPtr desktop, string title) {
    bool found = false;
    var t = new Thread(() => { if (!SetThreadDesktop(desktop)) return;
      IntPtr window = IntPtr.Zero;
      EnumWindows((h, l) => { var s = new StringBuilder(256); GetWindowText(h, s, 256); if (s.ToString() == title) { window = h; return false; } return true; }, IntPtr.Zero);
      if (window == IntPtr.Zero) return;
      IntPtr result; SendMessageTimeoutW(window, 0x10, IntPtr.Zero, IntPtr.Zero, 2, 5000, out result); found = true; });
    t.Start(); t.Join(); return found; }
}
"@
}
# The folder of the portable copy the capture named $name (livecheck-<token>) runs its Terminal from, in $temp, that
# capture's temp folder.
function Get-HiddenCopy([string]$name, [string]$temp = [IO.Path]::GetTempPath()) { Join-Path $temp "$name.terminal" }
# The processes that run from that copy: its WindowsTerminal.exe and OpenConsole.exe. Why by the token in their path:
# the user's own Terminal runs from its package's folder, so no name could tell them apart and no path here is theirs.
# Why the paths from CIM, not Get-Process: its Path waits 0.8 s on each process that has half ended, and with 15 such
# git processes on the PC every hidden capture's stop took 24 s more (2026-12-30).
function Get-HiddenProcesses([string]$name) {
  @(Get-CimInstance Win32_Process -Property ProcessId, ExecutablePath |
    Where-Object { $_.ExecutablePath -and $_.ExecutablePath.IndexOf("\$name.terminal\", [StringComparison]::OrdinalIgnoreCase) -ge 0 } |
    ForEach-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue })
}
# Makes ready what a hidden capture needs before anything of it shows (capture.ps1 calls it): the checked portable
# build of the Terminal wt starts ($hiddenBuild), its settings file ($hiddenSettings) and the process that cleans up
# after a killed capture. '' once all are there, else why not.
$hiddenBuild = ''; $hiddenSettings = ''; $desk = [IntPtr]::Zero
$portableCache = Join-Path $env:LOCALAPPDATA 'better-tui-live-check\terminal'   # outside the repository, kept
function Initialize-Hidden {
  try {
    $terminal = Find-WtSettings
    if ($terminal.Why) { return $terminal.Why }
    # The package's folder: wt's own where wt is the package's, else, where wt is its app alias, the installed one's.
    $installed = Split-Path -Parent $terminal.Exe
    if ((Split-Path -Leaf $installed) -notmatch '^[^_]+_[^_]+_' -and $terminal.File -match '\\Packages\\([^\\]+)\\LocalState\\') {
      $family = $Matches[1]
      $package = @(Get-AppxPackage -Name ($family -split '_')[0] | Where-Object { $_.PackageFamilyName -eq $family })
      if (-not $package.Count) { return "no installed package $family is found" }
      $installed = $package[0].InstallLocation
    }
    $said = @(& (Join-Path $PSScriptRoot 'portable-terminal.ps1') -Installed $installed -Cache $portableCache)
    if ($LASTEXITCODE -ne 0) { return "$($said[-1])" }
    $script:hiddenBuild = "$($said[-1])"; $script:hiddenSettings = $terminal.File
    # Why started through cmd, which ends at once: the engine ends a command with every process under it, and this one
    # has to outlive the capture, so its parent is gone. Why PSModulePath is emptied: Windows PowerShell started from
    # pwsh would find pwsh's modules and fail; empty, it fills in its own.
    $me = Get-Process -Id $PID
    $clean = '"{0}\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -File "{1}" -CapturePid {2} -CaptureStart {3} -Name livecheck-{4} -WtFile "{5}"' -f
      $env:SystemRoot, (Join-Path $PSScriptRoot 'hidden-clean.ps1'), $PID, $me.StartTime.ToUniversalTime().Ticks, $token, $terminal.File
    [void][LiveDesk]::Start("$env:SystemRoot\System32\cmd.exe", "/d /s /c `"set `"PSModulePath=`" & start `"`" /b $clean`"", [NullString]::Value)
    return ''
  } catch { return $_.Exception.GetBaseException().Message }
}
# Starts the demo's Terminal on the desktop with wt's command line $line, from a fresh copy of the build: '' once it is
# started, else why not, with the copy taken away again. The desktop ($desk) is made at the first start, not before, as
# the capture's end closes it and a capture refused before its demo has none to close.
# Why a copy for each capture: two demos in one copy share one Terminal, and the second one failed (that wiki note).
# Why the user's settings file is copied, just now: the picture depends on it, this capture's own entries among them,
# and the portable build reads only the one beside it. Why nothing else of theirs: state.json can hold the windows
# their Terminal opens again at its start.
function Start-HiddenTerminal([string]$line) {
  $copy = Get-HiddenCopy "livecheck-$token"
  try {
    if ($desk -eq [IntPtr]::Zero) { $script:desk = [LiveDesk]::Create("livecheck-$token") }
    # Why refused: Copy-Item would put the build inside a folder that is there, and the old Terminal in it may still run.
    if (Test-Path -LiteralPath $copy) { throw "$copy is still there" }
    Copy-Item -LiteralPath $hiddenBuild -Destination $copy -Recurse
    [void](New-Item -ItemType Directory -Path (Join-Path $copy 'settings') -Force)
    [IO.File]::WriteAllText((Join-Path $copy '.portable'), '')   # makes the build read the settings beside it
    # Why read until it parses: another capture may be writing the file now, and half a file draws in the defaults.
    for ($try = 1; ; $try++) {
      $bytes = [IO.File]::ReadAllBytes($hiddenSettings)
      try { if ($null -ne (ConvertFrom-Wt ((New-Object Text.UTF8Encoding $false).GetString($bytes).TrimStart([char]0xFEFF)))) { break } } catch { }
      if ($try -ge 5) { throw "$hiddenSettings cannot be read" }
      Start-Sleep -Milliseconds 200
    }
    [IO.File]::WriteAllBytes((Join-Path $copy 'settings\settings.json'), $bytes)
    # Why WindowsTerminal.exe, not its wt.exe: wt only starts it, with the same words, and its own start named no desktop.
    [void][LiveDesk]::Start((Join-Path $copy 'WindowsTerminal.exe'), $line, "livecheck-$token")
    return ''
  } catch {
    $why = $_.Exception.GetBaseException().Message
    Remove-Item -LiteralPath $copy -Recurse -Force -ErrorAction SilentlyContinue
    return $why
  }
}
