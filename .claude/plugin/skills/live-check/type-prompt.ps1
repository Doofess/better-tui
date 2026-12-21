param([string]$Check, [int]$DemoPid = 0, [string]$Text = '', [string]$Keys = '')
# Types into a live-check demo's console. -DemoPid <pid> -Text <base64> types one prompt and presses Enter; -DemoPid
# <pid> -Keys <names> presses named keys; -Check <names> only checks that each name is a key it takes, and prints them,
# lowercased, one a line. Names are separated by commas or spaces, in any case.
# capture.ps1 runs it for -Then and -Keys, each in a process of its own, and checks -Keys with -Check before a window
# starts. It attaches to the console of the one process it names and writes key events into that console's input
# buffer, so the demo reads them as typed keys: no window is focused and no other input is touched.
# Exit 0 when typed, 2 when it cannot attach to that console, 3 when a write fails, 4 for a name that is no key (said
# on stdout, before any attach). It prints nothing else: once detached from its own console, its output may go
# nowhere, so capture.ps1 reports from the exit code.
# Why PowerShell, not Node (Doofess/claude-setup#485): it calls AttachConsole and WriteConsoleInputW, which Node
# cannot reach without an add-on, and frees its own console to do so, so it runs as a process of its own.
$ErrorActionPreference = 'Stop'
# Each key -Keys takes: its virtual key, scan code, char and control state. Why these alone (Doofess/claude-setup#444):
# ctrl+o opens the detailed transcript (this record, probed on 2.1.353), Escape closes a dialog or interrupts, Enter
# confirms one; a key that types text or cycles the permission mode (shift+tab) could send a prompt or widen the
# demo's mode, so none is listed.
$known = [ordered]@{
  'ctrl+o' = @(0x4F, 0x18, 0x0F, 0x8)   # LEFT_CTRL_PRESSED
  'escape' = @(0x1B, 0x01, 0x1B, 0)
  'enter' = @(0x0D, 0, 0x0D, 0)         # as -Then's own Enter
}
# The names in $given, lowercased, or $null after saying which is no key.
function Get-KeyNames([string]$given) {
  $names = @($given -split '[\s,]+' | Where-Object { $_ } | ForEach-Object { $_.ToLowerInvariant() })
  $unknown = @($names | Where-Object { -not $known.Contains($_) })
  if ($names.Count -and -not $unknown.Count) { return , $names }
  $said = if ($unknown.Count) { $unknown[0] } else { $given }
  # Written to the console's output, as the function's own output is its names.
  [Console]::Out.WriteLine("refused: -Keys takes $(@($known.Keys) -join ', '), one or more, not '$said': a key " +
    "outside them could type a prompt or change the demo's mode.")
  return $null
}
if ($PSBoundParameters.ContainsKey('Check')) {
  $names = Get-KeyNames $Check
  if (-not $names) { exit 4 }
  $names | ForEach-Object { Write-Output $_ }   # capture.ps1 reports and presses these, so it parses no name itself
  exit 0
}
# Each step: one key to press (vk, scan, char, ctrl; a key down and a key up) and the pause after it, in ms.
$steps = New-Object Collections.Generic.List[object]
if ($Keys) {
  $names = Get-KeyNames $Keys
  if (-not $names) { exit 4 }
  # Why 0.3 s apart: a lone Escape reads as one only when no key follows at once; ESC then CR is alt+enter.
  foreach ($name in $names) { $steps.Add(@{ Key = $known[$name]; Pause = 300 }) }
} else {
  $typed = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Text))
  # Why one key at a time, and Enter after a pause: a burst of keys can read as a paste, where Enter is a new line.
  # Each UTF-16 unit is one key, a surrogate pair's two halves among them.
  for ($i = 0; $i -lt $typed.Length; $i++) {
    $steps.Add(@{ Key = @(0, 0, [int]$typed[$i], 0); Pause = $(if ($i -eq $typed.Length - 1) { 500 } else { 20 }) })
  }
  $steps.Add(@{ Key = @(0x0D, 0, 0x0D, 0); Pause = 0 })
}
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class DemoConsole {
  [StructLayout(LayoutKind.Explicit, CharSet = CharSet.Unicode)] public struct INPUT_RECORD {
    [FieldOffset(0)] public ushort EventType; [FieldOffset(4)] public int bKeyDown; [FieldOffset(8)] public ushort wRepeatCount;
    [FieldOffset(10)] public ushort wVirtualKeyCode; [FieldOffset(12)] public ushort wVirtualScanCode;
    [FieldOffset(14)] public char UnicodeChar; [FieldOffset(16)] public uint dwControlKeyState; }
  [DllImport("kernel32.dll")] static extern bool FreeConsole();
  [DllImport("kernel32.dll")] static extern bool AttachConsole(uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr CreateFileW(string p, uint a, uint s, IntPtr sa, uint d, uint f, IntPtr t);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool WriteConsoleInputW(IntPtr h, INPUT_RECORD[] r, uint n, out uint written);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  static IntPtr handle = IntPtr.Zero;
  // Attaches to the console of process pid and opens its input; false when it cannot.
  public static bool Attach(uint pid) {
    FreeConsole();
    if (!AttachConsole(pid)) return false;
    handle = CreateFileW("CONIN`$", 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
    return handle != IntPtr.Zero && handle != new IntPtr(-1);
  }
  // Writes key down and key up for one key; false when the write fails.
  public static bool Press(int vk, int scan, int ch, int ctrl) {
    var r = new INPUT_RECORD[2];
    for (int i = 0; i < 2; i++) { r[i].EventType = 1; r[i].bKeyDown = i == 0 ? 1 : 0; r[i].wRepeatCount = 1;
      r[i].wVirtualKeyCode = (ushort)vk; r[i].wVirtualScanCode = (ushort)scan; r[i].UnicodeChar = (char)ch;
      r[i].dwControlKeyState = (uint)ctrl; }
    uint written; return WriteConsoleInputW(handle, r, 2, out written) && written == 2;
  }
  public static void Detach() { if (handle != IntPtr.Zero) CloseHandle(handle); FreeConsole(); }
}
"@
if (-not [DemoConsole]::Attach([uint32]$DemoPid)) { exit 2 }
try {
  foreach ($step in $steps) {
    $k = $step.Key
    if (-not [DemoConsole]::Press($k[0], $k[1], $k[2], $k[3])) { exit 3 }
    if ($step.Pause) { Start-Sleep -Milliseconds $step.Pause }
  }
} finally { [DemoConsole]::Detach() }
exit 0
