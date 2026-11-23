import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  indexKnowledge,
  isRagEnabled,
  prepareKnowledge,
  searchKnowledge,
} from "../../../src/services/knowledge.service.js";
import KnowledgeChunk from "../../../src/models/knowledge-chunk.model.js";
import { embed } from "../../../src/integrations/voyage.js";

vi.mock("../../../src/integrations/voyage.js", () => ({
  embed: vi.fn(),
}));

const MARKDOWN = [
  "# Knowledge",
  "## 1. Plans",
  "Premium costs $4.99.",
  "## 2. Billing",
  "Cancel any time.",
].join("\n");

const fakeEmbeddings = (texts) => texts.map((_, index) => [index, 0.5]);

beforeEach(() => {
  embed.mockImplementation(async (texts) => fakeEmbeddings(texts));
});

describe("indexKnowledge", () => {
  it("stores every section with its embedding on the first run", async () => {
    const result = await indexKnowledge(MARKDOWN);

    expect(result).toEqual({ added: 2, kept: 0, removed: 0 });
    expect(embed).toHaveBeenCalledWith(
      ["1. Plans\n\nPremium costs $4.99.", "2. Billing\n\nCancel any time."],
      "document",
    );

    const chunks = await KnowledgeChunk.find().sort({ section: 1 }).lean();
    expect(
      chunks.map(({ section, embedding }) => [section, embedding]),
    ).toEqual([
      ["1. Plans", [0, 0.5]],
      ["2. Billing", [1, 0.5]],
    ]);
  });

  it("does not embed unchanged sections again", async () => {
    await indexKnowledge(MARKDOWN);
    embed.mockClear();

    const result = await indexKnowledge(MARKDOWN);

    expect(result).toEqual({ added: 0, kept: 2, removed: 0 });
    expect(embed).not.toHaveBeenCalled();
  });

  it("re-embeds an edited section and removes a deleted one", async () => {
    await indexKnowledge(MARKDOWN);
    embed.mockClear();

    const result = await indexKnowledge(
      ["## 1. Plans", "Premium costs $5.99."].join("\n"),
    );

    expect(result).toEqual({ added: 1, kept: 0, removed: 2 });
    expect(embed).toHaveBeenCalledWith(
      ["1. Plans\n\nPremium costs $5.99."],
      "document",
    );
    expect(
      (await KnowledgeChunk.find().lean()).map((chunk) => chunk.content),
    ).toEqual(["Premium costs $5.99."]);
  });
});

describe("searchKnowledge", () => {
  it("embeds the query and asks Atlas for the closest sections", async () => {
    embed.mockResolvedValue([[0.1, 0.2]]);
    const aggregate = vi
      .spyOn(KnowledgeChunk, "aggregate")
      .mockResolvedValue([
        { section: "1. Plans", content: "Premium costs $4.99.", score: 0.9 },
      ]);

    const chunks = await searchKnowledge("How much is Premium?");

    expect(embed).toHaveBeenCalledWith(["How much is Premium?"], "query");
    expect(aggregate.mock.calls[0][0][0]).toEqual({
      $vectorSearch: {
        index: "knowledge_vector_index",
        path: "embedding",
        queryVector: [0.1, 0.2],
        numCandidates: 50,
        limit: 5,
      },
    });
    expect(chunks).toHaveLength(1);
  });
});

describe("isRagEnabled", () => {
  it.each([
    ["on", true],
    [" on ", true],
    ["off", false],
    ["", false],
  ])("returns %j -> %s", (value, expected) => {
    vi.stubEnv("ASSISTANT_RAG", value);

    expect(isRagEnabled()).toBe(expected);
  });
});

describe("prepareKnowledge", () => {
  it("does nothing when RAG is off", async () => {
    vi.stubEnv("ASSISTANT_RAG", "off");

    await prepareKnowledge();

    expect(embed).not.toHaveBeenCalled();
    expect(await KnowledgeChunk.countDocuments()).toBe(0);
  });

  it("logs instead of crashing the server when indexing fails", async () => {
    vi.stubEnv("ASSISTANT_RAG", "on");
    vi.spyOn(console, "error").mockImplementation(() => {});
    embed.mockRejectedValue(new Error("Voyage is down"));

    await expect(prepareKnowledge()).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith(
      "[knowledge] indexing failed: Voyage is down",
    );
  });
});
