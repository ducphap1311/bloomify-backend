// libs
import Innertube from "youtubei.js";
import { StatusCodes } from "http-status-codes";
// models
import Song from "../models/Song.js";
// others
import { getInntertubePromise } from "../utils/index.js";

export const searchSong = async (req, res) => {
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
      id: v.id,
      title: v.title?.text ?? "",
      author: v.author?.name ?? "",
      thumbnail: v.thumbnails?.[0]?.url ?? "",
      duration: v.length_text?.text ?? "",
    }));

    res.json(results);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Something went wrong, try later!" });
  }
};

export const createFavoriteSong = async (req, res) => {
  try {
    const newFavoriteSong = await Song.create(req.body);
    res.status(201).json({ song: newFavoriteSong });
  } catch (error) {
    res.status(400).json({ error });
  }
};

export const deleteFavoriteSong = async (req, res) => {
  const { id } = req.params;

  try {
    const deletedSong = await Song.findByIdAndDelete({ _id: id });
    res.status(204).json({ song: deleteFavoriteSong });
  } catch (error) {
    res.status(400).json({ id: "id not found" });
  }
};

export const getFavoriteSongs = async (req, res) => {
  try {
    const favoriteSongs = await Song.find();
    res.status(200).json({ songs: favoriteSongs });
  } catch (error) {
    console.log(error);
  }
};
