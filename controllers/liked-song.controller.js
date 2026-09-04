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
  const { page, limit } = req.query;
  const userId = req.user.sub;

  const likedSongs = await likedSongService.getLikedSongs(userId, {
    page,
    limit,
  });

  res.status(200).json(likedSongs);
};

export const reorderLikedSongs = async (req, res) => {
  const { songIds } = req.body;

  await likedSongService.reorderLikedSongs(req.user.sub, songIds);

  res.sendStatus(StatusCodes.NO_CONTENT);
};
