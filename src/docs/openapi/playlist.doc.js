// others
import {
  error,
  errors,
  fromZod,
  json,
  jsonBody,
  listOf,
  noContent,
  pathParam,
  queryFrom,
  ref,
} from "./helpers.js";
import {
  keywordQuery,
  searchQuery,
  songIdsBody,
  trackBody,
} from "../../validations/common.validation.js";
import {
  createPlaylistBody,
  renamePlaylistBody,
} from "../../validations/playlist.validation.js";
import { FREE_LIMITS } from "../../constants/index.js";

const tags = ["Playlists"];
const playlistId = pathParam("id", "Playlist _id");
const planLimit = error("Free plan limit reached (code PLAN_LIMIT_REACHED)");

export const playlistPaths = {
  "/playlists": {
    post: {
      tags,
      summary: "Create a playlist",
      description: `Free plan: up to ${FREE_LIMITS.PLAYLISTS} playlists.`,
      requestBody: jsonBody(fromZod(createPlaylistBody)),
      responses: {
        201: json("Created", {
          type: "object",
          properties: { playlist: ref("Playlist") },
        }),
        403: planLimit,
        409: error("You already have a playlist with this name"),
        ...errors(400, 401),
      },
    },
    get: {
      tags,
      summary: "List my playlists",
      description: "Newest first.",
      responses: {
        200: json("Playlists", {
          type: "object",
          properties: { playlists: listOf("PlaylistSummary") },
        }),
        ...errors(401),
      },
    },
  },
  "/playlists/{id}": {
    get: {
      tags,
      summary: "Get a playlist with its songs",
      description: "q filters songs by title or author.",
      parameters: [playlistId, ...queryFrom(keywordQuery)],
      responses: {
        200: json("The playlist", {
          type: "object",
          properties: { playlist: ref("PlaylistDetails") },
        }),
        ...errors(400, 401, 404),
      },
    },
    patch: {
      tags,
      summary: "Rename a playlist",
      parameters: [playlistId],
      requestBody: jsonBody(fromZod(renamePlaylistBody)),
      responses: {
        200: json("Renamed", {
          type: "object",
          properties: { playlist: ref("Playlist") },
        }),
        409: error("You already have a playlist with this name"),
        ...errors(400, 401, 404),
      },
    },
    delete: {
      tags,
      summary: "Delete a playlist",
      parameters: [playlistId],
      responses: {
        204: noContent("Deleted"),
        ...errors(400, 401, 404),
      },
    },
  },
  "/playlists/{id}/songs": {
    post: {
      tags,
      summary: "Add a song to a playlist",
      description: `Saves the song if it is new. Free plan: up to ${FREE_LIMITS.SONGS_PER_PLAYLIST} songs per playlist.`,
      parameters: [playlistId],
      requestBody: jsonBody(fromZod(trackBody)),
      responses: {
        201: json("Added", {
          type: "object",
          properties: {
            song: {
              allOf: [
                ref("Song"),
                {
                  type: "object",
                  properties: { position: { type: "integer" } },
                },
              ],
            },
          },
        }),
        403: planLimit,
        409: error("Song is already in this playlist"),
        ...errors(400, 401, 404),
      },
    },
  },
  "/playlists/{id}/songs/{songId}": {
    delete: {
      tags,
      summary: "Remove a song from a playlist",
      parameters: [playlistId, pathParam("songId", "Song _id")],
      responses: {
        204: noContent("Removed"),
        ...errors(400, 401, 404),
      },
    },
  },
  "/playlists/{id}/songs/reorder": {
    patch: {
      tags,
      summary: "Reorder songs in a playlist",
      description: "songIds must contain every song of the playlist once.",
      parameters: [playlistId],
      requestBody: jsonBody(fromZod(songIdsBody)),
      responses: {
        204: noContent("Reordered"),
        ...errors(400, 401, 404),
      },
    },
  },
  "/playlists/{id}/songs/search": {
    get: {
      tags,
      summary: "Search songs to add to a playlist",
      description: "Like /songs/search, plus isInPlaylist.",
      parameters: [playlistId, ...queryFrom(searchQuery)],
      responses: {
        200: json("Search results", listOf("PlaylistSearchResult")),
        ...errors(400, 401, 404, 429),
      },
    },
  },
};
