// scripts/replies.mjs, the script that draws and compares replies, and how it and the drawn replies (reply-draws.test.mjs)
// load the plugin's reply code and answer what is at a path (Doofess/better-tui#103).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { tempFolder } from "./live-check.mjs";
import { repliesAt, SYSTEMS, worldOf } from "./replies.mjs";

const { windows, mac } = SYSTEMS;
const ROOT = join(import.meta.dirname, "..");
const PLUGIN = join(ROOT, "plugin");

function replies(...args) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(ROOT, "scripts", "replies.mjs"), ...args], { encoding: "utf8", timeout: 60_000 });
  return { status, out: stdout.replaceAll("\u00A0", " "), err: stderr };
}

test("a reply is rewritten by the plugin's own code, with what is at each path said by name", async () => {
  const { linkedReply } = await repliesAt();
  const drawn = async (reply, files, system = windows) => (await linkedReply(reply, worldOf(files, system))).text;

  assert.equal(await drawn("see src/a.ts", "opens"), "see [▤\u00A0src/a.ts](file:///C:/dev/app/src/a.ts)");
  assert.equal(await drawn("see src/a.ts", "opens", mac), "see [▤\u00A0src/a.ts](file:///Users/me/app/src/a.ts)");
  assert.equal(await drawn("see src/a.ts", "runs"), "see ▤\u00A0`src/a.ts`");
  assert.equal(await drawn("see src/a.ts", "none"), "see src/a.ts");
  assert.equal(await drawn("see src/a.ts", "folder"), "see src/a.ts");
  // A file that is there still runs by its name, and a script by the system: on Windows it opens in an editor.
  assert.equal(await drawn("[x](setup.exe)", "opens"), "▤\u00A0`x`");
  assert.equal(await drawn("[x](a.py)", "opens"), "[▤\u00A0x](file:///C:/dev/app/a.py)");
  assert.equal(await drawn("[x](a.py)", "opens", mac), "▤\u00A0`x`");
});

test("a lookup is known by its name or by a folder that is there, and an answer the plugin does not know is refused", async (t) => {
  const { linkedReply } = await repliesAt();
  assert.throws(() => worldOf("nosuch"), /no files "nosuch": opens, runs, none, folder, or a folder that is there/);

  const folder = tempFolder(t, "replies ");
  writeFileSync(join(folder, "a.ts"), "");
  const { text, asked } = await linkedReply("a.ts b.ts", worldOf(folder));
  const root = folder.replaceAll("\\", "/");
  assert.match(text, /^\[▤\u00A0a\.ts\]\(file:\/\/\/\S+\/a\.ts\) b\.ts$/);
  assert.deepEqual([...asked], [[`${root}/a.ts`, "file"], [`${root}/b.ts`, "none"]]);

  // What two probes answered for "nothing there" (Doofess/better-tui#103): the plugin would read it its own way.
  for (const answer of [undefined, true, "dir"]) {
    await assert.rejects(linkedReply("a.ts", { ...worldOf("none"), whatIsAt: () => answer }), new RegExp(`the lookup answered "${answer}" for C:/dev/app/a\\.ts, and the plugin knows file, folder, none`));
  }
});

test("a folder of this PC is asked by this PC's rules alone, and what cannot be told of a path is nothing, as the plugin has it", (t) => {
  const folder = tempFolder(t, "replies ");
  const own = worldOf(folder);
  const other = own.isMac ? windows : mac;
  assert.equal(own.isMac, process.platform === "darwin");
  assert.throws(() => worldOf(folder, other), new RegExp(`the files of a folder go by this PC's rules, ${own.name}, and not by ${other.name}'s`));

  // A path no system can be asked about, and what is neither a file nor a folder or, on Windows, may not be looked at.
  for (const path of [`${own.root}/a\0.ts`, process.platform === "win32" ? "C:/pagefile.sys" : "/dev/null"]) assert.equal(own.whatIsAt(path), "none", path);
  assert.equal(own.whatIsAt(own.root), "folder");
});

test("replies.mjs draws and compares by the files of a folder on this PC's system alone, each file linked told once", (t) => {
  const folder = tempFolder(t, "replies ");
  writeFileSync(join(folder, "Plan.md"), "");
  const { name, isMac } = worldOf(folder);
  const other = isMac ? "windows" : "mac";

  const { status, out } = replies("draw", "--reply", "[the plan](Plan.md)", "--files", folder);
  assert.equal(status, 0);
  assert.match(out, new RegExp(`^\nThe reply, on ${name}, the files: `));
  assert.match(out, /leads to file:\S+\/Plan\.md\n/);
  assert.doesNotMatch(out, /Plan\.md: /);
  assert.match(replies("compare", PLUGIN, "--reply", "[the plan](Plan.md)", "--files", folder).out, new RegExp(`: 1 reply on ${name}\\.\n$`));
  for (const command of [["draw"], ["compare", PLUGIN]]) {
    const refused = replies(...command, "--reply", "a", "--files", folder, "--on", other);
    assert.deepEqual([refused.status, refused.out], [2, ""]);
    assert.match(refused.err, /^replies\.mjs: the files of a folder go by this PC's rules/);
  }
});

test("replies.mjs says which of two links to one place the plugin made, by their labels", () => {
  assert.match(replies("draw", "--reply", "src/a.ts [x](src/a.ts)").out, /\n {2}▤ src\/a\.ts {2}leads to \S+, a link the plugin made\n {2}▤ x {2}leads to \S+\n/);
  assert.match(replies("draw", "--reply", "[x](src/a.ts) src/a.ts").out, /\n {2}▤ x {2}leads to \S+\n {2}▤ src\/a\.ts {2}leads to \S+, a link the plugin made\n/);
});

test("replies.mjs stops where a reply it is given is none, and draws none of its own in its place", (t) => {
  const folder = tempFolder(t, "replies ");
  const [session, blank] = [join(folder, "session.jsonl"), join(folder, "blank.md")];
  writeFileSync(session, `${JSON.stringify({ type: "user", message: { content: "a question" } })}\n`);
  writeFileSync(blank, "\n");

  for (const args of [["--file", session], ["--file", blank], ["--reply", "a", "--file", session], ["--reply="], ["--json", '""']]) {
    for (const command of [["draw"], ["compare", PLUGIN]]) {
      const { status, out, err } = replies(...command, ...args);
      assert.deepEqual([status, out], [2, ""], args.join(" "));
      assert.match(err, /^replies\.mjs: no reply in --(?:file|reply|json)\b/);
    }
  }
});

test("replies.mjs draw shows what a reply becomes: its links, where each leads, and what is no link and why", () => {
  const { status, out, err } = replies("draw", "--reply", "see [x](setup.exe), src/a.ts and [y](https://x.com/a)\n\n```\nb.ts\n```");
  assert.deepEqual([status, err], [0, ""]);
  assert.equal(
    out,
    [
      "", "The reply, on windows, the files: opens",
      "  see [x](setup.exe), src/a.ts and [y](https://x.com/a)", "  ", "  ```", "  b.ts", "  ```",
      "is drawn from",
      "  see ▤ `x`, [▤ src/a.ts](file:///C:/dev/app/src/a.ts) and [➚ y](https://x.com/a)", "  ", "  ```", "  b.ts", "  ```",
      "Its links",
      "  ▤ src/a.ts  leads to file:///C:/dev/app/src/a.ts, a link the plugin made",
      "  ➚ y  leads to https://x.com/a",
      "No link",
      "  x  setup.exe: a click there would run it",
      "  a code block: nothing in one is made a link", "",
    ].join("\n"),
  );
});

test("a label with hundreds of links, each of which may stay for two reasons, is rewritten at once and hangs nothing", () => {
  // Each link stays where README.md is there as a document, or as a folder. Read in each combination of these, 19 of them took
  // 25 s and 200 all memory (Doofess/better-tui#113), so this is run in a process of its own, which is stopped after 60 s.
  const [may, count] = ["README.md#x/setup.exe", 200];
  const links = `[a](${may}) `.repeat(count);

  for (const [reply, drawn] of [
    [`[${links}b](${may})`, (text) => text],
    [`[${links}b](a.ts)`, (text) => text],
    // In emphasis over all of them the link is not parted from them.
    [`[**${links}b**](${may})`, (text) => text],
    // One that goes whatever is there, and all the others stay.
    [`[${links}[y](//server/a.exe)](${may})`, () => `${links}\`y\``],
  ]) {
    const { status, out } = replies("draw", "--files", "folder", "--reply", reply);
    assert.equal(status, 0);
    assert.equal(out.split("is drawn from\n  ")[1]?.split("\n")[0], drawn(reply));
  }
});

test("replies.mjs draw says of each path why it is no link, by the files that are there", () => {
  const why = (reply, ...rest) => replies("draw", "--reply", reply, ...rest).out.split("No link\n")[1]?.trimEnd().split("\n").map((line) => line.trim());

  assert.deepEqual(why("src/a.ts", "--files", "none"), ["C:/dev/app/src/a.ts: nothing is there"]);
  // A link stays one with nothing there, and its label is looked at as a path too.
  assert.deepEqual(why("[x](src/a.ts)", "--files", "none"), ["C:/dev/app/x: nothing is there"]);
  assert.deepEqual(why("src/a.ts", "--files", "folder"), ["C:/dev/app/src/a.ts: a folder is there"]);
  assert.deepEqual(why("src/a.ts", "--files", "runs", "--on", "mac"), ["/Users/me/app/src/a.ts: a click there would run it"]);
  // With nothing there, no click would run it, whatever its name; a link to it is taken off by that name all the same.
  assert.deepEqual(why("example.org/x", "--files", "draw", "--on", "mac"), ["/Users/me/app/example.org/x: nothing is there"]);
  assert.deepEqual(why("[x](gone.exe)", "--files", "draw"), ["x  gone.exe: a click there would run it"]);
  assert.deepEqual(why("[x](//server/share/a.ts)"), ["x  //server/share/a.ts: on another PC, or a device"]);
  assert.equal(why("[y](https://x.com/a)"), undefined);
});

test("replies.mjs draws a reply as the test prints it, from a file, or from the test's own draw, and says which rule it breaks", (t) => {
  assert.match(replies("draw", "--json", '"a\\nsrc/a.ts"').out, /^ {2}a\n {2}src\/a\.ts\nis drawn from\n/m);

  const folder = tempFolder(t, "replies ");
  writeFileSync(join(folder, "reply.md"), "from a file");
  const said = (type, content) => JSON.stringify({ type, message: { content } });
  writeFileSync(join(folder, "session.jsonl"), [said("user", "not a reply"), said("assistant", [{ type: "thinking", thinking: "nor this" }, { type: "text", text: "from a session" }]), ""].join("\n"));
  const { out } = replies("draw", "--file", join(folder, "reply.md"), "--file", join(folder, "session.jsonl"));
  assert.deepEqual(out.match(/^ {2}.*/gm), ["  from a file", "  from a file", "  from a session", "  from a session"]);

  // One of KNOWN of reply-rules.mjs, for the files of the draw.
  const broken = (reply) => replies("draw", "--files", "draw", `--reply=${reply}`).out.match(/^A link .+$/gm);
  const [known, left] = ["](https://x.com/a),[x](setup.exe)", "see <kbd>[x](setup.exe)</kbd>"];
  assert.match(broken(known)[0], /^A link does not lead where it led: https:\/\/x\.com\/a\),\[x\]\(setup\.exe is gone \(a known fault: .+\)$/);
  assert.match(broken(left).join("\n"), /^A link leads to a file that runs: setup\.exe \(left so on purpose: HTML: .+\)$/);
  // Each by its own cause, whatever else the reply holds: the link that runs, the one that is gone, and the one in its place.
  const both = broken(`${known}\n\n${left}`);
  assert.deepEqual(both.map((line) => /\((a known fault|left so on purpose): /.exec(line)?.[1]), ["left so on purpose", "a known fault", "a known fault"]);
  const [first, again, other] = [["--nth", "7"], ["--nth", "7"], ["--nth", "8"]].map((nth) => replies("draw", "--seed", "3", ...nth).out);
  assert.match(first, /^\nReply 7 of seed 3, on windows, the files: draw\n/);
  assert.equal(first, again);
  assert.notEqual(first, other);
});

test("replies.mjs compare lists no reply for the same sources, and the replies of a changed one by kind", (t) => {
  const same = replies("compare", PLUGIN, "--replies", "200");
  assert.deepEqual([same.status, same.err, same.out], [0, "", "\nNo reply differs: 200 replies on windows and mac.\n"]);

  const folder = tempFolder(t, "replies ");
  cpSync(join(PLUGIN, "hooks"), join(folder, "hooks"), { recursive: true });
  const runs = join(folder, "hooks", "runs.ts");
  const source = readFileSync(runs, "utf8");
  assert.equal(source.split("'.exe .com").length, 2, "the endings open with .exe in runs.ts");
  writeFileSync(runs, source.replace("'.exe .com", "'.com"));

  const drawn = replies("compare", folder, "--replies", "200", "--on", "windows");
  assert.deepEqual([drawn.status, drawn.err], [1, ""]);
  assert.match(drawn.out, /^A link to a file gone\n\d+, the shortest on windows, reply \d+ of seed 1\n {2}\S.*\n- .+\n\+ .+/m);
  assert.match(drawn.out, /\n\d+ replies differ: 200 replies on windows\.\n$/);

  const one = replies("compare", folder, PLUGIN, "--reply", "[x](setup.exe)", "--on", "windows");
  assert.deepEqual([one.status, one.out], [1, "\nA link to a file gone\n1, the shortest on windows\n  [x](setup.exe)\n- [▤ x](file:///C:/dev/app/setup.exe)\n+ ▤ `x`\n\n1 reply differs: 1 reply on windows.\n"]);
});

test("replies.mjs draws and compares replies as they are handed over in a window of so many columns, and with none named in no window", (t) => {
  const table = "| a | b |\n|---|---|\n| src/a.ts | 12345678901 |";
  const drawn = (...args) => /is drawn from\n.*\n.*\n {2}(.*)/.exec(replies("draw", "--reply", table, ...args).out)?.[1];
  const [named, bare] = ["▤ ", ""].map((icon) => `| [${icon}src/a.ts](file:///C:/dev/app/src/a.ts) | 12345678901 |`);
  assert.deepEqual([drawn(), drawn("--columns", "30"), drawn("--columns", "29")], [named, named, bare]);

  // A version that goes by no window, as those before Doofess/better-tui#140.
  const folder = tempFolder(t, "replies ");
  cpSync(join(PLUGIN, "hooks"), join(folder, "hooks"), { recursive: true });
  const path = join(folder, "hooks", "replies.ts");
  const source = readFileSync(path, "utf8");
  assert.equal(source.split("linking: Linking, columns?: number): Promise<{ markdown: string; blocks").length, 2, "readReply takes the columns in replies.ts");
  writeFileSync(path, source.replace("linking: Linking, columns?: number): Promise<{ markdown: string; blocks", "linking: Linking, _?: number, columns?: number): Promise<{ markdown: string; blocks"));
  const compared = (...args) => replies("compare", folder, "--reply", table, "--on", "windows", ...args);
  assert.deepEqual([compared().status, compared("--columns", "30").status], [0, 0]);
  const cut = compared("--columns", "29");
  assert.equal(cut.status, 1);
  assert.match(cut.out, /^\nA link to a file with another label\n1, the shortest on windows\n/);
  assert.match(cut.out, /\n1 reply differs: 1 reply on windows, in a window of 29 columns\.\n$/);
});

test("replies.mjs refuses what it does not know, and says how to use it", () => {
  for (const [args, message] of [
    [["draw", "--reply", "a", "--files", "nosuch"], /^replies\.mjs: no files "nosuch": /],
    [["draw", "--reply", "a", "--on", "linux"], /^replies\.mjs: no system "linux": windows, mac\n$/],
    [["draw", "--json", "a.ts"], /^replies\.mjs: --json a\.ts: no text in JSON/],
    [["draw", "--nth", "x"], /^replies\.mjs: --nth "x": a whole number\n$/],
    [["compare", PLUGIN, "--columns", "wide"], /^replies\.mjs: --columns "wide": a whole number\n$/],
    [["compare", "nosuch"], /^replies\.mjs: .*nosuch/],
    [["compare"], /^Replies as the plugin rewrites them/],
    [["nosuch"], /^Replies as the plugin rewrites them/],
  ]) {
    const { status, out, err } = replies(...args);
    assert.deepEqual([status, out], [2, ""], args.join(" "));
    assert.match(err, message);
  }
  assert.equal(replies("--help").status, 0);
});
