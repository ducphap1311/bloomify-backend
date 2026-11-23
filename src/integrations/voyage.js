// errors
import { ServiceUnavailable } from "../errors/index.js";
// others
import {
  KNOWLEDGE_EMBED_TIMEOUT_MS,
  KNOWLEDGE_EMBEDDING_MODEL,
} from "../constants/index.js";

const VOYAGE_EMBEDDINGS_URL = "https://api.voyageai.com/v1/embeddings";

export const embed = async (texts, inputType) => {
  if (!process.env.VOYAGE_API_KEY) {
    throw new ServiceUnavailable("Knowledge search is not configured");
  }

  const response = await fetch(VOYAGE_EMBEDDINGS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.VOYAGE_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      input: texts,
      model: KNOWLEDGE_EMBEDDING_MODEL,
      input_type: inputType,
    }),
    signal: AbortSignal.timeout(KNOWLEDGE_EMBED_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(
      `Voyage API error ${response.status}: ${await response.text()}`,
    );
  }

  const { data } = await response.json();

  return data
    .toSorted((a, b) => a.index - b.index)
    .map((item) => item.embedding);
};
