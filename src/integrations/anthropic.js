// libs
import Anthropic from "@anthropic-ai/sdk";
// errors
import { ServiceUnavailable } from "../errors/index.js";

let client;

export const getAnthropic = () => {
  if (client) return client;

  if (!process.env.ANTHROPIC_API_KEY) {
    throw new ServiceUnavailable("Assistant is not configured");
  }

  client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  return client;
};
