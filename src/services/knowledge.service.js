// libs
import { createHash } from "node:crypto";
// models
import KnowledgeChunk from "../models/knowledge-chunk.model.js";
// others
import connectDB from "../config/db.js";
import { embed } from "../integrations/voyage.js";
import { splitIntoChunks } from "../utils/chunk-markdown.js";
import {
  KNOWLEDGE_DOCUMENTS,
  KNOWLEDGE_EMBEDDING_DIMENSIONS,
  KNOWLEDGE_EMBEDDING_MODEL,
  KNOWLEDGE_MIN_SCORE,
  KNOWLEDGE_SEARCH_CANDIDATES,
  KNOWLEDGE_SEARCH_LIMIT,
  KNOWLEDGE_VECTOR_INDEX,
} from "../constants/index.js";

const VECTOR_INDEX = {
  name: KNOWLEDGE_VECTOR_INDEX,
  type: "vectorSearch",
  definition: {
    fields: [
      {
        type: "vector",
        path: "embedding",
        numDimensions: KNOWLEDGE_EMBEDDING_DIMENSIONS,
        similarity: "cosine",
      },
    ],
  },
};

const textOf = ({ section, content }) => `${section}\n\n${content}`;

const hashOf = (source, chunk) =>
  createHash("sha256")
    .update(`${KNOWLEDGE_EMBEDDING_MODEL}\n${source}\n${textOf(chunk)}`)
    .digest("hex");

export const isRagEnabled = () => process.env.ASSISTANT_RAG?.trim() === "on";

const indexDocument = async ({ source, markdown }) => {
  const chunks = splitIntoChunks(markdown).map((chunk) => ({
    ...chunk,
    source,
    hash: hashOf(source, chunk),
  }));

  const known = new Set(await KnowledgeChunk.distinct("hash", { source }));
  const fresh = chunks.filter((chunk) => !known.has(chunk.hash));

  if (fresh.length > 0) {
    const embeddings = await embed(fresh.map(textOf), "document");

    await KnowledgeChunk.bulkWrite(
      fresh.map((chunk, index) => ({
        updateOne: {
          filter: { hash: chunk.hash },
          update: { $setOnInsert: { ...chunk, embedding: embeddings[index] } },
          upsert: true,
        },
      })),
    );
  }

  const { deletedCount } = await KnowledgeChunk.deleteMany({
    source,
    hash: { $nin: chunks.map((chunk) => chunk.hash) },
  });

  return {
    added: fresh.length,
    kept: chunks.length - fresh.length,
    removed: deletedCount,
  };
};

export const indexKnowledge = async (documents = KNOWLEDGE_DOCUMENTS) => {
  const total = { added: 0, kept: 0, removed: 0 };

  for (const document of documents) {
    const { added, kept, removed } = await indexDocument(document);

    total.added += added;
    total.kept += kept;
    total.removed += removed;
  }

  const { deletedCount } = await KnowledgeChunk.deleteMany({
    source: { $nin: documents.map((document) => document.source) },
  });

  total.removed += deletedCount;

  return total;
};

export const ensureVectorIndex = async () => {
  const existing = await KnowledgeChunk.collection
    .listSearchIndexes(KNOWLEDGE_VECTOR_INDEX)
    .toArray();

  if (existing.length > 0) return false;

  await KnowledgeChunk.collection.createSearchIndex(VECTOR_INDEX);

  return true;
};

export const prepareKnowledge = async () => {
  if (!isRagEnabled()) return;

  try {
    await connectDB(process.env.MONGO_URI);

    const { added, kept, removed } = await indexKnowledge();
    const created = await ensureVectorIndex();

    console.log(
      `[knowledge] ${added} added, ${kept} unchanged, ${removed} removed${created ? ", vector index created" : ""}`,
    );
  } catch (error) {
    console.error(`[knowledge] indexing failed: ${error.message}`);
  }
};

export const searchByVector = (queryVector) =>
  KnowledgeChunk.aggregate([
    {
      $vectorSearch: {
        index: KNOWLEDGE_VECTOR_INDEX,
        path: "embedding",
        queryVector,
        numCandidates: KNOWLEDGE_SEARCH_CANDIDATES,
        limit: KNOWLEDGE_SEARCH_LIMIT,
      },
    },
    {
      $project: {
        _id: 0,
        section: 1,
        content: 1,
        score: { $meta: "vectorSearchScore" },
      },
    },
    { $match: { score: { $gte: KNOWLEDGE_MIN_SCORE } } },
  ]);

export const searchKnowledge = async (query) => {
  const [queryVector] = await embed([query], "query");

  return searchByVector(queryVector);
};
