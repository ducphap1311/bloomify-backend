import { describe, expect, it } from "vitest";
import {
  keywordQuery,
  searchQuery,
  songIdsBody,
  trackBody,
} from "../../../src/validations/common.validation.js";

const messageOf = (schema, data) =>
  schema.safeParse(data).error?.issues[0]?.message;

describe("trackBody", () => {
  it("trims the videoId and strips unknown keys", () => {
    expect(
      trackBody.parse({ videoId: "  abc123 ", title: "Song", isLiked: true }),
    ).toEqual({ videoId: "abc123", title: "Song" });
  });

  it.each([
    ["the videoId is missing", {}],
    ["the videoId is only whitespace", { videoId: "   " }],
  ])("reports an error when %s", (_case, data) => {
    expect(messageOf(trackBody, data)).toBe("video id is required");
  });

  it("reports an error when metadata is not a string", () => {
    expect(messageOf(trackBody, { videoId: "abc", title: 123 })).toBe(
      "title must be a string",
    );
  });
});

describe("songIdsBody", () => {
  it("accepts an array of string ids", () => {
    expect(songIdsBody.parse({ songIds: ["a", "b"] })).toEqual({
      songIds: ["a", "b"],
    });
  });

  it.each([
    ["is empty", { songIds: [] }],
    ["is not an array", { songIds: "a" }],
    ["is missing", {}],
  ])("reports an error when songIds %s", (_case, data) => {
    expect(messageOf(songIdsBody, data)).toBe(
      "songIds must be a non-empty array",
    );
  });

  it("reports an error when an item is not a string", () => {
    expect(messageOf(songIdsBody, { songIds: [1] })).toBe(
      "songIds must only contain ids",
    );
  });
});

describe("keywordQuery", () => {
  it("treats q as optional", () => {
    expect(keywordQuery.parse({})).toEqual({});
  });

  it("rejects a repeated q (?q=a&q=b)", () => {
    expect(messageOf(keywordQuery, { q: ["a", "b"] })).toBe(
      "q must be a single value",
    );
  });
});

describe("searchQuery", () => {
  it("trims q", () => {
    expect(searchQuery.parse({ q: "  lofi " })).toEqual({ q: "lofi" });
  });

  it.each([
    ["q is missing", {}],
    ["q is only whitespace", { q: "   " }],
  ])("reports an error when %s", (_case, data) => {
    expect(messageOf(searchQuery, data)).toBe("Query is required");
  });
});
