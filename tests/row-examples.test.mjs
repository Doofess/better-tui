// Rows of the status bar's second row spelled out whole, and `placeRow` and `fitPieces` on pieces made by hand, in Node and
// with no session (Doofess/better-tui#90). The first six rows are drawn in a session too, in Claude Code's own runtime, by
// plugin/tests/overflow.test.tsx: what Node draws is what that draws.
import assert from "node:assert/strict";
import { test } from "node:test";
import { caseOf, DRAWN, LABELS, NOW } from "./row-cases.mjs";
import { HINT_X, rowsAt, textOf, UNKNOWN } from "./rows.mjs";

const { barOf, rowOf, lineOf, tailOf, placeRow, fitPieces } = await rowsAt();

const MINUTE = 60_000;
const [HOUR, DAY] = [60 * MINUTE, 24 * 60 * MINUTE];
const SHIELD = "\u{F0BC5}";
/** A plan window `ms` from its reset, and half a minute, as a time is cut to whole minutes. */
const plan = (percent, ms) => ({ percent, resetsAt: NOW + ms + MINUTE / 2 });
const cache = (left) => ({ expiresAt: NOW + left, ttl: HOUR, isWarm: true });

/** Two sessions: one an hour and a half in, one ten minutes in, both on `main` of this repo with two plan windows. */
const LATE = {
  now: NOW, repo: { kind: "github", path: "Doofess/better-tui" }, branch: "main", model: { id: "claude-opus-5-6", label: "Opus 5.6" }, effort: "high",
  tokens: 125_000, window: 300_000, limit: 267_000, cost: 1.23, startedAt: NOW - 93 * MINUTE, cache: cache(37.25 * MINUTE),
  plans: { five_hour: plan(23, 2 * HOUR + 10 * MINUTE), seven_day: plan(20, 5 * DAY + 3 * HOUR) },
};
const EARLY = {
  ...LATE, tokens: 35_000, limit: 367_000, cost: 0.42, startedAt: NOW - 10 * MINUTE, cache: cache(59.75 * MINUTE),
  plans: { five_hour: plan(62, 2 * HOUR + 10 * MINUTE), seven_day: plan(37, 2 * DAY + 6 * HOUR) },
};
const alone = (percent, ms) => ({ plans: { seven_day: plan(percent, ms) } });
const LONG_BRANCH = "feat-cache-meter-second-row";
const [NO_REPO, GITLAB] = [{ repo: undefined }, { repo: { kind: "gitlab", path: "Doofess/better-tui" } }];
/** As on a GitLab branch just started, with no effort known and no cache. */
const FRESH = { ...EARLY, ...GITLAB, tokens: 34_000, cost: 0.05, startedAt: NOW, plans: {}, effort: undefined, cache: undefined };

for (const [name, set, columns, mode, front, data, bar, row] of [
  // Drawn in a session too.
  [
    "the 5-hour meter stays on the bar, the 7-day one right under it", "symbols", 98, "bypassPermissions", "⛊", LATE,
    "⚷ better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 125k/267k │ ◷ 5H █████ → 2h10m   ◴ 1h33m",
    "⛊          ↻ Cache █████   62% → 37m │ ▦ 7D █████ → 5d3h    $ 1.23",
  ],
  [
    "with a long branch the 5-hour meter has the place under the context meter, and the cache meter none", "symbols", 98, "bypassPermissions", "⛊", { ...LATE, ...NO_REPO, branch: LONG_BRANCH },
    "☍ feat-cache-meter-second-row │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 125k/267k                ◴ 1h33m",
    "⛊    ↻ Cache 62%      ◷ 5H █████ → 2h10m  ▦ 7D 20% → 5d3h │ $ 1.23",
  ],
  [
    "the cache meter's percentage stands under the amount, a blank cell before the 7-day meter", "symbols", 98, "dontAsk", "⛊", EARLY,
    "⚷ better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 35k/367k │ ◷ 5H █████ → 2h10m     ◴ 10m",
    "⛊                   ↻ Cache █████   100% → 59m ▦ 7D █████ → 2d6h      $ 0.42",
  ],
  [
    "the 5-hour meter stands icon under the model's icon, a blank cell before the 7-day one's blocks", "symbols", 80, "dontAsk", "⛊", EARLY,
    "⚷ better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 35k/367k        ◴ 10m",
    "⛊     ◷ 5H 62% → 2h10m ▦ 7D █████ → 2d6h            $ 0.42",
  ],
  [
    "the 5-hour meter stands left of the 7-day one, which gives up its icon for the blocks", "nerd", 70, "dontAsk", SHIELD, EARLY,
    "\u{F09B} │ \u{E0A0} main │ \u{F06A9} Opus 5.6 \u{F0E7} high │ \u{F1C0} █████ → 35k/367k         \u{F0150} 10m",
    `${SHIELD}  \u{F017} 5H 62% │ 7D █████ → 2d6h             $ 0.42`,
  ],
  [
    "the 7-day meter stands icon under the context meter's arrow and text under its amount", "symbols", 60, "dontAsk", "⛊", EARLY,
    "Git │ ☍ main │ ✻ Opus 5.6 │ ≡ █████ → 35k/367k    ◴ 10m",
    "⛊   ◷ 5H 62%      ▦ 7D 37%      $ 0.42",
  ],

  // What the lead settled of the three places where Doofess/better-tui#85's rules collide (2026-12-29): a plan meter that has
  // no other place takes two blank cells before the cost, not a separator's three; and it stands under whichever blocks leave
  // it its icon, the 5-hour meter's here.
  [
    "two blank cells stand before the cost, where the 7-day meter has no other place", "nerd", 66, "default", "1 shell", { ...LATE, ...NO_REPO, tokens: 35_000, limit: 367_000, cost: 0.42, startedAt: EARLY.startedAt },
    "\u{E0A0} main │ \u{F06A9} Opus 5.6 \u{F0E7} high │ \u{F1C0} █████ → 35k/367k         \u{F0150} 10m",
    "1 shell  5H █████ → 2h10m  \u{F073} 7D 20%  $ 0.42",
  ],
  [
    "a separator stands there, where the 7-day meter has room for it", "nerd", 70, "default", "1 shell", { ...LATE, ...NO_REPO, tokens: 35_000, limit: 367_000, cost: 0.42, startedAt: EARLY.startedAt },
    "\u{E0A0} main │ \u{F06A9} Opus 5.6 \u{F0E7} high │ \u{F1C0} █████ → 35k/367k             \u{F0150} 10m",
    "1 shell  5H █████ → 2h10m     \u{F073} 7D 20% │ $ 0.42",
  ],
  [
    "the 7-day meter keeps its icon under the 5-hour one, where it has no place for it under the context meter", "nerd", 99, "default", "1 shell", { ...LATE, ...NO_REPO, tokens: 35_000, limit: 367_000, cost: 0.42, startedAt: EARLY.startedAt, cache: undefined },
    "\u{E0A0} main │ \u{F06A9} Opus 5.6 \u{F0E7} high │ \u{F1C0} █████ → 35k/367k │ \u{F017} 5H █████ → 2h10m                     \u{F0150} 10m",
    "1 shell                        \u{F073} 7D █████ → 5d3h                      $ 0.42",
  ],

  // One blank cell before a model under the amount is enough, where one cell off reads as a mistake (Doofess/better-tui#84's
  // live check, 2026-12-29): a GitLab repo behind a badge, and a plan meter under the context meter's blocks that Claude Code
  // gives no reset time, so its blocks are the piece's last cells.
  [
    "the model stands under the amount one cell after a badge", "nerd", 48, "dontAsk", "MR !1", { ...FRESH, branch: "mr-test" },
    "\u{F296} │ \u{E0A0} mr-test │ \u{F1C0} █████ → 34k/367k    \u{F0150} 0m", "MR !1 \u{F06A9} Opus 5.6    $ 0.05",
  ],
  [
    "the model stands under the amount behind a badge", "symbols", 48, "dontAsk", "MR !1", { ...FRESH, branch: "mr-test" },
    "Git │ ☍ mr-test │ ≡ █████ → 34k/367k  ◴ 0m", "MR !1   ✻ Opus 5.6  $ 0.05",
  ],
  [
    "the model stands under the amount one cell after a meter", "nerd", 53, "dontAsk", "", { ...FRESH, branch: "mr-test-one", plans: { five_hour: { percent: 20 } } },
    "\u{F296} │ \u{E0A0} mr-test-one │ \u{F1C0} █████ → 34k/367k     \u{F0150} 0m", " 5H █████ \u{F06A9} Opus 5.6     $ 0.05",
  ],

  // The review of pull request 78: a piece that fits in the lined-up row with one blank cell on either side is there. A plan
  // meter comes in before the effort, and the place under the context meter's blocks is filled where a plan meter fits there
  // without its icon.
  [
    "a plan meter stands in the cells the effort had", "nerd", 53, "dontAsk", SHIELD, { ...EARLY, ...alone(36, 2 * DAY + 7 * HOUR) },
    "\u{F09B} │ \u{E0A0} main │ \u{F1C0} █████ → 35k/367k            \u{F0150} 10m", `${SHIELD}  \u{F073} 7D 36%  \u{F06A9} Opus 5.6  $ 0.42`,
  ],
  [
    "and in as many a cell narrower", "nerd", 52, "dontAsk", SHIELD, { ...EARLY, ...alone(36, 2 * DAY + 7 * HOUR) },
    "\u{F09B} │ \u{E0A0} main │ \u{F1C0} █████ → 35k/367k           \u{F0150} 10m", `${SHIELD}  \u{F073} 7D 36% \u{F06A9} Opus 5.6  $ 0.42`,
  ],
  [
    "the cache meter says its name, three cells too few for its time", "symbols", 86, "default", "", { ...EARLY, branch: "worktree-spec-73" },
    "⚷ better-tui │ ☍ worktree-spec-73 │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 35k/367k  ◴ 10m", "↻ Cache 100%     ◷ 5H 62% → 2h10m ▦ 7D █████ → 2d6h      $ 0.42",
  ],
  [
    "the cache meter stands in line, a blank cell before the 5-hour one", "symbols", 93, "dontAsk", "⛊", { ...EARLY, branch: "worktree-spec-73" },
    "⚷ better-tui │ ☍ worktree-spec-73 │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 35k/367k         ◴ 10m", "⛊    ↻ Cache 100% ◷ 5H 62% → 2h10m ▦ 7D █████ → 2d6h             $ 0.42",
  ],
  [
    "the 7-day meter stands under the context meter without its icon", "linux", 67, "default", "MR !1", EARLY,
    "Git │ main │ ✻  Opus 5.6 ↯  high │ ≡  █████ → 35k/367k  ◴  10m", "MR !1 ◷  5H 62% 7D █████ → 2d6h      $  0.42",
  ],
  [
    "and has its time there, where it had it without blocks", "linux", 73, "default", "MR !1", EARLY,
    "Git │ main │ ✻  Opus 5.6 ↯  high │ ≡  █████ → 35k/367k        ◴  10m", "MR !1 ◷  5H 62% 7D █████ → 2d6h            $  0.42",
  ],
  [
    "the model stands two blank cells before the cost, where it has no other place", "nerd", 47, "dontAsk", "MR !1", { ...EARLY, ...alone(36, 2 * DAY + 7 * HOUR) },
    "\u{F09B} │ \u{E0A0} main │ \u{F1C0} █████ → 35k/367k      \u{F0150} 10m", "MR !1  \u{F06A9} Opus 5.6  $ 0.42",
  ],
  [
    "the 7-day meter has its time, a blank cell before the cost", "nerd", 60, "default", "1 shell", { ...EARLY, ...alone(36, 2 * DAY + 7 * HOUR) },
    "\u{F09B} │ \u{E0A0} main │ \u{F06A9} Opus 5.6 │ \u{F1C0} █████ → 35k/367k      \u{F0150} 10m", "1 shell        \u{F073} 7D 36% → 2d7h $ 0.42",
  ],
]) {
  test(`with the ${set} icons at ${columns} columns in ${mode} mode ${name}`, () => {
    const { bar: drawn, overflow } = barOf(data, { set }, columns);
    assert.deepEqual([drawn, rowOf(overflow, { label: LABELS[mode], front }, columns).row], [bar, row]);
  });
}

// The hint line for Claude Code's hint whole (Doofess/better-tui#92; the owner, 2026-12-29: "I think hints are the lowest
// priority in my eyes"): no hint stands beside a piece that tells something, whatever else is on the line. The hints are
// row-cases.mjs's, where the note they come from is named.
const BESIDE_SHIELD = "⛊                   ↻ Cache █████   100% → 59m ▦ 7D █████ → 2d6h      $ 0.42";
const BESIDE_PILL = "1 shell             ↻ Cache █████   100% → 59m ▦ 7D █████ → 2d6h      $ 0.42";
for (const [name, mode, hint, row] of [
  ["the first seconds' ← for agents goes", "dontAsk", "(shift+tab to cycle) · ← for agents", BESIDE_SHIELD],
  ["/tasks to see subagents goes, and the hints beside it", "dontAsk", "(shift+tab to cycle) · /tasks to see subagents · esc to interrupt", BESIDE_SHIELD],
  ["the sessions that are done go, and the hints beside them", "dontAsk", "(shift+tab to cycle) · ← 2 done", BESIDE_SHIELD],
  ["one session that is done goes too", "dontAsk", "(shift+tab to cycle) · ← 1 done", BESIDE_SHIELD],
  ["beside a pill they go too", "dontAsk", "1 shell · /tasks to see subagents · esc to interrupt · ← 2 done · ↓ to manage", BESIDE_PILL],
  // A part the plugin does not know stays, whatever it stands behind, and keeps no hint.
  ["a part the plugin does not know stays, behind the shield", "dontAsk", `(shift+tab to cycle) · ${UNKNOWN} · ← for agents`, BESIDE_SHIELD.replace(" ".repeat(8), ` ${UNKNOWN}`)],
  ["it stays behind a pill", "dontAsk", `1 shell · ${UNKNOWN} · ↓ to manage`, BESIDE_PILL.replace(" ".repeat(10), ` · ${UNKNOWN}`)],
  ["it stays alone", "dontAsk", `esc to interrupt · ${UNKNOWN}`, BESIDE_PILL.replace("1 shell", UNKNOWN)],
]) {
  test(`at 98 columns in ${mode} mode ${name}`, () => {
    const { overflow } = barOf(EARLY, { set: "symbols" }, 98);
    assert.equal(lineOf(overflow, { label: LABELS[mode], hint, set: "symbols" }, 98).row, row);
  });
}

// The waiting count (the owner, 2026-12-29, his Q181, of Doofess/better-tui#92): only where there is room to
// spare, and the first to go. Each with the row's front, the hint, and the two rows drawn, dots for the mode label.
const ALL_ON_TOP = "⚷ better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 35k/367k │ ◷ 5H █████ → 2h10m │ ▦ 7D █████ → 2d6h       ◴ 10m";
const ALL_BUT_SEVEN = "⚷ better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 35k/367k │ ◷ 5H █████ → 2h10m     ◴ 10m";
for (const [name, columns, mode, hint, bar, row] of [
  ["stands behind the shield", 98, "dontAsk", "(shift+tab to cycle) · ← 2 agents", ALL_BUT_SEVEN, "⛊ ← 2 agents        ↻ Cache █████   100% → 59m ▦ 7D █████ → 2d6h      $ 0.42"],
  ["stands first in the default mode, which has no shield", 98, "default", "esc to interrupt · ← 1 agent · ↓ to manage", ALL_BUT_SEVEN, "← 1 agent          ↻ Cache █████   100% → 59m ▦ 7D █████ → 2d6h      $ 0.42"],
  ["stands after a pill, two blank cells before the first piece", 120, "plan", "1 shell · ← 1 agent · ↓ to manage", ALL_ON_TOP, `1 shell · ← 1 agent  ↻ Cache █████   100% → 59m${" ".repeat(46)}$ 0.42`],
  ["goes, whole, where it is a cell short of that, and costs the cache meter nothing", 120, "dontAsk", "1 shell · ← 1 agent · ↓ to manage", ALL_ON_TOP, `1 shell             ↻ Cache █████   100% → 59m${" ".repeat(46)}$ 0.42`],
  ["a cell longer goes there, and no piece moves", 120, "plan", "1 shell · ← 2 agents · ↓ to manage", ALL_ON_TOP, `1 shell              ↻ Cache █████   100% → 59m${" ".repeat(46)}$ 0.42`],
  ["goes where a piece is on neither row, here the model, though there is room for it", 42, "default", "← 1 agent", "Git │ ☍ main │ ≡ █████ → 35k    ◴ 10m", "             $ 0.42"],
  ["goes beside a pull request's number too, where it has no room", 98, "dontAsk", "(shift+tab to cycle) · PR #55 · ← 2 agents", ALL_BUT_SEVEN, "⛊ PR #55            ↻ Cache █████   100% → 59m ▦ 7D █████ → 2d6h      $ 0.42"],
  ["stands behind it in a wider window", 160, "dontAsk", "(shift+tab to cycle) · PR #55 · ← 2 agents", `⚷ Doofess/better-tui │ ☍ main │ ✻ Opus 5.6 ↯ high │ ≡ █████ → 35k/367k │ ◷ 5H █████ → 2h10m │ ▦ 7D █████ → 2d6h${" ".repeat(39)}◴ 10m`, `⛊ PR #55 · ← 2 agents       ↻ Cache █████   100% → 59m${" ".repeat(78)}$ 0.42`],
  ["stays in Claude Code's own line, where no piece has a place", 42, "bypassPermissions", "1 shell · ← 2 agents · ↓ to manage", "Git │ ☍ main │ ≡ █████ → 35k    ◴ 10m", "1 shell · ← 2 agents · ↓ to manage"],
]) {
  test(`at ${columns} columns in ${mode} mode the waiting count ${name}`, () => {
    const { bar: drawn, overflow } = barOf(EARLY, { set: "symbols" }, columns);
    assert.deepEqual([drawn, lineOf(overflow, { label: LABELS[mode], hint, set: "symbols" }, columns).row], [bar, row]);
  });
}

// The number of a pull request or a merge request, where it is a link (Doofess/better-tui#143): the web icon and the number,
// with a blank at each end of the fill where two cells stay blank after it, and never without its icon (the owner,
// 2027-01-01). Each with the icon set, the width, the mode, the hint, the mark of the repo's links and the row.
const WEB = { nerd: "\u{F08E}\u00A0", symbols: "➚\u00A0", linux: "➚\u00A0\u00A0" };
const AT_98 = "↻ Cache █████   100% → 59m ▦ 7D █████ → 2d6h      $ 0.42";
for (const [name, set, columns, mode, hint, mark, data, row] of [
  ["stands behind the shield with its blanks", "symbols", 98, "dontAsk", "(shift+tab to cycle) · PR #55", "#", {}, `⛊  ${WEB.symbols}#55 ${" ".repeat(11)}${AT_98}`],
  ["is a merge request's alike", "symbols", 98, "dontAsk", "(shift+tab to cycle) · MR !55", "!", GITLAB, `⛊  ${WEB.symbols}!55 ${" ".repeat(11)}${AT_98}`],
  ["stands before a pill", "symbols", 98, "dontAsk", "PR #55 · 1 shell · ↓ to manage", "#", {}, ` ${WEB.symbols}#55  · 1 shell   ${AT_98}`],
  ["stays as it is today where it is no link", "symbols", 98, "dontAsk", "(shift+tab to cycle) · PR #55", "!", {}, `⛊ PR #55${" ".repeat(12)}${AT_98}`],
  ["stands before the waiting count", "symbols", 160, "dontAsk", "(shift+tab to cycle) · PR #55 · ← 2 agents", "#", {}, `⛊  ${WEB.symbols}#55  · ← 2 agents      ↻ Cache █████   100% → 59m${" ".repeat(78)}$ 0.42`],
  // The blanks go at the width where one cell would be left after them, the icon at none.
  ["has its blanks two cells before a piece", "nerd", 49, "dontAsk", "MR !1", "!", FRESH, ` ${WEB.nerd}!1   \u{F06A9} Opus 5.6 │ $ 0.05`],
  ["gives the blanks up a column narrower", "nerd", 48, "dontAsk", "MR !1", "!", FRESH, `${WEB.nerd}!1   \u{F06A9} Opus 5.6 │ $ 0.05`],
  ["takes as many cells as today's with the wider icons", "linux", 67, "default", "MR !1", "!", {}, `${WEB.linux}!1 ◷  5H 62% 7D █████ → 2d6h      $  0.42`],
]) {
  test(`with the ${set} icons at ${columns} columns in ${mode} mode a linked number ${name}`, () => {
    const { overflow } = barOf({ ...EARLY, ...data, badgeLinks: { [mark]: "https://example.com/" } }, { set }, columns);
    assert.equal(lineOf(overflow, { label: LABELS[mode], hint, set }, columns).row, row);
  });
}

// The icon and the number take a cell less than `PR #55`. Laid out for that cell, this row had `◷ 5H 4% │ 7D █████ → 6d`: the
// 5-hour meter without its blocks and its time (the first sweep of Doofess/better-tui#143). So no piece stands elsewhere for it.
test("a linked number leaves the 5-hour meter the blocks and the time it has behind Claude Code's words", () => {
  const values = { model: "Fable", effort: "none", cache: "100-of-5m", cost: "123.45", session: "2h5m", context: "125k/267k" };
  const { overflow } = barOf(caseOf(values).data, DRAWN.symbols, 77);
  const rowFor = (badgeLinks) => lineOf({ ...overflow, badgeLinks }, { label: LABELS.dontAsk, hint: "(shift+tab to cycle) · PR #55", set: "symbols" }, 77).row;
  const pieces = "◷ 5H █████ → 2h10m  ▦ 7D 20%  $ 123.45";
  assert.deepEqual([rowFor(undefined), rowFor({ "#": "https://example.com/" })], [`⛊ PR #55         ${pieces}`, `⛊  ${WEB.symbols}#55         ${pieces}`]);
});

// Beside a `$ 0.00` alone, which tells nothing yet (Doofess/better-tui#73), all of the hint stays or none of the hints; the
// waiting count then stands as beside any piece, not where one is on neither row.
const LONG_HINT = "(shift+tab to cycle) · /tasks to see subagents · esc to interrupt · ← 1 agent";
for (const [name, columns, mode, hint, row] of [
  ["leaves the hint whole", 120, "dontAsk", LONG_HINT, `⛊ ${LONG_HINT}${" ".repeat(92 - 79)}$ 0.00`],
  ["leaves the waiting count where the hints have no room", 98, "dontAsk", LONG_HINT, `⛊ ← 1 agent${" ".repeat(70 - 11)}$ 0.00`],
  ["leaves no waiting count where the model is on neither row", 42, "default", "← 1 agent", "             $ 0.00"],
]) {
  test(`at ${columns} columns in ${mode} mode a $ 0.00 alone ${name}`, () => {
    const { overflow } = barOf({ ...EARLY, cost: 0, cache: undefined, plans: {} }, { set: "symbols" }, columns);
    assert.equal(lineOf(overflow, { label: LABELS[mode], hint, set: "symbols" }, columns).row, row);
  });
}

// A six-figure count, and no model: an effort beside a model under the amount, and a session whose model is not known yet has
// none to wait for.
for (const [name, isKnown, columns, row, tail] of [
  ["a plan meter that fits with one blank cell comes in before the effort (the review of pull request 78)", true, 55, "⛊    ▦ 7D 20% ✻ Opus 5.6  $ 1.23", "✻ Opus 5.6 │ ▦ 7D 20%"],
  ["an effort stands beside a model under the amount, with no cells for a plan meter", true, 54, "⛊    ✻ Opus 5.6 ↯ high │ $ 1.23", "✻ Opus 5.6 │ ▦ 7D 20%"],
  ["a model under the amount, two cells from the cost, has no separator", true, 46, "⛊    ✻ Opus 5.6  $ 1.23", "✻ Opus 5.6"],
  ["with no room for the model there is nothing but the cost, in the grey tail too", true, 42, "⛊            $ 1.23", "$ 1.23"],
  // The cache meter with its name has room in neither (Doofess/better-tui#93), and in the tail the shorter cost has.
  ["with no model known the plan meter has the row", false, 60, "⛊  ▦ 7D █████ → 5d3h           $ 1.23", "▦ 7D 20% → 5d3h │ $ 1.23"],
  ["with no model known a meter stands as narrow as it fits", false, 44, "⛊    ▦ 7D 20%  $ 1.23", "▦ 7D 20%"],
]) {
  test(`at ${columns} columns ${name}`, () => {
    const data = { ...LATE, ...alone(20, 5 * DAY + 3 * HOUR), ...(isKnown ? {} : { model: undefined, effort: undefined }) };
    const { overflow } = barOf(data, { set: "symbols" }, columns);
    assert.deepEqual([rowOf(overflow, { label: LABELS.dontAsk, front: "⛊" }, columns).row, tailOf(overflow, LABELS.dontAsk, "1 shell", columns)], [row, tail]);
  });
}

// The cache meter always says `Cache` beside its icon (the owner, 2026-12-29, Doofess/better-tui#93): where its cells run short
// its time goes, then its blocks, then the whole meter. The cases are row-cases.mjs's, the everyday one but for what each names.
const ONE_WINDOW = { plans: "one-low" };
const TWO_WINDOWS = { effort: "xhigh", cache: "0", plans: "two-full", branch: "none", cost: "12.34", session: "2h5m", context: "0/267k" };
const LONG_NAME = { model: "id", cache: "0", plans: "one-full", cost: "12.34", session: "1h33m", context: "125k/267k" };
for (const [name, drawn, columns, mode, front, values, row] of [
  ["whole", "symbols", 91, "bypassPermissions", "⛊", ONE_WINDOW, "⛊                         ↻ Cache █████   62% → 37m │ $ 0.42"],
  ["without its time", "symbols", 88, "bypassPermissions", "⛊", ONE_WINDOW, "⛊                         ↻ Cache █████   62%      $ 0.42"],
  ["without its blocks, which the 7-day meter has", "symbols", 84, "bypassPermissions", "⛊", ONE_WINDOW, "⛊    ↻ Cache 62%      ▦ 7D █████ → 5d3h        $ 0.42"],
  ["not at all, where it has no room beside the 7-day meter", "symbols", 81, "bypassPermissions", "⛊", ONE_WINDOW, "⛊             ▦ 7D █████ → 5d3h             $ 0.42"],
  ["expired", "symbols", 84, "bypassPermissions", "⛊", { ...ONE_WINDOW, cache: "0" }, "⛊    ↻ Cache 0%       ▦ 7D █████ → 5d3h        $ 0.42"],
  // Under the context meter's blocks the 7-day meter would leave it a cell too few before the cost.
  ["left of the 7-day meter, which stands under the 5-hour one", "words", 93, "bypassPermissions", "⛊ PR #55", TWO_WINDOWS, "⛊ PR #55               ↻ Cache 0% ▦ 7D █████ → 3d14h │ $ 12.34"],
  ["right of it a column wider, where both have room", "words", 94, "bypassPermissions", "⛊ PR #55", TWO_WINDOWS, "⛊ PR #55    ▦ 7D █████ → 3d14h               ↻ Cache 0% $ 12.34"],
  // A meter with no colour says its percentage after its blocks, so the one of a window alone may be too long to stand beside them.
  ["not in the place of the 7-day meter's blocks, a cell too narrow for a separator", "nocolour", 94, "acceptEdits", "PR #55 · 1 shell", LONG_NAME, "PR #55 · 1 shell             ▦ 7D █████ 100%  → 19m           $ 12.34"],
  ["under them where all have a separator's cells", "nocolour", 95, "acceptEdits", "PR #55 · 1 shell", LONG_NAME, "PR #55 · 1 shell          ↻ Cache █████ 0% ▦ 7D 100%  → 19m    $ 12.34"],
]) {
  test(`${drawn}, at ${columns} columns in ${mode} mode: the cache meter is drawn ${name}`, () => {
    const { overflow } = barOf(caseOf(values).data, DRAWN[drawn], columns);
    assert.equal(rowOf(overflow, { label: LABELS[mode], front }, columns).row, row);
  });
}

// `placeRow` on a layout's overflow made by hand (Doofess/better-tui#73), after the cells the row opens with (22 in most of
// these, so the pieces start 24 in): a meter under one of `blocks`, the top row's by the screen column of their first, and the
// other pieces as far right as they have a place. A row of `columns` has 31 cells less.
const span = (text) => ({ text, colour: null, bold: false });
const record = (pieces, ...offsets) => ({ pieces, label: 27, blocks: offsets.map((offset) => ({ first: offset + HINT_X + 27 })) });
/** A meter; the plan meters have the cache meter's whole forms alone, which these are about. */
const meter = (role, rank, time) => {
  const name = role === "cache" ? "↻" : role.toUpperCase();
  return { role, rank, spans: [span(`${name} 41%`)], stacked: [span(`${name} █████`)], ...(time === undefined ? {} : { time: { role: "until", spans: [span(time)], gap: 1, rank } }) };
};
const COST = { role: "cost", rank: 8, spans: [span("$1.23")] };
const SESSION = { role: "time", rank: 9, spans: [span("1h 33m")] };
const placed = (...given) => placeRow(...given)?.map(({ col, spans }) => [col, textOf(spans)]);

test("a meter stands with its first block under a meter's of the top row, its time after it", () => {
  const one = record([meter("7d", 2, "→ 3d4h")], 31);
  assert.deepEqual(placed(one, 22, 120), [[28, "7D █████ → 3d4h"]]);
  assert.deepEqual(placed({ ...one, label: 0 }, 0, 120), [[28 + 27, "7D █████ → 3d4h"]]);
});

test("the other pieces end at the margin, a separator between them", () => {
  assert.deepEqual(placed(record([COST, SESSION]), 22, 120), [[75, "$1.23 │ "], [83, "1h 33m"]]);
});

test("pieces drop by rank where not all have a place", () => {
  // The meter ends 36 in. At 81 columns the row's end is 50: `$1.23 │ 1h 33m` (14) fits neither after it nor before it.
  const three = record([meter("5h", 1), COST, SESSION], 31);
  assert.deepEqual(placed(three, 22, 81), [[28, "5H █████"], [45, "$1.23"]]);
  // Narrower still: the cost goes too, and the meter keeps its place.
  assert.deepEqual(placed(three, 22, 73), [[28, "5H █████"]]);
});

// The live check of f3c5690, for a hint that does not give way: 15 cells after the 22-cell hint, just what the effort and the
// cost need, and a meter that outranks the cost but has no room beside the effort.
test("a piece too wide for the room left drops, and one after it that fits is drawn", () => {
  const pieces = [meter("cache", 2, "→ 3d4h"), { role: "effort", rank: 0, spans: [span("↯ high")] }, { role: "cost", rank: 8, spans: [span("$ 1.23")] }];
  assert.deepEqual(placed(record(pieces), 22, 70), [[24, "↯ high │ "], [33, "$ 1.23"]]);
});

// The review of Doofess/better-tui#72. The row has 20 cells, 24 to 44: the 5-hour meter needs 22, the 7-day one 6.
test("a plan meter has no place where a more important one has none, on the row or in the grey tail", () => {
  const plans = [{ ...meter("5h", 1), spans: [span("5H 41% of a long limit")] }, meter("7d", 2, "→ 5d3h")];
  assert.notEqual(placed(record([plans[1]]), 22, 75), undefined);
  assert.equal(placed(record(plans), 22, 75), undefined);
  // The cache meter waits for both (the owner, 2026-12-28, Doofess/better-tui#82), though it has room.
  assert.notEqual(placed(record([meter("cache", 6)]), 22, 75), undefined);
  assert.equal(placed(record([meter("cache", 6), ...plans]), 22, 75), undefined);

  const [five, seven] = [{ ...meter("5h", 1), spans: [span("5H 100%")] }, { ...meter("7d", 2), spans: [span("7D 9%")] }];
  assert.deepEqual([fitPieces([five, seven], 0, 6), fitPieces([seven], 0, 6)], ["", "7D 9%"]);
});

test("two pieces a separator apart have one, whichever of them stands under a meter", () => {
  // The meter ends 36 in, and the row's end is 44, then 45: the cost starts 39 in, then 40.
  const two = record([meter("5h", 1), COST], 31);
  assert.deepEqual(placed(two, 22, 75), [[28, "5H █████ │ "], [39, "$1.23"]]);
  assert.deepEqual(placed(two, 22, 76), [[28, "5H █████"], [40, "$1.23"]]);
  assert.deepEqual(placed(record([meter("cache", 6), meter("7d", 2)], 31, 42), 22, 120), [[29, "↻ █████ │ "], [39, "7D █████"]]);
});

test("a piece with a place at the right end stands in line further left, where only that leaves the one before it a place", () => {
  // The row has 14 cells, and a text of the top row stands 8 in. The effort would end at the last cell, 7 in, a separator's
  // cells after the model's 5; with its text under the one above, 6 in, one blank cell is enough.
  const pieces = [{ rank: 0, role: "model", spans: [span("✻ "), span("Son")] }, { rank: 7, role: "effort", spans: [span("↯ "), span("xhigh")] }];
  const two = { ...record(pieces), label: 0, texts: [HINT_X + 8] };
  assert.deepEqual(placed(two, 0, 18), [[0, "✻ Son"], [6, "↯ xhigh"]]);
  assert.deepEqual(placed({ ...two, texts: [] }, 0, 18), [[9, "✻ Son"]]);
});

test("no other piece stands under blocks, and one before a meter has a separator", () => {
  // The blocks are 80 to 85 in and the row's end 89: neither the session time nor the cost has a place after it.
  assert.deepEqual(placed(record([COST, SESSION], 80), 22, 120), [[66, "$1.23 │ "], [74, "1h 33m"]]);
  assert.deepEqual(placed(record([meter("7d", 2), COST], 80), 22, 120), [[69, "$1.23 │ "], [77, "7D █████"]]);
});

test("a meter with no place under blocks has its percentage for its own and stands with the other pieces", () => {
  const two = record([meter("7d", 2), SESSION], 20); // its name would start 17 in, inside the 22-cell hint
  assert.deepEqual(placed(two, 22, 120), [[74, "7D 41% │ "], [83, "1h 33m"]]);
  // Ranks are kept: on a narrower row the session time drops before the meter.
  assert.deepEqual(placed(two, 22, 67), [[30, "7D 41%"]]);
});

test("the first meter of the record has the leftmost place, though the second outranks it", () => {
  const [cached, seven] = [meter("cache", 6), meter("7d", 2)];
  assert.deepEqual(placed(record([seven], 31, 60), 22, 120), [[28, "7D █████"]]);
  assert.deepEqual(placed(record([cached, seven], 31, 60), 22, 120), [[29, "↻ █████"], [57, "7D █████"]]);
});

test("too narrow places nothing", () => {
  assert.equal(placeRow(record([meter("7d", 2, "→ 3d4h"), SESSION], 31), 22, 48), null);
});
