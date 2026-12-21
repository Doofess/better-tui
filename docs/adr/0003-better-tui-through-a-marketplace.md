# better-tui ships through a marketplace named after the owner, as one plugin

Status: accepted (2026-12-16); updated 2026-12-21 for this repository (below)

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
