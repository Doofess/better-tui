/**
 * Which files a click would run or install and not show (Doofess/better-tui#86): by the name's ending, and for a script,
 * which runs on one PC and opens in an editor on another, by what Windows says of its own (`scriptEditors`). The lists,
 * the question and what it gets wrong: agent-wiki shared/notes/claude-code/
 * 2026-12-29-which-endings-run-and-unlinked-highlight-2.1.358.md.
 */

import type { EngineInterface } from 'claude-code'

/** What Windows takes off a name's end as it opens a file: `a.exe. ` is `a.exe`. */
const IGNORED_END = /[. ]+$/

/**
 * What runs, installs or mounts, whatever the PC, other systems' packages and programs among them. A guard: a click is
 * meant to read, and Windows Terminal 1.25 asks first for the endings in PATHEXT alone. What is missing here is a link.
 * What opens as a document or a folder is not here, though it may hold macros (`.xlsm`).
 */
const RUNS = new Set(
  [
    // Windows: programs, shortcuts, scripts of its own and of other programs' runtimes.
    '.exe .com .scr .pif .cpl .bat .cmd .lnk .url .website .scf .appref-ms .application .xbap .vsto .hta .msc .rdp .wsb .gadget',
    '.vbs .vbe .jse .ws .wsf .wsh .wsc .sct .psc1 .psc2 .shb .shs .chm .hlp .jar .jnlp .pyc .pyo .a3x .luac',
    // Its installers, add-ins, settings and disk images.
    '.msi .msp .msu .msix .appx .msixbundle .appxbundle .emsix .eappx .emsixbundle .eappxbundle .appinstaller .wsl .air',
    '.xll .vsix .xpi .oxt .reg .diagcab .settingcontent-ms .appcontent-ms .theme .themepack .deskthemepack .printerexport .webpnp .pfx .p12 .inf .ins .isp',
    '.iso .img .vhd .vhdx',
    // A Mac.
    '.command .tool .terminal .app .pkg .mpkg .dmg .sparseimage .sparsebundle .toast .scpt .scptd .applescript .workflow .shortcut',
    '.prefpane .saver .wdgt .ipa .mobileconfig .webloc .inetloc .fileloc',
    // Linux.
    '.desktop .deb .rpm .flatpak .flatpakref .flatpakrepo .appimage .run .bin .apk',
  ]
    .join(' ')
    .split(' '),
)

/** What runs or installs on one PC and opens in an editor on another: scripts, and `.snap`, a package or a test's snapshot. */
const SCRIPTS = '.js .mjs .cjs .py .pyw .pyz .pyzw .sh .bash .zsh .fish .rb .rbw .pl .php .lua .tcl .ahk .au3 .r .jl .groovy .ps1 .psm1 .ksh .csh .tcsh .phar .tk .wlua .snap'.split(' ')

/** The packages of a Mac that are folders, which a click opens as it does a file. */
const BUNDLES = new Set(['.app', '.pkg', '.mpkg', '.workflow', '.scptd', '.prefpane', '.saver', '.wdgt', '.sparsebundle'])

/**
 * How files open on this PC: `isMac`, and `editors`, the endings of the scripts known to open in an editor, null while
 * that is not known.
 */
export type Opening = { isMac: boolean; editors: readonly string[] | null }

/** The ending of a path's last name, in lower case, with its dot; '' for none. */
function endingOf(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1).replace(IGNORED_END, '')
  const dot = name.lastIndexOf('.')

  return dot < 0 ? '' : name.slice(dot).toLowerCase()
}

/** Whether `path` is a script's, which may open in an editor. */
export const isScript = (path: string): boolean => SCRIPTS.includes(endingOf(path))

/** Whether a folder at `path` opens as a program or a package. */
export const isBundle = (path: string): boolean => BUNDLES.has(endingOf(path))

/** Whether `text` holds a script's ending, so that how scripts open may matter to it. */
export const namesScript = (text: string): boolean => SCRIPT_NAMED.test(text)

const SCRIPT_NAMED = new RegExp(`\\.(?:${SCRIPTS.map(ending => ending.slice(1)).join('|')})(?![a-z\\d])`, 'i')

/**
 * Whether `path` names a file that may run anywhere a name could end for Windows, whose names hold none of these marks:
 * `a.exe::$DATA`, `a.exe?x`.
 */
export const mayRun = (path: string): boolean =>
  path.split(/[:*?"<>|]/).some(part => {
    const ending = endingOf(part)
    return RUNS.has(ending) || SCRIPTS.includes(ending)
  })

/**
 * Whether a click on the file at `path` would run or install it, or could: a script not known to open in an editor, and
 * on a Mac a name with no ending, which may be a program, as no plugin can read a file's mode.
 */
export function clickRuns(path: string, { isMac, editors }: Opening): boolean {
  const ending = endingOf(path)

  if (RUNS.has(ending) || (SCRIPTS.includes(ending) && editors?.includes(ending) !== true)) {
    return true
  }

  // On a Mac a name that only starts with a dot (`.gitignore`) has no ending, nor has one that ends in a version (`python3.12`).
  return isMac && /^\.?[^.]*$|\.\d*$/.test(path.slice(path.lastIndexOf('/') + 1))
}

/** The programs that show a script and never run it, by their file's name. */
const EDITORS = new Set(['code.exe', 'code - insiders.exe', 'cursor.exe', 'sublime_text.exe', 'notepad.exe', 'notepad++.exe', 'gvim.exe'])
/** Windows 11's own Notepad, an app whose command does not say that it takes the file. */
const NOTEPAD = 'Microsoft.WindowsNotepad_8wekyb3d8bbwe!App'

/**
 * The endings that open in an editor, by the lines the question prints, `ending|program|app id|command`: a known editor
 * (`EDITORS`) that is given the file alone. Anything else (an interpreter, the picker, a program not known) is none.
 */
export function editorsIn(answer: string): string[] {
  return answer.split(/\r?\n/).flatMap(line => {
    const [ending = '', program = '', app = '', ...rest] = line.split('|')
    const command = rest.join('|').toLowerCase()
    const own = program.toLowerCase()

    if (!EDITORS.has(own.slice(own.lastIndexOf('\\') + 1))) {
      return []
    }

    // The program's path is never split at its blanks, as some commands write it with no quotes.
    const start = [`"${own}"`, own].find(written => command.startsWith(written))
    const isAlone = start !== undefined && command.slice(start.length).trim() === '"%1"'

    return isAlone || app === NOTEPAD ? [ending] : []
  })
}

/**
 * The question to Windows, for all the scripts at once: `AssocQueryStringW`, which names what opens an ending and starts
 * nothing, for its program (2), its app (21) and its command (1). An ending whose two registry choices disagree is left
 * out, as which of them a click follows is not known. An error ends it, so that no answer is taken for another's. It
 * holds no `"`, which an argument may lose, and declares the call by hand, as `Add-Type` starts a compiler.
 */
const QUESTION = `
$ErrorActionPreference='Stop'
$t=[AppDomain]::CurrentDomain.DefineDynamicAssembly([Reflection.AssemblyName]'b',[Reflection.Emit.AssemblyBuilderAccess]::Run).DefineDynamicModule('b').DefineType('A','Public')
$m=$t.DefinePInvokeMethod('AssocQueryStringW','shlwapi.dll','Public,Static,PinvokeImpl','Standard',[int],[type[]]@([int],[int],[string],[string],[Text.StringBuilder],[int].MakeByRefType()),'Winapi','Unicode');$m.SetImplementationFlags('PreserveSig')
$a=$t.CreateType()
$k=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts')
function Id($p){$s=if($k){$k.OpenSubKey($p)};if($s){[string]$s.GetValue('ProgId')}}
foreach($e in '${SCRIPTS.join(' ')}'.Split(' ')){
if($k -and $k.OpenSubKey($e+'\\UserChoiceLatest')){$l=Id ($e+'\\UserChoiceLatest\\ProgId');if(!$l){$l=Id ($e+'\\UserChoiceLatest')};if(!$l -or $l -ne (Id ($e+'\\UserChoice'))){continue}}
$r=foreach($w in 2,21,1){$b=[Text.StringBuilder]::new(2048);$n=2048;if($a::AssocQueryStringW(0,$w,$e,'open',$b,[ref]$n) -eq 0){[string]$b}else{''}}
$e+'|'+($r -join '|')}
`

/** How long the question may take, about 0.2 s on the owner's PC (2026-12-29): past it, no script opens in an editor. */
const QUESTION_MS = 10_000

/**
 * The endings of the scripts that open in an editor on this Windows PC, as Windows says; none where it cannot be asked,
 * and none in an ssh session, whose links open on another PC. It starts one process: never in a draw.
 */
export async function scriptEditors($: EngineInterface): Promise<string[]> {
  // Each name written out, as the engine takes no other; one it refuses to read counts as an ssh session's.
  const windows = await $.env.get('SystemRoot').catch(() => undefined)
  const ssh = (await $.env.get('SSH_CONNECTION').catch(() => 'refused')) || (await $.env.get('SSH_CLIENT').catch(() => 'refused'))

  if (!windows || ssh) {
    return []
  }

  // Windows PowerShell by its whole path: a bare name could be a program in the project's folder.
  const argv = [`${windows}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`, '-NoProfile', '-NonInteractive', '-Command', QUESTION]
  const answer = await $.process.run(argv, { timeoutMs: QUESTION_MS }).catch(() => undefined)

  return answer?.exitCode === 0 ? editorsIn(answer.stdout) : []
}
