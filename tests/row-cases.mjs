// The one list of awkward cases for the status bar's two rows (Doofess/better-tui#90, the owner's Q172): every sweep over
// the widths, and `scripts/rows.mjs`, draws from it, so a value added here is met by all of them. Twice a fault passed
// every sweep because the sweeps held one value of what varies: one cache percentage, one model name.
//
// A value has a `name`, the figures it gives the bar (`data`, a part of `BarData`) and what the rows say of it (`says`),
// spelled out here and never worked out by the plugin.

export const NOW = 1_700_000_000_000;
const MINUTE = 60_000;
const [HOUR, DAY] = [60 * MINUTE, 24 * 60 * MINUTE];
/** Half a minute past the whole one, as a time is cut to whole minutes. */
const inTime = (ms) => NOW + ms + MINUTE / 2;

const model = (name, id, label, ...shorter) => ({ name, data: { model: { id, label } }, says: [label, ...shorter] });
const effort = (level) => ({ name: level ?? "none", data: level === undefined ? {} : { effort: level }, says: level });
const cache = (name, left, ttl, says) => ({ name, data: left === undefined ? {} : { cache: { expiresAt: NOW + left, ttl, isWarm: left > 0 } }, says });
/** The plan windows, the 5-hour one first: each its percentage, the ms until its reset (undefined: Claude Code says none) and what the rows say of the two. */
const plans = (name, five, seven) => {
  const windows = [["five_hour", "5H", five], ["seven_day", "7D", seven]].filter(([, , window]) => window !== undefined);
  return {
    name,
    data: { plans: Object.fromEntries(windows.map(([key, , [percent, left]]) => [key, { percent, ...(left === undefined ? {} : { resetsAt: left < 0 ? NOW + left : inTime(left) }) }])) },
    says: Object.fromEntries(windows.map(([, title, [percent, left, time]]) => [title, { percent: `${left < 0 ? 0 : percent}%`, time }])),
  };
};
const branch = (name, text) => ({ name, data: text === undefined ? {} : { branch: text }, says: text });
/** What the number of a pull request or a merge request stands behind, and what it goes after in its link, by the repo's host. */
const NUMBERS = { github: ["#", (path) => `https://github.com/${path}/pull/`], gitlab: ["!", (path) => `https://gitlab.com/${path}/-/merge_requests/`] };
/**
 * A repo by its host, and the names it is drawn by before its last form, the longest first. On GitHub and GitLab the number with
 * the host's own `mark` is a link (Doofess/better-tui#143); any other, and one with no repo, is none.
 */
const repo = (name, kind, path, ...says) => {
  if (kind === undefined) return { name, data: {}, says: undefined };
  const [mark, before] = NUMBERS[kind] ?? [];
  return { name, data: { repo: { kind, path }, ...(mark === undefined ? {} : { badgeLinks: { [mark]: before(path) } }) }, says: { kind, mark, names: [path, ...says] } };
};
const cost = (dollars) => ({ name: dollars.toFixed(2), data: { cost: dollars }, says: dollars.toFixed(2) });
const session = (says, ms) => ({ name: says, data: { startedAt: NOW - ms }, says });
const context = (tokens, limit, ...says) => ({ name: says.join("/"), data: { tokens, limit, window: limit + 33_000 }, says });

/** What varies in the figures, the first value of each the everyday one. */
export const VALUES = {
  model: [
    model("Opus", "claude-opus-5-6", "Opus 5.6"),
    model("Sonnet", "claude-sonnet-5-6", "Sonnet 5.6"),
    model("Haiku", "claude-haiku-5-5", "Haiku 5.5"),
    model("Fable", "claude-fable-5-2", "Fable 5.2"),
    model("Mythos", "claude-mythos-5", "Mythos 5"),
    // An id is the name until Claude Code says the model's, and the second row may shorten it (Doofess/better-tui#85).
    model("id", "claude-sonnet-5-6", "claude-sonnet-5-6", "claude-sonnet-5…"),
    model("long-id", "us.anthropic.claude-opus-5-6-20261001-v1:0", "us.anthropic.claude-opus-5-6-20261001-v1:0", "claude-opus-5-6-20261001-v1:0", "claude-opus-5-6…"),
  ],
  effort: [effort("high"), effort("max"), effort("xhigh"), effort("medium"), effort(undefined)],
  cache: [
    cache("62", 37.25 * MINUTE, HOUR, { percent: "62%", time: "→ 37m" }),
    cache("100", 59.75 * MINUTE, HOUR, { percent: "100%", time: "→ 59m" }),
    cache("100-of-5m", 4.99 * MINUTE, 5 * MINUTE, { percent: "100%", time: "→ 4m" }),
    cache("1", 0.6 * MINUTE, HOUR, { percent: "1%", time: "→now" }),
    cache("0", -1, HOUR, { percent: "0%" }),
    cache("none"),
  ],
  plans: [
    plans("two-low", [4, 2 * HOUR + 10 * MINUTE, "→ 2h10m"], [20, 6 * DAY, "→ 6d"]),
    plans("two-full", [100, 4 * HOUR + 59 * MINUTE, "→ 4h59m"], [96, 3 * DAY + 14 * HOUR, "→ 3d14h"]),
    plans("two-reset", [62, -MINUTE], [37, -MINUTE]),
    plans("one-low", undefined, [3, 5 * DAY + 3 * HOUR, "→ 5d3h"]),
    plans("one-full", undefined, [100, 19 * MINUTE, "→ 19m"]),
    plans("five-alone-no-time", [20, undefined]),
    plans("none"),
  ],
  branch: [
    branch("short", "main"),
    branch("long", "worktree-agent-ae6698831d44487a6"),
    branch("middle", "worktree-spec-73"),
    branch("wide", "修复登录页面的错误"),
    branch("detached", "2622360"),
    branch("none"),
  ],
  repo: [
    repo("GitHub", "github", "Doofess/better-tui", "better-tui"),
    repo("GitLab", "gitlab", "a/b", "b"),
    repo("GitLab-deep", "gitlab", "group/sub/tool", "tool"),
    repo("other", "other", "team/website", "website"),
    repo("none"),
  ],
  cost: [cost(0.42), cost(12.34), cost(123.45), cost(1234.56), cost(0)],
  session: [session("10m", 10 * MINUTE), session("0m", 0), session("2h5m", 2 * HOUR + 5 * MINUTE), session("1h33m", 93 * MINUTE)],
  context: [context(35_000, 367_000, "35k", "367k"), context(0, 267_000, "0", "267k"), context(950, 267_000, "950", "267k"), context(125_000, 267_000, "125k", "267k"), context(1_240_000, 1_967_000, "1.2M", "2M")],
};

/** How the rows are drawn: every icon set in colour, and no colour, with the cells of a set's icon and the blank ones after it. */
export const DRAWN = {
  nerd: { set: "nerd", isColoured: true, icon: 2 },
  symbols: { set: "symbols", isColoured: true, icon: 2 },
  linux: { set: "linux", isColoured: true, icon: 3 },
  vscodeWindows: { set: "vscodeWindows", isColoured: true, icon: 3 },
  words: { set: "words", isColoured: true, icon: 2 },
  nocolour: { set: "symbols", isColoured: false, icon: 2 },
};

/** The cells of each mode's label, its ` · ` among them (measured on 2.1.358: `LABEL_CELLS` in plugin/hooks/register.tsx). */
export const LABELS = { bypassPermissions: 27, acceptEdits: 21, default: 19, auto: 18, dontAsk: 18, plan: 17 };

/**
 * What the second row opens with, `behind` a mode's label: the hint alone, which leaves the shield, but in the default
 * mode, which has none; a background shell's pill, which a shield never precedes; the pull request's badge; or both.
 */
export const BEHIND = {
  hint: (shield) => shield.trimEnd(),
  shell: () => "1 shell",
  badge: (shield, badge) => `${shield}${badge}`,
  both: (_, badge) => `${badge} · 1 shell`,
};

/**
 * A text of the hint line with the number in it as the link it is in a `repo` (Doofess/better-tui#143): behind the `web` icon,
 * with a `blank` at each end or none. One that is no link there stays as Claude Code has it.
 */
const withLink = (text, repo, web, blank = "") => text.replace(/[PM]R ([#!])(\d+)/, (words, mark, number) => (repo?.mark === mark ? `${blank}${web}${mark}${number}${blank}` : words));

/**
 * Every hint line, in each mode and with each thing it may hold, for a set's `shield` (its icon and the cells after it) and a
 * repo. The number stands in Claude Code's words, whose cells the pieces are laid out after where it is a link too.
 */
export const hintLines = (shield, repo) =>
  Object.entries(LABELS).flatMap(([mode, label]) =>
    Object.entries(BEHIND).map(([behind, front]) => ({ mode, behind, label, front: front(mode === "default" ? "" : shield, repo?.kind === "gitlab" ? "MR !1" : "PR #55") })),
  );

const CYCLE = "(shift+tab to cycle)";
const [ONE, TWO, MANY] = ["← 1 agent", "← 2 agents", "← 99+ agents"];

/**
 * Claude Code's hints whole (Doofess/better-tui#92), as 2.1.358 hands them: each with what a row with a piece of the bar
 * `keeps` of it, and the waiting count in it (`count`). Observed (agent-wiki
 * shared/notes/claude-code/2026-12-29-hint-line-agent-count-2.1.358.md, "Strings", and 2026-12-27-hint-line-hint-strings-and-pills-2.1.358.md,
 * section 1), but for those after `Not observed`: `99+` is the docs', `1 done` that of the note's one finished session, the badge
 * is as on 2.1.310, GitLab's as shared/notes/claude-code/2026-12-28-gitlab-mr-badge-2.1.358.md has it, and the part the plugin
 * does not know is made up.
 */
export const HINTS = [
  [`${CYCLE} · ← for agents`, ""],
  [`${CYCLE} · ${ONE}`, "", ONE],
  [`${CYCLE} · ${TWO}`, "", TWO],
  [`${CYCLE} · ← 2 done`, ""],
  [`${CYCLE} · esc to interrupt · ${TWO}`, "", TWO],
  [`${CYCLE} · /tasks to see subagents · ${ONE}`, "", ONE],
  [`${CYCLE} · /tasks to see subagents · esc to interrupt · ${ONE}`, "", ONE],
  [`1 shell · ${TWO} · ↓ to manage`, "1 shell", TWO],
  [`1 shell · ${ONE} · ↓ to manage`, "1 shell", ONE],
  [`1 shell · esc to interrupt · ${TWO} · ↓ to manage`, "1 shell", TWO],
  [`1 shell · /tasks to see subagents · esc to interrupt · ${ONE} · ↓ to manage`, "1 shell", ONE],
  [`2 background tasks · esc to interrupt · ${ONE} · ↓ to manage`, "2 background tasks", ONE],
  [`${CYCLE} · esc to interrupt · ← for agents`, ""],
  [`1 shell · /tasks to see subagents · ${ONE} · ↓ to manage`, "1 shell", ONE],
  [`2 background tasks · ${ONE} · ↓ to manage`, "2 background tasks", ONE],
  ["← for agents", ""],
  [ONE, "", ONE],
  [TWO, "", TWO],
  ["esc to interrupt · ← for agents", ""],
  [`esc to interrupt · ${TWO}`, "", TWO],
  [`esc to interrupt · ${TWO} · ↓ to manage`, "", TWO],
  [`${TWO} · ↓ to manage`, "", TWO],
  [`/tasks to see subagents · ${TWO}`, "", TWO],
  [`/tasks to see subagents · ${TWO} · ↓ to manage`, "", TWO],
  [`/tasks to see subagents · esc to interrupt · ${TWO} · ↓ to manage`, "", TWO],
  [`${CYCLE} · esc to interrupt · ${ONE}`, "", ONE],
  [`${CYCLE} · /tasks to see subagents`, ""],
  [`${CYCLE} · /tasks to see subagents · esc to interrupt`, ""],
  [`1 shell · esc to interrupt · ${ONE} · ↓ to manage`, "1 shell", ONE],
  ["/tasks to see subagents", ""],
  // The note of 2026-12-27.
  [CYCLE, ""],
  [`${CYCLE} · esc to interrupt`, ""],
  ["1 shell · ↓ to manage", "1 shell"],
  ["1 shell · esc to interrupt · ↓ to manage", "1 shell"],
  [`${CYCLE} · ↓ to manage`, ""],
  [`${CYCLE} · esc to interrupt · ↓ to manage`, ""],
  ["2 background tasks · ↓ to manage", "2 background tasks"],
  [`${CYCLE} · ctrl+t to hide tasks`, ""],
  [`${CYCLE} · esc to interrupt · ctrl+t to show tasks`, ""],
  ["", ""],
  ["? for shortcuts", ""],
  ["? for shortcuts · ← for agents", ""],
  ["esc to interrupt", ""],
  ["↓ to manage", ""],
  // Not observed.
  [MANY, "", MANY],
  [`${CYCLE} · ← 1 done`, ""],
  [`${CYCLE} · PR #55 · ${TWO}`, "PR #55", TWO],
  [`PR #55 · 1 shell · ${MANY} · ↓ to manage`, "PR #55 · 1 shell", MANY],
  [`${CYCLE} · esc to interrupt · ◉ cloud · ${TWO}`, "◉ cloud", TWO],
  [`1 shell · ◉ cloud · ${ONE} · ↓ to manage`, "1 shell · ◉ cloud", ONE],
  ["← for agents · ◉ cloud", "◉ cloud"],
  [`${CYCLE} · PR #55`, "PR #55"],
  [`${CYCLE} · MR !1`, "MR !1"],
  [`${CYCLE} · MR !1 · ${TWO}`, "MR !1", TWO],
  [`MR !1 · 1 shell · ${ONE} · ↓ to manage`, "MR !1 · 1 shell", ONE],
  ["PR #12345", "PR #12345"],
].map(([hint, keeps, count]) => ({ hint, keeps, count }));

/** The modes a hint stands in: the cycle one in all but the default mode, one with a pill in every mode, and any other in the default one. */
const modesOf = (hint) => Object.keys(LABELS).filter((mode) => (hint.startsWith(CYCLE) ? mode !== "default" : mode === "default" || /^(?:[PM]R [#!]\d+ · )?\d+ (?:shell|background)/.test(hint)));

/**
 * The hint lines for the case at `index` of a sweep, each hint with the `mode` it stands in, its `label` cells and what the row
 * opens with before its count (`front`, a number in Claude Code's words), for a set's `shield` and `web` icon and a repo: some of
 * the hints, others for the next case and in another mode, so that a sweep meets each at every width; with no `index` every
 * hint in every mode. `linkIn` is a text of it with the number as the link it is there (`withLink`).
 */
export const hintForms = ({ shield, web }, repo, index) =>
  HINTS.flatMap(({ hint, keeps, count }, at) => {
    const modes = modesOf(hint);
    if (index !== undefined && at % EVERY !== index % EVERY) return [];
    return (index === undefined ? modes : [modes[Math.floor(index / EVERY) % modes.length]]).map((mode) => {
      const front = hint.startsWith(CYCLE) ? (keeps === "" ? shield.trimEnd() : `${shield}${keeps}`) : keeps;
      return { hint, keeps, count, mode, label: LABELS[mode], front, linkIn: (text, blank) => withLink(text, repo, web, blank), shield: hint.startsWith(CYCLE) ? shield : "" };
    });
  });

/** A case of a sweep takes each hint this many apart. */
const EVERY = 8;

/** One case: a value of each kind, as `{ model: "Sonnet", cache: "100" }`, the everyday one where it names none; `data` is what `layout` takes. */
export function caseOf(names = {}) {
  const values = Object.fromEntries(
    Object.entries(VALUES).map(([kind, all]) => {
      const value = names[kind] === undefined ? all[0] : all.find(({ name }) => name === names[kind]);
      if (value === undefined) throw new Error(`no ${kind} "${names[kind]}": ${all.map(({ name }) => name).join(", ")}`);
      return [kind, value];
    }),
  );
  return {
    name: Object.entries(values).map(([kind, { name }]) => `${kind} ${name}`).join(", "),
    names: Object.fromEntries(Object.entries(values).map(([kind, { name }]) => [kind, name])),
    data: Object.assign({ now: NOW }, ...Object.values(values).map(({ data }) => data)),
    says: Object.fromEntries(Object.entries(values).map(([kind, { says }]) => [kind, says])),
  };
}

/**
 * The cases a way of drawing is swept with: few enough to draw at every width and behind every hint line, and between them
 * every value of one kind beside every value of another. Each case starts from a pair not met yet and takes, kind by kind,
 * the value that meets the most new ones, so it is the same list on every run. A way of drawing starts at a value of its
 * own (`turn`), so that the six lists hold different threes.
 */
export function casesFor(drawn) {
  const turn = Object.keys(DRAWN).indexOf(drawn);
  const kinds = Object.keys(VALUES);
  const names = Object.fromEntries(kinds.map((kind) => [kind, VALUES[kind].map((_, i, all) => all[(i + turn) % all.length].name)]));
  const pair = (kind, name, other, otherName) => (kinds.indexOf(kind) < kinds.indexOf(other) ? `${kind} ${name}, ${other} ${otherName}` : `${other} ${otherName}, ${kind} ${name}`);
  const left = new Map(kinds.flatMap((kind, i) => kinds.slice(i + 1).flatMap((other) => names[kind].flatMap((name) => names[other].map((otherName) => [pair(kind, name, other, otherName), { [kind]: name, [other]: otherName }])))));
  const cases = [];

  while (left.size > 0) {
    const chosen = { ...left.values().next().value };
    const news = (kind, name) => Object.entries(chosen).filter(([other, otherName]) => left.has(pair(kind, name, other, otherName))).length;

    for (const kind of kinds.filter((kind) => !(kind in chosen))) {
      // The value fewest cases have so far where two meet as many, so that none is worn out.
      const uses = (name) => cases.filter((one) => one[kind] === name).length;
      chosen[kind] = names[kind].toSorted((a, b) => news(kind, b) - news(kind, a) || uses(a) - uses(b))[0];
    }

    for (const [i, kind] of kinds.entries()) for (const other of kinds.slice(i + 1)) left.delete(pair(kind, chosen[kind], other, chosen[other]));
    cases.push(chosen);
  }

  return cases.map(caseOf);
}
