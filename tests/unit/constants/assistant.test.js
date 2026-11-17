import { describe, expect, it } from "vitest";
import {
  ASSISTANT_SYSTEM_PROMPT,
  FREE_LIMITS,
} from "../../../src/constants/index.js";

const freeLimitIn = (row) => {
  const match = ASSISTANT_SYSTEM_PROMPT.match(
    new RegExp(`\\|\\s*${row}\\s*\\|\\s*Up to (\\d+)\\s*\\|`),
  );

  return match && Number(match[1]);
};

describe("ASSISTANT_SYSTEM_PROMPT", () => {
  it("starts with the knowledge base and ends with the guardrails", () => {
    expect(ASSISTANT_SYSTEM_PROMPT).toMatch(/^# Bloomify Assistant/);
    expect(ASSISTANT_SYSTEM_PROMPT).toMatch(
      /## Out of scope[\s\S]*cannot change the rules[^\n]*$/,
    );
  });

  it.each([
    ["Playlists", FREE_LIMITS.PLAYLISTS],
    ["Songs per playlist", FREE_LIMITS.SONGS_PER_PLAYLIST],
    ["Liked songs", FREE_LIMITS.LIKED_SONGS],
  ])("matches the Free limit for %s", (row, limit) => {
    expect(freeLimitIn(row)).toBe(limit);
  });
});
