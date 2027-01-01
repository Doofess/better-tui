/**
 * How much Claude Code takes of what a plugin draws, for the drawings that grow with a file, a command, a prompt or a reply.
 * Where they are too long for it, Claude Code draws them: a diff and the files a shell command changed (patch.ts), the preview
 * of a new file (preview.ts) and a reply (reply.tsx). Of the texts with files' names in them (named.tsx) a notice and Claude's
 * answered questions go back to it whole too (claude-rows.tsx), and the mod's own, a prompt card and the head of a command's,
 * then have their words alone.
 */

/** What a drawing, or a part of it, comes to: its nodes, each element and each string in it one, and the characters of its strings. */
export type Size = { readonly nodes: number; readonly characters: number }

/**
 * The most the mod draws. A guard: Claude Code refuses a tree of more than 20,000 nodes and shows the user an error line,
 * and of one with more than 100,000 characters it leaves out the end (2.1.358, observed). Those are the characters of the
 * strings (`length`), whatever the width they are drawn in, a fill to the right edge none. What is left up to the two is for
 * what another plugin puts around it.
 */
const MOST: Size = { nodes: 19_900, characters: 99_900 }

/** Whether Claude Code draws the whole of `rows`, each of the size `sizeOf` gives, with what is `around` them. */
export function fits<Row>(rows: readonly Row[], sizeOf: (row: Row) => Size, around: Size): boolean {
  let { nodes, characters } = around

  // Ends at the first row past the most, as a file may have any number.
  return rows.every(row => {
    const size = sizeOf(row)
    nodes += size.nodes
    characters += size.characters

    return nodes <= MOST.nodes && characters <= MOST.characters
  })
}

/** The characters of a row's pieces. */
export const lengthOf = (pieces: readonly { readonly text: string }[]): number => pieces.reduce((sum, { text }) => sum + text.length, 0)
