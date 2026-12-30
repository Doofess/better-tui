// Draws replies (reply-cases.mjs), has a version of the plugin rewrite each for both systems, and says which break a rule
// (reply-rules.mjs), each as the shortest reply that still does (Doofess/better-tui#103).
import { drawnReply, shorter, textOf, WORLDS } from "./reply-cases.mjs";
import { faultsIn, KNOWN, LEFT } from "./reply-rules.mjs";

/** The exception (KNOWN, LEFT) that a fault of a reply is, undefined for none. It says so of the shortest reply alone. */
export const excuseOf = (fault, reply) => [...KNOWN, ...LEFT].find(({ isIn }) => isIn(fault, reply));

/** The first answer of `ask` that is one, over `candidates`. */
async function firstOf(candidates, ask) {
  for (const candidate of candidates) {
    const answer = await ask(candidate);
    if (answer !== undefined) return answer;
  }
  return undefined;
}

/** The last of the ever shorter answers of `ask`, from `first` on: each the first over the `steps` from the one before. */
export async function shortestOf(first, steps, ask) {
  let shortest = first;
  for (let less = first; less !== undefined; less = await firstOf(steps(shortest), ask)) shortest = less;
  return shortest;
}

/** `text` without some of its words, blanks and marks, a name such as `src/a.ts` a word. */
function* withoutWords(text) {
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}_./\\:%#?=-]*|\r?\n|[^\p{L}\p{N}]/gu) ?? [];
  for (let length = words.length >> 1; length > 0; length >>= 1) for (let at = 0; at + length <= words.length; at++) yield words.toSpliced(at, length).join("");
}

/** A reply given as a text, as a tree of its lines, so that it too is first made shorter by whole parts. */
const byLine = (text) => ({ parts: text.split(/(?<=\n)/), write: (lines) => lines.join("") });

/** The ways double with every fault, and a plugin that gets many links wrong alike is to fail the test, not to hang it. */
const MOST_WAYS = 100;

/**
 * The shortest replies, by whole parts, that still have what `faulty` finds in `first`, `faults` alike in all but their
 * place. While more than one is left, each part that takes some with it and not all is a way of its own to go on from,
 * so that each fault is followed to its own cause. Past `MOST_WAYS` of them `first` is one of the causes, as it holds every
 * fault, and each needs an exception of its own there: so none is lost that was not followed.
 */
async function causesOf(first, faulty) {
  const [causes, pending, seen] = [[], [first], new Set()];

  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const fewer = [];
    const asMany = await firstOf(shorter(next.tree), async (less) => {
      const one = await faulty(less);
      if (one !== undefined && one.faults.length < next.faults.length) fewer.push(one);
      return one?.faults.length >= next.faults.length ? one : undefined;
    });

    const ways = asMany === undefined ? fewer : [asMany];
    if (ways.length === 0) causes.push(next);
    pending.push(...ways.filter(({ reply }) => !seen.has(reply)));
    for (const { reply } of ways) seen.add(reply);
    if (seen.size > MOST_WAYS && pending.length > 0) return [...causes, first];
  }
  return causes;
}

/**
 * The faults of one reply, a tree or a text, in a version's `linkedReply` for a world, each cause of one as
 * `{ rule, what, excuse, reply, drawn }`: the shortest reply that still has it, and the exception that is its cause, if any.
 */
export async function* faultsOf(linkedReply, tree, world) {
  const judged = async (reply) => {
    const { text: drawn } = await linkedReply(reply, world);
    return { reply, drawn, found: faultsIn(reply, drawn, world) };
  };
  const { found } = await judged(textOf(tree));
  const names = new Map(found.map(({ rule, what }) => [JSON.stringify([rule, what]), { rule, what }]));

  for (const { rule, what } of names.values()) {
    /** `less`, a tree or a text, with the same faults in it, undefined where it has none. */
    const faulty = async (less) => {
      const { reply, drawn, found } = await judged(textOf(less));
      const faults = found.filter((one) => one.rule === rule && one.what === what);
      return faults.length === 0 ? undefined : { tree: less, reply, drawn, faults };
    };
    /** Whether an exception covers each of the faults in a reply, as one covers no other fault that stands by. */
    const isExcused = ({ faults, reply }) => faults.every((fault) => excuseOf(fault, reply) !== undefined);
    const faultyStill = async (text) => {
      const less = await faulty(text);
      return less === undefined || isExcused(less) ? undefined : less;
    };

    const told = new Set();
    // By whole parts first: what is left then is the fault's cause, and an exception may be it.
    for (const cause of await causesOf(await faulty(typeof tree === "string" ? byLine(tree) : tree), faulty)) {
      // Then by its words, for whoever reads it, as long as that makes it no exception.
      const { reply, drawn, faults } = isExcused(cause) ? cause : await shortestOf(cause, (less) => withoutWords(less.reply), faultyStill);
      const excuses = isExcused(cause) ? new Set(faults.map((fault) => excuseOf(fault, reply))) : [undefined];
      for (const excuse of excuses) {
        const name = excuse?.what ?? reply;
        if (!told.has(name)) yield { rule, what, excuse, reply, drawn };
        told.add(name);
      }
    }
  }
}

/**
 * The faults of the first `count` replies of `seed` in a version's `linkedReply`, the shortest reply first, each as
 * `faultsOf` gives it, with its `system` and `index`, but for those an exception is the cause of. It ends early at `most`.
 */
export async function searchReplies(linkedReply, { seed, count, most = Number.POSITIVE_INFINITY }) {
  const faults = new Map();

  for (let index = 0; index < count && faults.size < most; index++) {
    const tree = drawnReply(seed, index);
    for (const world of Object.values(WORLDS)) {
      for await (const fault of faultsOf(linkedReply, tree, world)) {
        const name = JSON.stringify([fault.rule, fault.reply]);
        if (fault.excuse === undefined && !faults.has(name)) faults.set(name, { ...fault, system: world.name, index });
      }
    }
  }

  return [...faults.values()].sort((a, b) => a.reply.length - b.reply.length);
}
