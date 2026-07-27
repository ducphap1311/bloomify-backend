// libs
import Innertube from "youtubei.js";
import { StatusCodes } from "http-status-codes";
// models
import Song from "../models/Song.js";
// errors
import { createCustomError } from "../errors/CustomError.js";
// utils
import { getInntertubePromise } from "../utils/index.js";

export const searchSongs = async (req, res) => {
  const { q } = req.query;
  if (!q)
    return res
      .status(StatusCodes.BAD_REQUEST)
      .json({ error: "Search input is required" });

  try {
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
  } catch (e) {
    res.status(500).json({ error: "Something went wrong, try later!" });
  }
};

export const addLikedSong = async (req, res) => {
  try {
    const newLikedSong = await Song.create(req.body);
    res.status(201).json({ song: newLikedSong });
  } catch (error) {
    res.status(400).json({ error });
  }
};

export const deleteLikedSong = async (req, res, next) => {
  const { id } = req.params;

  if (!id) {
    next(createCustomError(StatusCodes.BAD_REQUEST, "Song id is required"));
  }

  try {
    const deletedSong = await Song.findByIdAndDelete({ _id: id });
    if (!deletedSong) {
      next(
        createCustomError(StatusCodes.BAD_REQUEST, "Song id does not exist"),
      );
    }

    res.status(204).json({ song: deleteLikedSong });
  } catch (error) {
    next(createCustomError(StatusCodes.BAD_REQUEST, "Song id does not exist"));
  }
};

export const getLikedSongs = async (req, res) => {
  try {
    const likedSongs = await Song.find();
    res.status(200).json({ songs: likedSongs });
  } catch (error) {
    console.log(error);
  }
};

export const getSongDetails = async (req, res) => {
  const { id } = req.params;

  try {
    const song = await Song.findOne({ _id: id });
    if (!song) {
      return res.status(400).json({ msg: "song id not found" });
    }
    res.status(StatusCodes.OK).json({ song });
  } catch (error) {
    next(error);
  }
};
