# better-tui suggests a Nerd Font and installs none

Status: accepted (2026-12-23; spec Doofess/better-tui#28)

better-tui never installs a font and never changes a terminal's setting, the font setting included. It may only suggest
a Nerd Font, and the user installs and sets one, or does not. This holds for every later feature that touches fonts,
whatever the terminal or the system, and also where the user would be asked first.

The reasons (the owner, 2026-12-23): users and Anthropic should accept a suggestion better than a font installed for
them, and it should raise the chance of better-tui becoming an official mod.

The Nerd Font icons need a Nerd Font, which most people who install better-tui do not have. The first plan, of
2026-12-18, was to install one at the first session. It was dropped on 2026-12-19 for icons that any font shows, came
back on 2026-12-23 as a choice the user makes, and was replaced by this decision the same day.

## Considered Options

- **Ship a Nerd Font with the plugin and install it for the user**, with a notice before and after and a prompt to
  restart the terminal. Rejected for the suggestion, by the reasons above.
- **The same as a choice.** The mod would ask in the first session after the install, as no plugin code runs at the
  install itself, act only on a yes, and offer a command that undoes it. Rejected by the same reasons: better-tui would
  still be installing a font.
- **Change the terminal's font setting for the user**, after backing up its settings file. Both plans above held this
  step, for Windows Terminal, as an installed font shows only once the terminal is set to it. Rejected by the same
  reasons, on its own too: better-tui does not set a font the user already has.
- **Suggest a Nerd Font and leave the rest to the user.** Chosen.

## Consequences

- Where no Nerd Font is recognised, better-tui draws Symbol icons, which need no font of their own: on the status bar
  since 1.2.0 (on Linux the repo and the branch take word labels instead), and on the session cards with
  Doofess/better-tui#28.
- A later release adds the suggestion, one line at a session's start (`better-tui-nerd-font-suggestion` in
  `devops-manifest.toml`, planned). This record does not build it.
- better-tui still reads the terminal's font setting, to recognise a Nerd Font (ADR 0003). It only reads it.
- This builds on ADR 0006, by which better-tui never changes a setting silently, may only encourage a change, and must
  look right with nothing changed. For fonts and terminal settings it goes further: not with the user's yes either. It
  supersedes no earlier record.

Decided in the owner's answers of 2026-12-18 to 2026-12-23 (wiki better-tui/2026-12-18-better-tui-bundled-font.md and
better-tui/2026-12-23-first-lead-session.md).
