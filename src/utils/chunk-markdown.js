const HEADING = /^(#{2,3})\s+(.+)$/;

const tidy = (line) =>
  line
    .replace(/(\S) {2,}/g, "$1 ")
    .replace(/-{4,}/g, "---")
    .trimEnd();

export const splitIntoChunks = (markdown) => {
  const chunks = [];
  const path = [];
  let lines = [];

  const flush = () => {
    const content = lines.join("\n").trim();

    if (content && path.length > 0) {
      chunks.push({ section: path.join(" › "), content });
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
