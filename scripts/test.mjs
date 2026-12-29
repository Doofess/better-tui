// `npm test`: the plugin's own suite, the repository's checks, the guards' Python tests and Biome's lint, run in turn,
// each to its end, so one run reports every failure. Exits 1 when any step fails.
// `npm test -- <name>`: one test file of the plugin's suite by itself, `links` for plugin/tests/links.test.tsx.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";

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

const TEST_FILE = /\.test\.tsx?$/;

/** Run one test file of the plugin's suite, `names` holding its name alone (`links`); its exit code. */
function runOneFile(names) {
  const files = readdirSync(join(ROOT, "plugin", "tests")).filter((f) => TEST_FILE.test(f));
  const file = files.find((f) => names.length === 1 && f.replace(TEST_FILE, "") === names[0]);
  if (!file) {
    const known = files.map((f) => f.replace(TEST_FILE, "")).join(", ");
    console.error(`npm test: "${names.join(" ")}" is no test file of plugin/tests; name one of: ${known}`);
    return 1;
  }
  // `claude plugin test` runs every test file under a folder, so the plugin is copied without the others.
  const copy = mkdtempSync(join(tmpdir(), "better-tui-test-"));
  let status;
  try {
    const wanted = (path) => !TEST_FILE.test(path) || basename(path) === file;
    cpSync(join(ROOT, "plugin"), copy, { recursive: true, filter: wanted });
    status = run("claude", ["plugin", "test", copy]);
  } finally {
    rmSync(copy, { recursive: true, force: true, maxRetries: 5 });
  }
  // Never `npm test: OK` or `npm test: FAILED:`, which stand for a whole run.
  console.error(`npm test: one file only, ${file}: ${status === 0 ? "passed" : "failed"}`);
  return status;
}

// Before the lock: one file is no whole run, so it waits for none.
if (process.argv.length > 2) process.exit(runOneFile(process.argv.slice(2)));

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
