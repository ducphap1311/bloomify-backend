// others
import { ASSISTANT_KNOWLEDGE } from "./assistant.js";

export const KNOWLEDGE_DOCUMENTS = [
  { source: "knowledge-base", markdown: ASSISTANT_KNOWLEDGE },
];

export const KNOWLEDGE_EMBEDDING_MODEL = "voyage-3.5";
export const KNOWLEDGE_EMBEDDING_DIMENSIONS = 1024;
export const KNOWLEDGE_EMBED_TIMEOUT_MS = 10 * 1000;

export const KNOWLEDGE_CHUNK_MAX_LENGTH = 3000;
export const KNOWLEDGE_CHUNK_OVERLAP = 300;

export const KNOWLEDGE_VECTOR_INDEX = "knowledge_vector_index";
export const KNOWLEDGE_SEARCH_LIMIT = 5;
export const KNOWLEDGE_SEARCH_CANDIDATES = 50;
export const KNOWLEDGE_MIN_SCORE = 0.67;
