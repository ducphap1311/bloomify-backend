import { describe, expect, it } from "vitest";
import { splitIntoChunks } from "../../../src/utils/chunk-markdown.js";
import { ASSISTANT_KNOWLEDGE } from "../../../src/constants/index.js";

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
});
