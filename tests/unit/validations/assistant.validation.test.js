import { describe, expect, it } from "vitest";
import { askBody } from "../../../src/validations/assistant.validation.js";
import { ASSISTANT_QUESTION_MAX } from "../../../src/constants/index.js";

const INVALID = `question must be between 1 and ${ASSISTANT_QUESTION_MAX} characters`;

describe("askBody", () => {
  it("trims the question", () => {
    expect(askBody.parse({ question: "  What is Premium?  " })).toEqual({
      question: "What is Premium?",
    });
  });

  it("accepts a question at the maximum length", () => {
    const question = "a".repeat(ASSISTANT_QUESTION_MAX);

    expect(askBody.parse({ question })).toEqual({ question });
  });

  it.each([
    ["an empty string", ""],
    ["only whitespace", "   "],
    ["a too long question", "a".repeat(ASSISTANT_QUESTION_MAX + 1)],
    ["a number", 42],
    ["a missing question", undefined],
  ])("rejects %s", (_label, question) => {
    expect(askBody.safeParse({ question }).error.issues[0].message).toBe(
      INVALID,
    );
  });
});
