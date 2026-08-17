// libs
import { StatusCodes } from "http-status-codes";
// services
import * as playlistService from "../services/playlist.service.js";

export const createPlaylist = async (req, res) => {
  const { name, description } = req.body;
  const ownerId = req.user.sub;

  const playlist = await playlistService.createPlaylist(ownerId, {
    name,
    description,
  });

  res.status(StatusCodes.CREATED).json({ playlist });
};

export const getPlaylists = async (req, res) => {
  const playlists = await playlistService.getPlaylists(req.user.sub);

  res.status(StatusCodes.OK).json({ playlists });
};
