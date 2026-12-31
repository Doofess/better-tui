/**
 * Whether a shell command has a git step that can move the working tree, as Claude Code finds it in the command's text to
 * say so under the files the command changed (Doofess/better-tui#127). Which commands have the sentence was seen for 24 of
 * them (2.1.358, agent-wiki shared/notes/claude-code/
 * 2027-01-01-how-claude-code-draws-the-files-a-shell-call-changed-2.1.358.md, section 7); how Claude Code reads the text was
 * not, so a step written in any other way is not known.
 */

/** Any word `git`, in quotes and comments too, but for a folder's (`.git/x`) or a longer name's (`git-lfs`). */
const WORD = /(?<![\w.-])git(?:\.exe)?(?![\w./\\-])/gi

/** It has git change the branch too; whether Claude Code says so was not seen. */
const BY_GH = /\bgh\s+pr\s+checkout\b/

/** What holds no step of the command's: a heredoc's lines (its first goes on after the word), a comment, and what is quoted. */
const HEREDOC = /(?<!<)<<-?[ \t]*(["']?)([\w-]+)\1(.*)\n[\s\S]*?^\t*\2$/gm
const COMMENT_OR_QUOTED = /(?<=^|[\s;&|(])#.*|'[^']*'|"(?:\\[\s\S]|[^"\\])*"|\\./g
const REDIRECTION = /(?:\d+|&)?[<>]{1,2}&?[ \t]*[^\s;|&()<>]*/g

/** An argument, after its blank, that is no option and nothing another command is to work out. */
const ARG = /(?: [^\s()`-][^\s()`]*)/.source
/** The steps seen to have the sentence, by their words after `git`. */
const MOVES = new RegExp(`^(?:(?:checkout|switch|merge|rebase|restore|cherry-pick|revert)${ARG}+|checkout${ARG} --${ARG}+|pull${ARG}*|reset --hard${ARG}?|stash(?: pop)?|clean -fd)$`)

/**
 * Options that say how much git tells, or how it joins and names what the step brings in. None was seen; they leave the step
 * what it is, so it is taken to have the sentence with them as without (235 of the owner's 1,885 results hang on it).
 */
const ASIDE = / (?:-q|--quiet|--ff-only|--no-ff|--no-edit|--detach|-m Q)(?= |$)/g

/**
 * The steps seen to have none, up to `submodule update`. Then, not seen, steps that write no file of the working tree: they
 * are taken to have none, as most of the first do write some (406 of those results hang on it, 181 beside a step that has it).
 */
const STAYS =
  /^(?:apply|am|status|commit|mv|read-tree|checkout-index|worktree add|bisect start|submodule update|add|archive|blame|branch|cat-file|check-ignore|config|diff|fetch|grep|log|ls-files|ls-remote|ls-tree|merge-base|push|remote|rev-list|rev-parse|show|tag|worktree list)(?: |$)/

/** Whether Claude Code says that a git step in `command` can move the working tree, undefined where that is not known. */
export function movesTree(command: string): boolean | undefined {
  const steps = command
    .replace(/\\\r?\n/g, ' ')
    .replace(HEREDOC, '$3')
    .replace(COMMENT_OR_QUOTED, text => (text.startsWith('#') ? '' : 'Q'))
    .replace(REDIRECTION, '')
    .split(/[;|&\n]+/)
    .map(step => step.trim().replace(/\s+/g, ' '))
    .filter(step => step.startsWith('git '))
    .map(step => step.slice('git '.length))

  // A word that begins no step stands in quotes, in a comment or in some other place Claude Code may read or not.
  if (BY_GH.test(command) || steps.length !== (command.match(WORD)?.length ?? 0)) {
    return undefined
  }

  const moves = steps.map(step => MOVES.test(step.replace(ASIDE, '')))

  return steps.every((step, i) => moves[i] || STAYS.test(step)) ? moves.includes(true) : undefined
}
