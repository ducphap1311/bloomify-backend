import { describe, expect, it, vi } from "vitest";
import {
  ensureSong,
  getSongDetails,
} from "../../../src/services/song.service.js";
import Song from "../../../src/models/song.model.js";
import { makeTrack } from "../../helpers/factories.js";

vi.mock("../../../src/integrations/youtube.js", () => ({
  getInnertube: vi.fn(),
}));

describe("ensureSong", () => {
  it("creates a song for a new videoId", async () => {
    const track = makeTrack();

    const song = await ensureSong(track);

    expect(song).toMatchObject(track);
    expect(await Song.countDocuments({ videoId: track.videoId })).toBe(1);
  });

  it("returns the existing song instead of creating a duplicate", async () => {
    const track = makeTrack();
    const first = await ensureSong(track);

    const second = await ensureSong({ ...track, title: "Changed title" });

    expect(second._id).toEqual(first._id);
    expect(second.title).toBe(track.title);
    expect(await Song.countDocuments()).toBe(1);
  });

  it("returns the existing song when a concurrent request created it first", async () => {
    const track = makeTrack();
    const existing = await Song.create(track);
    vi.spyOn(Song, "findOne").mockResolvedValueOnce(null);

    const song = await ensureSong(track);

    expect(song._id).toEqual(existing._id);
    expect(await Song.countDocuments()).toBe(1);
  });

  it("handles many concurrent requests for the same new song", async () => {
    const track = makeTrack();

    const songs = await Promise.all(
      Array.from({ length: 5 }, () => ensureSong(track)),
    );

    expect(new Set(songs.map((song) => String(song._id))).size).toBe(1);
    expect(await Song.countDocuments()).toBe(1);
  });

  it("rejects a track with missing fields", async () => {
    await expect(
      ensureSong({ videoId: "vid-incomplete" }),
    ).rejects.toMatchObject({ name: "ValidationError" });
  });
});

describe("getSongDetails", () => {
  it("returns the song", async () => {
    const created = await Song.create(makeTrack());

    const song = await getSongDetails(created._id);

    expect(song.videoId).toBe(created.videoId);
  });

  it("reports BadRequest for an unknown song", async () => {
    await expect(getSongDetails(new Song()._id)).rejects.toMatchObject({
      statusCode: 400,
      message: "Song does not exist",
    });
  });
});
