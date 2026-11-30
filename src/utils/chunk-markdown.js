// others
import {
  KNOWLEDGE_CHUNK_MAX_LENGTH,
  KNOWLEDGE_CHUNK_OVERLAP,
} from "../constants/index.js";

const HEADING = /^(#{2,3})\s+(.+)$/;
const TABLE_ROW = /^\s*\|/;
const TABLE_DIVIDER = /^\s*\|\s*:?-+/;

const SEPARATORS = [
  { pattern: /\n{2,}/, glue: "\n\n" },
  { pattern: "\n", glue: "\n" },
  { pattern: /(?<=[.!?])\s+/, glue: " " },
  { pattern: /\s+/, glue: " " },
  { pattern: "", glue: "" },
];

const tidy = (line) =>
  line
    .replace(/(\S) {2,}/g, "$1 ")
    .replace(/-{4,}/g, "---")
    .trimEnd();

const toUnits = (text, maxLength, glue = "", level = 0) => {
  if (text.length <= maxLength || level === SEPARATORS.length) {
    return [{ text, glue }];
  }

  const { pattern, glue: innerGlue } = SEPARATORS[level];

  return text
    .split(pattern)
    .filter(Boolean)
    .flatMap((part, index) =>
      toUnits(part, maxLength, index === 0 ? glue : innerGlue, level + 1),
    );
};

const lengthOf = (unit) => unit.glue.length + unit.text.length;

const join = (units) =>
  units
    .map((unit, index) => (index === 0 ? "" : unit.glue) + unit.text)
    .join("");

const tableHeaderOf = (units, index) => {
  let first = index;

  while (
    first > 0 &&
    units[first].glue === "\n" &&
    TABLE_ROW.test(units[first].text) &&
    TABLE_ROW.test(units[first - 1].text)
  ) {
    first -= 1;
  }

  const isInsideTable =
    first < index && TABLE_DIVIDER.test(units[first + 1].text);

  return isInsideTable ? units.slice(first, Math.min(first + 2, index)) : [];
};

const fill = (units, from, maxLength) => {
  let piece = [...tableHeaderOf(units, from), units[from]];

  if (join(piece).length > maxLength) piece = [units[from]];

  let length = join(piece).length;
  let to = from + 1;

  while (to < units.length && length + lengthOf(units[to]) <= maxLength) {
    piece.push(units[to]);
    length += lengthOf(units[to]);
    to += 1;
  }

  return { text: join(piece), to };
};

const overlapStart = (units, from, to, overlap) => {
  let start = to;
  let length = 0;

  while (start - 1 > from && length + lengthOf(units[start - 1]) <= overlap) {
    start -= 1;
    length += lengthOf(units[start]);
  }

  return start;
};

const splitToFit = (content, maxLength, overlap) => {
  const units = toUnits(content, maxLength);
  const pieces = [];
  let from = 0;
  let done = 0;

  while (done < units.length) {
    let piece = fill(units, from, maxLength);

    if (piece.to <= done) {
      from = done;
      piece = fill(units, from, maxLength);
    }

    pieces.push(piece.text);
    from = overlapStart(units, from, piece.to, overlap);
    done = piece.to;
  }

  return pieces;
};

export const splitIntoChunks = (
  markdown,
  {
    maxLength = KNOWLEDGE_CHUNK_MAX_LENGTH,
    overlap = KNOWLEDGE_CHUNK_OVERLAP,
  } = {},
) => {
  const chunks = [];
  const path = [];
  let lines = [];

  const flush = () => {
    const content = lines.join("\n").trim();

    if (content && path.length > 0) {
      const section = path.join(" › ");

      for (const piece of splitToFit(content, maxLength, overlap)) {
        chunks.push({ section, content: piece });
      }
    }

    lines = [];
  };

  for (const line of markdown.split(/\r?\n/)) {
    const heading = line.match(HEADING);

    if (!heading) {
      lines.push(tidy(line));
      continue;
    }

    flush();
    path.splice(heading[1].length - 2);
    path.push(heading[2].trim());
  }

  flush();

  return chunks;
};
