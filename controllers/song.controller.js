// libs
import { StatusCodes } from "http-status-codes";
// services
import * as songService from "../services/song.service.js";
// errors
import { BadRequest } from "../errors/index.js";

export const searchSongs = async (req, res) => {
  const { q } = req.query;

  if (!q) throw new BadRequest("No result found");

  const songs = await songService.searchSongs(q);

  res.json(songs);
};

export const addLikedSong = async (req, res) => {
  const newLikedSong = await songService.addLikedSong(req.body);

  res.status(201).json({ song: newLikedSong });
};

export const deleteLikedSong = async (req, res) => {
  const { id } = req.params;

  const deletedSong = await songService.deleteLikedSong(id);

  res.status(204).json({ song: deletedSong });
};

export const getLikedSongs = async (req, res) => {
  const likedSongs = await songService.getLikedSongsList();

  res.status(200).json({ songs: likedSongs });
};

export const getSongDetails = async (req, res) => {
  const { id } = req.params;

  const song = await songService.getSongDetails(id);

  res.status(StatusCodes.OK).json({ song });
};
