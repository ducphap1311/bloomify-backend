// models
import Song from "../models/song.model.js";
// errors
import { BadRequest } from "../errors/bad-request.js";
// others
import { getInnertube } from "../integrations/youtube.js";
import { readCache, writeCache } from "../utils/cache.js";
import {
  SONG_SEARCH_CACHE_PREFIX,
  SONG_SEARCH_CACHE_TTL_SECONDS,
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

const searchSongs = async (songName) => {
  const query = songName.trim().toLowerCase().replace(/\s+/g, " ");
  const key = `${SONG_SEARCH_CACHE_PREFIX}${query}`;

  const cached = await readCache(key);
  if (cached) return cached;

  const results = await searchYouTube(query);

  if (results.length) {
    await writeCache(key, results, SONG_SEARCH_CACHE_TTL_SECONDS);
  }

  return results;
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
