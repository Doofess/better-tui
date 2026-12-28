/**
 * What the git remotes say: the repo the status bar shows, where the PR badge's number leads, and the GitLab server whose
 * addresses are shortened. Pure: the hooks module reads the remote and the git config.
 */

import type { BarData } from '../types'

/** A remote's address: its host, `web`, that host as an https link names it, where one can, and the path. */
type Remote = { host: string; web?: string; path: string }

/** The address `url` holds, https, ssh or scp style; undefined when it names no path. */
function remoteOf(url: string): Remote | undefined {
  const full = /^([\w+.-]+):\/\/(?:[^@/]*@)?([^/:]+)(:\d+)?\/(.+)$/.exec(url)
  const scp = /^(?:[^@/:]+@)?([^/:]+):(?!\/\/)(.+)$/.exec(url)
  const [name = '', at = ''] = full === null ? [scp?.[1], scp?.[2]] : [full[2], full[4]]
  // `ssh.github.com` and `altssh.gitlab.com` are the two sites' hosts for ssh on port 443.
  const host = name.toLowerCase().replace(/^(?:alt)?ssh\.(?=git(?:hub|lab)\.com$)/, '')
  const path = at.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '')

  if (path === '') {
    return undefined
  }

  if (full?.[1] === 'https') {
    return { host, web: `${host}${full[3] ?? ''}`, path }
  }

  // An ssh name is often the user's own, from their ssh settings (`github-work`, `github.com-work`): with no dot, or a
  // hyphen in its last part, it is no host the web knows. An ssh address's port is not the web's.
  return { host, ...(/\.[a-z\d]+$/.test(host) ? { web: host } : {}), path }
}

/** (host kind, "owner/name") of a remote URL, https or scp style; undefined when it names no path. */
export function remoteRepo(url: string): BarData['repo'] {
  const remote = remoteOf(url)

  if (remote === undefined) {
    return undefined
  }

  const { host, path } = remote
  return { kind: host === 'github.com' ? 'github' : host === 'gitlab.com' || host.includes('gitlab') ? 'gitlab' : 'other', path }
}

/**
 * The host of a GitLab remote as its pages' addresses name it, an https one's port with it; undefined for another remote
 * and where the web does not know the host (`remoteOf`).
 */
export function gitlabHost(url: string): string | undefined {
  return remoteRepo(url)?.kind === 'gitlab' ? remoteOf(url)?.web : undefined
}

/** The remotes of a git config's text: each one's first address, and what `gh` resolved it to. */
function remotesIn(config: string): { name: string; url?: string; resolved?: string }[] {
  const remotes: { name: string; url?: string; resolved?: string }[] = []
  let remote: (typeof remotes)[number] | undefined

  for (const line of config.split(/\r?\n/)) {
    const section = /^\s*\[\s*([^\s\]"]+)(?:\s+"(.*)")?\s*\]/.exec(line)

    if (section !== null) {
      const [, kind = '', name] = section
      remote = kind.toLowerCase() === 'remote' && name !== undefined ? { name } : undefined

      if (remote !== undefined) {
        remotes.push(remote)
      }
    }

    const [, key = '', value = ''] = /^\s*([\w-]+)\s*=\s*"?([^"\s]+)"?/.exec(line) ?? []

    if (remote !== undefined && key.toLowerCase() === 'url') {
      remote.url ??= value
    } else if (remote !== undefined && key.toLowerCase() === 'gh-resolved') {
      remote.resolved = value
    }
  }

  return remotes
}

/**
 * What the PR badge's number goes after to make its link, by the badge's mark: `#` a pull request on GitHub, `!` a merge
 * request on GitLab. None for a mark whose repo is not known. `origin` is the origin remote's address, `config` the text of
 * the main working tree's `.git/config`.
 *
 * Claude Code's badge gives a number alone, and in a fork's checkout that is mostly the parent's. For a pull request `gh`
 * knows it, and keeps its answer in the config: `gh-resolved` at `base` on the remote of the repo the pull requests are
 * on, or that repo's `owner/name` on the same host. Without one, another repo among the remotes on the origin's host means
 * either may be meant; so does one on a name of the user's own (`remoteOf`), which may be that host. A fork with no other
 * remote cannot be told from any other repo: its badge leads to the fork.
 */
export function badgeLinks(origin: string | undefined, config: string): NonNullable<BarData['badgeLinks']> {
  const remotes = remotesIn(config).map(({ name, url, resolved }) => {
    const address = name === 'origin' ? (origin ?? url) : url
    return { remote: address === undefined ? undefined : remoteOf(address), resolved }
  })
  const own = origin === undefined ? undefined : remoteOf(origin)
  const isOther = (other: Remote | undefined) => {
    // A path on the disk is no ssh name: a drive is one letter, and a repo on a host is under its owner.
    const mayBeHost = other !== undefined && (other.host === own?.host || (other.web === undefined && other.host.length > 1 && other.path.includes('/')))
    return mayBeHost && other.path.toLowerCase() !== own?.path.toLowerCase()
  }
  const known = remotes.some(({ remote }) => isOther(remote)) ? undefined : own
  const resolved = remotes.find(remote => remote.resolved !== undefined)
  const pulls = resolved === undefined ? known : resolved.remote
  const path = resolved?.resolved === undefined || resolved.resolved === 'base' ? pulls?.path : resolved.resolved

  return {
    ...(pulls?.web !== undefined && pulls.host.includes('github') ? { '#': `https://${pulls.web}/${path}/pull/` } : {}),
    ...(known?.web !== undefined && !known.host.includes('github') ? { '!': `https://${known.web}/${known.path}/-/merge_requests/` } : {}),
  }
}
