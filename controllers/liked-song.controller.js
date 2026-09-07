// libs
import { StatusCodes } from "http-status-codes";
// services
import * as likedSongService from "../services/liked-songs.service.js";

export const likeSong = async (req, res) => {
  const song = await likedSongService.likeSong(req.user.sub, req.body);

  res.status(StatusCodes.CREATED).json({ song });
};

export const unlikeSong = async (req, res) => {
  const { songId } = req.params;
  const userId = req.user.sub;

  await likedSongService.unlikeSong(userId, songId);

  res.sendStatus(StatusCodes.NO_CONTENT);
};

export const getLikedSongs = async (req, res) => {
  const { q } = req.query;

  const likedSongs = await likedSongService.getLikedSongs(req.user.sub, { q });

  res.status(StatusCodes.OK).json(likedSongs);
};

export const reorderLikedSongs = async (req, res) => {
  const { songIds } = req.body;

  await likedSongService.reorderLikedSongs(req.user.sub, songIds);

  res.sendStatus(StatusCodes.NO_CONTENT);
};
