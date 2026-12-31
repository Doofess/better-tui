// highlight.js as the plugin ships it (ADR 0009), written from npm's own package: `node scripts/highlight.mjs <version>`.
// Each file is the package's readable source, its one CommonJS export line made an ES one, as the plugin's modules are ES.
// Nothing else is changed. SOURCE.json says where each file came from, with the checksum `tests/highlight.test.mjs` holds
// it to. A version brought in this way: read its CHANGES.md, run `npm test`, and look at a diff and a preview.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const LIBRARY = join(import.meta.dirname, "..", "plugin", "hooks", "vendor", "highlight");
/** The grammars `plugin/hooks/highlighting.ts` registers: a new one goes in both. */
const LANGUAGES = ["bash", "css", "dos", "ini", "javascript", "json", "markdown", "powershell", "python", "rust", "typescript", "xml", "yaml"];
const FROM = { LICENSE: "LICENSE", "core.js": "lib/core.js", ...Object.fromEntries(LANGUAGES.map((name) => [`languages/${name}.js`, `lib/languages/${name}.js`])) };

const [version] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) {
  console.error("node scripts/highlight.mjs <version>, such as 11.13.0");
  process.exit(1);
}

const get = async (url) => {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  return answer;
};
const { dist, license } = await (await get(`https://registry.npmjs.org/highlight.js/${version}`)).json();
const packed = Buffer.from(await (await get(dist.tarball)).arrayBuffer());
const integrity = `sha512-${createHash("sha512").update(packed).digest("base64")}`;
// A package that is not the one the registry names never reaches the plugin.
if (integrity !== dist.integrity) throw new Error(`${dist.tarball} is ${integrity}, and the registry says ${dist.integrity}`);

/** A file's one line `module.exports = <name>;` as an ES export. */
function asModule(text, name) {
  const lines = text.match(/^module\.exports = \w+;$/gm) ?? [];
  if (lines.length !== 1 || /\brequire\(/.test(text)) throw new Error(`${name}: not one CommonJS module with one export line`);
  return text.replace(/^module\.exports = (\w+);$/m, "export default $1;");
}

const folder = mkdtempSync(join(tmpdir(), "highlight-"));
try {
  writeFileSync(join(folder, "package.tgz"), packed);
  // By its name in its own folder: some tars read `C:` as another machine.
  execFileSync("tar", ["-xzf", "package.tgz"], { cwd: folder });
  const made = Object.entries(FROM).map(([name, from]) => {
    const text = readFileSync(join(folder, "package", from), "utf8");
    return { name, from, text: name.endsWith(".js") ? asModule(text, from) : text };
  });
  const files = Object.fromEntries(made.map(({ name, from, text }) => [name, { from, sha256: createHash("sha256").update(text).digest("hex") }]));
  const source = {
    package: "highlight.js",
    version,
    license,
    tarball: dist.tarball,
    integrity,
    changed: "In each .js file the line `module.exports = <name>;` became `export default <name>;` (scripts/highlight.mjs). Nothing else.",
    files,
  };
  rmSync(LIBRARY, { recursive: true, force: true });
  mkdirSync(join(LIBRARY, "languages"), { recursive: true });
  for (const { name, text } of made) writeFileSync(join(LIBRARY, name), text);
  writeFileSync(join(LIBRARY, "SOURCE.json"), `${JSON.stringify(source, null, 2)}\n`);
  console.log(`highlight.js ${version}: ${made.length} files in ${dirname(join(LIBRARY, "core.js"))}`);
} finally {
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
}
