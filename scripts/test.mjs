// `npm test`: the plugin's own suite, the repository's checks, the guards' Python tests and Biome's lint, run in turn,
// each to its end, so one run reports every failure. Exits 1 when any step fails.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
// Why: the PC-wide lock of claude-setup's lead plugin, so this suite never runs beside another whole run or a merge on
// the same PC (Doofess/claude-setup#480). It is installed only on the owner's PCs; elsewhere (CI) the run goes plainly.
const LOCK = join(homedir(), ".claude", "claude-setup-plugins", "lead", "scripts", "machine_lock.py");
const HELD = "LEAD_MACHINE_LOCK_HELD"; // set by the lock for the command it runs

function run(command, args) {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: "inherit" });
  if (result.error) console.error(`npm test: ${command} could not start: ${result.error.message}`);
  return result.status ?? 1;
}

/** The python that runs the guards' tests: `python` on Windows (where `python3` can be the Store's stub), else
 * `python3`, then `python`; null when none runs. */
function findPython() {
  const names = process.platform === "win32" ? ["python"] : ["python3", "python"];
  return names.find((name) => spawnSync(name, ["--version"], { stdio: "ignore" }).status === 0) ?? null;
}

// One lookup for both uses: the lock below, and the guards' tests (.claude/hooks stay Python, as the roster's hooks run
// them, Doofess/claude-setup#480), which run where python is.
const python = findPython();
const NO_PYTHON = "the guards' tests (tests/guards): no python on PATH";

const STEPS = [
  ["claude", ["plugin", "test", "plugin"]],
  [process.execPath, ["--test", "tests/*.test.mjs"]],
  ...(python ? [[python, ["-B", "-m", "unittest", "discover", "-s", join("tests", "guards")]]] : []),
  [process.execPath, [join("node_modules", "@biomejs", "biome", "bin", "biome"), "lint"]],
];

if (existsSync(LOCK) && !process.env[HELD]) {
  // Why stop: where the lock is installed, a run without it could overlap another whole run on this PC.
  if (!python) {
    console.error(`npm test: this PC's machine-wide lock (${LOCK}) needs python, and there is no python on PATH`);
    process.exit(1);
  }
  console.error(`npm test: under this PC's machine-wide lock (${LOCK})`);
  process.exit(run(python, ["-I", "-S", LOCK, process.execPath, import.meta.filename]));
}

const failed = STEPS.filter(([command, args]) => run(command, args) !== 0).map(([, args]) => args.join(" "));
if (!python) {
  // Where the guards' tests are the proof (CI), a run without python fails rather than skip them.
  console.error(`npm test: ${NO_PYTHON}, ${process.env.CI ? "a failure in CI" : "skipped here"}`);
  if (process.env.CI) failed.push(NO_PYTHON);
}
if (failed.length) {
  console.error(`npm test: FAILED: ${failed.join("; ")}`);
  process.exit(1);
}
console.error("npm test: OK");
