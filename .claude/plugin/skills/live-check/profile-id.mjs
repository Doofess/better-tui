// The SessionStart hook capture.ps1 writes into a -Profile, -Font, -FontSize or -Background demo's settings:
// node profile-id.mjs <marker>.
//
// It writes the Windows Terminal profile the demo's tab opened in, WT_PROFILE_ID as Terminal set it in the tab (the
// value the plugin reads), so capture.ps1 can tell a tab that missed its profile from what the plugin draws. It always
// exits 0, so the demo shows no hook error.
import { writeFileSync } from "node:fs";

try {
  if (process.argv[2]) writeFileSync(process.argv[2], process.env.WT_PROFILE_ID ?? "");
} catch {
  // capture.ps1 then reads no profile, which fails its check
}
