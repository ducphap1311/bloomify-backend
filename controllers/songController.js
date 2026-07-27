// libs
import Innertube from "youtubei.js";
import { StatusCodes } from "http-status-codes";
// models
import Song from "../models/Song.js";
// errors
import { createCustomError } from "../errors/CustomError.js";
// utils
import { getInntertubePromise } from "../utils/index.js";
// configs
import { asyncWrapper } from "../configs/asyncWrapper.js";

export const searchSongs = asyncWrapper(async (req, res, next) => {
  const { q } = req.query;
  if (!q) return next(StatusCodes.BAD_REQUEST, "No result found");

  const yt = await getInntertubePromise();
  const search = await yt.search(q, { type: "video" });

  const songs = search.results.filter((v) => v.type === "Video");

  const results = songs.map((v) => ({
    _id: v.id,
    videoId: v.id,
    title: v.title?.text ?? "",
    author: v.author?.name ?? "",
    thumbnail: v.thumbnails?.[0]?.url ?? "",
    duration: v.length_text?.text ?? "",
  }));

  res.json(results);
});

export const addLikedSong = asyncWrapper(async (req, res) => {
  const newLikedSong = await Song.create(req.body);
  res.status(201).json({ song: newLikedSong });
});

export const deleteLikedSong = asyncWrapper(async (req, res, next) => {
  const { id } = req.params;

  const deletedSong = await Song.findByIdAndDelete({ _id: id });
  if (!deletedSong) {
    return next(
      createCustomError(StatusCodes.BAD_GATEWAY, "Song does not exist"),
    );
  }

  res.status(204).json({ song: deleteLikedSong });
});

export const getLikedSongs = asyncWrapper(async (req, res) => {
  const likedSongs = await Song.find();
  res.status(200).json({ songs: likedSongs });
});

export const getSongDetails = asyncWrapper(async (req, res) => {
  const { id } = req.params;
  const song = await Song.findOne({ _id: id });
  if (!song) {
    return next(
      createCustomError(StatusCodes.BAD_REQUEST, "Song does not exist"),
    );
  }

  res.status(StatusCodes.OK).json({ song });
});
