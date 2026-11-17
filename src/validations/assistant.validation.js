// libs
import * as z from "zod";
// others
import { ASSISTANT_QUESTION_MAX } from "../constants/index.js";

const QUESTION_INVALID = `question must be between 1 and ${ASSISTANT_QUESTION_MAX} characters`;

export const askBody = z.object({
  question: z
    .string(QUESTION_INVALID)
    .trim()
    .min(1, QUESTION_INVALID)
    .max(ASSISTANT_QUESTION_MAX, QUESTION_INVALID),
});
