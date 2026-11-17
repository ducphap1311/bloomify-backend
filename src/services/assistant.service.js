// libs
import Anthropic from "@anthropic-ai/sdk";
// errors
import { ServiceUnavailable } from "../errors/index.js";
// others
import { getAnthropic } from "../integrations/anthropic.js";
import {
  ASSISTANT_DEFAULT_MODEL,
  ASSISTANT_EFFORT,
  ASSISTANT_FALLBACK_BETA,
  ASSISTANT_MAX_TOKENS,
  ASSISTANT_REFUSAL_ANSWER,
  ASSISTANT_SYSTEM_PROMPT,
} from "../constants/index.js";

const UNAVAILABLE_MSG = "Assistant is temporarily unavailable, try later";

const assistantModel = () =>
  process.env.ASSISTANT_MODEL?.trim() || ASSISTANT_DEFAULT_MODEL;

const createReply = async (question) => {
  try {
    return await getAnthropic().beta.messages.create({
      model: assistantModel(),
      max_tokens: ASSISTANT_MAX_TOKENS,
      betas: [ASSISTANT_FALLBACK_BETA],
      fallbacks: "default",
      output_config: { effort: ASSISTANT_EFFORT },
      system: ASSISTANT_SYSTEM_PROMPT,
      messages: [{ role: "user", content: question }],
    });
  } catch (error) {
    if (!(error instanceof Anthropic.APIError)) throw error;

    console.error(
      `Claude API error ${error.status ?? "network"}: ${error.message}`,
    );

    throw new ServiceUnavailable(UNAVAILABLE_MSG);
  }
};

const ask = async (question) => {
  const response = await createReply(question);

  if (response.stop_reason === "refusal") {
    return { answer: ASSISTANT_REFUSAL_ANSWER };
  }

  const answer = response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("")
    .trim();

  if (!answer) throw new ServiceUnavailable(UNAVAILABLE_MSG);

  return { answer };
};

export { ask };
