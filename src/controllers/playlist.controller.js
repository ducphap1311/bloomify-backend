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

export const renamePlaylist = async (req, res) => {
  const { id } = req.params;

  const playlist = await playlistService.renamePlaylist(
    id,
    req.user.sub,
    req.body.name,
  );

  res.status(StatusCodes.OK).json({ playlist });
};

export const getPlaylists = async (req, res) => {
  const playlists = await playlistService.getPlaylists(req.user.sub);

  res.status(StatusCodes.OK).json({ playlists });
};

export const getPlaylistDetails = async (req, res) => {
  const { id } = req.params;
  const { q } = req.query;

  const playlist = await playlistService.getPlaylistDetails(id, req.user.sub, {
    q,
  });

  res.status(StatusCodes.OK).json({ playlist });
};

export const addSongToPlaylist = async (req, res) => {
  const { id } = req.params;

  const song = await playlistService.addSongToPlaylist(
    id,
    req.user.sub,
    req.body,
  );

  res.status(StatusCodes.CREATED).json({ song });
};

export const removeSongFromPlaylist = async (req, res) => {
  const { id, songId } = req.params;

  await playlistService.removeSongFromPlaylist(id, req.user.sub, songId);

  res.sendStatus(StatusCodes.NO_CONTENT);
};

export const deletePlaylist = async (req, res) => {
  const { id } = req.params;

  await playlistService.deletePlaylist(id, req.user.sub);

  res.sendStatus(StatusCodes.NO_CONTENT);
};

export const reorderPlaylistSongs = async (req, res) => {
  const { id } = req.params;
  const { songIds } = req.body;

  await playlistService.reorderPlaylistSongs(id, req.user.sub, songIds);

  res.sendStatus(StatusCodes.NO_CONTENT);
};

export const searchSongsForPlaylist = async (req, res) => {
  const { id } = req.params;
  const { q } = req.query;

  const songs = await playlistService.searchSongsForPlaylist(
    id,
    req.user.sub,
    q,
  );

  res.status(StatusCodes.OK).json(songs);
};
