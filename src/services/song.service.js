// models
import Song from "../models/song.model.js";
// errors
import { BadRequest } from "../errors/bad-request.js";
// others
import { getInnertube } from "../integrations/youtube.js";
import { readCache, writeCache } from "../utils/cache.js";
import { acquireLock, releaseLock, waitForUnlock } from "../utils/lock.js";
import {
  SONG_SEARCH_CACHE_PREFIX,
  SONG_SEARCH_CACHE_TTL_SECONDS,
  SONG_SEARCH_LOCK_TTL_SECONDS,
  SONG_SEARCH_POLL_MS,
  SONG_SEARCH_WAIT_MS,
} from "../constants/index.js";

const searchYouTube = async (query) => {
  const yt = await getInnertube();
  const search = await yt.search(query, { type: "video" });

  const songs = search.results.filter((v) => v.type === "Video");

  return songs.map((v) => ({
    videoId: v.id,
    title: v.title?.text ?? "",
    author: v.author?.name ?? "",
    thumbnail: v.thumbnails?.[0]?.url ?? "",
    duration: v.length_text?.text ?? "",
  }));
};

const searchAndCache = async (query, key) => {
  const results = await searchYouTube(query);

  if (results.length) {
    await writeCache(key, results, SONG_SEARCH_CACHE_TTL_SECONDS);
  }

  return results;
};

const searchSongs = async (songName) => {
  const query = songName.trim().toLowerCase().replace(/\s+/g, " ");
  const key = `${SONG_SEARCH_CACHE_PREFIX}${query}`;

  const cached = await readCache(key);
  if (cached) return cached;

  const token = await acquireLock(key, SONG_SEARCH_LOCK_TTL_SECONDS);

  if (token) {
    try {
      const cachedAfterLock = await readCache(key);
      if (cachedAfterLock) return cachedAfterLock;

      return await searchAndCache(query, key);
    } finally {
      await releaseLock(key, token);
    }
  }

  await waitForUnlock(key, {
    timeoutMs: SONG_SEARCH_WAIT_MS,
    intervalMs: SONG_SEARCH_POLL_MS,
  });

  const cachedAfterWait = await readCache(key);
  if (cachedAfterWait) return cachedAfterWait;

  return searchAndCache(query, key);
};

const getSongDetails = async (songId) => {
  const song = await Song.findOne({ _id: songId });
  if (!song) {
    throw new BadRequest("Song does not exist");
  }

  return song;
};

const ensureSong = async (track) => {
  const { videoId, title, author, thumbnail, duration } = track ?? {};

  if (!videoId) throw new BadRequest("video id is required");

  const existing = await Song.findOne({ videoId });
  if (existing) return existing;

  try {
    return await Song.create({ videoId, title, author, thumbnail, duration });
  } catch (error) {
    if (error.code === 11000 || error.cause?.code === 11000) {
      return Song.findOne({ videoId });
    }

    throw error;
  }
};

const filterSongsByKeyword = (songs, q) => {
  const keyword = q?.trim().toLowerCase();

  if (!keyword) return songs;

  return songs.filter(
    (song) =>
      song.title.toLowerCase().includes(keyword) ||
      song.author.toLowerCase().includes(keyword),
  );
};

export { searchSongs, getSongDetails, ensureSong, filterSongsByKeyword };
