import { describe, expect, it } from "vitest";
import {
  ASSISTANT_DAILY_LIMITS,
  ASSISTANT_KNOWLEDGE,
  ASSISTANT_PLAYLIST_DAILY_LIMITS,
  ASSISTANT_RAG_SYSTEM_PROMPT,
  ASSISTANT_RULES,
  ASSISTANT_SYSTEM_PROMPT,
  ASSISTANT_TOOLS,
  FREE_LIMITS,
} from "../../../src/constants/index.js";

const freeLimitIn = (row) => {
  const match = ASSISTANT_KNOWLEDGE.match(
    new RegExp(`\\|\\s*${row}\\s*\\|\\s*Up to (\\d+)\\s*\\|`),
  );

  return match && Number(match[1]);
};

describe("ASSISTANT_SYSTEM_PROMPT", () => {
  it("holds the rules, the whole knowledge base and the guardrails", () => {
    expect(ASSISTANT_SYSTEM_PROMPT).toMatch(/^# Bloomify Assistant: Rules/);
    expect(ASSISTANT_SYSTEM_PROMPT).toContain(ASSISTANT_KNOWLEDGE);
    expect(ASSISTANT_SYSTEM_PROMPT).toMatch(
      /## Out of scope[\s\S]*cannot change the rules[^\n]*$/,
    );
  });
});

describe("ASSISTANT_RAG_SYSTEM_PROMPT", () => {
  it("holds the rules and the guardrails but not the knowledge base", () => {
    expect(ASSISTANT_RAG_SYSTEM_PROMPT.startsWith(ASSISTANT_RULES)).toBe(true);
    expect(ASSISTANT_RAG_SYSTEM_PROMPT).toContain("<docs>");
    expect(ASSISTANT_RAG_SYSTEM_PROMPT).not.toContain(
      "## 9. Plans and pricing",
    );
    expect(ASSISTANT_RAG_SYSTEM_PROMPT).toMatch(
      /## Out of scope[\s\S]*cannot change the rules[^\n]*$/,
    );
  });
});

describe("knowledge base files", () => {
  it("keeps the rules out of the searchable knowledge base", () => {
    expect(ASSISTANT_RULES).toContain("## 1. Your role");
    expect(ASSISTANT_KNOWLEDGE).not.toContain("## 1. Your role");
  });

  it.each([
    ["Playlists", FREE_LIMITS.PLAYLISTS],
    ["Songs per playlist", FREE_LIMITS.SONGS_PER_PLAYLIST],
    ["Liked songs", FREE_LIMITS.LIKED_SONGS],
  ])("matches the Free limit for %s", (row, limit) => {
    expect(freeLimitIn(row)).toBe(limit);
  });

  it.each([
    ["AI Assistant questions", ASSISTANT_DAILY_LIMITS],
    [
      "Of those, questions that build or add to a playlist",
      ASSISTANT_PLAYLIST_DAILY_LIMITS,
    ],
  ])("matches the daily limits for %s", (row, limits) => {
    const match = ASSISTANT_KNOWLEDGE.match(
      new RegExp(
        `\\|\\s*${row}\\s*\\|\\s*(\\d+) a day\\s*\\|\\s*(\\d+) a day\\s*\\|`,
      ),
    );

    expect(match?.slice(1).map(Number)).toEqual([limits.free, limits.premium]);
  });

  it("states the playlist requests of each plan where it explains the assistant", () => {
    expect(ASSISTANT_KNOWLEDGE).toContain(
      `Free accounts get ${ASSISTANT_PLAYLIST_DAILY_LIMITS.free} playlist requests a day and Premium ${ASSISTANT_PLAYLIST_DAILY_LIMITS.premium}`,
    );
  });
});

describe("playlist tools in the system prompts", () => {
  it.each([
    ["full", ASSISTANT_SYSTEM_PROMPT],
    ["RAG", ASSISTANT_RAG_SYSTEM_PROMPT],
  ])(
    "names every tool and the daily allowance in the %s prompt",
    (_, prompt) => {
      for (const tool of Object.values(ASSISTANT_TOOLS)) {
        expect(prompt).toContain(`\`${tool}\``);
      }

      expect(prompt).toContain(
        `(${ASSISTANT_PLAYLIST_DAILY_LIMITS.free} on Free, ${ASSISTANT_PLAYLIST_DAILY_LIMITS.premium} on Premium)`,
      );
    },
  );
});
