/**
 * Whether a shell command has a git step that can move the working tree, as Claude Code finds it in the command's text to
 * say so under the files the command changed, whose lines it then leaves out (Doofess/better-tui#127). Which commands have
 * the sentence was seen for some seventy (2.1.358, agent-wiki shared/notes/claude-code/
 * 2027-01-01-how-claude-code-draws-the-files-a-shell-call-changed-2.1.358.md, sections 7 and 9); how Claude Code reads the
 * text was not, so a step written in any other way is not known.
 */

/** Any word `git`, but for a folder's (`.git/x`) or a longer name's (`git-lfs`). */
const WORD = /(?<![\w.-])git(?:\.exe)?(?![\w./\\-])/i
const WORDS = new RegExp(WORD, 'gi')

/** It has git change the branch too; whether Claude Code says so was not seen. */
const BY_GH = /\bgh\s+pr\s+checkout\b/

/**
 * What holds no step of the command's: a heredoc's lines, from the one after its word (`EOF`, `\EOF`, `'END OF'`) to the word
 * alone, which only `<<-` lets stand after tabs; a comment; and what is quoted.
 */
const HEREDOC = /(?<!<)<<(-?)[ \t]*(?:(["'])([^"'\\\n]+)\2|\\?([^\s\\'"<>|&;()$`]+))(?=[\s;|&()<>]|$)(.*)(\n[\s\S]*?)^(\t*)\3\4$/gm
/** The mark of a heredoc, and not of a `<<<`. Where one is left unread, its lines look like the command's own. */
const UNREAD = /(?<!<)<<(?!<)/
const COMMENT_OR_QUOTED = /(?<=^|[\s;&|(])#.*|'[^']*'|"(?:\\[\s\S]|[^"\\])*"|\\./g
const REDIRECTION = /(?:\d+|&)?[<>]{1,2}&?[ \t]*[^\s;|&()<>]*/g

/** A command that may run what is quoted after it. */
const RUNS = /(?<![\w.-])(?:(?:ba|da|k|z)?sh|eval|trap|watch|xargs|ssh|wsl|cmd|powershell|pwsh)(?:\.exe)?(?![\w.-])/i
/** What may be read in a quoted text or a comment as more than its words: an escape, a command to work out, a quote in a comment. */
const MORE = /^#.*["'`]|^".*(?:[\\`]|\$\()/s
/** Git itself, quoted: `"git"`, `"C:/Program Files/Git/cmd/git.exe"`. */
const QUOTED_GIT = /(?:^.|[\\/])git(?:\.exe)?.$/i

/** Stands for a word `git` that Claude Code may take for a step or not: as it begins none, the command is not known. */
const UNSURE = ' git '

/** An argument, after its blank, that is no option and nothing another command is to work out. */
const ARG = /(?: [^\s()`-][^\s()`]*)/.source
/** The steps seen to have the sentence, by their words after `git`. */
const MOVES = new RegExp(
  `^(?:(?:checkout|switch|switch -c|merge|rebase|restore|cherry-pick|revert)${ARG}+|checkout${ARG} --${ARG}+|pull${ARG}*|reset(?: --hard)?${ARG}*|stash(?: pop| list)?|clean -fd)$`,
)

/**
 * The folder a step is for (`-C x`): the step has the sentence with it as without, as seen for `pull`, `checkout`, `merge`,
 * `reset --hard`, `stash`, `switch`, `commit`, `status`, `log` and `branch`, and taken for the others.
 */
const ELSEWHERE = new RegExp(`^-C${ARG} `)
/** Options that say how much git tells, or how it joins and names what the step brings in: the step has the sentence with them as without. */
const ASIDE = / (?:-q|--quiet|--ff-only|--no-ff|--no-edit|--detach|-m Q)(?= |$)/g

/**
 * The steps seen to have none, each in one form or a few (`git branch x`, `git branch -D x`, `git branch pull`): what else may
 * follow these words is taken to change nothing.
 */
const STAYS =
  /^(?:apply|am|status|commit|mv|read-tree|checkout-index|worktree add|bisect start|submodule update|log|diff|add|fetch|push|archive|blame|branch|cat-file|check-ignore|config|grep|ls-files|ls-remote|ls-tree|merge-base|remote|rev-list|rev-parse|show|tag|worktree list)(?: |$)/

/** Whether Claude Code says that a git step in `command` can move the working tree, undefined where that is not known. */
export function movesTree(command: string): boolean | undefined {
  // Claude Code finds no step in what is quoted or in a comment. What a heredoc holds was not seen.
  const isQuotedRun = RUNS.test(command)
  const bare = command
    .replace(/\r\n/g, '\n')
    .replace(/\\\n/g, ' ')
    .replace(HEREDOC, (_, dash: string, _quote, _quoted, _word, rest: string, body: string, tabs: string) => {
      const isUnsure = WORD.test(body) || (tabs !== '' && dash === '')

      return `${isUnsure ? UNSURE : ''} ${rest}`
    })
    .replace(COMMENT_OR_QUOTED, text => {
      const isComment = text.startsWith('#')
      // In `"$(cat <<EOF` with no end found, a quote of the heredoc's own may have ended the text too early.
      const isUnsure = WORD.test(text) ? MORE.test(text) || (!isComment && (isQuotedRun || QUOTED_GIT.test(text))) : !isComment && MORE.test(text) && UNREAD.test(text)

      return `${isComment ? '' : 'Q'}${isUnsure ? UNSURE : ''}`
    })

  const steps = bare
    .replace(REDIRECTION, '')
    .split(/[;|&\n]+/)
    .map(step => step.trim().replace(/\s+/g, ' '))
    .filter(step => step.startsWith('git '))
    .map(step => step.slice('git '.length).replace(ELSEWHERE, ''))

  // A word that begins no step stands in some place Claude Code may read or not.
  if (BY_GH.test(command) || UNREAD.test(bare) || steps.length !== (bare.match(WORDS)?.length ?? 0)) {
    return undefined
  }

  const moves = steps.map(step => MOVES.test(step.replace(ASIDE, '')))

  return steps.every((step, i) => moves[i] || STAYS.test(step)) ? moves.includes(true) : undefined
}
