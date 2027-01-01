/**
 * Whether a shell command has a git step that can move the working tree, as Claude Code finds it in the command's text to
 * say so under the files the command changed, whose lines it then leaves out (Doofess/better-tui#127). Which commands have
 * the sentence was seen for some forty (2.1.358, agent-wiki shared/notes/claude-code/
 * 2027-01-01-how-claude-code-draws-the-files-a-shell-call-changed-2.1.358.md, section 7); how Claude Code reads the text was
 * not, so a step written in any other way is not known.
 */

/** Any word `git`, but for a folder's (`.git/x`) or a longer name's (`git-lfs`). */
const WORD = /(?<![\w.-])git(?:\.exe)?(?![\w./\\-])/i
const WORDS = new RegExp(WORD, 'gi')

/** It has git change the branch too; whether Claude Code says so was not seen. */
const BY_GH = /\bgh\s+pr\s+checkout\b/

/** What holds no step of the command's: a heredoc's lines (its first goes on after the word), a comment, and what is quoted. */
const HEREDOC = /(?<!<)<<-?[ \t]*(["']?)([\w-]+)\1(.*)(\n[\s\S]*?)^\t*\2$/gm
const COMMENT_OR_QUOTED = /(?<=^|[\s;&|(])#.*|'[^']*'|"(?:\\[\s\S]|[^"\\])*"|\\./g
const REDIRECTION = /(?:\d+|&)?[<>]{1,2}&?[ \t]*[^\s;|&()<>]*/g

/** A command that may run what is quoted after it. */
const RUNS = /(?<![\w.-])(?:(?:ba|da|k|z)?sh|eval|trap|watch|xargs|ssh|wsl|cmd|powershell|pwsh)(?:\.exe)?(?![\w.-])/i
/** What may be read in a quoted text or a comment as more than its words: an escape, a command to work out, a quote in a comment. */
const MORE = /^#.*["'`]|^".*(?:[\\`]|\$\()/s
/** Git itself, quoted: `"git"`, `"C:/Program Files/Git/cmd/git.exe"`. */
const QUOTED_GIT = /(?:^.|[\\/])git(?:\.exe)?.$/i

/** Stands for a word `git` that Claude Code may take for a step or not: as it begins none, the command is not known. */
const UNSURE = ' git'

/** An argument, after its blank, that is no option and nothing another command is to work out. */
const ARG = /(?: [^\s()`-][^\s()`]*)/.source
/** The steps seen to have the sentence, by their words after `git`. */
const MOVES = new RegExp(
  `^(?:(?:checkout|switch|switch -c|merge|rebase|restore|cherry-pick|revert)${ARG}+|checkout${ARG} --${ARG}+|pull${ARG}*|reset(?: --hard)?${ARG}*|stash(?: pop| list)?|clean -fd)$`,
)

/** The folder a step is for (`-C x`): seen before a `pull`, and in the way of no other. */
const ELSEWHERE = new RegExp(`^-C${ARG} `)
/** Options that say how much git tells, or how it joins and names what the step brings in: the step has the sentence with them as without. */
const ASIDE = / (?:-q|--quiet|--ff-only|--no-ff|--no-edit|--detach|-m Q)(?= |$)/g

/**
 * The steps seen to have none, up to `push`. Then, not seen, other steps that write no file of the working tree: they are
 * taken to have none, as even most of those that do have none.
 */
const STAYS =
  /^(?:apply|am|status|commit|mv|read-tree|checkout-index|worktree add|bisect start|submodule update|log|diff|add|fetch|push|archive|blame|branch|cat-file|check-ignore|config|grep|ls-files|ls-remote|ls-tree|merge-base|remote|rev-list|rev-parse|show|tag|worktree list)(?: |$)/

/** Whether Claude Code says that a git step in `command` can move the working tree, undefined where that is not known. */
export function movesTree(command: string): boolean | undefined {
  // Claude Code finds no step in what is quoted or in a comment. What a heredoc holds was not seen.
  const isQuotedRun = RUNS.test(command)
  const bare = command
    .replace(/\\\r?\n/g, ' ')
    .replace(HEREDOC, (_, _quote, _word, rest: string, body: string) => `${WORD.test(body) ? UNSURE : ''} ${rest}`)
    .replace(COMMENT_OR_QUOTED, text => {
      const isComment = text.startsWith('#')
      const isUnsure = WORD.test(text) && (MORE.test(text) || (!isComment && (isQuotedRun || QUOTED_GIT.test(text))))

      return `${isComment ? '' : 'Q'}${isUnsure ? UNSURE : ''}`
    })

  const steps = bare
    .replace(REDIRECTION, '')
    .split(/[;|&\n]+/)
    .map(step => step.trim().replace(/\s+/g, ' '))
    .filter(step => step.startsWith('git '))
    .map(step => step.slice('git '.length).replace(ELSEWHERE, ''))

  // A word that begins no step stands in some place Claude Code may read or not.
  if (BY_GH.test(command) || steps.length !== (bare.match(WORDS)?.length ?? 0)) {
    return undefined
  }

  const moves = steps.map(step => MOVES.test(step.replace(ASIDE, '')))

  return steps.every((step, i) => moves[i] || STAYS.test(step)) ? moves.includes(true) : undefined
}
