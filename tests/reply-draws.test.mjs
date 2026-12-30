// Replies drawn at random (reply-cases.mjs), rewritten by the plugin's own code and read, before and after, by `marked`,
// whose names Claude Code's own parser goes by (Doofess/better-tui#103). They are held to two rules (reply-rules.mjs): no
// link leads to a file that runs, and every other link leads where it led.
//
// More of them, or others, or another version's code:
// `node tests/reply-draws.test.mjs --seed 2 --replies 50000 [--at <a commit, or a folder that holds hooks/>]`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseArgs } from "node:util";
import { repliesAt } from "./replies.mjs";
import { WORLDS } from "./reply-cases.mjs";
import { faultsIn, KNOWN, LEFT } from "./reply-rules.mjs";
import { excuseOf, searchReplies } from "./reply-search.mjs";

const { values: options } = parseArgs({ options: { seed: { type: "string", default: "1" }, replies: { type: "string", default: "4000" }, at: { type: "string" } } });
const [seed, count] = ["seed", "replies"].map((name) => {
  // `50,000` is no number, and a draw of none would pass.
  if (!/^\d+$/.test(options[name]) || (name === "replies" && Number(options[name]) === 0)) throw new Error(`--${name} "${options[name]}": a whole number`);
  return Number(options[name]);
});
const { linkedReply } = await repliesAt(options.at);

/** A fault as whoever reads the failure needs it: the reply to try, and how to draw it by hand. */
const shown = ({ rule, what, system, index, reply, drawn }) =>
  [
    `${rule === "runs" ? "a link leads to a file that runs" : "a link does not lead where it led"} (${system}): ${what}`,
    `  the reply  ${JSON.stringify(reply)}`,
    `  is drawn   ${JSON.stringify(drawn)}`,
    `  from reply ${index} of seed ${seed}; to see it: node scripts/replies.mjs draw --files draw --on ${system} --json '${JSON.stringify(reply).replaceAll("'", "'\\''")}'`,
  ].join("\n");

test(`of ${count} replies drawn from seed ${seed}, no link leads to a file that runs and every other leads where it led`, async () => {
  const faults = await searchReplies(linkedReply, { seed, count, most: 20 });
  assert.ok(faults.length === 0, `faults: ${faults.length}, the shortest reply first\n\n${faults.map(shown).join("\n\n")}\n`);
});

test("each exception to the rules is still one: its own reply has the fault, on both systems, and no other", async () => {
  for (const exception of [...KNOWN, ...LEFT]) {
    for (const world of Object.values(WORLDS)) {
      const { text } = await linkedReply(exception.reply, world);
      const faults = faultsIn(exception.reply, text, world);
      assert.ok(faults.length > 0, `${JSON.stringify(exception.reply)} has no fault any more (${world.name}), so it leaves its list: ${exception.what}`);
      assert.deepEqual(new Set(faults.map((fault) => excuseOf(fault, exception.reply)?.what)), new Set([exception.what]));
    }
  }
});

test("the draw finds a rewriting that does nothing, and one that takes off every link", async () => {
  const [asWritten, bare] = [(text) => text, (text) => text.replace(/\[([^[\]]*)\]\([^()]*\)/g, "$1")].map((rewrite) => async (reply) => ({ text: rewrite(reply) }));
  for (const [rewriting, rule] of [[asWritten, "runs"], [bare, "leads"]]) {
    const [shortest] = await searchReplies(rewriting, { seed: 1, count: 100, most: 5 });
    assert.equal(shortest?.rule, rule);
    assert.match(shortest.reply, /^\S+$/);
  }
});

const APP = "file:///C:/dev/app";
const said = (faults) => faults.map(({ rule, what }) => `${rule}: ${what}`);

test("the judge finds a link to a file that runs, and one that leads elsewhere, goes or comes from nowhere", () => {
  for (const [reply, drawn, faults] of [
    // As the plugin means it.
    ["[x](src/a.ts) and [y](setup.exe)", `[▤\u00A0x](${APP}/src/a.ts) and ▤\u00A0\`y\``, []],
    ["src/a.ts:3 and `https://x.com/a`", `[▤\u00A0src/a.ts:3](${APP}/src/a.ts) and [➚\u00A0https://x.com/a](https://x.com/a)`, []],
    ["[x](docs/plan.md#install.sh) [y](vendor/next.js/)", `[▤\u00A0x](${APP}/docs/plan.md) [y](vendor/next.js/)`, []],
    ["```\n[y](setup.exe) file:///C:/setup.exe\n```", "```\n[y](setup.exe) file:///C:/setup.exe\n```", []],
    // A link to what runs, however it is written, and the address of such a file, which a terminal makes a link of.
    ["[y](setup.exe)", "[y](setup.exe)", ["runs: setup.exe"]],
    ["[y][1]\n\n[1]: <setup.exe.> 'z'", "[y][1]\n\n[1]: <setup.exe.> 'z'", ["runs: setup.exe."]],
    ["- > | a |\n  > |--|\n  > | [y](run.py:3) |", "- > | a |\n  > |--|\n  > | [y](run.py:3) |", ["runs: run.py:3"]],
    [`see (${APP}/setup.exe), \`run ${APP}/run.py\``, `see (${APP}/setup.exe), \`run ${APP}/run.py\``, [`runs: ${APP}/setup.exe`, `runs: ${APP}/run.py`]],
    ["[y](//server/share/a.ts)", "[y](//server/share/a.ts)", ["runs: //server/share/a.ts"]],
    // A link lost, turned, swapped with another, or new and leading to what no text there names.
    ["[x](src/a.ts) b", "x b", ["leads: src/a.ts is gone"]],
    ["[x](src/a.ts) b", `[▤\u00A0x](${APP}/a.ts) b`, ["leads: src/a.ts is gone", `leads: ${APP}/a.ts is new`]],
    ["https://x.com/a https://x.com/b", "[➚\u00A0x.com/b](https://x.com/b) [➚\u00A0x.com/a](https://x.com/a)", ["leads: https://x.com/a is gone"]],
    ["[x](https://x.com/a)", "[➚\u00A0x](https://x.com/a) [➚\u00A0x](https://x.com/b)", ["leads: https://x.com/b is new"]],
    ["see `a.ts`", `see [▤\u00A0a.ts](${APP}/src/a.ts)`, [`leads: ${APP}/src/a.ts is new`]],
  ]) {
    assert.deepEqual([reply, said(faultsIn(reply, drawn, WORLDS.windows))], [reply, faults]);
  }

  // On a Mac a name with no ending may be a program's, and no script opens in an editor.
  for (const [reply, faults] of [
    ["[x](LICENSE) [y](python3.12) [z](src/app.js)", ["runs: LICENSE", "runs: python3.12", "runs: src/app.js"]],
    ["[x](bin) [y](src/a.ts)", []],
  ]) {
    assert.deepEqual([reply, said(faultsIn(reply, reply, WORLDS.mac))], [reply, faults]);
    assert.deepEqual([reply, said(faultsIn(reply, reply, WORLDS.windows))], [reply, []]);
  }
});
