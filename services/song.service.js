// models
import Song from "../models/song.model.js";
// errors
import { BadRequest } from "../errors/bad-request.js";
// utils
import { getInntertubePromise } from "../utils/index.js";

const searchSongs = async (songName) => {
  const yt = await getInntertubePromise();
  const search = await yt.search(songName, { type: "video" });

  const songs = search.results.filter((v) => v.type === "Video");

  const results = songs.map((v) => ({
    _id: v.id,
    videoId: v.id,
    title: v.title?.text ?? "",
    author: v.author?.name ?? "",
    thumbnail: v.thumbnails?.[0]?.url ?? "",
    duration: v.length_text?.text ?? "",
  }));

  return results;
};

const addLikedSong = async (reqBody) => {
  const newLikedSong = await Song.create(reqBody);

  return newLikedSong;
};

const deleteLikedSong = async (songId) => {
  const deletedSong = await Song.findByIdAndDelete({ _id: songId });

  if (!deletedSong) {
    throw new BadRequest("Song does not exist");
  }

  return deletedSong;
};

const getLikedSongsList = async () => {
  const likedSongs = await Song.find();

  return likedSongs;
};

const getSongDetails = async (songId) => {
  const song = await Song.findOne({ _id: songId });
  if (!song) {
    throw new BadRequest("Song does not exist");
  }

  return song;
};

export {
  searchSongs,
  addLikedSong,
  deleteLikedSong,
  getLikedSongsList,
  getSongDetails,
};
