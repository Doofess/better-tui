# Ticket routing

How the lead slices a spec into tickets for this repo's roster, whose one builder, `mod-dev`, owns every file in the
repository. One ticket, one spawn of mod-dev.

- **Title.** A ticket that changes `plugin/` starts `better-tui:`; one that leaves `plugin/` alone starts with what it
  changes (`Docs:`, `CI:`, `Agents:`). The title does not say whether the ticket raises the version (see the end-to-end
  check).
- **Slices.** Slice vertically: each ticket is a thin end-to-end slice, green at `npm test` on the integration branch.
  Tickets that must land in order are joined by "Blocked by" edges; tickets with no open blocker are built at the same
  time.
- **The end-to-end check** is an acceptance criterion of the slice's last ticket, the one the others block. Where the
  screen shows the change (the status bar, the session cards), that check is a live check of the builder's worktree.
  When any ticket of a pull request changes `plugin/`, the criteria of the pull request's last ticket also hold the
  version raise, and no other ticket's do (ADR 0003, its 2026-12-23 update).
- **What stays in the ticket.** A ticket's own doc lines (the README, the manual, the glossary, an ADR, its DevOps
  manifest entry) and a new test module's seam line under mod-dev's own `## Standing seams`.
- **Research is no ticket.** The lead does it or has it done (engine-scout for a Claude Code fact, an Explore agent
  for the codebase, WebSearch for the web), and files what lasts in the wiki.
