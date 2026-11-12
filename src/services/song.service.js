// models
import Song from "../models/song.model.js";
// errors
import { BadRequest } from "../errors/bad-request.js";
// others
import { getInnertube } from "../integrations/youtube.js";

const searchSongs = async (songName) => {
  const yt = await getInnertube();
  const search = await yt.search(songName, { type: "video" });

  const songs = search.results.filter((v) => v.type === "Video");

  const results = songs.map((v) => ({
    videoId: v.id,
    title: v.title?.text ?? "",
    author: v.author?.name ?? "",
    thumbnail: v.thumbnails?.[0]?.url ?? "",
    duration: v.length_text?.text ?? "",
  }));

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
