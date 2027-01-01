// The owner's rules for the status bar's two rows (Doofess/better-tui#73, #76, #79 to #85, #92 and #93), each read off the
// two rows' texts by the screen column of their cells, never worked out as the plugin places the pieces. A case's texts are
// spelled out in its `says` (row-cases.mjs), so a fault in what a piece says shows as well as one in where it stands.
//
// A rule that finds a fault calls `fault(rule, ...what)`, and one that has had a say calls `met(kind)`, so that a sweep can
// show it has not passed by meeting no row a rule is about. row-sweeps.test.mjs runs them over every case and width.
import { cellsIn, HINT_X, MARGIN, SELECTED, UNKNOWN, WIDE } from "./rows.mjs";
import { LABELS } from "./row-cases.mjs";

/** What each piece opens with, in one icon set or another. */
const ICONS = {
  model: "✻\u{F06A9}",
  effort: "↯\u{F0E7}",
  cache: "↻\u{F01E}",
  "5H": "◷⧗\u{F017}",
  "7D": "▦☷\u{F073}",
  cost: "$",
  time: "◴✇\u{F0150}",
};
/** The cache meter's word, and the blank cell after it. */
const CACHE = "Cache ";
const PLANS = ["5H", "7D"];
const isPlan = ({ role }) => PLANS.includes(role);

/** What a text of the top row comes after: the icon of a branch, a model, an effort or a plan meter, an arrow, or a percentage. */
const BEFORE_TEXT = /(?:[☍\u{E0A0}✻\u{F06A9}↯\u{F0E7}◷⧗\u{F017}▦☷\u{F073}] {1,2}|→ {0,2}|\d% {2})(?=[^ →█])/gu;
/** What stands between the context meter's blocks and its amount: with no colour, their percentage too. */
const BEFORE_AMOUNT = /█{5}(?: \d+%)?(?: → | {2})(?=\d)/;
/** A word label, whole or its word cut, before a repo or a branch. */
const WORD_LABEL = /^(?:R(?:epo|ep…|e…|…)|B(?:ranch|ran…|ra…|r…|…)) → +/;

/** The cells of a text, one by one, the second cell of a wide character empty. */
const cellsOf = (text) => (WIDE.test(text) ? [...text].flatMap((character) => (WIDE.test(character) ? [character, ""] : [character])) : [...text]);

/** The columns of the first block of each meter. */
const metersIn = (cells) => cells.flatMap((text, col) => (text === "█" && cells[col - 1] !== "█" ? [col] : []));

const isDigit = (text) => /\d/.test(text);

/** What a sweep knows of one case in one way of drawing: its texts, the patterns of its pieces and the cells they take. */
export function readerOf({ says }, { icon, isColoured }) {
  const windows = PLANS.filter((title) => says.plans[title] !== undefined);
  const opens = (role) => `[${ICONS[role]}] {1,2}`;
  const after = (time) => (time === undefined ? "" : ` {1,2}${RegExp.escape(time)}`);
  const maybe = (pattern) => (pattern === "" ? "" : `(?:${pattern})?`);
  const plan = (title) => {
    const { percent, time } = says.plans[title];
    // Its blocks, with its icon or without, always with its time; or its percentage, always behind its icon.
    return `(?:${opens(title)})?${title} █{5}${isColoured ? "" : ` ${percent}`}${after(time)}|${opens(title)}${title} ${percent}${maybe(after(time))}`;
  };
  const patterns = {
    ...Object.fromEntries(windows.map((title) => [title, plan(title)])),
    // A cell after its blocks, or three where it stands under what the top row says after its arrow. One without its word is
    // read too, as a fault (`alwaysCache`) and in the rows of `wordLast`.
    ...(says.cache === undefined ? {} : { cache: `${opens("cache")}(?:Cache )?(?:█{5} (?: {2})?)?${says.cache.percent}${maybe(after(says.cache.time))}` }),
    model: `${opens("model")}(?:${says.model.map(RegExp.escape).join("|")})`,
    ...(says.effort === undefined ? {} : { effort: `${opens("effort")}${says.effort}` }),
    cost: `[$] {1,2}${RegExp.escape(says.cost)}`,
    time: `${opens("time")}${says.session}`,
  };
  const roles = Object.keys(patterns);
  const any = new RegExp(roles.map((role) => `(${patterns[role]})`).join("|"), "gu");
  const onBar = { model: says.model[0], ...(says.effort === undefined ? {} : { effort: says.effort }), ...Object.fromEntries(windows.map((title) => [title, `${title} █`])) };
  const timeOnBar = new RegExp(` {2,}${patterns.time}$`, "u");

  return {
    says,
    windows,
    icon,
    isColoured,
    /** The cells of a plan meter with its percentage alone, its shortest form with its icon. */
    shortest: (title) => icon + `${title} ${says.plans[title].percent}`.length,
    /** The cells of the cache meter at its shortest, its icon, its word and its percentage (Doofess/better-tui#93). */
    shortestCache: says.cache === undefined ? undefined : icon + CACHE.length + says.cache.percent.length,
    /** The cells of a plan meter's blocks and what comes after them. */
    pastBlocks: (title) => 5 + (isColoured ? 0 : 1 + says.plans[title].percent.length) + (says.plans[title].time === undefined ? 0 : (isColoured ? 1 : 2) + says.plans[title].time.length),
    /** The whole pieces of a second row or a grey tail, from left to right, with their cells. */
    pieces: (row) =>
      [...row.matchAll(any)].map(({ 0: text, index, ...groups }) => {
        const role = roles.find((_, i) => groups[i + 1] !== undefined);
        const col = cellsIn(row.slice(0, index));
        const icon = ICONS[role].includes([...text][0]) ? cellsIn(/^[^ ]+ +/u.exec(text)[0]) : 0;
        const hasBlocks = text.includes("█");
        return { role, text, col, to: col + cellsIn(text), icon, said: col + icon, hasBlocks, hasTime: text.includes("→"), mayLine: !hasBlocks && role !== "cost" && role !== "time" };
      }),
    /** The top row: its cells, the first of each meter's blocks and of each text, the amount's and the clock's, and the pieces it has. */
    bar(text) {
      const cells = cellsOf(text);
      const amount = BEFORE_AMOUNT.exec(text);
      const has = new Set(Object.keys(onBar).filter((role) => text.includes(onBar[role])));
      if (timeOnBar.test(text)) has.add("time");
      return {
        text,
        cells,
        has,
        meters: metersIn(cells),
        texts: [...text.matchAll(BEFORE_TEXT)].map(({ 0: before, index }) => cellsIn(text.slice(0, index + before.length))),
        amount: amount === null ? undefined : cellsIn(text.slice(0, amount.index + amount[0].length)),
        clock: has.has("time") ? cells.findLastIndex((cell) => ICONS.time.includes(cell) && cell !== "") : undefined,
        withoutTime: text.replace(timeOnBar, ""),
      };
    },
  };
}

/**
 * One second row as the rules read it, by the columns of the row itself, which starts after the mode label's `label` cells:
 * its `cells` up to its `end`, the cells of its own `front` and the pieces after them, and the top row above.
 */
export function rowAt(reader, bar, { label, front }, columns, row) {
  const [cells, end] = [cellsOf(row), columns - MARGIN - label];
  const frontCells = cellsIn(front);
  const texts = bar.texts.map((col) => col - label);
  const pieces = reader.pieces(row).map((piece) => ({ ...piece, isLined: piece.mayLine && texts.includes(piece.said) }));
  const isUnder = (col, to) => {
    for (let at = Math.max(0, col); at < to; at++) if (bar.cells[label + at] === "█") return true;
    return false;
  };
  return {
    row,
    label,
    front,
    frontCells,
    cells,
    end,
    pieces,
    texts,
    of: (role) => pieces.find((piece) => piece.role === role),
    /** Whether a piece is on either row. */
    has: (role) => bar.has.has(role) || pieces.some((piece) => piece.role === role),
    /** Where a piece may start with two blank cells before it, none where nothing stands before it. */
    start: frontCells === 0 ? 0 : frontCells + 2,
    meters: bar.meters.map((col) => col - label),
    /** Whether any cell from `col` up to `to` is under a block of the top row. */
    isUnder,
    /** The row's cells up to its end with the pieces that `gone` names blank. */
    without(gone, hasSeparators = true) {
      const blank = Array.from({ length: Math.max(0, end) }, (_, col) => (hasSeparators || cells[col] !== "│" ? (cells[col] ?? " ") : " "));
      for (const piece of pieces) if (gone(piece)) blank.fill(" ", piece.col, piece.to);
      return blank;
    },
    /** Whether the cells from `from` up to `to` that the pieces may take are blank. */
    isBlank(blank, from, to) {
      for (let col = Math.max(from, this.start); col < Math.min(to, end); col++) if (blank[col] !== " ") return false;
      return true;
    },
  };
}

const onNeither = (reader, r) => reader.windows.filter((title) => !r.has(title));
/** The column a meter without blocks ends before, in the bar's order: the model's, or the row's end. */
const beforeModel = (r) => Math.min(r.end, r.of("model")?.col ?? r.end);

/** Doofess/better-tui#73: what each row holds, blocks under blocks, a time after its own meter, the cost under the session time. */
export function wholeRow({ reader, bar, r, rowWithout, fault, met }) {
  const { says } = reader;
  const { cells, end, start, front, frontCells, pieces } = r;

  if (/[↻\u{F01E}$]/u.test(bar.text)) fault("the cache meter or the cost on the top row");
  if (pieces.some(({ role }, i) => bar.has.has(role) || pieces.findIndex((other) => other.role === role) !== i)) fault("a piece twice");
  if (/(?<!█)(?:█{1,4}|█{6,})(?!█)/.test(`${bar.text} ${r.row}`)) fault("a meter not of five blocks");
  if (!metersIn(cells).every((col) => r.meters.includes(col))) fault("blocks not under blocks");
  if (cells.some((text, col) => col >= frontCells && text !== " " && text !== "█" && r.isUnder(col, col + 1))) fault("a text under blocks");

  const rest = r.without(() => true).slice(frontCells);
  if (!r.row.startsWith(front) || rest.some((text) => text !== " " && text !== "│")) fault("something other than whole pieces");
  // With no piece the row is Claude Code's own, whatever its cells. Two blank cells after its front, or one before a piece
  // that lines up with the top row (Doofess/better-tui#84 and Doofess/better-tui#85, below).
  const [first] = pieces;
  if (first !== undefined && (cells.length > end || (frontCells > 0 && first.col - frontCells < (first.mayLine ? 1 : 2)))) fault("past the row's ends");

  // The cost under the session time, icon under icon and digit under digit, the longer of the two at the right edge.
  const clock = bar.clock === undefined ? undefined : bar.clock - r.label;
  const cost = r.of("cost");
  if (clock !== undefined && cost !== undefined) {
    const digits = [cells.findIndex((text, col) => col > cost.col && isDigit(text)), bar.cells.findIndex((text, col) => col > bar.clock && isDigit(text)) - (bar.clock - clock)];
    if (clock !== cost.col || digits[0] !== digits[1]) fault("the cost not under the session time");
  }
  if (cost !== undefined && Math.max(cells.length, clock === undefined ? 0 : bar.cells.length - (bar.clock - clock)) !== end) fault("neither the cost nor the time at the right edge");
  if (cost !== undefined && !r.row.trimEnd().endsWith(says.cost)) fault("a piece right of the cost");
  // The two are a pair: the cost goes only where the row's own front, Claude Code's label before it, reaches its place.
  if (clock !== undefined && clock >= start && cost === undefined) fault("a session time with no cost under it");

  // No piece is missing that has a place, by the cells left blank: two before it and three after, and no block above.
  const cache = r.of("cache");
  const missing = onNeither(reader, r);
  if (says.cache !== undefined && cache === undefined && r.has("model") && missing.length === 0) {
    // Without its blocks it stands before the model, and the plan meters that have none either. Beside a plan window with no meter on
    // either row it is never drawn (Doofess/better-tui#82, below), nor with the model on neither.
    const last = Math.min(beforeModel(r), pieces.find((piece) => isPlan(piece) && !piece.hasBlocks)?.col ?? end);
    const blank = r.without(() => false);
    const length = reader.shortestCache;
    for (let col = start; col + length <= last; col++) {
      if (r.isBlank(blank, col - 2, col + length + 3) && !r.isUnder(col, col + length)) {
        fault("no cache meter, with a place for it");
        break;
      }
    }
  }
  if (cache !== undefined && !cache.hasTime && says.cache.time !== undefined) {
    const to = cache.to + 2 + says.cache.time.length;
    if (r.isBlank(r.without(() => false), cache.to, to + 3) && to <= end && !r.isUnder(cache.to, to)) fault("no time of the cache meter, with a place for it");
  }

  // A meter without its blocks has none free above it: no place under a meter's, were it not there itself.
  for (const piece of pieces) {
    if ((piece.role !== "cache" && !isPlan(piece)) || piece.hasBlocks) continue;
    const before = piece.icon + (isPlan(piece) ? "5H " : CACHE).length;
    const past = isPlan(piece) ? reader.pastBlocks(piece.role) : 5 + 1 + says.cache.percent.length;
    const blank = r.without((other) => other === piece);
    const isFree = r.meters.some(
      (col) => cells[col] !== "█" && col - before >= start && col + past <= end && r.isBlank(blank, col - before - 2, col + past + 3) && !r.isUnder(col - before, col) && !r.isUnder(col + 5, col + past),
    );
    if (isFree) fault("a meter without its blocks, with blocks free above it", piece.text);
  }

  // The 5-hour meter gives way after the 7-day one (the review of Doofess/better-tui#72).
  if (reader.windows.length === 2 && ((r.has("7D") && !r.has("5H")) || (bar.has.has("7D") && !bar.has.has("5H")))) fault("the 7-day meter without the 5-hour one");

  // The effort stands only beside the meters the row has without it (Doofess/better-tui#79).
  if (r.of("effort") !== undefined) {
    met("the effort");
    const meters = (pieces) => pieces.filter((piece) => piece.role === "cache" || isPlan(piece)).map(({ role, hasBlocks }) => `${role} ${hasBlocks}`).sort().join();
    if (meters(pieces) !== meters(rowWithout("effort").pieces)) fault("the effort in the cells of a meter");
  }

  met(cache === undefined ? "no cache meter" : !cache.hasBlocks ? "the cache meter without blocks" : cache.hasTime ? "the cache meter under blocks, with its time" : "the cache meter under blocks, with no time");
  const plans = pieces.filter(isPlan);
  met(plans.some(({ hasBlocks }) => hasBlocks) ? "a plan meter under blocks" : plans.length > 0 ? "a plan meter without blocks" : "no plan meter");
}

/** A cache meter's icon with no `Cache` after it. */
const WORDLESS = /[↻\u{F01E}](?! {1,2}Cache )/u;

/**
 * Doofess/better-tui#93 (the owner, 2026-12-29: "it will always show both the icon and the word"): no cache meter without its
 * word, read off the text as it stands, whatever `row` it is in.
 */
export function alwaysCache(row, fault) {
  if (WORDLESS.test(row)) fault("a cache meter without its word", row);
}

/**
 * What the word costs, beside the row the same pieces make with a cache meter that has none (`wordless`), where a row or a grey
 * tail (`kind`) is short of cells for it: the meter's own time, blocks or place, never the model, a plan meter, nor a plan
 * meter's time or blocks. Of two plan meters below the bar one alone has blocks, either of them (Doofess/better-tui#85).
 */
export function wordLast({ r, wordless, kind, fault, met }) {
  const [stacked, stackedBefore] = [r, wordless].map(({ pieces }) => pieces.filter((piece) => isPlan(piece) && piece.hasBlocks).length);
  if (stacked < stackedBefore) fault("the word costs a plan meter its blocks", wordless.row);

  for (const was of wordless.pieces) {
    const now = r.of(was.role);
    if (was.role === "cache") {
      if (now === undefined) met(`${kind}: the word costs the cache meter its place`);
      else if (was.hasBlocks && !now.hasBlocks) met(`${kind}: the word costs the cache meter its blocks`);
      else if (was.hasTime && !now.hasTime) met(`${kind}: the word costs the cache meter its time`);
      else met(`${kind}: the word costs the cache meter nothing`);
    } else if (was.role === "model" || isPlan(was)) {
      if (now === undefined) fault("the word costs the model or a plan meter its place", wordless.row);
      else if (isPlan(was) && was.hasTime && !now.hasTime) fault("the word costs a plan meter its time", wordless.row);
    }
  }
}

/**
 * Doofess/better-tui#82: no cache meter while a plan meter that is reported is on neither row; where its whole forms alone
 * (`whole`) draw every plan meter, the row does too; and no plan meter is missing, or short of its time, that has a place.
 */
export function planMeters({ reader, r, whole, fault, met }) {
  const { says, windows, isColoured } = reader;
  const missing = onNeither(reader, r);
  const cache = r.of("cache");
  if (cache !== undefined) met("the cache meter");
  if (missing.length > 0 && cache !== undefined) fault("a cache meter beside a missing plan meter");
  // The 7-day meter may go where those forms have a place for it left of the 5-hour one alone (Doofess/better-tui#85).
  const [five, seven] = PLANS.map((title) => whole.of(title));
  if (missing.length > 0 && onNeither(reader, whole).length === 0 && !(five !== undefined && seven !== undefined && seven.col < five.col)) fault("a plan meter missing that the whole forms have", whole.row);

  /**
   * Whether `length` blank cells have a place for `title` once `gone` is off the row, a separator's to the pieces at either
   * side, in the bar's order: before the model, and the 5-hour meter left of the 7-day one.
   */
  const hasPlace = (title, length, gone) => {
    const blank = r.without(gone, false);
    const from = title === "7D" ? (r.pieces.find((piece) => piece.role === "5H" && !gone(piece))?.to ?? r.start) : r.start;
    const to = Math.min(beforeModel(r), title === "5H" ? (r.pieces.find((piece) => piece.role === "7D" && !gone(piece))?.col ?? r.end) : r.end);
    for (let col = Math.max(r.start, from); col + length <= to; col++) if (!r.isUnder(col, col + length) && r.isBlank(blank, col - 3, col + length + 3)) return true;
    return false;
  };
  /** Whether a plan meter without its icon has free blocks above it: its name in the three cells before them, and its time after. */
  const hasBlocks = (title, gone) => {
    const blank = r.without(gone, false);
    const past = reader.pastBlocks(title);
    return r.meters.some((col) => col - 3 >= r.start && col + past <= r.end && r.isBlank(blank, col - 6, col + past + 3) && !r.isUnder(col - 3, col) && !r.isUnder(col + 5, col + past));
  };

  // The 7-day meter waits for the 5-hour one, so a place counts for the first that is missing, and both for the model.
  if (missing.length > 0 && r.has("model")) {
    met("a plan meter missing");
    const isEffort = ({ role }) => role === "effort";
    if (hasPlace(missing[0], reader.shortest(missing[0]), isEffort) || hasBlocks(missing[0], isEffort)) fault("a plan meter missing, with a place for it");
    // The 5-hour one gives up what it has beyond its shortest form for the 7-day one.
    if (r.of("5H") !== undefined && windows.length === 2 && hasPlace("5H", reader.shortest("5H") + 3 + reader.shortest("7D"), ({ role }) => role === "5H" || role === "effort")) fault("the 7-day meter missing, with a place for both at their shortest");
  }

  for (const piece of r.pieces.filter(isPlan)) {
    if (piece.icon === 0) met("a plan meter without its icon");
    const { time } = says.plans[piece.role];
    if (time === undefined || piece.hasTime) continue;
    met("a plan meter without its time");
    const isOwn = (other) => other === piece;
    if (hasPlace(piece.role, reader.shortest(piece.role) + time.length + (isColoured ? 1 : 2), isOwn) || hasBlocks(piece.role, isOwn)) fault("a plan meter without its time, with a place for it", piece.text);
  }
}

/**
 * Doofess/better-tui#84: with a known model on neither row, neither the effort nor a meter is in the second row; and a model
 * there has its name under the first cell of the context meter's amount wherever the cells for it are blank, every other
 * piece where it is in `plain`, before anything lines up. One blank cell on either side is enough for it.
 */
export function modelFirst({ reader, bar, r, plain, fault, met }) {
  if (bar.has.has("model")) return;

  const { says, icon } = reader;
  const model = r.of("model");
  const was = plain.of("model");
  const names = says.model;
  const effort = r.of("effort");
  if (effort !== undefined && model !== undefined && effort.col < model.col) fault("the effort before the model");

  const others = (was === undefined ? plain : r).without(({ role }) => role === "model", false);
  const start = r.frontCells === 0 ? 0 : r.frontCells + 1;
  const to = bar.amount === undefined ? undefined : bar.amount - r.label - icon;
  const isFreeFor = (cells) => {
    if (to === undefined || to < start || to + cells > r.end || r.isUnder(to, to + cells)) return false;
    for (let col = Math.max(start, to - 1); col < Math.min(r.end, to + cells + 1); col++) if (others[col] !== " ") return false;
    return true;
  };

  if (model === undefined) {
    met("no model");
    if (r.pieces.some(({ role }) => role !== "cost" && role !== "time")) fault("a piece in the place of a missing model");
    if (was !== undefined || isFreeFor(icon + cellsIn(names.at(-1)))) fault("no model, with a place for it");
    return;
  }

  const isFree = isFreeFor(model.to - model.col);
  met(isFree ? "the model under the amount" : "the model where it has room");
  // The other pieces may line up too, and more come in for it (Doofess/better-tui#85, below).
  const [said, saidBefore] = [r, plain].map(({ pieces }) => pieces.map(({ text }) => text.replace(/ +/g, " ")).join());
  const isAlike = was !== undefined && was.text === model.text && said === saidBefore;
  if (isFree && model.col !== to) fault("the model not under the amount");
  if (!isFree && isAlike && model.col !== was.col) fault("the model moved to cells that are not blank");
}

/** What the pieces of a second row say, counted, the most important first (the owner's orders of importance). */
const worthOf = (pieces) =>
  [
    ({ role }) => role === "model",
    ({ role }) => role === "5H",
    ({ role }) => role === "7D",
    (piece) => isPlan(piece) && piece.hasBlocks,
    (piece) => isPlan(piece) && piece.hasTime,
    (piece) => isPlan(piece) && piece.icon > 0,
    ({ role }) => role === "cache",
    ({ role }) => role === "effort",
    ({ role, hasTime }) => role === "cache" && hasTime,
    ({ role, hasBlocks }) => role === "cache" && hasBlocks,
  ].map((says) => pieces.filter(says).length);

/** Where a piece stands in the bar's order, the higher the further left; undefined for one that keeps to none. */
function orderBeside(role, { role: other, hasBlocks }) {
  if (role !== "cache" && other === "5H") return 2;
  if (role !== "cache" && other === "7D") return 0;
  if (other === "model" || other === "effort") return 0;
  if (hasBlocks || other === "cost" || other === "time") return undefined;
  return other === "cache" ? 2 : 1;
}

/**
 * Whether one more piece of `role`, `cells` wide behind an icon of `icon`, has a place among `others`: in line with a text of
 * the top row with one blank cell on either side, or anywhere with a separator's, but for one before a piece in line, two
 * after blocks or the row's front and `beforeCost`. It keeps the bar's order among the pieces without blocks, and the 5-hour
 * meter stands left of the 7-day one, wherever each has its blocks.
 */
function hasPlaceBeside(r, others, { role, cells, icon, beforeCost }) {
  const own = role === "cache" ? 2 : 1;

  // Between the last piece that stands before it and the first that stands after it.
  for (let at = 0; at <= others.length; at++) {
    const isOutOfOrder = others.some((piece, i) => {
      const order = orderBeside(role, piece);
      return order !== undefined && (i < at ? order < own : order > own);
    });
    if (isOutOfOrder) continue;

    const [prior, next] = [others[at - 1], others[at]];
    const placeAt = (isLined) => ({
      from: prior === undefined ? (r.frontCells === 0 ? 0 : r.frontCells + (isLined ? 1 : 2)) : prior.to + (isLined || prior.isLined ? 1 : prior.hasBlocks ? 2 : 3),
      to: (next === undefined ? r.end : next.col - (isLined || next.isLined ? 1 : next.role === "cost" ? beforeCost : 3)) - cells,
    });
    const [lined, loose] = [placeAt(true), placeAt(false)];
    if (r.texts.some((text) => text - icon >= lined.from && text - icon <= lined.to && !r.isUnder(text - icon, text - icon + cells))) return true;
    for (let col = loose.from; col <= loose.to; col++) if (!r.isUnder(col, col + cells)) return true;
  }

  return false;
}

/**
 * Doofess/better-tui#85: the 5-hour meter left of the 7-day one; the place under the context meter's blocks empty only where
 * no plan meter fits there; the cache meter there only where that costs no plan meter its blocks, or with one window; no plan
 * meter missing with two cells to spare before the cost; each piece lined up with the top row, or no free place where it could
 * be; and nothing lost for that. `plain` is the row before anything lines up.
 */
export function linedUp({ reader, bar, r, plain, rowWithout, fault, met }) {
  const { says, windows, icon, isColoured } = reader;
  const { pieces, end, start, frontCells, texts, isUnder } = r;
  const unmoved = plain.pieces;
  const [five, seven, cached, cost, model] = ["5H", "7D", "cache", "cost", "model"].map(r.of);
  const missing = onNeither(reader, r);

  if (five !== undefined && seven !== undefined) {
    met("two plan meters");
    if (five.col > seven.col) fault("the 5-hour meter right of the 7-day one");
  }

  // The place under the context meter's blocks, and what stands in it.
  const first = r.meters[0];
  const isEmpty = first !== undefined && r.cells[first] !== "█";
  const last = cost === undefined ? end + 3 : cost.col;
  const isIn = (from, to, own = first) => from >= start && to <= last && !isUnder(from, own) && !isUnder(own + 5, to);

  if (first !== undefined && first >= 0 && bar.has.has("model") && (five !== undefined || seven !== undefined)) {
    if (isEmpty) met("the place under the context meter empty");
    /** Whether the plan meter `title` at its shortest has a place in line with the top row between the two columns. */
    const hasLinedBetween = (title, from, to) => texts.some((text) => text - icon >= from && text - icon + reader.shortest(title) <= to && !isUnder(text - icon, text - icon + reader.shortest(title)));
    // One alone may stand under other blocks to keep its icon, which it never lacks where they leave it that.
    const alone = five === undefined ? seven : seven === undefined ? five : undefined;
    let fits;
    // Whole under the 5-hour meter, the 7-day one leaves the place empty for a cache meter that has room, with its word, only so
    // (Doofess/better-tui#93): that it is drawn counts for more than whose blocks a plan meter stands under.
    let isForCache = false;

    if (alone === undefined) {
      const [fives, sevens] = [first + reader.pastBlocks("5H"), first + reader.pastBlocks("7D")];
      fits =
        isIn(first - 3, fives + 3 + reader.shortest("7D") + 3) ||
        (first - 3 >= start + reader.shortest("5H") + 3 && isIn(first - 3, sevens + 2)) ||
        // Or the other in line with the top row, one blank cell on either side.
        (isIn(first - 3, sevens + 2) && hasLinedBetween("5H", frontCells === 0 ? 0 : frontCells + 1, first - 4)) ||
        (isIn(first - 3, fives) && hasLinedBetween("7D", fives + 1, last - 1));
    } else {
      const isWhole = alone.hasBlocks && alone.icon > 0;
      const past = reader.pastBlocks(alone.role);
      fits = isIn(first - 3 - (isWhole ? icon : 0), first + past + 2);
      if (windows.length === 2 && !isWhole && model === undefined && r.meters.some((col) => isIn(col - icon - 3, col + past + 2, col))) fault("a plan meter without its icon or its blocks, with a place for both");
      if (isWhole && isEmpty && isIn(first - 3, first + past + 2)) met("a plan meter with its icon under other blocks");
      if (isWhole && isEmpty && fits && cached !== undefined) {
        const moved = { ...alone, col: first - 3 - icon, to: first + past };
        const others = [...pieces.filter((piece) => piece !== alone && piece !== cached && piece.role !== "effort"), moved].sort((a, b) => a.col - b.col);
        isForCache = !hasPlaceBeside(r, others, { role: "cache", cells: reader.shortestCache, icon, beforeCost: 3 });
      }
    }

    if (isEmpty && fits && !isForCache) fault("no plan meter under the context meter, with a place for one");
    const isPlanUnder = (row) => row.pieces.some((piece) => isPlan(piece) && piece.hasBlocks);
    if (windows.length === 2 && cached !== undefined && !isPlanUnder(r) && isPlanUnder(rowWithout("cache"))) fault("the cache meter costs a plan meter its blocks");

    if (windows.length === 1 && cached?.hasBlocks && alone !== undefined) {
      met("one plan meter beside the cache meter");
      // Left of the cache meter's icon and of what stands left of that, a separator's cells between, before any lined up.
      const beside = unmoved.find(({ to, role }) => to < first && (role === "model" || role === "effort"));
      const left = Math.min(first - CACHE.length - icon, beside?.col ?? first) - 3 - (alone.to - alone.col);
      if (alone.col > cached.col && left >= start) fault("the plan meter right of the cache meter, with a place left of it");
    }
  }

  // Before any lines up, a piece has a separator's three cells before the cost, or two where a plan meter or the model would
  // else be on neither row; and none is, with a place there at its shortest.
  const paid = unmoved.findIndex(({ role }) => role === "cost");
  const stackedAt = unmoved.findLastIndex(({ hasBlocks }, at) => at < paid && hasBlocks);
  const loose = unmoved.slice(stackedAt + 1, Math.max(0, paid)).filter(({ role }) => role !== "effort");
  const [anchor, limit] = [unmoved[stackedAt], unmoved[paid]?.col ?? 0];
  /** Whether pieces of these `widths` have a place after the last blocks, `gap` cells before the cost. */
  const hasPlaces = (widths, gap) => {
    let to = limit - gap;
    for (const width of widths.toReversed()) {
      while (to - width >= 0 && isUnder(to - width, to)) to--;
      to -= width + 3;
    }
    return to + 3 >= (anchor === undefined ? start : anchor.to + 2);
  };
  const widths = loose.map(({ col, to }) => to - col);
  // A plan meter without blocks stands before the model, so it has none there where the model stands before those blocks.
  const [lacked] = onNeither(reader, plain);
  const isAfterModel = unmoved.slice(0, stackedAt + 1).some(({ role }) => role === "model");
  if (paid > 0 && r.has("model") && missing.length > 0 && lacked !== undefined && !isAfterModel) {
    const at = loose.findIndex(({ role }) => role === "model");
    if (hasPlaces(widths.toSpliced(at < 0 ? widths.length : at, 0, reader.shortest(lacked)), 2)) fault("a plan meter missing, with a place two cells before the cost");
  }
  // The model, the most important piece, has a place wherever a plan meter would (the review of pull request 78).
  if (!r.has("model")) {
    met("the model missing");
    if (hasPlaces([icon + cellsIn(says.model.at(-1))], 2)) fault("the model missing, with a place two cells before the cost");
  }
  if (loose.length > 0 && unmoved[paid - 1]?.to === limit - 2) {
    met("two cells before the cost");
    if (five === undefined && seven === undefined && model === undefined) fault("two cells before the cost for neither a plan meter nor the model");
    if (hasPlaces(widths, 3)) fault("two cells before the cost, with room for a separator");
  }

  // With the model in this row, a few windows in all, nor does one alone lack its place there, on either side of the model:
  // left of it in line with one blank cell between, or not in line with a separator's.
  if (first !== undefined && first >= 0 && model !== undefined && isEmpty && (five === undefined) !== (seven === undefined)) {
    const [from, to] = [first - 3, first + reader.pastBlocks(five === undefined ? "7D" : "5H")];
    const cells = model.to - model.col;
    const isLinedBefore = texts.some((text) => text - icon >= (frontCells === 0 ? 0 : frontCells + 1) && text - icon + cells <= from - 1 && !isUnder(text - icon, text - icon + cells));
    if (isIn(from, to + 2) && (isLinedBefore || from - 3 - cells >= start || to + 2 + cells + 2 <= last)) fault("no plan meter under the context meter beside the model, with a place for one");
  }

  // Nor do both lack it beside the model, where one has a place there with the other at its shortest and the model beside it,
  // in the bar's order: the 5-hour meter left of the 7-day one, and one without blocks before the model.
  if (first !== undefined && first >= 0 && model !== undefined && isEmpty && five !== undefined && seven !== undefined) {
    met("two plan meters beside the model");
    /** Whether `title` has its place with pieces of these widths left and right of it, a separator's cells between and before the cost. */
    const fitsBetween = (left, title, right) => {
      const past = first + reader.pastBlocks(title);
      const to = Math.max(past, right.reduce((col, cells) => col + cells + 3, past + 2) - 3);
      return left.reduce((col, cells) => col + cells + 3, start) <= first - 3 && to <= (cost === undefined ? end : cost.col - 3) && !isUnder(start, first) && !isUnder(first + 5, to);
    };
    const [name, fives, sevens] = [model.to - model.col, reader.shortest("5H"), reader.shortest("7D")];
    if (fitsBetween([], "5H", [sevens, name]) || fitsBetween([fives], "7D", [name]) || fitsBetween([fives, name], "7D", [])) fault("neither plan meter under the context meter beside the model, with a place for one");
  }

  // Every piece lined up, or nowhere to: one blank cell is enough between any two pieces, and after the row's front.
  for (const [i, piece] of pieces.entries()) {
    const [before, next] = [pieces[i - 1]?.to ?? frontCells, pieces[i + 1]];
    const isFree = (from, to) => from >= (before === 0 ? 0 : before + 1) && to <= (next === undefined ? end : next.col - 1) && !isUnder(from, to);

    if (piece === cached && piece.hasBlocks) {
      const [, blank = "", percent = "", gap = "", left = ""] = /█( +)(\d+%)(?:( *)(→.*))?$/.exec(piece.text) ?? [];
      const at = piece.to - `${percent}${gap}${left}`.length;
      const said = /█ → (?=\d)/.test(bar.text) ? texts.find((text) => text > at - blank.length) : undefined;
      if (isColoured && said !== undefined && said - at + blank.length === 3) {
        const isMoved = blank.length === 3;
        if (isMoved ? at !== said || gap.length > 1 : isFree(piece.to, piece.to + 2 - (gap === "" ? 0 : 1))) fault("the cache meter's percentage not under the amount");
        met(isMoved ? `the cache meter's ${percent.length} cells lined up` : "the cache meter's percentage with no room to line up");
      } else if (blank.length !== 1) fault("the cache meter's percentage away from its blocks");
    }

    // A separator stands wherever just its cells are between two pieces, and nowhere else.
    if (next !== undefined) {
      const between = r.cells.slice(piece.to, next.col).join("");
      if (between !== (between.length === 3 ? " │ " : " ".repeat(between.length))) fault("a separator out of place");
    }
    // The cost and a session time in this row line up under no text, so one blank cell is enough only after a piece that does,
    // the cache meter's percentage too.
    const isAfterLined = pieces[i - 1]?.isLined || (cached !== undefined && pieces[i - 1] === cached);
    if ((piece.role === "cost" || piece.role === "time") && before > 0 && piece.col - before < (isAfterLined ? 1 : 2)) fault("the cost or the time a cell from what does not line up");
    if (!piece.mayLine) continue;

    const places = texts.map((text) => text - piece.icon).filter((col) => isFree(col, col + piece.to - piece.col));
    if (!piece.isLined && places.length > 0) fault("a piece not lined up, with a place for it", piece.text);
    if (piece.isLined) {
      met(`${piece.role} lined up`);
      const was = unmoved.find(({ text }) => text === piece.text)?.col ?? piece.col;
      if (places.some((col) => Math.abs(col - was) < Math.abs(piece.col - was))) fault("a piece not at the nearest place in line", piece.text);
    }
  }

  // Lined up, the row says no less: what it lacks of the row before, it lacks for something more important. A longer form of
  // the model's name is there for the model and the plan meters alone (`shortNames`), so the two rows have one here.
  const [now, was] = [worthOf(pieces), worthOf(unmoved)];
  const differs = now.findIndex((count, i) => count !== was[i]);
  if (differs >= 0) met("more in line than before");
  if (differs >= 0 && now[differs] < was[differs] && model?.text === plain.of("model")?.text) fault("something lost once the pieces line up", plain.row);

  // The rule itself (the review of pull request 78): no plan meter is missing, nor the cache meter or its time, while the
  // lined-up row has the cells for it, those of a less important piece counted as blank.
  const isOther = (piece) => piece !== cached && piece.role !== "effort";
  if (!r.has("model")) return;
  if (missing.length > 0) {
    if (hasPlaceBeside(r, pieces.filter(isOther), { role: missing[0], cells: reader.shortest(missing[0]), icon, beforeCost: 2 })) fault("a plan meter missing, with a place for it once the row is in line");
  } else if (says.cache !== undefined && cached === undefined) {
    met("the cache meter missing");
    if (hasPlaceBeside(r, pieces.filter(isOther), { role: "cache", cells: reader.shortestCache, icon, beforeCost: 3 })) fault("the cache meter missing, with a place for it once the row is in line");
  } else if (says.cache?.time !== undefined && !cached.hasBlocks && !cached.hasTime) {
    met("the time of the cache meter missing");
    const cells = reader.shortestCache + `  ${says.cache.time}`.length;
    if (hasPlaceBeside(r, pieces.filter((piece) => piece !== cached), { role: "cache", cells, icon, beforeCost: 3 })) fault("the time of the cache meter missing, with a place for it once the row is in line");
  }

  // Nor is a plan meter's own time, which counts for more than the cache meter and the effort.
  for (const meter of [five, seven]) {
    if (meter === undefined || meter.hasTime || says.plans[meter.role].time === undefined) continue;
    met("the time of a plan meter missing");
    const cells = meter.to - meter.col + (isColoured ? 1 : 2) + says.plans[meter.role].time.length;
    if (hasPlaceBeside(r, pieces.filter((piece) => piece !== meter && isOther(piece)), { role: meter.role, cells, icon: meter.icon, beforeCost: 2 })) fault("the time of a plan meter missing, with a place for it once the row is in line");
  }
}

/**
 * The contract of 2026-12-26 (Doofess/better-tui#30): the cache meter takes the room of no piece that outranks it, so all that
 * the row says without a cache (`uncached`) stays, but the effort, which ranks below it (Doofess/better-tui#79), and in the
 * grey tail the cost; `mayGo` names them, and only where the cache meter is drawn.
 */
export function cacheLast({ reader, r, uncached, mayGo, fault, met }) {
  if (reader.says.cache === undefined) return;

  const hasCache = r.of("cache") !== undefined;
  if (hasCache) met("the cache meter beside the others");
  for (const piece of uncached.pieces) {
    const now = r.of(piece.role);
    if ((now === undefined || (isPlan(piece) && piece.hasTime && !now.hasTime)) && !(hasCache && mayGo.includes(piece.role))) fault("the cache meter leaves a piece out", piece.text, uncached.row);
  }
}

/**
 * The review of pull request 78 (names shrink before information goes): a long name of the model is in the longest form that
 * costs least of the model and the plan meters. `inForms` are the rows with each form alone.
 */
export function shortNames({ reader, bar, r, inForms, fault, met }) {
  if (bar.has.has("model")) return;

  const names = reader.says.model;
  const seen = inForms.map((row, i) => Number(row.of("model")?.text.endsWith(names[i]) === true) + row.pieces.filter(isPlan).length);
  const best = seen.indexOf(Math.max(...seen));
  met(seen[best] === 0 ? "none" : `form ${best}`);
  if (r.row !== inForms[best].row) fault("a longer form of the model's name costs less, or a shorter one no more", inForms[best].row);
  if (r.of("effort") !== undefined && r.of("model") === undefined) fault("the effort without the model");
}

/** What only names a key, or comes and goes as `← 2 done` does: the hints. */
const HINT_WORDS = /shift\+tab|for shortcuts|esc to interrupt|ctrl\+t|\/tasks to|↓ to manage|← for agents|← \d+\+? done/;

/**
 * Doofess/better-tui#92 (the owner, 2026-12-29: the hints "are the lowest priority in my eyes", and his Q181): the hint line
 * for a hint whole (`form`, a line of row-cases.mjs's `hintForms`), `line`, beside the row the same pieces make with neither
 * hint nor waiting count, `r`. No hint stands beside a piece that tells something; the count stands whole after
 * what the row keeps, where every piece is on either row and two cells stay blank after it, and nowhere else; and
 * whatever it says, no piece is anywhere but where `r` has it.
 */
export function hintsLast({ reader, bar, r, line, form, fault, met }) {
  const { says, windows } = reader;
  const { hint, count, shield, front, linkIn } = form;
  const whole = (hint) => `${shield}${hint}`;

  if (r.pieces.length === 0) {
    met("no piece beside a hint");
    if (line.placed !== null || line.front !== whole(hint)) fault("not Claude Code's own line, with no piece on it", line.row);
    return;
  }

  // The context meter stands after the repo, the branch and the model, if they are on the top row.
  const before = [says.repo, says.branch, bar.has.has("model") || undefined].filter((name) => name !== undefined).length;
  const isAll =
    bar.text.split(" │ ").findIndex((piece) => piece.includes("█")) === before &&
    ["model", "cost", "time", ...windows, ...(says.effort === undefined ? [] : ["effort"]), ...(says.cache === undefined ? [] : ["cache"])].every(r.has);
  const cells = [...r.row];
  const hasRoom = (front) => cellsIn(front) + 2 <= r.pieces[0].col;
  // A linked PR badge (Doofess/better-tui#143) moves no piece and no cost, hint or count goes for it: the row is the one behind
  // Claude Code's words (`PR #55`), in whose cells it always has its icon (the owner, 2027-01-01), its blanks where two cells
  // stay blank after them too.
  const withFront = (front) => {
    const [bare, wide] = [linkIn(front), linkIn(front, " ")];
    const drawn = hasRoom(wide) ? wide : bare;
    if (/[#!]\d/.test(front)) met(bare === front ? "a PR badge that is no link" : drawn === bare ? "a linked PR badge without its blanks" : "a linked PR badge with its blanks");
    if (cellsIn(bare) > cellsIn(front)) fault("a linked PR badge wider than Claude Code's words", bare);
    return `${drawn}${" ".repeat(Math.max(0, cellsIn(front) - cellsIn(drawn)))}${cells.slice(Math.max([...front].length, [...drawn].length)).join("")}`;
  };

  // Beside a `$ 0.00` alone the hints stay, all of them or none (Doofess/better-tui#73), the waiting count among them.
  const isZeroAlone = r.pieces.every(({ role, text }) => role === "cost" && / 0\.00$/.test(text));
  const hints = whole(isAll ? hint : hint.split(" · ").filter((part) => part !== count).join(" · "));
  if (isZeroAlone && hasRoom(hints)) {
    if (HINT_WORDS.test(hint)) met("the hints beside a $ 0.00 alone");
    if (line.row !== withFront(hints)) fault("not the hints whole beside a $ 0.00 alone", line.row, withFront(hints));
    return;
  }

  if (HINT_WORDS.test(line.row)) fault("a hint beside a piece of the bar", line.row);
  if (form.keeps.includes(UNKNOWN)) met("a part the plugin does not know");
  const counted = front === "" ? count : front === shield.trimEnd() ? `${shield}${count}` : `${front} · ${count}`;
  const hasCount = count !== undefined && isAll && hasRoom(counted);
  if (count !== undefined) met(hasCount ? "the waiting count" : hasRoom(counted) ? "no waiting count, for a piece on neither row" : "no waiting count, for want of room");
  if (line.row !== withFront(hasCount ? counted : front)) fault(`not the row the pieces make${hasCount ? ", with the waiting count in its blank cells" : " alone"}`, line.row, withFront(hasCount ? counted : front));
}

/**
 * Claude Code's own grey tail after a mode label and a hint of `hintCells` together, its text as the pieces are read in it: no
 * cache meter missing that has room at its shortest beside the pieces that outrank it, none beside a missing plan meter, and
 * nothing for a missing model.
 */
export function greyTail({ reader, bar, tail, hintCells, columns, fault, met }) {
  const pieces = reader.pieces(tail);
  const has = (role) => bar.has.has(role) || pieces.some((piece) => piece.role === role);
  const cache = pieces.find(({ role }) => role === "cache");

  if (reader.says.cache !== undefined && cache === undefined && has("model") && reader.windows.every(has)) {
    met("the cache meter missing, the tail");
    // Two cells before the line, the label's and the hint's, a ` · `, and three after the tail (Claude Code's limit).
    const others = pieces.filter((piece) => piece.role === "model" || isPlan(piece)).map(({ text }) => `${text} │ `).join("");
    if (HINT_X + hintCells + 3 + cellsIn(others) + reader.shortestCache <= columns - 3) fault("the tail: no cache meter, with room for it", tail);
  }

  if (tail !== "" && tail.split(" │ ").some((text, i) => pieces[i]?.text !== text)) fault("the tail: something other than whole pieces", tail);
  if (reader.windows.some((title) => !has(title))) {
    met("a plan meter missing, the tail");
    if (cache !== undefined) fault("the tail: a cache meter beside a missing plan meter", tail);
  }
  if (!has("model")) {
    met("the tail without the model");
    if (pieces.some(({ role }) => role !== "cost" && role !== "time")) fault("the tail: a piece in the place of a missing model", tail);
  }
}

/** What stands before a repo's name in each set, a word label left out, as it goes before any name; and the last form. */
const REPO_MARKS = {
  nerd: { github: ["\u{F09B} ", "\u{F09B}"], gitlab: ["\u{F296} ", "\u{F296}"], other: ["\u{F1D3} ", "\u{F1D3}"] },
  symbols: ["⚷ ", "Git"],
  words: ["", "Git"],
  linux: ["", "Git"],
  vscodeWindows: ["⚷  ", "Git"],
};

/** The forms of a repo, the longest first: `Git` or the icon alone last, unless the name is as short. */
function repoForms(repo, set) {
  if (repo === undefined) return [];
  const [mark, last] = REPO_MARKS[set][repo.kind] ?? REPO_MARKS[set];
  const forms = repo.names.map((name) => `${mark}${name}`);
  return cellsIn(last) < cellsIn(forms.at(-1)) ? [...forms, last] : forms;
}

/** A branch's name whole, and cut character by character to the longest that `least` cells hold, or to one letter, the longest first. */
const branchForms = (name, least) => {
  const letters = [...name];
  const forms = [name, ...letters.map((_, i) => `${letters.slice(0, letters.length - 1 - i).join("")}…`).slice(0, -1).filter((cut) => cellsIn(cut) < cellsIn(name))];
  const shortest = forms.findIndex((form) => cellsIn(form) <= least);
  return shortest < 0 ? forms : forms.slice(0, shortest + 1);
};

/**
 * The top row at every width (Doofess/better-tui#43, #76, #79, #81): the session time over the longer of itself and the cost
 * at the right end; the repo in the longest whole form that costs no other piece its place, and never gone while its last
 * fits; the pieces in the order they go; and once the model has gone, the row spelled out from its texts, the first that fits.
 * `wide` is the top row of a window with room for all, `moved` what the pieces for the second row are and say, and `untimed` the
 * two of a session with no time to show, in a window some cells narrower.
 */
export function topRow({ reader, set, branch, repo, columns, bar, wide, moved, untimed, fault, met }) {
  const { says, windows, icon } = reader;
  const text = bar.text;
  const room = columns - MARGIN;
  const forms = repoForms(repo, set);
  const last = forms.at(-1);
  const split = (line) => line.withoutTime.split(" │ ");
  const cells = (row) => cellsIn(row.filter((piece) => piece !== undefined).join(" │ "));

  // The texts of the pieces as a wide window draws them.
  const [branchPiece, model, context, ...plans] = [...(branch === undefined ? [undefined] : []), ...split(wide).slice(repo === undefined ? 0 : 1)];
  const whole = branchPiece?.replace(WORD_LABEL, "");
  const mark = whole === undefined ? "" : whole.slice(0, whole.indexOf(branch));
  const named = (name) => (branch === undefined ? undefined : `${mark}${name}`);
  const letter = named(`${[...(branch ?? "")][0]}…`);
  const shown = branchForms(branch ?? "", 1);
  const least = named(shown.find((name) => cellsIn(name) <= 8));
  const noEffort = model.replace(/ [↯\u{F0E7}].*$/u, "");
  /** The session time, or the cost where that is the longer, and the two blank cells before it. */
  const end = 2 + icon + Math.max(says.session.length, says.cost.length);
  const [amount, limit] = says.context;
  // The context meter with no limit, and with no figures at all (Doofess/better-tui#81).
  const meters = [context, context.slice(0, -`/${limit}`.length), context.slice(0, -`${amount}/${limit}`.length).replace(/(?: → | {2})$/, "")];

  const drawn = split(bar).map((piece) => piece.replace(WORD_LABEL, ""));
  const hasTime = bar.has.has("time");
  const hasModel = bar.has.has("model");
  const count = windows.filter((title) => bar.has.has(title)).length;
  const form = forms.indexOf(drawn[0]);
  const branchDrawn = branch === undefined ? undefined : drawn.find((piece) => shown.some((name) => piece === named(name)));
  const isCut = branchDrawn !== undefined && branchDrawn !== whole;

  if (hasTime) {
    // The longer of the two ends at the last cell, and the rest is the bar with no session time in the room before it.
    if (bar.cells.length !== room - Math.max(0, says.cost.length - says.session.length)) fault("the top row: the session time not at its end");
    const without = untimed(end);
    if (bar.withoutTime !== without.text) fault("the top row: not the row with no session time in the room before it", without.text);
    if (moved.join() !== without.moved.join()) fault("the second row's pieces: not those with no session time in the room before it", without.moved.join(", "));
  }
  // Off the top row the session time is the last of the second row's pieces.
  if (moved.findIndex((piece) => piece.startsWith("time ")) !== (hasTime ? -1 : moved.length - 1)) fault("the second row's pieces: the session time on both rows, on neither or out of its place", moved.join(", "));
  // The context meter whole beside the session time and the model wherever they have room with the branch at one letter.
  if (hasModel !== cells([last, letter, noEffort, context]) + end <= room || (hasModel && (!hasTime || !drawn.includes(context)))) fault("the top row: no model, session time or whole context meter, with a place for all");
  if (cellsIn(text) > room && drawn.length > 1) fault("the top row: wider than its room");
  if (PLANS.some((title) => bar.cells.filter((cell) => cell !== "" && ICONS[title].includes(cell)).length > 1)) fault("the top row: a plan meter twice");

  // What stands beside the session time or without it, each row the one before it without the next piece to go, the branch at one
  // letter once no plan meter is left. With no model the branch has eight cells, then the context meter gives up its limit
  // and its tokens; the same once more with no session time, and then with no branch.
  const narrow = [least, letter, letter].map((name, i) => cells([last, name, meters[i]]));
  const rows = [
    ...[...plans.map((_, i) => [whole, model, context, ...plans.slice(0, plans.length - i)]), [letter, model, context], [letter, noEffort, context]].map((row) => cells([last, ...row]) + end),
    ...narrow.map((cells) => cells + end), ...narrow, ...meters.map((meter) => cells([last, meter])),
  ];
  const hasEffort = says.effort === undefined || bar.has.has("effort");
  const step = hasModel
    ? windows.length - count + (hasEffort ? 0 : 1)
    : windows.length + 2 + Math.max(0, meters.findIndex((meter) => drawn.includes(meter))) + (hasTime ? 0 : 3) + (branch !== undefined && branchDrawn === undefined ? 3 : 0);
  const isRepoGone = repo !== undefined && form < 0;

  if (isRepoGone && (drawn.length > 1 || cells([last, meters[2]]) <= room)) fault("the top row: no repo, with a place for it");
  if (rows.slice(0, isRepoGone ? rows.length : step).some((cells) => cells <= room)) fault("the top row: a piece gone that fits beside a shorter form of the repo");
  // While the model is off the bar, the repo has its last form alone and neither name a word label (the review of pull
  // request 78): a longer one would move the blocks the model stands beside.
  if (!hasModel && form >= 0 && form !== forms.length - 1) fault("the top row: a longer form of the repo without the model");
  if (!hasModel && repo !== undefined && split(bar).some((piece) => WORD_LABEL.test(piece))) fault("the top row: a word label without the model");
  if (hasModel && form > 0 && cells([forms[form - 1], ...drawn.slice(1).map((piece) => (piece === branchDrawn ? whole : piece))]) + (hasTime ? end : 0) <= room) fault("the top row: a longer form of the repo fits");
  if (isCut && (count > 0 || (repo !== undefined && form !== forms.length - 1))) fault("the top row: the branch cut before the repo is at its shortest, or beside a plan meter");
  if (drawn.some((piece) => piece.includes("…") && piece !== branchDrawn)) fault("the top row: a name cut that is not the branch");
  // A wide character that would be cut in half leaves one cell more.
  if (isCut) {
    const spare = room - cells(drawn) - (hasTime ? end : 0);
    const next = cellsIn(shown[shown.findIndex((name) => named(name) === branchDrawn) - 1]) - cellsIn(branchDrawn.slice(mark.length));
    if (spare < 0 || spare >= Math.max(1, next)) fault("the top row: the branch cut shorter than its room");
  }

  if (!hasModel) {
    // The rows spelled out: beside the session time, then in the room it leaves, the branch cut to eight cells at least
    // beside the limit, then to one letter beside the tokens and beside the blocks; then no branch, and no repo.
    const kept = branch === undefined ? [] : meters.flatMap((meter, i) => branchForms(branch, i === 0 ? 8 : 1).map((name) => [last, named(name), meter]));
    const bare = meters.map((meter) => [last, meter]);
    const steps = [...(branch === undefined ? bare : kept).map((row) => [row, end]), ...[...kept, ...bare, ...meters.map((meter) => [meter])].map((row) => [row, 0])];
    const [row, time] = steps.find(([row, time]) => cells(row) + time <= room) ?? [[meters[2]], 0];
    if (drawn.join(" │ ") !== row.filter((piece) => piece !== undefined).join(" │ ") || hasTime !== time > 0) fault("the top row: not the first row that fits", row.filter((piece) => piece !== undefined).join(" │ "));
    met(`${hasTime ? "the time, " : ""}${branchDrawn === undefined ? "" : "the branch, "}${["limit", "tokens", "blocks"][meters.findIndex((meter) => drawn.includes(meter))]}`);
  }

  if (repo !== undefined) met(form < 0 ? "no repo" : form === forms.length - 1 ? "the last form of the repo" : form === 0 ? "the whole repo" : "the repo's name");
}

/** The lines that stay Claude Code's, with the pieces in its tail: shell mode's, which has no mode label, and one while a pill is selected. */
export const TAIL_LINES = [
  { label: 0, hint: "! for shell mode" },
  { label: LABELS.bypassPermissions, hint: SELECTED },
];
