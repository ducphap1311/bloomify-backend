import { describe, expect, it, vi } from "vitest";
import {
  ensureSong,
  filterSongsByKeyword,
  searchSongs,
} from "../../../src/services/song.service.js";
import { BadRequest } from "../../../src/errors/index.js";
import { getInnertube } from "../../../src/integrations/youtube.js";
import { readCache, writeCache } from "../../../src/utils/cache.js";
import {
  acquireLock,
  releaseLock,
  waitForUnlock,
} from "../../../src/utils/lock.js";
import {
  SONG_SEARCH_CACHE_TTL_SECONDS,
  SONG_SEARCH_LOCK_TTL_SECONDS,
  SONG_SEARCH_POLL_MS,
  SONG_SEARCH_WAIT_MS,
} from "../../../src/constants/index.js";

vi.mock("../../../src/integrations/youtube.js", () => ({
  getInnertube: vi.fn(),
}));

vi.mock("../../../src/utils/cache.js", () => ({
  readCache: vi.fn(),
  writeCache: vi.fn(),
}));

vi.mock("../../../src/utils/lock.js", () => ({
  acquireLock: vi.fn(),
  releaseLock: vi.fn(),
  waitForUnlock: vi.fn(),
}));

const youtubeReturns = (results) => {
  const search = vi.fn().mockResolvedValue({ results });
  getInnertube.mockResolvedValue({ search });

  return search;
};

const VIDEO = {
  type: "Video",
  id: "v1",
  title: { text: "Lạc Trôi" },
  author: { name: "Sơn Tùng M-TP" },
  thumbnails: [{ url: "https://img/1.jpg" }],
  length_text: { text: "4:33" },
};

const TRACK = {
  videoId: "v1",
  title: "Lạc Trôi",
  author: "Sơn Tùng M-TP",
  thumbnail: "https://img/1.jpg",
  duration: "4:33",
};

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

  it("returns cached tracks without calling YouTube", async () => {
    readCache.mockResolvedValueOnce([TRACK]);

    expect(await searchSongs("lac troi")).toEqual([TRACK]);
    expect(getInnertube).not.toHaveBeenCalled();
    expect(writeCache).not.toHaveBeenCalled();
  });

  it("normalizes the query for the cache key and the search", async () => {
    const search = youtubeReturns([VIDEO]);

    await searchSongs("  Lạc   TRÔI ");

    expect(readCache).toHaveBeenCalledWith("yt:search:v1:lạc trôi");
    expect(search).toHaveBeenCalledWith("lạc trôi", { type: "video" });
  });

  it("caches the tracks after a miss", async () => {
    youtubeReturns([VIDEO]);

    expect(await searchSongs("lac troi")).toEqual([TRACK]);
    expect(writeCache).toHaveBeenCalledWith(
      "yt:search:v1:lac troi",
      [TRACK],
      SONG_SEARCH_CACHE_TTL_SECONDS,
    );
  });

  it("does not cache an empty result", async () => {
    youtubeReturns([{ type: "Channel", id: "c1" }]);

    expect(await searchSongs("nothing")).toEqual([]);
    expect(writeCache).not.toHaveBeenCalled();
  });
});

describe("searchSongs with the lock held by this request", () => {
  it("searches YouTube, caches the tracks, then releases the lock", async () => {
    acquireLock.mockResolvedValueOnce("token-a");
    youtubeReturns([VIDEO]);

    expect(await searchSongs("lac troi")).toEqual([TRACK]);
    expect(acquireLock).toHaveBeenCalledWith(
      "yt:search:v1:lac troi",
      SONG_SEARCH_LOCK_TTL_SECONDS,
    );
    expect(releaseLock).toHaveBeenCalledWith(
      "yt:search:v1:lac troi",
      "token-a",
    );
    expect(writeCache.mock.invocationCallOrder[0]).toBeLessThan(
      releaseLock.mock.invocationCallOrder[0],
    );
    expect(waitForUnlock).not.toHaveBeenCalled();
  });

  it("uses tracks cached just before the lock was taken", async () => {
    readCache.mockResolvedValueOnce(null).mockResolvedValueOnce([TRACK]);
    acquireLock.mockResolvedValueOnce("token-a");

    expect(await searchSongs("lac troi")).toEqual([TRACK]);
    expect(getInnertube).not.toHaveBeenCalled();
    expect(releaseLock).toHaveBeenCalledWith(
      "yt:search:v1:lac troi",
      "token-a",
    );
  });

  it("releases the lock when YouTube fails", async () => {
    acquireLock.mockResolvedValueOnce("token-a");
    getInnertube.mockRejectedValueOnce(new Error("YouTube is down"));

    await expect(searchSongs("lac troi")).rejects.toThrow("YouTube is down");
    expect(releaseLock).toHaveBeenCalledWith(
      "yt:search:v1:lac troi",
      "token-a",
    );
  });
});

describe("searchSongs with the lock held by another request", () => {
  it("waits for the lock and returns the tracks the holder cached", async () => {
    readCache.mockResolvedValueOnce(null).mockResolvedValueOnce([TRACK]);
    acquireLock.mockResolvedValueOnce(null);

    expect(await searchSongs("lac troi")).toEqual([TRACK]);
    expect(waitForUnlock).toHaveBeenCalledWith("yt:search:v1:lac troi", {
      timeoutMs: SONG_SEARCH_WAIT_MS,
      intervalMs: SONG_SEARCH_POLL_MS,
    });
    expect(getInnertube).not.toHaveBeenCalled();
    expect(releaseLock).not.toHaveBeenCalled();
  });

  it("searches YouTube itself when the wait ends without a cache", async () => {
    acquireLock.mockResolvedValueOnce(null);
    youtubeReturns([VIDEO]);

    expect(await searchSongs("lac troi")).toEqual([TRACK]);
    expect(waitForUnlock).toHaveBeenCalled();
    expect(writeCache).toHaveBeenCalledWith(
      "yt:search:v1:lac troi",
      [TRACK],
      SONG_SEARCH_CACHE_TTL_SECONDS,
    );
    expect(releaseLock).not.toHaveBeenCalled();
  });
});
