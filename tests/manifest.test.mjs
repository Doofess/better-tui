// The DevOps manifest: `devops-manifest.toml` at the root, checked against `devops-manifest.schema.json` (JSON Schema
// 2020-12), plus what a schema cannot say: its layout, its ids' order and its `feature:` references. Each check has a
// failing fixture written to a temp folder; the real manifest is only read. The format is Doofess/claude-setup's
// (Doofess/claude-setup#250), whose entries for the plugin moved here (Doofess/claude-setup#480).
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Ajv2020 from "ajv/dist/2020.js";
import { parse } from "smol-toml";

const ROOT = join(import.meta.dirname, "..");
const MANIFEST = join(ROOT, "devops-manifest.toml");
const SCHEMA = join(ROOT, "devops-manifest.schema.json");

const DIRECTIVE = "#:schema ./devops-manifest.schema.json"; // Taplo checks the file against the schema it names here
const HEADER = /^\[feature\.[a-z0-9-]+\]$/;

/** Whether `line` is one whole `key = value` by itself. */
function oneKey(line) {
  try {
    return Object.keys(parse(line)).length === 1;
  } catch {
    return false;
  }
}

/** Each break of the header comment's layout: the directive on line 1, then comment lines, then each entry after one
 * blank line, as its table header and one whole `key = value` line per key. */
function layout(text) {
  const found = [];
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop(); // the final newline ends the last line
  if (lines[0] !== DIRECTIVE) found.push(`line 1: not '${DIRECTIVE}'`);
  let start = 1;
  while (start < lines.length && lines[start].startsWith("#")) start++;
  for (let n = start; n < lines.length; n++) {
    const [line, before, number] = [lines[n], lines[n - 1], n + 1];
    if (line === "") {
      if (before === "") found.push(`line ${number}: a blank line after a blank line`);
      else if (n + 1 === lines.length) found.push(`line ${number}: a blank line at the end`);
      else if (!HEADER.test(lines[n + 1]) && lines[n + 1]) found.push(`line ${number}: a blank line inside an entry`);
    } else if (HEADER.test(line)) {
      if (before !== "") found.push(`line ${number}: no blank line before the entry`);
    } else if (before === "" || /^\s/.test(line) || !oneKey(line)) {
      found.push(`line ${number}: not one whole key = value in an entry`);
    }
  }
  return found;
}

/** Every way the manifest at `manifest` breaks the format, as messages; none when it keeps it. */
function problems(manifest, schema = SCHEMA) {
  let validate;
  try {
    validate = new Ajv2020({ allErrors: true, strictSchema: true }).compile(JSON.parse(readFileSync(schema, "utf8")));
  } catch (e) {
    return [`the schema: ${e.message}`];
  }
  const text = readFileSync(manifest, "utf8").replaceAll("\r\n", "\n");
  let data;
  try {
    data = parse(text);
  } catch (e) {
    return [`not TOML: ${e.message}`];
  }
  const found = layout(text);
  if (!validate(data)) {
    for (const e of validate.errors) {
      found.push(`$${e.instancePath.replaceAll("/", ".")}: ${e.message} ${JSON.stringify(e.params)}`);
    }
  }
  const features = data.feature ?? {};
  const ids = Object.keys(features); // in the file's order
  for (let i = 1; i < ids.length; i++) {
    if (ids[i - 1] > ids[i]) found.push(`ids out of sorted order: '${ids[i - 1]}' before '${ids[i]}'`);
  }
  for (const [id, entry] of Object.entries(features)) {
    const needs = Array.isArray(entry.needs) ? entry.needs : [];
    const pointers = [...needs.map((v, i) => [`needs[${i}]`, v]), ["replaced_by", entry.replaced_by]];
    for (const [key, value] of pointers) {
      if (typeof value === "string" && value.startsWith("feature:") && !Object.hasOwn(features, value.slice(8))) {
        found.push(`$.feature.${id}.${key}: no entry '${value.slice(8)}'`);
      }
    }
  }
  return found;
}

/** The problems of a manifest holding `text`, in a temp folder of its own. */
function fixture(t, text) {
  const folder = mkdtempSync(join(tmpdir(), "manifest-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const path = join(folder, "devops-manifest.toml");
  writeFileSync(path, text);
  return problems(path);
}

function assertProblem(t, text, expected) {
  const found = fixture(t, text);
  assert.ok(
    found.some((p) => p.includes(expected)),
    `no ${JSON.stringify(expected)} in ${JSON.stringify(found)}`,
  );
}

/** GOOD with `old` replaced by `new`, once; `old` must be in it. */
function changed(old, replacement) {
  assert.ok(GOOD.includes(old), old);
  return GOOD.replace(old, replacement);
}

test("the manifest keeps the format", () => {
  assert.deepEqual(problems(MANIFEST), []);
});

test("a manifest using every key keeps the format", (t) => {
  // The control: each failing fixture below changes this one in one way.
  assert.deepEqual(fixture(t, GOOD), []);
});

test("a manifest checked out with Windows line ends keeps the format", (t) => {
  // Why: Git for Windows checks text out with CRLF by default, on a PC and on CI's Windows runner alike.
  assert.deepEqual(fixture(t, GOOD.replaceAll("\n", "\r\n")), []);
});

test("each schema rule fails its fixture", async (t) => {
  for (const [old, replacement, expected] of [
    ['decided = "#250"\n', "", `$.feature.alpha: must have required property 'decided'`],
    ['status = "shipped"', 'status = "done"', "$.feature.beta.status: must be equal to one of the allowed values"],
    ['area = "mod-dev"\ndoes = "Does delta."', 'area = "merger"\ndoes = "Does delta."',
      "$.feature.delta.area: must be equal to one of the allowed values"],
    ["[feature.gamma]", "[feature.Gamma]", `"propertyName":"Gamma"`],
    ['does = "Will do gamma."', 'does = "Will do gamma."\nowner = "x"', `$.feature.gamma: must NOT have additional properties {"additionalProperty":"owner"}`],
    ['spec = "#261"\n', "", "$.feature.alpha: must have required property 'spec'"], // being built
    ['spec = "#262"\n', "", "$.feature.delta: must have required property 'spec'"], // being removed
    ['spec = "#261"', 'spec = "261"', "$.feature.alpha.spec: must match pattern"],
    ['replaced_by = "nothing"\n', "", "$.feature.omega: must have required property 'replaced_by'"],
    ['decided = "agent-wiki shared/devops-manifest-format.md"',
      'decided = "agent-wiki shared/devops-manifest-format.md"\nreplaced_by = "nothing"',
      "$.feature.beta: must NOT be valid"], // shipped carries no replacement
    ['needs = ["feature:beta", "python 3.11"]', "needs = []", "$.feature.alpha.needs: must NOT have fewer than 1 items"],
    ['needs = ["feature:beta", "python 3.11"]', 'needs = ["feature:beta", "feature:beta"]',
      "$.feature.alpha.needs: must NOT have duplicate items"],
    ['name = "Gamma"', 'name = ""', "$.feature.gamma.name: must NOT have fewer than 1 characters"],
    ['name = "Gamma"', "name = 3", "$.feature.gamma.name: must be string"],
  ]) {
    await t.test(expected, (t) => assertProblem(t, changed(old, replacement), expected));
  }
  assertProblem(t, "[other]\nkey = 1\n", `$: must NOT have additional properties {"additionalProperty":"other"}`);
});

test("a schema keyword the checker does not know fails", (t) => {
  // Why: a keyword the checker skipped would pass every manifest while the schema seemed to hold it to more
  // (Doofess/claude-setup#250 decision 4), so the checker stays in Ajv's strict mode.
  const schema = JSON.parse(readFileSync(SCHEMA, "utf8"));
  schema.$defs.feature.properties.name.minLenght = 1;
  const folder = mkdtempSync(join(tmpdir(), "manifest-schema-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const path = join(folder, "devops-manifest.schema.json");
  writeFileSync(path, JSON.stringify(schema));
  const found = problems(MANIFEST, path);
  assert.ok(found.some((p) => p.includes('unknown keyword: "minLenght"')), JSON.stringify(found));
});

test("a feature reference to no entry fails", async (t) => {
  // An entry that stays in Doofess/claude-setup is named there in plain text, as a `feature:` reference resolves here.
  for (const [old, replacement, expected] of [
    ['"feature:beta", "python', '"feature:bta", "python', "$.feature.alpha.needs[0]: no entry 'bta'"],
    ['replaced_by = "feature:beta"', 'replaced_by = "feature:bta"', "$.feature.beta-old.replaced_by: no entry 'bta'"],
  ]) {
    await t.test(expected, (t) => assertProblem(t, changed(old, replacement), expected));
  }
});

test("ids out of sorted order fail", (t) => {
  const entries = GOOD.slice(HEAD.length).split("\n\n");
  [entries[0], entries[1]] = [entries[1], entries[0]];
  assertProblem(t, HEAD + entries.join("\n\n"), "ids out of sorted order: 'beta' before 'alpha'");
});

test("each layout rule fails its fixture", async (t) => {
  // The header comment's rules, which TOML and the schema do not see.
  for (const [old, replacement, expected] of [
    [HEAD, HEAD.replace("#:schema", "# schema"), "line 1: not '#:schema ./devops-manifest.schema.json'"],
    ['needs = ["feature:beta", "python 3.11"]', 'needs = [\n  "feature:beta",\n  "python 3.11",\n]',
      "line 10: not one whole key = value"], // one line per key
    ['decided = "#250"\n\n', 'decided = "#250"\n', "line 12: no blank line before the entry"],
    ['decided = "#250"\n\n', 'decided = "#250"\n\n\n', "line 13: a blank line after a blank line"],
    ['does = "Will do gamma."\n', 'does = "Will do gamma."\n\n', "line 41: a blank line inside an entry"],
    ['does = "Will do gamma."\n', 'does = "Will do gamma."\n# Why: gamma.\n', "line 41: not one whole key = value"],
    ['does = "Will do gamma."\n', '  does = "Will do gamma."\n', "line 40: not one whole key = value"],
    ["# A fixture.\n\n", "# A fixture.\n", "line 3: no blank line before the entry"],
    ['replaced_by = "nothing"\n', 'replaced_by = "nothing"\n\n', "line 50: a blank line at the end"],
  ]) {
    await t.test(expected, (t) => assertProblem(t, changed(old, replacement), expected));
  }
});

test("a table defined twice is no TOML", (t) => {
  // Why: TOML refuses a table defined twice, so two branches adding one id cannot merge into a silent duplicate.
  assertProblem(t, HEAD + ENTRY_A + "\n" + ENTRY_A, "not TOML");
});

const HEAD = "#:schema ./devops-manifest.schema.json\n# A fixture.\n\n";
const ENTRY_A = '[feature.alpha]\nname = "Alpha"\nstatus = "shipped"\narea = "mod-dev"\ndoes = "Does alpha."\ndecided = "#1"\n';
// Every key and every status, with a `feature:<id>` in `needs` and in `replaced_by`.
const GOOD = `${HEAD}[feature.alpha]
name = "Alpha"
status = "being built"
spec = "#261"
area = "mod-dev"
does = "Does alpha."
needs = ["feature:beta", "python 3.11"]
decided = "#250"

[feature.beta]
name = "Beta"
status = "shipped"
area = "mod-dev"
does = "Does beta."
decided = "agent-wiki shared/devops-manifest-format.md"

[feature.beta-old]
name = "Old beta"
status = "removed"
area = "mod-dev"
does = "Did beta."
decided = "#1"
replaced_by = "feature:beta"

[feature.delta]
name = "Delta"
status = "being removed"
spec = "#262"
area = "mod-dev"
does = "Does delta."
decided = "#2"

[feature.gamma]
name = "Gamma"
status = "planned"
area = "mod-dev"
does = "Will do gamma."
decided = "#3"

[feature.omega]
name = "Omega"
status = "removed"
area = "mod-dev"
does = "Did omega."
decided = "#4"
replaced_by = "nothing"
`;
