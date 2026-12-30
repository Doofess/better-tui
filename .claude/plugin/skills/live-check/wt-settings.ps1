# The temporary entries a capture adds to Windows Terminal's settings: reading and editing that file, the machine-wide
# lock each edit runs under, and the note that names an entry's capture. capture.ps1 dot-sources it, and so does
# hidden-clean.ps1, which takes a killed hidden capture's entries out (Doofess/better-tui#89; until then these were
# capture.ps1's own). It uses its caller's $token, the capture's 32 hex, and $wtFile, Terminal's settings file.

# Windows Terminal's settings.json is JSON with comments and trailing commas (JSONC). One scanner, the functions below,
# both reads it and edits it, so the two never disagree. The index past the string or comment that starts at $i, or $i
# where none does.
function Skip-WtText([string]$t, [int]$i) {
  if ($t[$i] -eq '"') {
    $i++
    while ($i -lt $t.Length -and $t[$i] -ne '"') { if ($t[$i] -eq '\') { $i++ }; $i++ }
    return $i + 1
  }
  if ($t[$i] -eq '/' -and $i + 1 -lt $t.Length) {
    if ($t[$i + 1] -eq '/') { $e = $t.IndexOf("`n", $i); if ($e -lt 0) { return $t.Length }; return $e }
    if ($t[$i + 1] -eq '*') { $e = $t.IndexOf('*/', $i + 2); if ($e -lt 0) { return $t.Length }; return $e + 2 }
  }
  return $i
}
# The index past the whitespace and comments from $i on.
function Skip-WtSpace([string]$t, [int]$i) {
  while ($i -lt $t.Length) {
    if ([char]::IsWhiteSpace($t[$i])) { $i++; continue }
    if ($t[$i] -eq '"') { break }
    $n = Skip-WtText $t $i
    if ($n -eq $i) { break }
    $i = $n
  }
  return $i
}
# The settings as objects: the text without its comments and trailing commas, which 5.1's ConvertFrom-Json refuses.
function ConvertFrom-Wt([string]$t) {
  $plain = New-Object Text.StringBuilder
  $i = 0
  while ($i -lt $t.Length) {
    $n = Skip-WtText $t $i
    if ($n -ne $i) {
      if ($t[$i] -eq '"') { [void]$plain.Append($t, $i, [Math]::Min($n, $t.Length) - $i) }
      $i = $n; continue
    }
    $c = $t[$i]; $i++
    if ($c -eq ',') { $j = Skip-WtSpace $t $i; if ($j -lt $t.Length -and '}]'.IndexOf($t[$j]) -ge 0) { continue } }
    [void]$plain.Append($c)
  }
  return $plain.ToString() | ConvertFrom-Json
}
# The index of the bracket that closes the one at $open, or the text's end.
function Get-WtEnd([string]$t, [int]$open) {
  $depth = 0; $i = $open
  while ($i -lt $t.Length) {
    $n = Skip-WtText $t $i
    if ($n -ne $i) { $i = $n; continue }
    if ('{['.IndexOf($t[$i]) -ge 0) { $depth++ } elseif ('}]'.IndexOf($t[$i]) -ge 0) { $depth--; if (-not $depth) { return $i } }
    $i++
  }
  return $t.Length
}
# The lists a capture adds to: profiles.list, or profiles itself in the older layout, and schemes.
$profileLists = '/profiles/list', '/profiles'
$schemeLists = , '/schemes'
# The index of the [ that opens the first of the lists $paths names that the text holds; -1 where it holds none.
function Find-WtList([string]$t, [string[]]$paths) {
  $path = New-Object Collections.Generic.List[string]
  $str = ''; $key = ''; $i = 0
  while ($i -lt $t.Length) {
    $n = Skip-WtText $t $i
    if ($n -ne $i) { if ($t[$i] -eq '"') { $str = $t.Substring($i + 1, $n - $i - 2) }; $i = $n; continue }
    $c = $t[$i]
    if ($c -eq ':') { $key = $str }
    elseif ($c -eq ',') { $key = '' }
    elseif ($c -eq '{' -or $c -eq '[') {
      $path.Add($key); $key = ''
      if ($c -eq '[' -and $paths -ccontains ($path -join '/')) { return $i }
    }
    elseif (($c -eq '}' -or $c -eq ']') -and $path.Count) { $path.RemoveAt($path.Count - 1) }
    $i++
  }
  return -1
}
# The text without the entry of the list $paths names whose $key is $value (a profile's guid, a scheme's name), and the
# whitespace and comma that set it apart, as the capture added it; $null where no entry there has it.
function Remove-WtEntry([string]$t, [string[]]$paths, [string]$key, [string]$value) {
  $open = Find-WtList $t $paths
  if ($open -lt 0) { return $null }
  $end = Get-WtEnd $t $open
  $i = $open + 1
  while ($i -lt $end) {
    $n = Skip-WtText $t $i
    if ($n -ne $i) { $i = $n; continue }
    if ($t[$i] -ne '{') { $i++; continue }
    $close = Get-WtEnd $t $i
    if ($t.Substring($i, $close - $i + 1) -match ('"' + $key + '"\s*:\s*"' + [regex]::Escape($value) + '"')) {
      return Remove-WtSpan $t $i $close
    }
    $i = $close + 1
  }
  return $null
}
# The text without the span from $i to $close, the whitespace before it and the comma that sets it apart.
function Remove-WtSpan([string]$t, [int]$i, [int]$close) {
  $a = $i; while ($a -gt 0 -and [char]::IsWhiteSpace($t[$a - 1])) { $a-- }
  $b = $close + 1; $j = $b; while ($j -lt $t.Length -and [char]::IsWhiteSpace($t[$j])) { $j++ }
  if ($j -lt $t.Length -and $t[$j] -eq ',') { $b = $j + 1 } elseif ($a -gt 0 -and $t[$a - 1] -eq ',') { $a-- }
  return $t.Substring(0, $a) + $t.Substring($b)
}
# The text without the member whose value is the list $paths names, key and all, as the capture added it; $null where
# there is none, or the list holds anything, as an entry or a comment there is someone else's.
function Remove-WtMember([string]$t, [string[]]$paths) {
  $open = Find-WtList $t $paths
  if ($open -lt 0) { return $null }
  $end = Get-WtEnd $t $open
  if ($end -ge $t.Length -or $t.Substring($open + 1, $end - $open - 1).Trim()) { return $null }
  # Back from the [ over the colon to the key's opening quote: a key the capture wrote holds no quote of its own.
  $k = $open - 1; while ($k -ge 0 -and [char]::IsWhiteSpace($t[$k])) { $k-- }
  if ($k -lt 0 -or $t[$k] -ne ':') { return $null }
  $k--; while ($k -ge 0 -and [char]::IsWhiteSpace($t[$k])) { $k-- }
  if ($k -lt 1 -or $t[$k] -ne '"') { return $null }
  $k = $t.LastIndexOf('"', $k - 1)
  if ($k -lt 0) { return $null }
  return Remove-WtSpan $t $k $end
}
# Hands the text of Terminal's settings file ($wtFile) to $edit, which returns what it did with the new text as Text
# ($null for none), writes that back, keeping the file's UTF-8 BOM or its lack of one, and returns what $edit returned.
function Update-WtFile([scriptblock]$edit) {
  $bytes = [IO.File]::ReadAllBytes($wtFile)
  $skip = if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) { 3 } else { 0 }
  $done = & $edit ((New-Object Text.UTF8Encoding $false).GetString($bytes, $skip, $bytes.Length - $skip))
  if ($null -ne $done.Text) { [IO.File]::WriteAllText($wtFile, $done.Text, (New-Object Text.UTF8Encoding ([bool]$skip))) }
  return $done
}
# Each temporary entry a capture adds to Terminal's settings is one record (Doofess/claude-setup#440): its Kind (profile or scheme), the
# Lists it goes in (the first of them the file holds), the Key and Value it is found by, its Text and the Indent before
# it, its Name in what the capture says, and as the capture goes whether it was Added, whether the add made its list
# (Made) and whether it stays in the file (Left).
function New-WtRecord([string]$kind, [string[]]$lists, [string]$key, [string]$value, [string]$text, [string]$indent,
    [string]$name) {
  [pscustomobject]@{ Kind = $kind; Lists = $lists; Key = $key; Value = $value; Text = $text; Indent = $indent
    Name = $name; Added = $false; Made = $false; Left = $false }
}
# The text $t with each record's entry added where its list opens, the later first so an earlier one's index holds, as
# Text, and the kinds whose list the add made as Made; or no Text and the place the file lacks as Missing. The place is
# found in the very text the entry goes into, so a file changed since it was read gets nothing outside a list.
function Add-WtEntries([string]$t, [object[]]$records) {
  $nl = if ($t.Contains("`r`n")) { "`r`n" } else { "`n" }
  $inserts = @{}   # each list's opening index: the text to insert after it
  $made = @()
  foreach ($record in $records) {
    $open = Find-WtList $t $record.Lists
    if ($open -ge 0) { $inserts[$open] = $nl + $record.Indent + $record.Text + ','; continue }
    if ($record.Kind -cne 'scheme') { return @{ Missing = "$($record.Kind)s list" } }
    # Why a list of its own (Doofess/claude-setup#431, the owner's case 1): a file with no schemes gets one, first in the settings object,
    # which the removal takes out again while it holds nothing else.
    $open = Skip-WtSpace $t 0
    if ($open -ge $t.Length -or $t[$open] -ne '{') { return @{ Missing = 'settings object' } }
    $inserts[$open] = $nl + '    "schemes": [' + $nl + $record.Indent + $record.Text + $nl + '    ],'
    $made += $record.Kind
  }
  foreach ($open in @($inserts.Keys | Sort-Object -Descending)) { $t = $t.Insert($open + 1, $inserts[$open]) }
  return @{ Text = $t; Made = $made }
}
# The text $t without each record's entry, as the capture added it, and without a list the add made while nothing else
# is in it, as Text ($null where nothing changed); the records no entry there matches any more as Gone (someone took it
# out or changed it), and the kinds whose made list went as Emptied.
function Remove-WtEntries([string]$t, [object[]]$records) {
  $u = $t; $gone = @(); $emptied = @()
  foreach ($record in $records) {
    $v = Remove-WtEntry $u $record.Lists $record.Key $record.Value
    if ($null -eq $v) { $gone += $record } else { $u = $v }
    if ($record.Made) { $v = Remove-WtMember $u $record.Lists; if ($null -ne $v) { $u = $v; $emptied += $record.Kind } }
  }
  return @{ Text = $(if ($u -cne $t) { $u }); Gone = $gone; Emptied = $emptied }
}
# Why under the machine-wide lock (Doofess/claude-setup#375, spec Doofess/claude-setup#361): an install and other captures edit Terminal's settings too, so a
# capture holds the lock for each of its two edits, the add and the removal, and one that comes second waits its turn.
# Why only while it edits (Doofess/claude-setup#431 case C16; a profile too since Doofess/claude-setup#440): a merge or an install waits for an edit, never a whole
# capture, and captures started together run together, each in entries of its own. Why the installed lead plugin's
# lock (Doofess/claude-setup#485): it is this PC's one machine-wide lock, which Doofess/claude-setup's captures, merges
# and installs take too. lock-hold.mjs, run under its machine_lock.py, holds it until its input closes: here, once the
# edit is done, or as this process ends, a crash included.
$lockProcess = $null
# Takes the lock, waiting while another command holds it (machine_lock.py says so on stderr), at most $seconds when
# that is above 0; '' once it is held, else why not.
function Lock-Terminal([int]$seconds = 0) {
  $lock = Join-Path $HOME '.claude\claude-setup-plugins\lead\scripts\machine_lock.py'
  if (-not (Test-Path -LiteralPath $lock -PathType Leaf)) {
    return "$lock, the installed lead plugin's machine-wide lock, is missing (Doofess/claude-setup's installer puts it)"
  }
  $python = @(Get-Command python -CommandType Application -ErrorAction SilentlyContinue)
  if (-not $python.Count) { return 'no python is on PATH to run it' }
  $node = @(Get-Command node -CommandType Application -ErrorAction SilentlyContinue)
  if (-not $node.Count) { return 'no node is on PATH' }
  $psi = New-Object Diagnostics.ProcessStartInfo $python[0].Source
  $psi.Arguments = '-I -S "{0}" "{1}" "{2}" livecheck-{3}' -f $lock, $node[0].Source,
    (Join-Path $PSScriptRoot 'lock-hold.mjs'), $token
  $psi.UseShellExecute = $false; $psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true
  try { $script:lockProcess = [Diagnostics.Process]::Start($psi) } catch { return "python did not start: $($_.Exception.Message)" }
  $read = $script:lockProcess.StandardOutput.ReadLineAsync()
  if ($seconds -gt 0 -and -not $read.Wait($seconds * 1000)) {
    # Given up by closing its input, as Unlock-Terminal releases a held lock, without waiting for it: lock-hold.mjs
    # then ends the moment machine_lock.py runs it, so a lock taken later is freed at once, and machine_lock.py gives
    # up its wait itself once this process is gone. No stray holder is left.
    try { $script:lockProcess.StandardInput.Close() } catch { }
    $script:lockProcess = $null
    return "the machine-wide lock was not free within $seconds s"
  }
  $said = $read.Result
  if ($said -cne 'held') { Unlock-Terminal; return "$lock did not take it (its error is above)" }
  return ''
}
function Unlock-Terminal {
  if (-not $script:lockProcess) { return }
  try { $script:lockProcess.StandardInput.Close(); [void]$script:lockProcess.WaitForExit(10000) } catch { }
  $script:lockProcess = $null
}
# Why bounded (PR Doofess/claude-setup#439 review): a merge or an install can hold the lock past the caller's tool timeout, which would
# kill this capture mid-wait with nothing said; the skill states the bound, so a caller sets its timeout past it.
# LIVECHECK_LOCK_WAIT, in seconds, sets another (the tests' short one).
function Get-LockWait { if ("$env:LIVECHECK_LOCK_WAIT" -match '^[1-9][0-9]{0,4}$') { [int]$env:LIVECHECK_LOCK_WAIT } else { 120 } }
# Why a note per capture (Doofess/claude-setup#431, the owner's case 2; its profile too, Doofess/claude-setup#440): livecheck-<token>.owner in the temp folder
# holds the pid and start time of the capture whose entries are named livecheck-<token>, so another capture tells one
# still running (that process, started then) from a leftover (none, or the pid used again). stop-demo.ps1 leaves it,
# as the entries outlive the demo's stop. Why a second line, "left <kinds> made <kinds>" (PR Doofess/claude-setup#465 review): a removal that
# could not run (the lock not free within its wait, the file unwritable) leaves the entries as the capture added them,
# so the note stays, saying which, and the next capture takes them out rather than refusing every capture after it. A
# hidden capture writes that line before its add (Doofess/better-tui#89), so should it be killed, hidden-clean.ps1 takes
# them out, else the next capture; a shown one that is killed left no such line, and its entries are refused.
function Get-OwnerNote([string]$name) { Join-Path ([IO.Path]::GetTempPath()) "$name.owner" }
# The note's second line for $records, those of them whose list the add made among them.
function Get-LeftLine([object[]]$records) {
  $made = @($records | Where-Object { $_.Made } | ForEach-Object { $_.Kind }) -join ','
  "left $(@($records | ForEach-Object { $_.Kind }) -join ',') made $(if ($made) { $made } else { '-' })"
}
# The lines of the note of the capture whose entries are named $name, or none.
function Read-OwnerNote([string]$name) {
  try { return @(([IO.File]::ReadAllText((Get-OwnerNote $name))).Trim() -split '\r?\n') } catch { return @() }
}
# The kinds a gone capture's note says its removal left in (Left) and the lists among them it had made (Made).
function Get-LeftByNote([string]$name) {
  $line = @(Read-OwnerNote $name)[1]
  if ("$line" -notmatch '^left (\S+) made (\S+)$') { return @{ Left = @(); Made = @() } }
  return @{ Left = @($Matches[1] -split ','); Made = @($Matches[2] -split ',' | Where-Object { $_ -ne '-' }) }
}
# The record of the $kind entry the gone capture named $name left in, found by that name, as its note says.
function New-StrandedRecord([string]$kind, [string]$name) {
  $record = New-WtRecord $kind $(if ($kind -ceq 'profile') { $profileLists } else { $schemeLists }) 'name' $name '' '' $name
  $record.Made = @((Get-LeftByNote $name).Made) -ccontains $kind
  $record
}
