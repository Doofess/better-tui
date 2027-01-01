// A stand-in Windows Terminal for tests/live-check-hidden.test.mjs, which compiles it: a capture starts it on a hidden
// desktop, for real, as it starts the portable Terminal. It reads the capture's wt command line, opens one window of
// that title and ends when it is closed. What it was given it writes to FAKE_OUT, a folder: args.txt, desktop.txt (the
// desktop it runs on), path.txt (where it runs from) and settings.json (the file beside it a portable build reads).
// FAKE_TERMINAL sets how it behaves: "no window" runs on with none, "stays" takes no close, "another profile" opens
// its tab in one the capture did not ask for. It adds a line to starts.txt each time it runs. With FAKE_CLAUDE, a program
// to run as the demo's claude.exe, in no window, its command line holding the demo's settings file.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;

public class FakeTerminal : Form {
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern IntPtr GetThreadDesktop(uint thread);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  static extern bool GetUserObjectInformationW(IntPtr h, int index, StringBuilder s, int size, out int needed);

  static string Desktop() {
    var s = new StringBuilder(256);
    int needed;
    GetUserObjectInformationW(GetThreadDesktop(GetCurrentThreadId()), 2, s, 512, out needed);   // UOI_NAME
    return s.ToString();
  }

  static bool stays;

  protected override void OnFormClosing(FormClosingEventArgs e) {
    if (stays) e.Cancel = true;
    base.OnFormClosing(e);
  }

  static string After(string[] args, string name) {
    int i = Array.IndexOf(args, name);
    return i < 0 || i + 1 >= args.Length ? "" : args[i + 1];
  }

  [STAThread]
  static void Main(string[] args) {
    string here = AppDomain.CurrentDomain.BaseDirectory, to = Environment.GetEnvironmentVariable("FAKE_OUT");
    string how = Environment.GetEnvironmentVariable("FAKE_TERMINAL"), claude = Environment.GetEnvironmentVariable("FAKE_CLAUDE");
    stays = how == "stays";
    string settings = After(args, "--settings");
    // The demo tab's part: profile-id.mjs notes the profile it opened in, the one --profile named.
    Match marker = Regex.Match(File.ReadAllText(settings), "profile-id\\.mjs\\\\\" \\\\\"([^\"\\\\]+)");
    if (marker.Success) File.WriteAllText(marker.Groups[1].Value, how == "another profile" ? "{0}" : After(args, "--profile"));
    // The demo's sign that it started: turn-end.mjs's marker, which its SessionStart hook writes.
    Match sign = Regex.Match(File.ReadAllText(settings), "turn-end\\.mjs\\\\\" \\\\\"([^\"\\\\]+\\.start)");
    if (sign.Success) File.WriteAllText(sign.Groups[1].Value, "");
    File.AppendAllText(Path.Combine(to, "starts.txt"), "started\n");
    if (!string.IsNullOrEmpty(claude)) {
      var start = new ProcessStartInfo(claude, "/d /k rem --settings " + Path.GetFileName(settings));
      start.UseShellExecute = false;
      start.CreateNoWindow = true;
      Process.Start(start);
    }
    var form = how == "no window" ? null : new FakeTerminal { Text = After(args, "--title"), Size = new Size(240, 120), BackColor = Color.FromArgb(0x12, 0x34, 0x56) };
    if (form != null) form.Show();
    File.Copy(Path.Combine(here, "settings", "settings.json"), Path.Combine(to, "settings.json"), true);
    File.WriteAllText(Path.Combine(to, "args.txt"), string.Join("\n", args));
    File.WriteAllText(Path.Combine(to, "path.txt"), here);
    File.WriteAllText(Path.Combine(to, "desktop.txt"), Desktop());   // last: the tests wait for it
    if (form != null) Application.Run(form);
    else Application.Run();
  }
}
