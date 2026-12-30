// What does the engine do: node engine.mjs [--pattern <regex>] [--types]
//
// Prints the running claude's version (claude --version), its binary and the matching claude-code.d.ts, the mod API's
// types; --pattern searches the binary (ripgrep where it is on PATH, else a regex over the binary read as Latin-1; 80
// characters of context, 20 matches), --types prints the d.ts. Exit 2 for an argument it does not know or a search that
// failed (a pattern rg or JavaScript refuses, its message on stderr; an rg that cannot start), 1 when no claude is on
// PATH or the output cannot be written. A reader that closes the pipe early (`| head -2`) is no failure.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, sep } from "node:path";

const USAGE = "usage: node .claude/plugin/skills/live-check/engine.mjs [--pattern <regex>] [--types]";
const CONTEXT = 80;
const MATCHES = 20;

/** The first file named `name` on PATH, as a shell finds it (each folder, each PATHEXT extension), or "". */
function onPath(name) {
  const exts = process.platform === "win32" ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";") : [""];
  for (const dir of (process.env.PATH ?? "").split(delimiter).filter(Boolean)) {
    for (const ext of exts) {
      const path = join(dir, name + ext.toLowerCase());
      if (existsSync(path) && statSync(path).isFile()) return path;
    }
  }
  return "";
}

/** The claude-code.d.ts files under the bundled skills' folder. */
function typeFiles(folder) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name === "claude-code.d.ts")
    .map((e) => join(e.parentPath, e.name));
}

function main(args) {
  let pattern = "";
  let types = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--pattern" && i + 1 < args.length) pattern = args[++i];
    else if (args[i] === "--types") types = true;
    else {
      console.error(USAGE);
      return 2;
    }
  }
  const claude = onPath("claude");
  if (!claude) {
    console.error("no claude on PATH");
    return 1;
  }
  // Why a shell for a .cmd: Node starts a batch file only through cmd.exe.
  const batch = /\.(cmd|bat)$/i.test(claude);
  const run = batch
    ? spawnSync(`"${claude}" --version`, { shell: true, encoding: "utf8" })
    : spawnSync(claude, ["--version"], { encoding: "utf8" });
  const version = `${run.stdout ?? ""}`.trim().split(/\r?\n/).join(" ");
  const ver = /\d+\.\d+\.\d+/.exec(version)?.[0] ?? "";
  console.log(`version: ${version}`);
  console.log(`binary:  ${claude}`);
  const all = typeFiles(join(tmpdir(), "claude", "bundled-skills"));
  const own = all.find((path) => ver && path.includes(`${sep}${ver}${sep}`));
  const latest = all.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
  const dts = own ?? latest;
  console.log(dts ? `types:   ${dts}` : "types:   claude-code.d.ts not found");
  if (types && dts) process.stdout.write(readFileSync(dts, "utf8"));
  if (pattern) {
    const rg = onPath("rg");
    if (rg) {
      const found = spawnSync(rg, ["-a", "-o", `.{0,${CONTEXT}}${pattern}.{0,${CONTEXT}}`, claude], {
        encoding: "latin1",
        maxBuffer: 1 << 28,
      });
      // Why each said (Doofess/better-tui#3's review): a pattern rg refuses (look-behind) printed nothing and exited 0, which reads as
      // "no such string"; rg exits 1 for no match and 2 for an error.
      if (found.error) {
        console.error(`${rg} could not start: ${found.error.message}`);
        return 2;
      }
      if (found.stderr) process.stderr.write(found.stderr);
      if (found.status !== 0 && found.status !== 1) return 2;
      console.log(`${found.stdout ?? ""}`.split("\n").filter(Boolean).slice(0, MATCHES).join("\n"));
    } else {
      // No ripgrep: the binary read as Latin-1 text, searched with a regex.
      let regex;
      try {
        regex = new RegExp(pattern, "g");
      } catch (e) {
        console.error(`--pattern ${JSON.stringify(pattern)}: ${e.message}`);
        return 2;
      }
      const text = readFileSync(claude).toString("latin1");
      let n = 0;
      for (const m of text.matchAll(regex)) {
        const from = Math.max(0, m.index - CONTEXT);
        console.log(text.slice(from, m.index + m[0].length + CONTEXT).replace(/[^ -~]/g, "."));
        if (++n >= MATCHES) break;
      }
    }
  }
  return 0;
}

// Why quiet on EPIPE alone (Doofess/better-tui#101): it means the reader closed the pipe once it had enough (`| head -2`),
// which is no failure; any other error means the output is lost. Why no exit here: main has run by now, and a search
// that failed keeps its exit code.
process.stdout.on("error", (e) => {
  if (e.code !== "EPIPE") throw e;
});
process.exitCode = main(process.argv.slice(2));
