import type { ClientModule } from 'claude-code'

/**
 * The test link (Doofess/better-tui#66), a surface module the band above the prompt draws in no height: Claude Code
 * draws a Markdown link by the rule it draws a reply's by, its label alone where the terminal shows links and the
 * address after it where not. Each layout's width goes to the plugin's `ui.message`: one cell, the label's, means links
 * work (2.1.358, observed: agent-wiki shared/notes/claude-code/2026-12-26-mod-detects-hyperlink-support-2.1.358.md). No
 * field of the mod API says it, and a list of terminals would go stale.
 */
const LinkCheck: ClientModule<null, number> = (_, surface) => {
  const { Markdown } = surface.elements

  // 0 before the first layout. Once per width, as each call may post.
  if (surface.columns > 0 && surface.columns !== surface.state) {
    surface.post({ columns: surface.columns })
    surface.setState(surface.columns)
  }

  return <Markdown text="[x](https://example.com/aaaaaaaaaaaaaaaaaaaa)" />
}

export default LinkCheck
