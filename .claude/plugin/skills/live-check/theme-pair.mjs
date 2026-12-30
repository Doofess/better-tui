// What capture.ps1 runs for a -Background with no -Theme and no -NoColor (Doofess/better-tui#101):
// node theme-pair.mjs <background> <config folder> <demo folder>.
//
// The demo then draws the theme its settings give, the user's or its folder's, so a light background can come with a
// dark theme's colours, a picture no light terminal shows. Where the two are of different kinds it prints one line
// saying which -Theme goes with the background; where they match, or the theme's kind cannot be told (`auto`, which
// follows the terminal, a plugin's theme, a theme file that does not read), nothing. A user's custom theme whose file is
// missing draws dark. The kinds are the plugin's own, by its helpers in this checkout.
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";

// Node strips the types itself, but resolves no import without its extension, as the plugin's sources spell them.
registerHooks({
  resolve: (specifier, context, next) => next(/^\.\/\w+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
});
const HOOKS = new URL("../../../../plugin/hooks/", import.meta.url);
const { envBackground, jsonc, themeFile, themeKind } = await import(new URL("background.ts", HOOKS).href);
const { kindOf } = await import(new URL("colour.ts", HOOKS).href);

/** The text of a file, or undefined where it cannot be read. */
function textOf(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

const [background, config, demo] = process.argv.slice(2);
// The settings files in the order the engine ranks them, the winner first (2.1.348, observed: agent-wiki
// shared/notes/claude-code/2026-12-16-theme-per-session-config-dir-theme-list-no-color-2.1.348.md, section 1); with no
// theme in any, it draws dark (2.1.346, observed: 2026-12-13-mod-bg-colour-sources-2.1.346.md there, section 4).
const files = [join(demo, ".claude", "settings.local.json"), join(demo, ".claude", "settings.json"), join(config, "settings.json")];
const theme = files.map((file) => jsonc(textOf(file) ?? "")?.value?.theme).find((value) => typeof value === "string") ?? "dark";
const file = themeFile(theme, config);
const wanted = kindOf(envBackground(background));
const right = `custom:better-tui-${wanted}`;
// Why dark for a missing file: the engine draws that, the setting unchanged (2.1.348, observed: the first note above,
// section 3). Why not for the theme the line would name: the demo's better-tui writes it at its start, and it draws.
const drawn = file && !existsSync(file) ? (theme === right ? wanted : "dark") : themeKind(theme, file && textOf(file));
if (drawn && drawn !== wanted) {
  console.log(
    `warning: the demo draws ${drawn}, by the theme its settings give (${theme}), on a ${wanted} background: ` +
      `for the picture of a ${wanted} terminal, pass -Theme ${right} too.`,
  );
}
