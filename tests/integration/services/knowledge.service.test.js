import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  indexKnowledge,
  isRagEnabled,
  prepareKnowledge,
  searchKnowledge,
} from "../../../src/services/knowledge.service.js";
import KnowledgeChunk from "../../../src/models/knowledge-chunk.model.js";
import { embed } from "../../../src/integrations/voyage.js";

const fakeModel = vi.hoisted(() => ({ name: null }));

vi.mock("../../../src/integrations/voyage.js", () => ({
  embed: vi.fn(),
}));

vi.mock("../../../src/constants/index.js", async (importOriginal) => {
  const actual = await importOriginal();

  return {
    ...actual,
    get KNOWLEDGE_EMBEDDING_MODEL() {
      return fakeModel.name ?? actual.KNOWLEDGE_EMBEDDING_MODEL;
    },
  };
});

const MARKDOWN = [
  "# Knowledge",
  "## 1. Plans",
  "Premium costs $4.99.",
  "## 2. Billing",
  "Cancel any time.",
].join("\n");

const EDITED = ["## 1. Plans", "Premium costs $5.99."].join("\n");

const guide = (markdown = MARKDOWN) => ({ source: "guide", markdown });
const faq = (markdown = MARKDOWN) => ({ source: "faq", markdown });

const fakeEmbeddings = (texts) => texts.map((_, index) => [index, 0.5]);

beforeEach(() => {
  fakeModel.name = null;
  embed.mockImplementation(async (texts) => fakeEmbeddings(texts));
});

describe("indexKnowledge", () => {
  it("stores every section with its embedding on the first run", async () => {
    const result = await indexKnowledge([guide()]);

    expect(result).toEqual({ added: 2, kept: 0, removed: 0 });
    expect(embed).toHaveBeenCalledWith(
      ["1. Plans\n\nPremium costs $4.99.", "2. Billing\n\nCancel any time."],
      "document",
    );

    const chunks = await KnowledgeChunk.find().sort({ section: 1 }).lean();
    expect(
      chunks.map(({ source, section, embedding }) => [
        source,
        section,
        embedding,
      ]),
    ).toEqual([
      ["guide", "1. Plans", [0, 0.5]],
      ["guide", "2. Billing", [1, 0.5]],
    ]);
  });

  it("does not embed unchanged sections again", async () => {
    await indexKnowledge([guide()]);
    embed.mockClear();

    const result = await indexKnowledge([guide()]);

    expect(result).toEqual({ added: 0, kept: 2, removed: 0 });
    expect(embed).not.toHaveBeenCalled();
  });

  it("re-embeds an edited section and removes a deleted one", async () => {
    await indexKnowledge([guide()]);
    embed.mockClear();

    const result = await indexKnowledge([guide(EDITED)]);

    expect(result).toEqual({ added: 1, kept: 0, removed: 2 });
    expect(embed).toHaveBeenCalledWith(
      ["1. Plans\n\nPremium costs $5.99."],
      "document",
    );
    expect(
      (await KnowledgeChunk.find().lean()).map((chunk) => chunk.content),
    ).toEqual(["Premium costs $5.99."]);
  });

  it("embeds everything again when the embedding model changes", async () => {
    await indexKnowledge([guide()]);
    embed.mockClear();
    fakeModel.name = "another-model";

    const result = await indexKnowledge([guide()]);

    expect(result).toEqual({ added: 2, kept: 0, removed: 2 });
    expect(embed).toHaveBeenCalledTimes(1);
  });

  it("stores the same text once for each document", async () => {
    const result = await indexKnowledge([guide(), faq()]);

    expect(result).toEqual({ added: 4, kept: 0, removed: 0 });
    expect(await KnowledgeChunk.countDocuments({ source: "guide" })).toBe(2);
    expect(await KnowledgeChunk.countDocuments({ source: "faq" })).toBe(2);
  });

  it("leaves other documents alone when one document changes", async () => {
    await indexKnowledge([guide(), faq()]);
    embed.mockClear();

    const result = await indexKnowledge([guide(EDITED), faq()]);

    expect(result).toEqual({ added: 1, kept: 2, removed: 2 });
    expect(embed).toHaveBeenCalledTimes(1);
    expect(await KnowledgeChunk.countDocuments({ source: "guide" })).toBe(1);
    expect(await KnowledgeChunk.countDocuments({ source: "faq" })).toBe(2);
  });

  it("removes chunks of documents that are no longer listed", async () => {
    await indexKnowledge([guide(), faq()]);
    await KnowledgeChunk.collection.insertOne({
      section: "Old",
      content: "Stored before chunks had a source.",
      hash: "legacy",
    });

    const result = await indexKnowledge([guide()]);

    expect(result).toEqual({ added: 0, kept: 2, removed: 3 });
    expect(await KnowledgeChunk.distinct("source")).toEqual(["guide"]);
    expect(await KnowledgeChunk.countDocuments()).toBe(2);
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
