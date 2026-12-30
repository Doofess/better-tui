// Replies drawn at random (reply-cases.mjs), rewritten by the plugin's own code and read, before and after, by `marked`, a
// near reading of Claude Code's own (Doofess/better-tui#103). They are held to two rules (reply-rules.mjs): no link leads to
// a file that runs, and every other link leads where it led.
//
// More of them, or others, or another version's code:
// `node tests/reply-draws.test.mjs --seed 2 --replies 50000 [--at <a commit, or a folder that holds hooks/>]`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseArgs } from "node:util";
import { repliesAt } from "./replies.mjs";
import { drawnReply, WORLDS } from "./reply-cases.mjs";
import { faultsIn, KNOWN, LEFT, leadsTo, placeOf, RULES } from "./reply-rules.mjs";
import { excuseOf, faultsOf, searchReplies } from "./reply-search.mjs";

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
    `${RULES[rule]} (${system}): ${what}`,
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
    // A link in the label of one taken off is one by itself then, which may run a file: a fault of the other rule.
    const shortest = (await searchReplies(rewriting, { seed: 1, count: 100, most: 5 })).find((fault) => fault.rule === rule);
    assert.ok(shortest !== undefined, rule);
    assert.match(shortest.reply, /^\S+$/);
  }
});

const APP = "file:///C:/dev/app";

/** Rewriters broken on purpose: each link that runs stays, each other is lost, or each is a new one, to what runs or in code. */
const BROKEN = {
  "leaves all as written": async (reply) => ({ text: reply }),
  "loses every link": async () => ({ text: "" }),
  "turns every link to a file that runs": async (reply) => ({ text: reply.replace(/\]\([^()\n]*\)/g, "](gone.exe)") }),
  "writes every target as code": async (reply) => ({ text: reply.replace(/\]\(([^()\s]*)\)/g, "](`$1`)") }),
};

test("no exception covers a plain spelling that a broken rewriter gets wrong, as one covers its own fault alone", async () => {
  const uncovered = async (broken, replies) => {
    for (const reply of replies) {
      const faults = await Array.fromAsync(faultsOf(BROKEN[broken], reply, WORLDS.windows));
      assert.ok(faults.some(({ excuse }) => excuse === undefined), `${JSON.stringify(reply)}, ${broken}: ${faults[0]?.excuse?.what ?? "no fault"}`);
    }
  };

  await uncovered("leaves all as written", [
    `**[x](${APP}/setup.exe)**`, `~~[x](${APP}/setup.exe)~~`, `[${APP}/setup.exe](${APP}/setup.exe)`, `[${APP}/setup.exe](setup.exe)`,
    `(${APP}/setup.exe), x`, `see (${APP}/setup.exe).`, `[https://x.com/a](${APP}/setup.exe)`, "[x](https://x.com/a)[y](setup.exe)", `[x](${APP}/setup.exe)[y](a.ts)`,
    // Each beside what one of the exceptions is about, and not a case of it.
    "a[0][x](setup.exe)", `\\${APP}/setup.exe`, "[1]: see [x](setup.exe) `a`", "- > a\n\n[x](setup.exe)", "<b>a</b>\n\n[x](setup.exe)", "[x](setup.exe) \\`", "[x](setup.exe)\n\n- ```\na",
    `see\n[a]: ${APP}/setup.exe`, `[a]: ${APP}/setup.exe) b`,
    // What was an exception until Doofess/better-tui#107.
    "- > [x](setup.exe)", "- > [the\n  > page](setup.exe)", "<run.py:3>", "[[x](setup.exe)](example.com)", "[https://x.com/a](https://x.com/a)[x](setup.exe)",
    `[a]: ${APP}/setup.exe`, `[a]:${APP}/setup.exe)`, `_${APP}/setup.exe_`, `![x](${APP}/setup.exe)`, `[![i](${APP}/setup.exe)](a.ts)`, `${APP}/setup.exe[x](a.ts)`, `${APP}/setup.exe(x)`, `\`${APP}/setup.\`exe`,
  ]);
  await uncovered("loses every link", [
    `**[x](${APP}/src/a.ts)**`, `~~[x](${APP}/src/a.ts)~~`, `[${APP}/src/a.ts](${APP}/src/a.ts)`, "[https://x.com/a](https://x.com/a)", "a[0][x](#install)",
    "[[x](a.ts)](src/a.ts)", "![x][a]\n\n[a]: a.ts", "- > a\n  > [x](https://x.com/a)", "`` a.ts `` [x](a.ts)",
    // What was an exception until Doofess/better-tui#111.
    "[0][x](https://x.com/a)", "- > [the\n  > page](https://x.com/a)", "[[x](a.ts)](setup.exe)", "[![i](a.ts) [x](setup.exe)](a.ts)", "\\file://server/share/setup.exe[`a.ts`](bin)", "[https://x.com/a][1],[x](a.ts)",
  ]);
});

test("two faults with one target are each followed to their own cause, and one's exception does not cover the other", async () => {
  const causes = async (reply) => {
    const faults = await Array.fromAsync(faultsOf(BROKEN["leaves all as written"], reply, WORLDS.windows));
    return faults.map((fault) => [fault.reply.trim(), fault.excuse?.what.split(",")[0]]).sort();
  };
  const tagged = "see <kbd>[x](setup.exe)</kbd>";
  const [plain, left] = [["[](setup.exe)", undefined], [tagged, "HTML: a tag or a comment beside the link"]];

  assert.deepEqual(await causes(`[x](setup.exe)\n\n${tagged}`), [plain, left]);
  assert.deepEqual(await causes(`${tagged}\n\n[x](setup.exe)`), [plain, left]);
  assert.deepEqual(await causes(`a\n\n[x](setup.exe)\n\nb\n\n${tagged}\n\n[x](setup.exe)`), [plain, left]);
  // Two of one cause are told once.
  assert.deepEqual(await causes(`${tagged}\n\n${tagged}`), [left]);

  // Many of them are not followed in each combination: a plugin that breaks so is to fail the test, and not to hang it.
  let asked = 0;
  const count = async (reply) => ({ text: (asked++, reply) });
  const many = Array.from({ length: 14 },(_, i) => `${"b ".repeat(i)}[x](setup.exe)`).join("\n\n");
  assert.equal((await Array.fromAsync(faultsOf(count, many, WORLDS.windows))).length, 1);
  assert.ok(asked < 5000, `${asked} replies rewritten for one`);
  // Nor is a plain one lost among them, wherever it stands.
  const others = Array.from({ length: 13 }, (_, i) => `${"b ".repeat(i)}${tagged}\n\n${"c ".repeat(i + 1)}`);
  for (const at of [0, 6, 13]) assert.ok((await causes(others.toSpliced(at, 0, "[x](setup.exe)").join("\n\n"))).some(([, excuse]) => excuse === undefined), `the plain one at ${at}`);
});

test("what an exception covers is a fault of the plugin's own code, not of a broken rewriter alone", async () => {
  for (const [broken, rewriting] of Object.entries(BROKEN)) {
    for (const world of Object.values(WORLDS)) {
      for (let index = 0; index < 250; index++) {
        for await (const { rule, what, excuse, reply } of faultsOf(rewriting, drawnReply(1, index), world)) {
          if (excuse === undefined) continue;
          const own = faultsIn(reply, (await linkedReply(reply, world)).text, world);
          assert.ok(own.some((fault) => fault.rule === rule && fault.what === what), `${JSON.stringify(reply)} (${world.name}), one that ${broken}: ${what}, covered by "${excuse.what}"`);
        }
      }
    }
  }
});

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
    // Of a link in another's label each is one, over its own text alone.
    ["[a [x](setup.exe) b](a.ts) [[x](a.ts)](setup.exe)", "[a](a.ts) ▤\u00A0`x` [b](a.ts) [x](a.ts)", []],
    ["[[x](setup.exe)](a.ts)", "[▤\u00A0`x`](a.ts)", ["leads: a.ts is new"]],
    ["[a [x](a.ts)](setup.exe) [[1]](https://x.com/a)\n\n[1]: a.ts", "[a [x](a.ts)](setup.exe) [[1]](https://x.com/a)\n\n[1]: a.ts", ["runs: setup.exe"]],
    // A link lost, turned, swapped with another, or new and leading to what no text there names.
    ["[x](src/a.ts) b", "x b", ["leads: src/a.ts is gone"]],
    ["[x](src/a.ts) b", `[▤\u00A0x](${APP}/a.ts) b`, ["leads: src/a.ts is gone", `leads: ${APP}/a.ts is new`]],
    // Labels exchanged, though each link is there; and one that is the place itself, as the plugin writes a file's or a page's.
    ["[docs](https://x.com/a) [x](https://x.com/b)", "[➚\u00A0x](https://x.com/a) [➚\u00A0docs](https://x.com/b)", ["leads: https://x.com/a has the label of another, x", "leads: https://x.com/b has the label of another, docs"]],
    ["[docs](a.ts) [y](setup.exe)", `[▤\u00A0y](${APP}/a.ts) y`, ["leads: a.ts has the label of another, y"]],
    ["[a.ts](src/a.ts) [src/a.ts](gone.ts)", `[▤\u00A0src/a.ts](${APP}/src/a.ts) [src/a.ts](gone.ts)`, []],
    ["https://x.com/a https://x.com/b", "[➚\u00A0x.com/b](https://x.com/b) [➚\u00A0x.com/a](https://x.com/a)", ["leads: https://x.com/a is gone"]],
    ["[x](https://x.com/a)", "[➚\u00A0x](https://x.com/a) [➚\u00A0x](https://x.com/b)", ["leads: https://x.com/b is new"]],
    ["see `a.ts`", `see [▤\u00A0a.ts](${APP}/src/a.ts)`, [`leads: ${APP}/src/a.ts is new`]],
  ]) {
    assert.deepEqual([reply, said(faultsIn(reply, drawn, WORLDS.windows))], [reply, faults]);
  }

  // Of two links to one place the one whose label is gone is the one that is gone, wherever it stands.
  for (const [reply, drawn, label] of [
    ["[y](src/a.ts) [x](src/a.ts)", `y [▤\u00A0x](${APP}/src/a.ts)`, "y"],
    ["[y](src/a.ts) [x](src/a.ts)", `[▤\u00A0y](${APP}/src/a.ts) x`, "x"],
  ]) {
    assert.deepEqual(faultsIn(reply, drawn, WORLDS.windows).map((fault) => [fault.what, fault.label]), [["src/a.ts is gone", label]]);
  }

  // A place is told by its path, in any case where the folder has a drive and in its own where it has none, as on Linux.
  for (const [root, to] of [["C:/Dev", "c:/dev/plan.md"], ["/tmp/X", "/tmp/X/Plan.md"]]) {
    const place = leadsTo("Plan.md", { isMac: false, root, home: root, whatIsAt: () => "file" });
    assert.deepEqual([place.to, placeOf(place.path)], [to, to]);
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
