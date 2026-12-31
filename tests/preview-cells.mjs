// Claude Code's own preview of a new file, as it stood in the cells of a terminal (2.1.358, 2026-12-31, light theme, the
// plugin off): what tests/preview.test.mjs holds the plugin's preview against. The method and the rest of the captures are
// in agent-wiki shared/notes/claude-code/2026-12-31-unnamed-code-blocks-and-the-write-preview-2.1.358.md, section 2.
//
// A row is its cells from the first column to the last that holds a character. Two things a cell does not show: a mark on a
// letter (the capture dropped it), and where Hebrew stands in the text, as its letters are captured from the left.

const HEAD = (n) => Array.from({ length: n }, (_, i) => `row ${i + 1} of the file\n`).join("");
const WORDS = (n) => Array.from({ length: n }, (_, i) => `w${String(i + 1).padStart(2, "0")}`).join(" ");
const DIGITS = "0123456789";
const SHALOM = "שלום עולם זה טקסט ארוך מאוד ";

/** What was written, by the file's name. */
export const FILES = {
  "n10.txt": HEAD(10),
  "n11.txt": HEAD(11),
  "blanks.txt": "\n\nalpha\n\n\n\n",
  "nonl.txt": "alpha\nbeta",
  "onenl.txt": "\n",
  "trail.txt": "alpha   \n   \n  beta\n",
  "crlf.txt": "alpha\r\nbeta\r\ngamma\r\n",
  "cr.txt": "a\r\r\nb\r",
  "tabs.txt": "\tone tab\n\t\ttwo tabs\na\tb\nab\tc\nabcdefg\th\nabcdefgh\ti\n漢\tj\nx\t\ty\nend\t\n",
  "tabs2.txt": `  \tsp then tab\n\t  tab then sp\n a\tb\n\ta\tb\n${"x".repeat(112)}\ty\n${"x".repeat(120)}\ty\tz\n\t${"q".repeat(130)}\n\t \tmix\n`,
  "ctrl.txt": "esc [\u001b[31mred\u001b[0m]\nbel [\u0007] bs [a\u0008b]\ncr [a\rb]\nff [\u000c] vt [\u000b] nul [\u0000] del [\u007f]\nzwsp [a\u200bb] nbsp [a\u00a0b] c1 [\u009b] soh [\u0001]\n",
  "mixed.txt": `head ${DIGITS.repeat(20)} tail end\n    indented ${WORDS(50)} \ndouble  blanks     many ${" ".repeat(150)}after\n`,
  "edges.txt": `${[
    "a".repeat(115), "b".repeat(116), "c".repeat(117), `${"d".repeat(112)} eee`, `${"f".repeat(114)} g`, `${"h".repeat(116)} i`,
    `${"j".repeat(110)}     k${"l".repeat(20)}`, `${" ".repeat(130)}z`, `${"m".repeat(115)}漢n`, `${"o".repeat(114)}漢p`,
  ].join("\n")}\n`,
  "nine-then-long.txt": `${HEAD(9)}${WORDS(79)}\nafter\n`,
  "wide.txt": `${"漢".repeat(100)}\nx${"漢".repeat(100)}\n${"🚀".repeat(70)}\ne\u0301 cafe\u0301\n`,
  "hebrew.txt": `שלום עולם\n${SHALOM.repeat(8)}\nhello עולם 123 world\n\tשלום (abc) סוף.\n`,
  "code.ts": "// a comment\nexport const total = 12\nfunction run(name: string) {\n  return name.length + total\n}\nplainWord another_word\n",
  "l2000.txt": `${"y".repeat(2000)}\n`,
  "two3000.txt": `${"y".repeat(3000)}\n${"q".repeat(3000)}\nend\n`,
  "new.bat": `@echo off\nrem a comment\nset NAME=world\nif "%NAME%"=="world" echo hello %NAME%\necho\ta tab here\necho ${"long ".repeat(53)}end\n${Array.from({ length: 34 }, (_, i) => `echo line ${String(i + 7).padStart(2, "0")}\n`).join("")}`,
  "short.ps1": '$name = "world" # a comment\nif ($name -eq "world") { Write-Host "hello $name" 42 }\n',
};

/** What stands after a fold's count on the main screen alone. */
export const MAIN_HINT = " (ctrl+o to expand)";

/** The rows Claude Code drew for a file, folded or not (`isExpanded`: ctrl+o), in the fullscreen layout or on the main screen. */
export const SEEN = [
  {
    file: "new.bat", columns: 90, isExpanded: false, isMain: true,
    rows: [
      "       1 @echo off", "       2 rem a comment", "       3 set NAME=world", '       4 if "%NAME%"=="world" echo hello %NAME%', "       5 echo    a tab here",
      "       6 echo long long long long long long long long long long long long long long",
      "          long long long long long long long long long long long long long long lon",
      "         g long long long long long long long long long long long long long long lo",
      "         ng long long long long long long long long long end", "       7 echo line 07", `     … +33 lines${MAIN_HINT}`,
    ],
  },
  {
    file: "new.bat", columns: 90, isExpanded: true, isMain: true,
    rows: [
      "       1 @echo off", "       2 rem a comment", "       3 set NAME=world", '       4 if "%NAME%"=="world" echo hello %NAME%', "       5 echo    a tab here",
      "       6 echo long long long long long long long long long long long long long long",
      "          long long long long long long long long long long long long long long lon",
      "         g long long long long long long long long long long long long long long lo",
      "         ng long long long long long long long long long end", "       7 echo line 07", "       8 echo line 08", "       9 echo line 09",
      ...Array.from({ length: 31 }, (_, i) => `      ${i + 10} echo line ${i + 10}`),
    ],
  },
  {
    file: "new.bat", columns: 24, isExpanded: false,
    rows: [
      "      1 @echo off", "      2 rem a com", "        ment", "      3 set NAME=", "        world", '      4 if "%NAME', '        %"=="worl', '        d" echo h',
      "        ello %NAM", "        E%", "     … +36 lines",
    ],
  },
  {
    file: "short.ps1", columns: 24, isExpanded: true,
    rows: [
      '      1 $name = "', '        world" #', "        a comment", "      2 if ($name", '         -eq "wor', '        ld") { Wr', "        ite-Host",
      '        "hello $n', '        ame" 42 }',
    ],
  },
  {
    file: "n10.txt", columns: 130, isExpanded: false,
    rows: [
      "       1 row 1 of the file", "       2 row 2 of the file", "       3 row 3 of the file", "       4 row 4 of the file", "       5 row 5 of the file",
      "       6 row 6 of the file", "       7 row 7 of the file", "       8 row 8 of the file", "       9 row 9 of the file", "      10 row 10 of the file",
    ],
  },
  {
    file: "n10.txt", columns: 30, isExpanded: false,
    rows: [
      "       1 row 1 of the f", "         ile", "       2 row 2 of the f", "         ile", "       3 row 3 of the f",
      "         ile", "       4 row 4 of the f", "         ile", "       5 row 5 of the f", "         ile", "     … +5 lines",
    ],
  },
  {
    file: "n11.txt", columns: 130, isExpanded: false,
    rows: [
      "       1 row 1 of the file", "       2 row 2 of the file", "       3 row 3 of the file", "       4 row 4 of the file", "       5 row 5 of the file",
      "       6 row 6 of the file", "       7 row 7 of the file", "       8 row 8 of the file", "       9 row 9 of the file", "      10 row 10 of the file", "     … +1 line",
    ],
  },
  { file: "blanks.txt", columns: 130, isExpanded: false, rows: ["      1", "      2", "      3 alpha", "      4", "      5", "      6"] },
  { file: "nonl.txt", columns: 130, isExpanded: false, rows: ["      1 alpha", "      2 beta"] },
  { file: "onenl.txt", columns: 130, isExpanded: false, rows: ["      1"] },
  { file: "trail.txt", columns: 130, isExpanded: false, rows: ["      1 alpha", "      2", "      3   beta"] },
  { file: "crlf.txt", columns: 130, isExpanded: false, rows: ["      1 alpha", "      2 beta", "      3 gamma"] },
  { file: "cr.txt", columns: 130, isExpanded: false, rows: ["      1 a", "      2 b"] },
  {
    file: "tabs.txt", columns: 130, isExpanded: false,
    rows: [
      "      1   one tab", "      2     two tabs", "      3 a       b", "      4 ab      c", "      5 abcdefg h", "      6 abcdefgh        i",
      "      7 漢      j", "      8 x               y", "      9 end",
    ],
  },
  {
    file: "tabs.txt", columns: 30, isExpanded: false,
    rows: [
      "      1   one tab", "      2     two tabs", "      3 a       b", "      4 ab      c", "      5 abcdefg h", "      6 abcdefgh", "         i",
      "      7 漢      j", "      8 x", "         y", "     … +1 line",
    ],
  },
  {
    file: "tabs2.txt", columns: 130, isExpanded: false,
    rows: [
      "      1         sp then tab", "      2     tab then sp", "      3  a      b", "      4   a     b", `      5 ${"x".repeat(112)}`, "             y",
      `      6 ${"x".repeat(115)}`, "        xxxxx        y       z", `      7   ${"q".repeat(113)}`, `        ${"q".repeat(17)}`, "     … +1 line",
    ],
  },
  {
    file: "tabs2.txt", columns: 60, isExpanded: false,
    rows: [
      "      1         sp then tab", "      2     tab then sp", "      3  a      b", "      4   a     b", `      5 ${"x".repeat(45)}`, `        ${"x".repeat(45)}`,
      `        ${"x".repeat(22)}        y`, `      6 ${"x".repeat(45)}`, `        ${"x".repeat(45)}`, `        ${"x".repeat(30)}        y`, "     … +3 lines",
    ],
  },
  {
    file: "tabs2.txt", columns: 30, isExpanded: true,
    rows: [
      "      1         sp then", "         tab", "      2     tab then sp", "      3  a      b", "      4   a     b", `      5 ${"x".repeat(15)}`,
      ...Array(6).fill(`        ${"x".repeat(15)}`), "        xxxxxxx", "        y", `      6 ${"x".repeat(15)}`, ...Array(7).fill(`        ${"x".repeat(15)}`),
      "                y", "         z", `      7   ${"q".repeat(13)}`, ...Array(7).fill(`        ${"q".repeat(15)}`), `        ${"q".repeat(12)}`, "      8         mix",
    ],
  },
  {
    file: "ctrl.txt", columns: 130, isExpanded: false,
    rows: [
      "      1 esc [␛[31mred␛[0m]", "      2 bel [␇] bs [a␈b]", "      3 cr [a␍b]", "      4 ff [␌] vt [␋] nul [␀] del [␡]",
      "      5 zwsp [a<U+200B>b] nbsp [a\u00a0b] c1 [<U+009B>] soh [␁]",
    ],
  },
  {
    file: "ctrl.txt", columns: 30, isExpanded: false,
    rows: [
      "      1 esc [␛[31mred␛[", "        0m]", "      2 bel [␇] bs [a␈b", "        ]", "      3 cr [a␍b]", "      4 ff [␌] vt [␋] n", "        ul [␀] del [␡]",
      "      5 zwsp [a<U+200B>", "        b] nbsp [a\u00a0b] c", "        1 [<U+009B>] so", "     … +1 line",
    ],
  },
  {
    file: "mixed.txt", columns: 130, isExpanded: false,
    rows: [
      `      1 head ${DIGITS.repeat(11)}`, `        ${DIGITS.repeat(9)} tail end`,
      "      2     indented w01 w02 w03 w04 w05 w06 w07 w08 w09 w10 w11 w12 w13 w14 w15 w16 w17 w18 w19 w20 w21 w22 w23 w24 w25 w2",
      "        6 w27 w28 w29 w30 w31 w32 w33 w34 w35 w36 w37 w38 w39 w40 w41 w42 w43 w44 w45 w46 w47 w48 w49 w50",
      "      3 double  blanks     many", `${" ".repeat(67)}after`,
    ],
  },
  {
    file: "mixed.txt", columns: 60, isExpanded: true,
    rows: [
      `      1 head ${DIGITS.repeat(4)}`, `        ${DIGITS.repeat(4)}01234`, `        56789${DIGITS.repeat(4)}`, `        ${DIGITS.repeat(4)}01234`,
      "        5678901234567890123456789 tail end", "      2     indented w01 w02 w03 w04 w05 w06 w07 w08", "        w09 w10 w11 w12 w13 w14 w15 w16 w17 w18 w19 w",
      "        20 w21 w22 w23 w24 w25 w26 w27 w28 w29 w30 w3", "        1 w32 w33 w34 w35 w36 w37 w38 w39 w40 w41 w42", "         w43 w44 w45 w46 w47 w48 w49 w50",
      "      3 double  blanks     many", "", "", `${" ".repeat(47)}after`,
    ],
  },
  {
    file: "mixed.txt", columns: 30, isExpanded: false,
    rows: [
      "      1 head 0123456789", "        012345678901234", "        567890123456789", "        012345678901234", "        567890123456789", "        012345678901234",
      "        567890123456789", "        012345678901234", "        567890123456789", "        012345678901234", "     … +3 lines",
    ],
  },
  {
    file: "edges.txt", columns: 130, isExpanded: false,
    rows: [
      `       1 ${"a".repeat(114)}`, "         a", `       2 ${"b".repeat(114)}`, "         bb", `       3 ${"c".repeat(114)}`, "         ccc",
      `       4 ${"d".repeat(112)} e`, "         ee", `       5 ${"f".repeat(114)}`, "          g", "     … +5 lines",
    ],
  },
  {
    file: "edges.txt", columns: 60, isExpanded: true,
    rows: [
      `       1 ${"a".repeat(44)}`, `         ${"a".repeat(44)}`, `         ${"a".repeat(27)}`,
      `       2 ${"b".repeat(44)}`, `         ${"b".repeat(44)}`, `         ${"b".repeat(28)}`,
      `       3 ${"c".repeat(44)}`, `         ${"c".repeat(44)}`, `         ${"c".repeat(29)}`,
      `       4 ${"d".repeat(44)}`, `         ${"d".repeat(44)}`, `         ${"d".repeat(24)} eee`,
      `       5 ${"f".repeat(44)}`, `         ${"f".repeat(44)}`, `         ${"f".repeat(26)} g`,
      `       6 ${"h".repeat(44)}`, `         ${"h".repeat(44)}`, `         ${"h".repeat(28)} i`,
      `       7 ${"j".repeat(44)}`, `         ${"j".repeat(44)}`, `         ${"j".repeat(22)}     k${"l".repeat(16)}`, "         llll",
      "       8", "", `${" ".repeat(51)}z`,
      `       9 ${"m".repeat(44)}`, `         ${"m".repeat(44)}`, `         ${"m".repeat(27)}漢n`,
      `      10 ${"o".repeat(44)}`, `         ${"o".repeat(44)}`, `         ${"o".repeat(26)}漢p`,
    ],
  },
  {
    file: "nine-then-long.txt", columns: 130, isExpanded: false,
    rows: [
      "       1 row 1 of the file", "       2 row 2 of the file", "       3 row 3 of the file", "       4 row 4 of the file", "       5 row 5 of the file",
      "       6 row 6 of the file", "       7 row 7 of the file", "       8 row 8 of the file", "       9 row 9 of the file",
      "      10 w01 w02 w03 w04 w05 w06 w07 w08 w09 w10 w11 w12 w13 w14 w15 w16 w17 w18 w19 w20 w21 w22 w23 w24 w25 w26 w27 w28 w2", "     … +2 lines",
    ],
  },
  {
    file: "wide.txt", columns: 130, isExpanded: false,
    rows: [
      `      1 ${"漢".repeat(57)}`, `        ${"漢".repeat(43)}`, `      2 x${"漢".repeat(57)}`, `        ${"漢".repeat(43)}`,
      `      3 ${"🚀".repeat(57)}`, `        ${"🚀".repeat(13)}`, "      4 e cafe",
    ],
  },
  {
    file: "wide.txt", columns: 60, isExpanded: false,
    rows: [
      `      1 ${"漢".repeat(22)}`, `        ${"漢".repeat(22)}`, `        ${"漢".repeat(22)}`, `        ${"漢".repeat(22)}`, `        ${"漢".repeat(12)}`,
      `      2 x${"漢".repeat(22)}`, `        ${"漢".repeat(22)}`, `        ${"漢".repeat(22)}`, `        ${"漢".repeat(22)}`, `        ${"漢".repeat(12)}`, "     … +2 lines",
    ],
  },
  {
    file: "hebrew.txt", columns: 130, isExpanded: false,
    rows: [
      "      1 םלוע םולש",
      "      2 ולש דואמ ךורא טסקט הז םלוע םולש דואמ ךורא טסקט הז םלוע םולש דואמ ךורא טסקט הז םלוע םולש דואמ ךורא טסקט הז םלוע םולש",
      "         דואמ ךורא טסקט הז םלוע םולש דואמ ךורא טסקט הז םלוע םולש דואמ ךורא טסקט הז םלוע םולש דואמ ךורא טסקט הז םלוע ם",
      "      3 hello 123 םלוע world", "      4 .ףוס )abc( םולש",
    ],
  },
  {
    file: "hebrew.txt", columns: 60, isExpanded: false,
    rows: [
      "      1 םלוע םולש", "      2 טסקט הז םלוע םולש דואמ ךורא טסקט הז םלוע םולש", "        ע םולש דואמ ךורא טסקט הז םלוע םולש דואמ ךורא",
      "         ךורא טסקט הז םלוע םולש דואמ ךורא טסקט הז םלו", "        הז םלוע םולש דואמ ךורא טסקט הז םלוע םולש דואמ", "         דואמ ךורא טסקט הז םלוע םולש דואמ ךורא טסקט",
      "      3 hello 123 םלוע world", "      4 .ףוס )abc( םולש",
    ],
  },
  { file: "l2000.txt", columns: 130, isExpanded: true, rows: [`      1 ${"y".repeat(115)}`, ...Array(16).fill(`        ${"y".repeat(115)}`), `        ${"y".repeat(45)}`] },
  {
    file: "two3000.txt", columns: 130, isExpanded: true,
    rows: [
      `      1 ${"y".repeat(115)}`, ...Array(16).fill(`        ${"y".repeat(115)}`), `        ${"y".repeat(45)} … [+1000 chars]`,
      `      2 ${"q".repeat(115)}`, ...Array(16).fill(`        ${"q".repeat(115)}`), `        ${"q".repeat(45)} … [+1000 chars]`, "      3 end",
    ],
  },
  {
    file: "code.ts", columns: 130, isExpanded: false,
    rows: [
      "      1 // a comment", "      2 export const total = 12", "      3 function run(name: string) {", "      4   return name.length + total", "      5 }",
      "      6 plainWord another_word",
    ],
  },
  {
    file: "code.ts", columns: 30, isExpanded: true,
    rows: [
      "      1 // a comment", "      2 export const to", "        tal = 12", "      3 function run(na", "        me: string) {", "      4   return name.l",
      "        ength + total", "      5 }", "      6 plainWord anoth", "        er_word",
    ],
  },
];

/**
 * The fold of files whose lines are all of one length: the columns, the characters of a line, the lines, and what stood
 * there, the digits the line numbers have room for and what stands under the ten rows. The size in it (`~18 KB`) is on both
 * sides of where it begins, and of where it rounds up. In 30 columns the longest of them stands in two rows, which are
 * plugin/tests/preview.test.tsx's.
 */
export const FOLDS = [
  [130, 110, 200, 2, "… +190 lines"], [130, 129, 200, 2, "… +195 lines"], [130, 132, 200, 1, "… +195 lines"], [130, 230, 200, 1, "… +195 lines"],
  [130, 231, 200, 1, "… +197 lines (~46 KB)"], [130, 400, 200, 1, "… +198 lines (~79 KB)"], [130, 1999, 1, 1, "… +1 line"], [130, 2100, 1, 1, "… +1 line (~1 KB)"],
  [130, 1000, 10, 1, "… +9 lines (~9 KB)"], [130, 116, 10, 2, "… +5 lines"], [130, 100, 21, 2, "… +11 lines"], [130, 20000, 1, 1, "… +1 line (~19 KB)"],
  [60, 53, 200, 2, "… +195 lines"], [60, 54, 200, 1, "… +195 lines"], [60, 90, 200, 1, "… +195 lines"], [60, 93, 200, 1, "… +197 lines (~18 KB)"],
  [60, 200, 200, 1, "… +198 lines"], [60, 226, 200, 1, "… +199 lines (~45 KB)"], [60, 116, 11, 1, "… +8 lines"], [60, 116, 30, 1, "… +27 lines (~3 KB)"],
  [60, 100, 20, 1, "… +17 lines (~2 KB)"], [30, 18, 200, 2, "… +195 lines"], [30, 20, 200, 2, "… +195 lines"], [30, 30, 200, 1, "… +195 lines"],
  [30, 32, 200, 1, "… +197 lines (~6 KB)"], [30, 116, 10, 1, "… +9 lines (~1 KB)"], [30, 230, 200, 1, "… +200 lines (~46 KB)"],
  [130, 2001, 1, 1, "… +1 line"], [130, 2150, 1, 1, "… +1 line (~1 KB)"], [130, 2300, 1, 1, "… +1 line (~1 KB)"], [130, 2600, 1, 1, "… +1 line (~2 KB)"],
  [130, 5000, 1, 1, "… +1 line (~4 KB)"], [130, 1000, 11, 1, "… +10 lines (~10 KB)"], [130, 300, 200, 1, "… +197 lines (~59 KB)"],
  [60, 1999, 1, 1, "… +1 line (~2 KB)"], [60, 3000, 1, 1, "… +1 line (~3 KB)"], [60, 92, 200, 1, "… +197 lines (~18 KB)"], [60, 108, 200, 1, "… +197 lines (~21 KB)"],
  [30, 52, 200, 1, "… +198 lines (~10 KB)"], [30, 108, 200, 1, "… +199 lines (~22 KB)"], [30, 116, 30, 1, "… +29 lines (~3 KB)"], [30, 2001, 1, 1, "… +1 line (~2 KB)"],
];
