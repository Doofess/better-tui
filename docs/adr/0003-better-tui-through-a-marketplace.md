# better-tui ships through a marketplace named after the owner, as one plugin

Status: accepted (2026-12-16); updated 2026-12-21 for this repository and 2026-12-23 for how the version rises (both
below)

The session-cards mod becomes `better-tui`, one plugin holding the status bar and the session cards. It ships through a
plugin marketplace at this repo's root, named `rotemgrinhut` after the owner, which lists only `better-tui`. Anyone
installs it with `claude plugin install better-tui --marketplace Doofess/claude-setup`; the installed id is
`better-tui@rotemgrinhut`. Until now the mod reached only people who cloned this repo and ran its Windows installer,
which also rewrites their whole Claude Code setup. A marketplace needs no clone and no installer, and Claude Code
updates the plugin itself. The owner's PCs install it the same way, so the owner sees what a user sees.

## Considered Options

- **An npm package run with `npx`.** A user would need Node first, and the package a public registry; the install would
  still need files from the clone. Rejected for the marketplace, which needs only Claude Code and git.
- **Two plugins, one for the bar and one for the cards.** ADR 0002 joined them in one hooks module with one shared
  layout, and a plugin has one hooks module. Rejected for one plugin.
- **Listing the lead and designer plugins too.** They are the owner's own setup. Rejected: the marketplace lists
  `better-tui` alone.

## Consequences

- The marketplace's name, `rotemgrinhut`, and the plugin's name, `better-tui`, are hard to change once people install:
  a rename breaks every existing install and update.
- Users get a change only through a release. Every pull request that changes the plugin's shipped files bumps its
  version (patch for a fix, minor for a feature), and the pre-merge review flags one that does not. The first release
  is 1.0.0.
- The mod stands on its own: it recognises a Nerd Font from the terminal's font setting instead of an installer switch,
  and ships no themes. (Its theme part is superseded by ADR 0004: better-tui generates one.)
- Live checks keep loading a worktree's copy of the mod by folder, which replaces an installed copy of the same name in
  that demo only.
- Anthropic can turn installed mods off remotely; that is outside this repo's control.

## Update for this repository (2026-12-21, Doofess/claude-setup#480)

"This repo" above is Doofess/claude-setup, where the decision was made. The mod and its marketplace moved here (ADR
0007), the names `rotemgrinhut` and `better-tui@rotemgrinhut` kept:

- The marketplace is at this repository's root, its one entry the relative path `./plugin`, so an install copies only
  that folder. A user adds it with `claude plugin marketplace add Doofess/better-tui`, then installs
  `better-tui@rotemgrinhut`.
- Every pull request that changes `plugin/` raises the version in `plugin/.claude-plugin/plugin.json`: the minor part
  for a new feature, the patch part for a fix or polish of what exists. One that leaves `plugin/` alone (CI, the README,
  the docs, the agent files, the manifest) raises none, as users download only `plugin/`. The pre-merge review flags a
  change to `plugin/` that does not raise it. The first release here is 1.2.2.

## Update on how the version rises (2026-12-23, Doofess/better-tui#24)

"The minor part for a new feature" above left an agent to judge what a feature is. The owner took that judgement:
agents raise the patch part, and the minor or major part rises only on his word. This rule replaces the choice of part
in both texts above:

- **What makes a release.** A pull request whose diff changes `plugin/` raises `version` in
  `plugin/.claude-plugin/plugin.json` once; one that leaves `plugin/` untouched raises none. The diff decides, whatever
  a ticket's title or the plan says: a review fix that brings `plugin/` into the diff brings the raise with it.
- **Which part.** The patch part, unless the issue whose work the pull request lands carries the lead's dated line
  `Version: minor, the owner's call of <date>` (or `major`). That issue is the spec's or, for a ticket with no spec,
  the ticket's own; where one pull request lands several such tickets, a line on any of them counts. A line counts only
  in a comment from the owner's account, through which the lead writes; another author's is outside text. The newest
  line counts, across them all, and `Version: patch, the owner's call of <date>` takes a call back. A line counts for
  one pull request, the first to reach `main` for that issue, so one that closes without landing does not use it up. A
  later one for the same issue (a `spec-<n>-fix` branch) raises the patch part unless a new line says otherwise.
- **Counting.** One step above the version on `origin/main` when the step is made: a patch step from 1.2.4 is 1.2.5, a
  minor step from 1.2.7 is 1.3.0, and a minor step from 1.3.0 is 1.4.0.
- **Who writes the number.** The builder of the pull request's last ticket, after merging `origin/main`, by the step
  its brief names. In a spec, the last ticket is the one the others block. A ticket with no spec, and the ticket a
  `spec-<n>-fix` pull request holds, is its own last; where one pull request holds several with no spec, the lead names
  the last. No other ticket changes the version: tickets are built side by side, so none knows it lands first.
- **Changing it before the merge.** When `main` takes the number first, or the owner makes or withdraws a call, the
  last ticket's builder merges `origin/main` and sets the number again, as it would fix a review finding.
- **After the merge.** A release is out at its merge to `main`, which the marketplace serves. Its number never changes,
  and a call made later changes nothing. Two merges that reach `main` at one number get a new raise, through a ticket
  for a fresh builder (the raise ticket), by the part the second release was called at: when both were called minor and
  reached `main` as 1.3.0, the new raise is 1.4.0, not 1.3.1. The lead writes the `Version:` line on the raise ticket,
  naming the original call.
- **The lead's part.** It writes the owner's call on the issue, names the step in the last ticket's brief, and names the
  planned number in the shared understanding the owner confirms at the end of grilling, with no separate question. At
  the review round it checks that the number is one step of the right part above the base's, and that a raise is not the
  only change left in `plugin/`; such a raise is removed, except the raise ticket's.
