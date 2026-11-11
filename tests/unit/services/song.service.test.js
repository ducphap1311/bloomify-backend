import { describe, expect, it, vi } from "vitest";
import {
  ensureSong,
  filterSongsByKeyword,
  searchSongs,
} from "../../../src/services/song.service.js";
import { BadRequest } from "../../../src/errors/index.js";
import { getInnertube } from "../../../src/integrations/youtube.js";

vi.mock("../../../src/integrations/youtube.js", () => ({
  getInnertube: vi.fn(),
}));

const SONGS = [
  { title: "Lạc Trôi", author: "Sơn Tùng M-TP" },
  { title: "Chill Lofi Mix", author: "Lofi Girl" },
  { title: "See Tình", author: "Hoàng Thùy Linh" },
];

describe("filterSongsByKeyword", () => {
  it.each([undefined, "", "   "])("returns the same list when q is %j", (q) => {
    expect(filterSongsByKeyword(SONGS, q)).toBe(SONGS);
  });

  it("filters by title case-insensitively", () => {
    expect(filterSongsByKeyword(SONGS, "LOFI MIX")).toEqual([SONGS[1]]);
  });

  it("filters by author and trims the keyword", () => {
    expect(filterSongsByKeyword(SONGS, "  sơn tùng ")).toEqual([SONGS[0]]);
  });

  it("returns an empty array when nothing matches", () => {
    expect(filterSongsByKeyword(SONGS, "rock")).toEqual([]);
  });
});

describe("ensureSong", () => {
  it.each([undefined, {}, { videoId: "" }])(
    "throws BadRequest when the track is %j",
    async (track) => {
      await expect(ensureSong(track)).rejects.toThrow(
        new BadRequest("video id is required"),
      );
    },
  );
});

describe("searchSongs", () => {
  it("keeps only Video results and maps them to tracks", async () => {
    const search = vi.fn().mockResolvedValue({
      results: [
        {
          type: "Video",
          id: "v1",
          title: { text: "Song A" },
          author: { name: "Artist A" },
          thumbnails: [{ url: "https://img/1.jpg" }, { url: "small.jpg" }],
          length_text: { text: "3:45" },
        },
        { type: "Channel", id: "c1" },
        { type: "Video", id: "v2" },
      ],
    });
    getInnertube.mockResolvedValue({ search });

    const tracks = await searchSongs("song a");

    expect(search).toHaveBeenCalledWith("song a", { type: "video" });
    expect(tracks).toEqual([
      {
        videoId: "v1",
        title: "Song A",
        author: "Artist A",
        thumbnail: "https://img/1.jpg",
        duration: "3:45",
      },
      { videoId: "v2", title: "", author: "", thumbnail: "", duration: "" },
    ]);
  });
});
