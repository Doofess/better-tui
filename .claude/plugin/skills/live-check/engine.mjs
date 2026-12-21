// What does the engine do: node engine.mjs [--pattern <regex>] [--types]
//
// Prints the running claude's version (claude --version), its binary and the matching claude-code.d.ts, the mod API's
// types; --pattern searches the binary (ripgrep where it is on PATH, else a regex over the binary read as Latin-1; 80
// characters of context, 20 matches), --types prints the d.ts. Exit 2 for an argument it does not know, 1 when no
// claude is on PATH.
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
      console.log(`${found.stdout ?? ""}`.split("\n").filter(Boolean).slice(0, MATCHES).join("\n"));
    } else {
      // No ripgrep: the binary read as Latin-1 text, searched with a regex.
      const text = readFileSync(claude).toString("latin1");
      let n = 0;
      for (const m of text.matchAll(new RegExp(pattern, "g"))) {
        const from = Math.max(0, m.index - CONTEXT);
        console.log(text.slice(from, m.index + m[0].length + CONTEXT).replace(/[^ -~]/g, "."));
        if (++n >= MATCHES) break;
      }
    }
  }
  return 0;
}

process.exitCode = main(process.argv.slice(2));
