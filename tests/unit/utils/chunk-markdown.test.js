import { describe, expect, it } from "vitest";
import { splitIntoChunks } from "../../../src/utils/chunk-markdown.js";
import {
  ASSISTANT_KNOWLEDGE,
  KNOWLEDGE_CHUNK_MAX_LENGTH,
} from "../../../src/constants/index.js";

const contentsOf = (markdown, options) =>
  splitIntoChunks(markdown, options).map((chunk) => chunk.content);

describe("splitIntoChunks", () => {
  it("makes one chunk per section and keeps the heading path", () => {
    const markdown = [
      "# Title",
      "",
      "## 1. Plans",
      "Free and Premium.",
      "",
      "### How to upgrade",
      "Click Upgrade.",
      "",
      "## 2. Billing",
      "Cancel any time.",
    ].join("\n");

    expect(splitIntoChunks(markdown)).toEqual([
      { section: "1. Plans", content: "Free and Premium." },
      { section: "1. Plans › How to upgrade", content: "Click Upgrade." },
      { section: "2. Billing", content: "Cancel any time." },
    ]);
  });

  it("skips the title and sections without text of their own", () => {
    const markdown = [
      "# Title",
      "Intro under the title.",
      "## 5. Music",
      "### Search",
      "Type a song name.",
    ].join("\n");

    expect(splitIntoChunks(markdown)).toEqual([
      { section: "5. Music › Search", content: "Type a song name." },
    ]);
  });

  it("removes table padding but keeps list indentation", () => {
    const markdown = [
      "## Table",
      "| Name      | Price  |",
      "| --------- | ------ |",
      "| Premium   | $4.99  |",
      "- Steps:",
      "  - first",
    ].join("\n");

    expect(splitIntoChunks(markdown)[0].content).toBe(
      [
        "| Name | Price |",
        "| --- | --- |",
        "| Premium | $4.99 |",
        "- Steps:",
        "  - first",
      ].join("\n"),
    );
  });

  it("handles Windows line endings", () => {
    expect(splitIntoChunks("## A\r\nText\r\n")).toEqual([
      { section: "A", content: "Text" },
    ]);
  });

  it("splits the real knowledge base into non-empty sections", () => {
    const chunks = splitIntoChunks(ASSISTANT_KNOWLEDGE);

    expect(chunks.length).toBeGreaterThan(10);
    expect(chunks.every((chunk) => chunk.content.length > 0)).toBe(true);
    expect(chunks.map((chunk) => chunk.section)).toContain(
      "11. Account and profile › Forgot password",
    );
  });

  it("keeps every chunk of the real knowledge base within the size limit", () => {
    const chunks = splitIntoChunks(ASSISTANT_KNOWLEDGE);

    expect(
      chunks.every(
        (chunk) => chunk.content.length <= KNOWLEDGE_CHUNK_MAX_LENGTH,
      ),
    ).toBe(true);
  });
});

describe("splitIntoChunks with a long section", () => {
  const PARAGRAPHS = "## Guide\nFirst paragraph.\n\nSecond paragraph.";

  it("keeps the section whole when it fits the limit exactly", () => {
    expect(splitIntoChunks(PARAGRAPHS, { maxLength: 35, overlap: 0 })).toEqual([
      { section: "Guide", content: "First paragraph.\n\nSecond paragraph." },
    ]);
  });

  it("splits at paragraph breaks and keeps the heading path on every piece", () => {
    expect(splitIntoChunks(PARAGRAPHS, { maxLength: 34, overlap: 0 })).toEqual([
      { section: "Guide", content: "First paragraph." },
      { section: "Guide", content: "Second paragraph." },
    ]);
  });

  it("starts a piece with the end of the previous one as overlap", () => {
    const markdown = [
      "## Guide",
      "Alpha one.",
      "",
      "Beta two.",
      "",
      "Gamma three.",
      "",
      "Delta four.",
    ].join("\n");

    expect(contentsOf(markdown, { maxLength: 25, overlap: 12 })).toEqual([
      "Alpha one.\n\nBeta two.",
      "Beta two.\n\nGamma three.",
      "Delta four.",
    ]);
  });

  it("splits a long line at sentence ends", () => {
    const markdown =
      "## Guide\nOne two three. Four five six. Seven eight nine.";

    expect(contentsOf(markdown, { maxLength: 30, overlap: 0 })).toEqual([
      "One two three. Four five six.",
      "Seven eight nine.",
    ]);
  });

  it("splits a long sentence at words and a long word at characters", () => {
    const markdown = "## Guide\nabcdefghij klmnopqrstuvwxyz";

    expect(contentsOf(markdown, { maxLength: 10, overlap: 0 })).toEqual([
      "abcdefghij",
      "klmnopqrst",
      "uvwxyz",
    ]);
  });

  it("repeats the table header on every piece of a split table", () => {
    const markdown = [
      "## Plans",
      "| Plan | Price |",
      "| --- | --- |",
      "| Free | $0 |",
      "| Premium | $4.99 |",
      "| Family | $7.99 |",
    ].join("\n");

    expect(contentsOf(markdown, { maxLength: 50, overlap: 0 })).toEqual([
      "| Plan | Price |\n| --- | --- |\n| Free | $0 |",
      "| Plan | Price |\n| --- | --- |\n| Premium | $4.99 |",
      "| Plan | Price |\n| --- | --- |\n| Family | $7.99 |",
    ]);
  });

  it("does not repeat the header when a piece starts at the top of a table", () => {
    const markdown = [
      "## Plans",
      "Compare the plans below before you upgrade.",
      "",
      "| Plan | Price |",
      "| --- | --- |",
      "| Free | $0 |",
    ].join("\n");

    expect(contentsOf(markdown, { maxLength: 45, overlap: 0 })).toEqual([
      "Compare the plans below before you upgrade.",
      "| Plan | Price |\n| --- | --- |\n| Free | $0 |",
    ]);
  });

  it("never exceeds the limit and never drops text", () => {
    const words = Array.from({ length: 400 }, (_, index) => `word${index}`);
    const markdown = [
      "## Guide",
      words.slice(0, 100).join(" "),
      "",
      ...words.slice(100, 200).map((word) => `- ${word} is a list item.`),
      "",
      "| Name | Value |",
      "| --- | --- |",
      ...words.slice(200, 300).map((word) => `| ${word} | yes |`),
      "",
      words.slice(300).join(". "),
      "x".repeat(500),
    ].join("\n");

    const contents = contentsOf(markdown, { maxLength: 120, overlap: 20 });
    const everything = contents.join("\n");

    expect(contents.every((content) => content.length <= 120)).toBe(true);
    expect(words.filter((word) => !everything.includes(word))).toEqual([]);
    expect(everything.match(/x/g).length).toBeGreaterThanOrEqual(500);
  });
});
