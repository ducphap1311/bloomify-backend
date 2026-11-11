import mongoose from "mongoose";
import { describe, expect, it, vi } from "vitest";
import {
  attachLikedFlag,
  attachLikedFlagBySongId,
  reorderLikedSongs,
} from "../../../src/services/liked-song.service.js";

vi.mock("../../../src/integrations/youtube.js", () => ({
  getInnertube: vi.fn(),
}));

const userId = new mongoose.Types.ObjectId().toString();

describe("reorderLikedSongs", () => {
  it.each([
    ["is not an array", "a"],
    ["is empty", []],
  ])("reports an error when songIds %s", async (_case, songIds) => {
    await expect(reorderLikedSongs(userId, songIds)).rejects.toMatchObject({
      statusCode: 400,
      message: "songIds must be a non-empty array",
    });
  });

  it("reports an error when songIds contains duplicates", async () => {
    await expect(
      reorderLikedSongs(userId, ["a", "b", "a"]),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: "songIds contains duplicates",
    });
  });
});

describe("liked flags on empty lists", () => {
  it("attachLikedFlag returns the same empty array", async () => {
    const tracks = [];

    expect(await attachLikedFlag(userId, tracks)).toBe(tracks);
  });

  it("attachLikedFlagBySongId returns the same empty array", async () => {
    const songs = [];

    expect(await attachLikedFlagBySongId(userId, songs)).toBe(songs);
  });
});
