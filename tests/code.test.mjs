// Code split into its kinds (plugin/hooks/code.ts, Doofess/better-tui#117), through `splitWhole` as the plugin calls it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { hooksOf } from "./plugin-source.mjs";

const { splitWhole } = await import(new URL("code.ts", hooksOf()).href);

/** The runs of one text's lines: from anywhere in a file, as most of a diff's are, or with `isTop` from its first line. */
const splitCode = (name, lines, isTop = false) => splitWhole(name, [{ lines, isTop }])?.[0];

/** A line's runs that are not plain, as `kind:text`, the blanks at a run's ends left out. */
const kindsIn = (runs) => runs.filter(({ kind }) => kind !== "plain").map(({ kind, text }) => `${kind}:${text.trim()}`);
/** The same for one line of a file, or code in a language, by its name. */
const inLine = (name, line) => kindsIn(splitCode(name, [line])[0]);
/** Whether two names' lines are read alike. */
const alike = (name, other, line) => assert.deepEqual(splitCode(name, [line]), splitCode(other, [line]), `${name} as ${other}`);

test("a line of TypeScript is its runs in order, neighbours of one kind as one run", () => {
  assert.deepEqual(splitCode("src/a.ts", ["const size = 2 // cells"]), [
    [
      { text: "const", kind: "declaration" },
      { text: " size = ", kind: "plain" },
      { text: "2", kind: "number" },
      { text: " ", kind: "plain" },
      { text: "// cells", kind: "comment" },
    ],
  ]);
});

test("a blank between two runs of one kind goes with them, as it shows no colour", () => {
  // Each run is a node of the tree a caller draws, and Claude Code refuses a tree of more than 20,000.
  assert.deepEqual(splitCode("ts", ["export default x"]), [[{ text: "export default", kind: "keyword" }, { text: " x", kind: "plain" }]]);
});

test("the file's ending names the language, in any case, and so does the language's own name", () => {
  const typescript = "export const a: number = 1";
  for (const name of ["a.ts", "a.tsx", "a.mts", "a.cts", "a.d.ts", "C:\\dev\\x.y\\A.TS", "ts", "tsx", "TypeScript"]) alike(name, "src/a.ts", typescript);
  for (const name of ["a.js", "a.jsx", "a.mjs", "a.cjs", "js", "jsx", "javascript"]) alike(name, "x.js", "var a = `b`");
  for (const [names, line, kinds] of [
    [["a.rs", "rs", "rust"], "fn a() {}", ["declaration:fn", "builtin:a"]],
    [["a.py", "py", "python"], "def a(): # b", ["declaration:def", "builtin:a", "comment:# b"]],
    [["a.ps1", "a.psm1", "ps1", "powershell", "pwsh"], "Get-Item 'a'", ["builtin:Get-Item", "string:'a'"]],
    [["a.toml", "a.ini", "toml", "ini"], "a = true", ["builtin:a", "number:true"]],
    [["a.css", "css"], "color: red;", ["builtin:color"]],
    [["a.json", "json", "jsonc"], '"a": 1', ['builtin:"a"', "number:1"]],
    [["a.sh", "a.bash", "sh", "bash", "shell", "zsh"], "echo 'a' # b", ["builtin:echo", "string:'a'", "comment:# b"]],
    [["a.bat", "a.cmd", "bat", "cmd", "batch"], "rem a", ["comment:rem a"]],
    [["a.yml", "a.yaml", "yml", "yaml"], "a: 1", ["builtin:a:", "number:1"]],
    [["a.html", "a.xml", "a.svg", "html", "xml", "svg"], '<a b="c">', ["builtin:b", 'string:"c"']],
    [["a.md", "README.MD", "md", "markdown"], "> a", ["comment:> a"]],
  ]) {
    for (const name of names) assert.deepEqual(inLine(name, line), kinds, name);
  }
});

test("a name that says no language gives nothing", () => {
  for (const name of ["", "LICENSE", "a.txt", "a.", ".gitignore", "bin/python", "C:\\tools\\bash", "constructor", "a.__proto__", "a.rs.bak", "text"]) {
    assert.equal(splitCode(name, ["const a = 1"]), undefined, name);
  }
});

test("the words that declare are a kind of their own, and the other keywords are not", () => {
  // Observed in Claude Code's previews (2.1.358, the note code.ts names): cyan for `const let function` (TypeScript), `fn let`
  // (Rust), `def` (Python) and `function class` (PowerShell), pink for the words after the semicolon here.
  assert.deepEqual(inLine("ts", "const let function; new if return in of for"), ["declaration:const let function", "keyword:new if return in of for"]);
  assert.deepEqual(inLine("rs", "for a in b { let c = 1; }"), ["keyword:for", "keyword:in", "declaration:let", "number:1"]);
  assert.deepEqual(inLine("py", "return not a if b else c"), ["keyword:return not", "keyword:if", "keyword:else"]);
  assert.deepEqual(inLine("ps1", "class A { }"), ["declaration:class", "builtin:A"]);
  assert.deepEqual(inLine("ps1", "if ($a -eq 1) { exit }"), ["keyword:if", "keyword:-eq", "number:1", "keyword:exit"]);
  // The like of them, by the same sense.
  for (const [name, words] of Object.entries({
    ts: ["var", "class", "interface", "enum", "namespace", "type"],
    rs: ["const", "static", "struct", "enum", "trait", "impl", "mod", "type", "union"],
    py: ["class", "lambda"],
    ps1: ["function", "enum", "filter"],
    sh: ["function"],
  })) {
    for (const word of words) assert.equal(inLine(name, `${word} Abc {`)[0], `declaration:${word}`, name);
  }
  assert.deepEqual(inLine("ts", "import { a } from 'b'"), ["keyword:import", "keyword:from", "string:'b'"]);
  assert.deepEqual(inLine("ts", "static async b() {"), ["keyword:static async", "builtin:b"]);
});

test("parameters are a kind of their own, and what stands in them keeps its own", () => {
  assert.deepEqual(inLine("ts", "function a(b, c = 2) {}"), ["declaration:function", "builtin:a", "parameter:b, c =", "number:2"]);
  assert.deepEqual(inLine("py", "def a(b, *c):"), ["declaration:def", "builtin:a", "parameter:b, *c"]);
});

test("each other kind is the one Claude Code's previews draw", () => {
  // The scopes each colour was seen on (the same note, sections 3 and "Scope map that matched").
  assert.deepEqual(inLine("ts", "x.replace(/`+/g, null)"), ["builtin:replace", "string:/`+/g", "number:null"]);
  assert.deepEqual(inLine("ts", "`a ${b} c`"), ["string:`a", "string:c`"]);
  assert.deepEqual(inLine("rs", '#[test] println!("{x}")'), ["comment:#[test]", "builtin:println!", 'string:"{x}"']);
  assert.deepEqual(inLine("css", ".a p { max-inline-size: 72ch; color: var(--b) }"), ["builtin:max-inline-size", "number:72ch", "builtin:color", "builtin:var"]);
  assert.deepEqual(inLine("ps1", "[IO.File]::Open($a, -not $b)"), ["builtin:IO.File", "keyword:-not"]);
  // A method's name is plain in Python alone, but where a built-in function has the same.
  assert.deepEqual(inLine("py", "a.fullmatch(b) or len(re.compile(c))"), ["keyword:or", "builtin:len", "builtin:compile"]);
  assert.deepEqual(inLine("rs", "a.into(b)"), ["builtin:into"]);
  assert.deepEqual(inLine("toml", "[a.b]"), []);
  assert.deepEqual(inLine("md", "# A `b` **c**"), []);
  assert.deepEqual(inLine("md", "a `b` [c](d)"), ["string:c"]);
  assert.deepEqual(inLine("html", "<b>a &amp; c</b>"), ["number:&amp;"]);
  // A literal is of its kind even where the grammar has the word as a keyword too.
  assert.deepEqual(inLine("json", "[true, null]"), ["number:true", "number:null"]);
});

/** Each letter a kind is written with below, the first of its name but for `plain`, a dot. */
const LETTERS = { keyword: "k", declaration: "d", parameter: "a", builtin: "b", string: "s", number: "n", comment: "c", plain: "." };

/**
 * `text`, each of its lines with its kinds under it, a letter for each character and a blank for a blank: how the lines of
 * a construct over several of them are written out here, and how a failure shows them.
 */
const drawn = (name, text, isTop) => {
  const lines = text.split("\n");
  return splitCode(name, lines, isTop)
    .map((runs, i) => {
      const letters = runs.map(({ text: t, kind }) => t.replace(/\S/g, LETTERS[kind])).join("");
      return `${lines[i]}\n${letters}`.trimEnd();
    })
    .join("\n");
};
/** `rows` as `drawn` writes them: each odd line of code, the even one under it its letters. */
const holds = (name, rows, isTop = false) => {
  const lines = rows.replace(/^\n/, "").trimEnd().split("\n");
  const code = lines.filter((_, i) => i % 2 === 0).join("\n");
  assert.equal(drawn(name, code, isTop), lines.map((line) => line.trimEnd()).join("\n"), name);
};
/** The same from anywhere in a file and from its top: nothing in the lines shows, or seems to, that they start in a comment or a string. */
const holdsAnywhere = (name, rows) => [false, true].forEach((isTop) => holds(name, rows, isTop));

test("a comment over several lines is a comment to its end, and the code after it is code", () => {
  holds("ts", `
let a = 1 /* it's
ddd . . n cc cccc
 return "x" if
 cccccc ccc cc
b */ const c = 'd'
c cc ddddd . . sss
`);
  holds("ts", `
/** Whether \`a\`
ccc ccccccc ccc
 * @param {string} b the b
 c cccccc cccccccc c ccc c
 */
 cc
export const c = 1
kkkkkk ddddd . . n
`);
  holds("css", `
a { /* color: red;
. . cc cccccc cccc
 margin: 0; */ color: red;
 ccccccc cc cc bbbbb. ....
`);
  // Rust's comments stand in one another.
  holds("rs", `
/* a /* b
cc c cc c
c */ let
c cc ccc
d */ let e = 1;
c cc ddd . . n.
`);
  holds("ps1", `
<# .SYNOPSIS
cc ccccccccc
  if it's "a"
  cc cccc ccc
#> function A {}
cc dddddddd b ..
`);
  for (const name of ["html", "svg", "md"]) {
    holds(name, `
<!-- a
cccc c
 <b>c</b>
 cccccccc
-->
ccc
`);
  }
  // highlight.js finds no comment in Markdown: one in inline code is none, and no fence in one opens a code block.
  holds("md", `
a <!-- b --> \`<!-- c\` <!-- d
. cccc c ccc ..... .. cccc c
\`\`\`ts
ccccc
--> \`e\`
ccc ...
`);
});

test("a string over several lines is a string to its end, and the code put into it is code", () => {
  holds("ts", `
const a = \`if \${b.c(1)}
ddddd . . sss ......n..
return \\\` \${d(\`e\`)} 'f'
ssssss ss ....sss.. sss
\` + 'g'
s . sss
`);
  holds("ts", `
const a = \`<ul>\${b.map(c => {
ddddd . . sssss......... .. .
  return \`<li>\${c}
  kkkkkk sssss....
  </li>\`
  ssssss
}).join('')}</ul>
........ss..sssss
if\` + 1
sss . n
`);
  holds("ts", `
f(\`a
b.ss
b\`, \`c
ss. ss
d\`)
ss.
let e
ddd .
`);
  holds("ts", `
const a = html\`<b>
ddddd . . ........
return 1
ssssss s
</b>\`
sssss
let c
ddd .
`);
  holds("py", `
def a():
ddd b...
    """Do a.
    sssss ss
    >>> return if it's 1
    sss ssssss ss ssss s
    """
    sss
    return 1
    kkkkkk n
x = f'''a {b}
. . sssss ...
if {c} """ d
ss ... sss s
''' + "e"
sss . sss
f("""
..sss
a = b
s s s
""")
sss.
`);
  holds("ps1", `
$a = @"
.. . ss
if "a" $b '@
ss sss .. ss
"@ -eq 1
ss kkk n
$c = @'
.. . ss
if $d "@
ss ss ss
'@
ss
if
kk
`);
  holds("toml", `
a = """
b . sss
b = 1
s s s
""" # c
sss c c
c = 1
b . n
`);
  holds("rs", `
let a = r#"if "b"
ddd . . sssss sss
let c = 1;
sss s s ss
"#; let d = "if b \\
ss. ddd . . sss s s
    return c"; let e = 1;
    ssssss ss. ddd . . n.
`);
  holds("sh", `
cat <<EOF
bbb ..sss
if [ a ]
ss s s s
EOF
sss
cat <<-'END' > x
bbb ...sssss . .
if [ a ]
ss s s s
	END
	sss
awk '
... s
  if ($1) { print "a" }
  ss ssss s sssss sss s
' b
s .
`);
  holds("yaml", `
- run: |
. bbbb s
    if a: 1
    ss ss s
  name: >-
  bbbbb ss
    c: 1
    ss s
- |
. s
  c: 1
  ss s
- d
. s
# a: |
c cc c
d: 1
bb n
`);
});

test("lines from the middle of a comment or a string are read as such where they show it", () => {
  holds("ts", `
if it's "a"
cc cccc ccc
 let b */ let c = 1
 ccc c cc ddd . . n
let d
ddd .
`);
  holds("ts", `
 * let a
 c ccc c
 */
 cc
let b
ddd .
`);
  // No end and no start among the lines: only what each starts with shows it.
  holds("ts", `
let a = 1;
ddd . . n.
 * let b
 c ccc c
 * let c
 c ccc c
`);
  // With code above it, the comment starts where its lines do.
  holds("css", `
}
.
 * a: 1
 c cc c
 */
 cc
b { color: red }
. . bbbbb. ... .
`);
  holds("rs", `
 see "a" https://b.c/ */
 ccc ccc cccccccccccc cc
let d
ddd .
`);
  holds("ps1", `
  if it's
  cc cccc
#> function A {}
cc dddddddd b ..
`);
  holds("ps1", `
if "a"
ss sss
"@ -eq 1
ss kkk n
`);
  holds("html", `
if a="b"
cc ccccc
--> <b a="c">
ccc .. b.sss.
`);
  holds("md", `
some \`a\`
cccc ccc
-->
ccc
> b
c c
`);
  holds("py", `
    Do if a.
    ss ss ss
    """
    sss
    return 1
    kkkkkk n
`);
  holds("toml", `
if a
ss s
"""
sss
b = 1
b . n
`);
  holds("ts", `
  if \${a} b
  ss .... s
\`;
s.
const c = \`d\`
ddddd . . sss
`);
  // Cut before its end: nothing after its start is code.
  holds("py", `
def b():
ddd b...
    """
    sss
    Do if b.
    ss ss ss
`);
  holds("ts", `
const a = \`
ddddd . . s
SELECT a FROM b
ssssss s ssss s
WHERE c = \${d}
sssss s s ....
`);
});

test("a code fence in a comment that starts above the lines is no string that goes on past its end", () => {
  holds("ts", `
let a
ccc c
\`\`\`
ccc
 */
 cc
let b
ddd .
`);
  // One that does go on, with a comment in it.
  holds("ts", `
const a = \`
ddddd . . s
a { /* b
s s ss s
*/ }
ss s
c
s
`);
});

test("what only looks like the end or the start of a comment is none", () => {
  holds("ts", `
const a = 'src/**/*.ts'
ddddd . . sssssssssssss
const b = /a*/.exec("*/5 *")
ddddd . . ssss.bbbb.ssss ss.
/^a*/.test(b)
......bbbb...
// a */
cc c cc
<p>image/*</p>
........cccccc
const d = 1
ddddd . . n
`);
  holds("rs", `
use a;
kkk ..
f(r#"case "\${s##*/}" in"#, b);
b.sssssss ssssssssss ssss. ...
let c = r#"case "\${s##*/}" in"#
ddd . . sssssss ssssssssss ssss
`);
  holds("rs", `
let a = b
ddd . . .
    * 2
    . n
    * 3;
    . n.
`);
  holds("ps1", `
# a #> b
c c cc c
if 1
kk n
`);
  holds("md", `
a --> b
. ... .
[a](b)
.s....
`);
  holds("sh", `
x=$((a<<EOF))
.............
echo "a <<EOF" <<< 'b'
bbbb ss ssssss ... sss
if c
kk .
`);
});

test("a mark that ends a comment or a string is judged by what the lines above it opened", () => {
  // In a comment a quote is none, however like the end of a string it stands.
  holdsAnywhere("ts", `
/**
ccc
 * Runs the checks.
 c cccc ccc ccccccc
 * Use \`--watch\` to keep on.
 c ccc ccccccccc cc cccc ccc
 */
 cc
const a = 1
ddddd . . n
`);
  // In a string a pattern of files ends no comment, and opens none.
  holdsAnywhere("ts", `
import fs from 'node:fs'
kkkkkk .. kkkk sssssssss
const a = 1
ddddd . . n
const USAGE = \`Usage: lint [files]
ddddd ..... . sssssss ssss sssssss
  lint **/*.ts
  ssss sssssss
\`
s
export const b = 2
kkkkkk ddddd . . n
`);
  holdsAnywhere("rs", `
use std::fs;
kkk ........
fn main() {
dd bbbb.. .
  println!("usage:
  bbbbbbbb.sssssss
   **/*.rs
   sssssss
  ");
  s..
}
.
`);
  holdsAnywhere("ps1", `
$a = @'
.. . ss
if #> b
ss ss s
'@
ss
if
kk
`);
  // After the end of a string its line is code, and a mark there is judged as any other.
  holds("ts", `
see \`a
ccc cc
b\` */ let c
cc cc ddd .
`);
});

test("where it cannot be told that a mark ends what is open above the lines, they are read as they stand", () => {
  // From the middle of the string above. A line by itself is as highlight.js reads it, a comment in the pattern with it.
  holds("ts", `
import a from 'b'
kkkkkk . kkkk sss
  lint **/*.ts
  .... ..ccccc
const b = 2
ddddd . . n
`);
  // The string's end is past the lines, or it has none.
  holdsAnywhere("rs", `
let a = 1;
ddd . . n.
  println!("usage:
  bbbbbbbb.sssssss
   **/*.rs
   ..ccccc
let b = 2;
ddd . . n.
`);
  holds("html", `
<b a="c">Next --></b>
.. b.sss..... .......
`);
  // The first mark ended what may have been open: the second is no end of the lines above both.
  holds("md", `
a --> b
. ... .
-->
...
> c
c c
`);
});

test("lines from the top of their file have nothing open above them, whatever they look like", () => {
  holds(
    "ts",
    `
 * 2
 . n
 * 3
 . n
`,
    true,
  );
  holds(
    "ps1",
    `
if #> 1
kk cc c
`,
    true,
  );
  holds(
    "md",
    `
\`\`\`
...
\`\`\`ts
.....
let a
... .
`,
    true,
  );
  // The lines of a code block are from the top of their own.
  holds("md", `
\`\`\`ts
.....
 * 2
 . n
 * 3
 . n
\`\`\`
...
`);
});

test("a here-document is a string to its end word, however that is written, and a shift opens none", () => {
  for (const word of ["END-USAGE", "'END-USAGE'", '"END USAGE"', "\\EOF", "E.O.F", "-'EOF'", " EOF", "-\tEOF"]) {
    const end = word.replace(/^-|[\\'"]/g, "").replace(/['"\s]+$|^['"\s]+/g, "");
    const [, body, last, after] = splitCode("sh", [`cat <<${word}`, "it's if", end, "if x; then"]);
    assert.deepEqual([body, last, after].map(kindsIn), [["string:it's if"], [`string:${end}`], ["keyword:if", "keyword:then"]], word);
  }
  // Its end word may stand past the lines.
  assert.deepEqual(splitCode("sh", ["x=$((1 + 2)); cat <<EOF", "if"]).map(kindsIn).at(-1), ["string:if"]);
  for (const shift of ["let y=1<<N", "x; let y=1<<N", "y=$[1<<N]", "y=$((1<<N))", "((y = 1 << N))"]) {
    assert.deepEqual(splitCode("sh", ["x=1", shift, 'echo "a"', "foo --bar"]).slice(2).map(kindsIn), [["builtin:echo", 'string:"a"'], ["builtin:--bar"]], shift);
  }
});

test("one stray quote costs its own line and no more", () => {
  holds("ts", `
const a = 1 \` + 2;
ddddd . . n s s ss
const b = 'c'
ddddd . . sss
const d = \`e \${f}\`
ddddd . . ss ....s
const g = \` h\`
ddddd . . s ss
`);
  holds("ts", `
const a = '\`'
ddddd . . sss
const b = "it's
ddddd . . sssss
<p>Don't</p>
...bbbssssss
const d = 1
ddddd . . n
`);
  holds("py", `
a = 1
. . n
    """
    sss
def b():
ddd b...
    """Do b."""
    sssss sssss
    return 1
    kkkkkk n
`);
  holds("rs", `
let a = b" + 1;
ddd . . ss s ss
let c = 2;
ddd . . n.
foo("d", 1);
bbb.sss. n..
`);
  holds("sh", `
echo it's
bbbb ..ss
if a; then echo 'b' "c"
kk .. kkkk bbbb sss sss
`);
  holds("ps1", `
$a = "b
.. . ss
if ($c) { 'd' }
kk .... . sss .
`);
});

test("a code block of Markdown is read in the language it names", () => {
  holds("md", `
> let a
c ccc c
\`\`\`ts
.....
/* let
cc ccc
*/ let b = 1
cc ddd . . n
\`\`\`
...
- ~~~~python title="a"
. .......... .........
  def c(): # \`\`\`
  ddd b... c ccc
  ~~~
  ...
  ~~~~
  ....
\`\`\`
...
let d
... .
\`\`\`
...
\`\`\`unknown
..........
let e
... .
`);
  // A longer mark holds blocks of a shorter one, and ends at one as long as it.
  holdsAnywhere("md", `
# Doc
. ...
\`\`\`\`
....
\`\`\`ts
.....
let a = 1
... . . .
\`\`\`
...
\`\`\`\`
....
text
....
\`\`\`ts
.....
let b = 1
ddd . . n
\`\`\`
...
`);
  // The first mark ends a block that starts above the lines, as the next one opens one.
  holds("md", `
let a
... .
\`\`\`
...
> b
c c
\`\`\`ts
.....
let c
ddd .
`);
  holds("md", `
\`\`\`\`md
......
> a
c c
\`\`\`sh
.....
echo
bbbb
\`\`\`
...
\`\`\`\`
....
> b
c c
`);
});