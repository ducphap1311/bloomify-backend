// libs
import { StatusCodes } from "http-status-codes";
// services
import * as songService from "../services/song.service.js";
import * as likedSongService from "../services/liked-songs.service.js";
// errors
import { BadRequest } from "../errors/index.js";

export const searchSongs = async (req, res) => {
  const { q } = req.query;

  if (!q) throw new BadRequest("Query is required");

  const tracks = await songService.searchSongs(q);
  const songs = await likedSongService.attachLikedFlag(req.user.sub, tracks);

  res.status(StatusCodes.OK).json(songs);
};

export const getSongDetails = async (req, res) => {
  const { id } = req.params;

  const song = await songService.getSongDetails(id);

  res.status(StatusCodes.OK).json({ song });
};
