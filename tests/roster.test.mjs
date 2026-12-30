// The roster contract: the lead `better-tui` and its four agents in .claude/agents, written for this repository
// (Doofess/claude-setup#480, Doofess/claude-setup#486), and the lead's settings file.
//
// It pins promises, not wording: a name, a model, an allowlist, a preloaded skill that resolves, a guard that is wired,
// fails closed and carries its reason. What each lever does on the engine was proven by probes in Doofess/claude-setup
// (its roster test pins the same levers there); this test keeps the files from drifting away from what was proven.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname, "..");
const AGENTS = join(ROOT, ".claude", "agents");
const HOOKS = join(ROOT, ".claude", "hooks");
const PROJECT_PLUGIN = join(ROOT, ".claude", "plugin");

// The lead agent: the main session `lead` starts from the clone, outside the roster, the one agent file with the Agent
// tool. `lead` finds it as the one .claude/<name>-settings.json beside .claude/agents/<name>.md.
const LEAD = "better-tui";
const LEAD_SETTINGS = join(ROOT, ".claude", `${LEAD}-settings.json`);
const LIVE_CHECK = "dev:live-check"; // the project plugin `dev`'s skill
const TDD = "mattpocock-skills:tdd";
// Skills from outside this repository: Claude Code's built-in plugin-authoring and Matt Pocock's plugin.
const OUTSIDE_SKILLS = new Set(["plugin-authoring", TDD]);

const HOOK_COMMAND = 'python -I -S "$CLAUDE_PROJECT_DIR/.claude/hooks/';
const CHECK_EDIT = ["PostToolUse", "Edit|Write", "check_edit.py"];
// The builder's alone (Doofess/better-tui#98): Claude Code lists no changed file of the merger, whose shell works outside
// its own folder.
const CHECK_SCRIPTS = ["PostToolUse", "Bash", "check_edit.py"];
const guard = (profile) => ["PreToolUse", "Bash|PowerShell", `git_guard.py ${profile}`];
const NOTES = ["PreToolUse", "Write", 'notes_guard.py "C:/dev/agent-wiki/shared/notes/claude-code"'];

// The spec's roster (Doofess/claude-setup#480, "The new lead and roster"). mod-dev holds LSP, as an agent reaches a
// language server only with it in its tools (agent-wiki shared/claude-code-engine-facts.md, "Language servers").
const ROSTER = {
  "mod-dev": {
    model: "opus", effort: "high", tools: "Read, Edit, Write, Grep, Glob, Bash, Skill, LSP",
    skills: [TDD, "plugin-authoring"], hooks: [CHECK_EDIT, CHECK_SCRIPTS, guard("builder")], color: "purple",
  },
  "live-checker": {
    model: "sonnet", effort: "medium", tools: "Read, Write, Grep, Glob, Bash, PowerShell",
    skills: [LIVE_CHECK], hooks: [guard("scout")], color: "yellow",
  },
  "engine-scout": {
    model: "sonnet", effort: "medium", tools: "Read, Grep, Glob, Bash, PowerShell, WebFetch, WebSearch, Write",
    skills: [LIVE_CHECK], hooks: [NOTES, guard("scout")], color: "cyan",
  },
  // The merger edits code when it resolves a conflict, so its edits are checked as a builder's are.
  merger: {
    model: "sonnet", effort: "medium", tools: "Read, Edit, Grep, Glob, Bash",
    skills: [], hooks: [CHECK_EDIT, guard("merger")], color: "pink",
  },
};
const BUILDERS = ["mod-dev"];
// The agents that can run a demo: two preload the live check, and mod-dev holds the Skill tool, which loads it.
const DEMO_RUNNERS = ["mod-dev", "live-checker", "engine-scout"];
// Every key a roster file may use. permissionMode, background and initialPrompt do nothing for a subagent; memory would
// hand a scout Write and Edit and keep a second memory beside the wiki.
const KEYS = new Set(["name", "description", "model", "effort", "tools", "disallowedTools", "skills", "mcpServers",
  "hooks", "isolation", "maxTurns", "omitClaudeMd", "color"]);
// The colours the engine takes; red stays unused, as the mod draws errors in red.
const ENGINE_COLOURS = new Set(["blue", "green", "yellow", "purple", "orange", "pink", "cyan"]);
// The agents that load no CLAUDE.md (omitClaudeMd), each with its turn limit (maxTurns).
const TURN_LIMITS_WITHOUT_CLAUDE_MD = { "live-checker": "60", merger: "40" };

// The skillOverrides keys of Doofess/claude-setup's settings.json template at 025b929, which every PC's user settings
// carry. Both levels' overrides apply key by key, so the lead's file repeats none of them.
const TEMPLATE_OFF = ["docx", "pdf", "pptx", "xlsx", "docs", "dataviz", "computer-use", "anthropic-skills:deep-research",
  "claude-approvals", "fewer-permission-prompts", "artifact-design", "artifact-diagramming", "artifact-capabilities"];
// The skillOverrides keys of Doofess/claude-setup's own lead (.claude/claude-setup-settings.json) at 48ff06d; this
// repository's lead turns off the same and no more, by the owner's choice (Doofess/better-tui#9).
const LEAD_OFF = ["built-in-browser", "chrome-browser", "claude-api", "pre-merge-review"];
// The skills the lead's own flow uses, and the roster's preloads: none of them may be turned off.
const IN_USE = ["chief-of-staff", "code-review", "simplify", "plugin-authoring", "loop", "schedule"];
// What `install.ps1 -Check`'s Lead settings row in Doofess/claude-setup fails in a lead settings file.
const LEAD_SETTINGS_REFUSED = ["advisorModel", "autoMemoryDirectory"];
const LANGUAGE_SERVER = "typescript-lsp@claude-plugins-official";

/** An agent file's frontmatter text and body. */
function read(name) {
  const text = readFileSync(join(AGENTS, `${name}.md`), "utf8").replaceAll("\r\n", "\n");
  assert.ok(text.startsWith("---\n"), name);
  const end = text.indexOf("\n---\n", 4);
  return { front: text.slice(4, end), body: text.slice(end + 5) };
}

/** The frontmatter's top-level keys: a scalar keeps its text, a block (list or map) its lines. */
function top(front) {
  const keys = {};
  let current = null;
  for (const line of front.split("\n")) {
    const m = /^([A-Za-z]\w*):(?: (.*))?$/.exec(line);
    if (m) {
      current = m[1];
      keys[current] = m[2] ?? [];
    } else if (line.trim() && !line.trimStart().startsWith("#")) {
      keys[current].push(line);
    }
  }
  return keys;
}

const items = (block) => (Array.isArray(block) ? block.map((line) => line.trim().slice(2)) : []);

/** Each hook as { event, matcher, command, why (the comment line right above its matcher), onFailure }. */
function hooksOf(front) {
  const found = [];
  const lines = front.split("\n");
  let event = null;
  let matcher = null;
  let why = null;
  lines.forEach((line, i) => {
    let m = /^ {2}(\w+):$/.exec(line);
    if (m) event = m[1];
    m = /^ {4}- matcher: (.+)$/.exec(line);
    if (m) [matcher, why] = [m[1], lines[i - 1].trim()];
    m = /^ {10}command: (.+)$/.exec(line);
    if (m) found.push({ event, matcher, command: m[1], why, onFailure: undefined });
    m = /^ {10}onFailure: (.+)$/.exec(line);
    if (m) found.at(-1).onFailure = m[1];
  });
  return found;
}

const agents = () => Object.fromEntries(Object.keys(ROSTER).map((name) => {
  const { front, body } = read(name);
  return [name, { keys: top(front), front, body }];
}));

/** A preloaded skill's SKILL.md here (the project plugin's, as <its name>:<skill>), or null for one from elsewhere. */
function repoSkill(name) {
  const [plugin, skill] = name.includes(":") ? name.split(":") : [null, name];
  const manifest = JSON.parse(readFileSync(join(PROJECT_PLUGIN, ".claude-plugin", "plugin.json"), "utf8"));
  if (plugin !== manifest.name) return null;
  const path = join(PROJECT_PLUGIN, "skills", skill, "SKILL.md");
  return existsSync(path) ? path : null;
}

const settings = () => JSON.parse(readFileSync(LEAD_SETTINGS, "utf8"));

test("the roster is these four agents and the lead", () => {
  const files = readdirSync(AGENTS).filter((f) => f.endsWith(".md")).sort();
  assert.deepEqual(files, [...Object.keys(ROSTER), LEAD].map((n) => `${n}.md`).sort());
});

test("the lead is the main session `lead` starts, on Opus, with every tool and no guard", () => {
  // Doofess/claude-setup#480: the lead owns the repository and delegates; it pushes and writes to GitHub behind the
  // installed lead plugin's gate, so it carries no guard, and holds every tool (Agent among them).
  const { front, body } = read(LEAD);
  const keys = top(front);
  assert.equal(keys.name, LEAD);
  for (const token of ["main session", "`lead`"]) assert.ok(keys.description.includes(token), token);
  assert.ok(!keys.description.includes(": "), "an unquoted `: ` breaks the YAML");
  // Why no effort key: a main session started with --agent ignores it (2.1.336); the settings file sets the effort.
  assert.deepEqual(Object.keys(keys).sort(), ["description", "model", "name"]);
  assert.equal(keys.model, "opus");
  for (const pointer of ["`CLAUDE.md`", "`## The lead`"]) assert.ok(body.includes(pointer), pointer);
});

test("the lead's settings file is the one `lead` finds, and no plain session loads it", () => {
  const found = readdirSync(join(ROOT, ".claude")).filter((f) => f.endsWith("-settings.json"));
  assert.deepEqual(found, [`${LEAD}-settings.json`]);
  assert.equal(existsSync(join(ROOT, ".claude", "settings.json")), false);
  const s = settings();
  for (const key of LEAD_SETTINGS_REFUSED) assert.equal(s[key], undefined, key);
  assert.equal(s.env?.CLAUDE_CODE_PLUGIN_DIRS, undefined);
});

test("the lead runs at high effort and bases each worktree on its HEAD", () => {
  // effortLevel from a --settings file reaches an --agent main session, which ignores the agent's own effort key
  // (2.1.336); without worktree.baseRef an isolated agent starts at the default branch, not the integration tip.
  const s = settings();
  assert.equal(s.effortLevel, "high");
  assert.deepEqual(s.worktree, { baseRef: "head" });
});

test("the clone's local settings are ignored here and listed for the copy into each worktree Claude Code makes", () => {
  // Doofess/better-tui#8: that file holds autoMemoryDirectory, the shared memory, which a worktree's agents need too.
  // Only a gitignored file is copied. The files are read, not git asked: a PC's global ignore would answer for ours.
  for (const file of [".worktreeinclude", ".gitignore"]) {
    const lines = readFileSync(join(ROOT, file), "utf8").split(/\r?\n/);
    assert.ok(lines.includes(".claude/settings.local.json"), file);
  }
});

test("the TypeScript language server is on for the lead's sessions alone, and its builder holds the tool", () => {
  // Doofess/claude-setup#480: on for this repository only, through the lead's file (install.ps1 -Project installs it
  // at user scope, off there); a plugin set false here would drop Matt's tdd from mod-dev's preloads.
  assert.deepEqual(settings().enabledPlugins, { [LANGUAGE_SERVER]: true });
  assert.ok(ROSTER["mod-dev"].tools.split(", ").includes("LSP"));
});

test("the lead turns off the skills claude-setup's lead does, none the template turns off and none the flow uses", () => {
  const overrides = settings().skillOverrides;
  assert.deepEqual(Object.keys(overrides).sort(), LEAD_OFF);
  for (const [name, value] of Object.entries(overrides)) {
    assert.equal(value, "off", name);
    assert.ok(!TEMPLATE_OFF.includes(name), `${name} repeats a template key`);
    assert.ok(!IN_USE.includes(name), `${name} is in use`);
    assert.ok(!name.includes(":"), `${name}: no override reaches a plugin skill`);
  }
});

test("each agent has its name, description, model, effort, allowlist and colour", () => {
  for (const [name, { keys }] of Object.entries(agents())) {
    const want = ROSTER[name];
    assert.equal(keys.name, name);
    assert.deepEqual([keys.model, keys.effort, keys.tools], [want.model, want.effort, want.tools], name);
    assert.ok(keys.description.length > 60, name);
    assert.ok(!keys.description.includes(": "), `${name}: an unquoted \`: \` breaks the YAML`);
    assert.equal(keys.color, want.color, name);
    assert.ok(ENGINE_COLOURS.has(keys.color), name);
  }
});

test("no agent can spawn agents or uses an unproven key", () => {
  for (const [name, { keys }] of Object.entries(agents())) {
    assert.deepEqual(Object.keys(keys).filter((k) => !KEYS.has(k)), [], name);
    assert.ok(!keys.tools.split(", ").includes("Agent"), name);
    assert.equal(keys.mcpServers, undefined, `${name}: no MCP servers here (Doofess/claude-setup#480)`);
  }
});

test("the builder works in a worktree of its own and nobody else does", () => {
  for (const [name, { keys }] of Object.entries(agents())) {
    assert.equal(keys.isolation, BUILDERS.includes(name) ? "worktree" : undefined, name);
  }
});

test("the agents that need no rules file skip it, with a turn limit", () => {
  for (const [name, { keys }] of Object.entries(agents())) {
    assert.equal(keys.omitClaudeMd, name in TURN_LIMITS_WITHOUT_CLAUDE_MD ? "true" : undefined, name);
    assert.equal(keys.maxTurns, TURN_LIMITS_WITHOUT_CLAUDE_MD[name], name);
  }
});

test("preloaded skills are as approved and every one resolves", () => {
  for (const [name, { keys }] of Object.entries(agents())) {
    assert.deepEqual(items(keys.skills), ROSTER[name].skills, name);
    for (const skill of ROSTER[name].skills) assert.ok(repoSkill(skill) || OUTSIDE_SKILLS.has(skill), skill);
  }
  assert.match(readFileSync(repoSkill(LIVE_CHECK), "utf8"), /^---\r?\nname: live-check\r?\n/);
});

test("hooks are as approved and every hook script is wired", () => {
  const wired = new Set();
  for (const [name, { keys, front }] of Object.entries(agents())) {
    const found = hooksOf(front);
    const want = ROSTER[name].hooks;
    assert.equal("hooks" in keys, want.length > 0, name);
    assert.deepEqual(found.map((h) => [h.event, h.matcher]), want.map(([e, m]) => [e, m]), name);
    found.forEach((h, i) => {
      const script = want[i][2];
      // The lead checkout's copy, by its full path: a hook's cwd is the agent's own worktree.
      assert.equal(h.command, HOOK_COMMAND + script.replace(".py", '.py"'), name);
      assert.ok(existsSync(join(HOOKS, script.split(" ")[0])), script);
      wired.add(script.split(" ")[0]);
    });
  }
  // A hook script no agent wires guards nothing, so a retired guard leaves with its wiring.
  assert.deepEqual(readdirSync(HOOKS).filter((f) => f.endsWith(".py")).sort(), [...wired].sort());
});

test("every guard fails closed and every hook carries its reason", () => {
  // A PreToolUse hook that cannot run (no python, a syntax error) lets the call run; onFailure: block refuses it. The
  // PostToolUse edit check is advice, so it has none.
  for (const [name, { front, body }] of Object.entries(agents())) {
    for (const h of hooksOf(front)) {
      assert.equal(h.onFailure, h.event === "PreToolUse" ? "block" : undefined, `${name}: ${h.command}`);
      assert.match(h.why, /^# Why: .{30,}/, `${name}: ${h.command}`);
    }
    if (front.includes("onFailure")) assert.match(front, /# Why: .*onFailure.{30,}/, name);
    assert.ok(body.includes("\n## Guards\n"), name);
  }
});

test("every agent with a shell carries a git guard", () => {
  // A shell can push or write to GitHub; each role's profile (builder, merger, scout) says what it may do.
  for (const [name, { keys, front }] of Object.entries(agents())) {
    if (!keys.tools.split(", ").some((t) => t === "Bash" || t === "PowerShell")) continue;
    const guards = hooksOf(front).filter((h) => h.command.startsWith(`${HOOK_COMMAND}git_guard.py" `));
    assert.deepEqual(guards.map((h) => h.matcher), ["Bash|PowerShell"], name);
    assert.ok(["builder", "merger", "scout"].includes(guards[0].command.split(" ").at(-1)), name);
  }
});

test("the scout's notes go to the wiki clone, outside the repository", () => {
  const { front, body } = read("engine-scout");
  assert.ok(front.includes('notes_guard.py" "C:/dev/agent-wiki/shared/notes/claude-code"'));
  assert.ok(body.includes("C:\\dev\\agent-wiki\\shared\\notes\\claude-code\\"));
});

test("every agent stops only processes it started, by their PID", () => {
  // Any shell can end the window host or the owner's own session; the agents that can run a demo stop it only through
  // the stop script, as the live check says too.
  const skill = readFileSync(repoSkill(LIVE_CHECK), "utf8");
  const docs = { "live-check skill": skill, ...Object.fromEntries(Object.entries(agents()).map(([n, a]) => [n, a.body])) };
  for (const [name, text] of Object.entries(docs)) {
    const lines = text.split("\n").filter((l) => l.includes("Stop only processes you started yourself, by their PID"));
    assert.equal(lines.length, 1, name);
    for (const token of ["Never stop `claude.exe`, `WindowsTerminal.exe`, OpenConsole or conhost",
      "never use a port killer (`kill-port`, `fkill`)",
      "Windows Terminal hosts every window and the user's own session is a `claude.exe`"]) {
      assert.ok(lines[0].includes(token), `${name}: ${token}`);
    }
    const demo = DEMO_RUNNERS.includes(name) || name === "live-check skill";
    assert.equal(lines[0].includes("`stop-demo.ps1` with its literal token"), demo, name);
  }
});

test("the builder and the merger run the whole suite and the three validates", () => {
  // Doofess/claude-setup#480: one command, `npm test`, the builder's standing seam; the validates beside it.
  for (const name of ["mod-dev", "merger"]) {
    const { body } = read(name);
    for (const command of ["npm ci", "npm test", "claude plugin validate --strict plugin",
      "claude plugin validate --strict .", "claude plugin validate --strict .claude/plugin"]) {
      assert.ok(body.includes(command), `${name}: ${command}`);
    }
  }
});

test("CLAUDE.md names every agent and every guard script", () => {
  const text = readFileSync(join(ROOT, "CLAUDE.md"), "utf8");
  for (const name of [LEAD, ...Object.keys(ROSTER)]) assert.ok(text.includes(`\`${name}\``), name);
  for (const script of readdirSync(HOOKS).filter((f) => f.endsWith(".py"))) assert.ok(text.includes(script), script);
  assert.ok(text.includes(`.claude/${LEAD}-settings.json`));
});
