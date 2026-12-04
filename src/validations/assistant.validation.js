// libs
import * as z from "zod";
// others
import {
  ASSISTANT_PLAYLIST_MAX_SONGS,
  ASSISTANT_QUESTION_MAX,
  ASSISTANT_SEARCH_MAX_QUERIES,
  ASSISTANT_SEARCH_QUERY_MAX,
} from "../constants/index.js";

const QUESTION_INVALID = `question must be between 1 and ${ASSISTANT_QUESTION_MAX} characters`;

export const askBody = z.object({
  question: z
    .string(QUESTION_INVALID)
    .trim()
    .min(1, QUESTION_INVALID)
    .max(ASSISTANT_QUESTION_MAX, QUESTION_INVALID),
});

const videoIds = z
  .array(z.string().trim().min(1))
  .min(1)
  .max(ASSISTANT_PLAYLIST_MAX_SONGS)
  .describe(
    "videoId values that a tool returned while answering the current message, in the order the songs should play",
  );

const playlistId = z
  .string()
  .regex(/^[a-f\d]{24}$/i)
  .describe("playlistId returned by list_playlists or create_playlist");

export const searchSongsInput = z.object({
  queries: z
    .array(z.string().trim().min(1).max(ASSISTANT_SEARCH_QUERY_MAX))
    .min(1)
    .max(ASSISTANT_SEARCH_MAX_QUERIES)
    .describe('One query per song, written as "title artist"'),
});

export const listPlaylistsInput = z.object({});

export const getListeningProfileInput = z.object({});

export const createPlaylistInput = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe("Short playlist name in the user's language"),
  description: z
    .string()
    .trim()
    .max(300)
    .optional()
    .describe("One sentence about the playlist"),
  videoIds,
});

export const addSongsToPlaylistInput = z.object({ playlistId, videoIds });

export const getPlaylistSongsInput = z.object({ playlistId });

export const removeSongsFromPlaylistInput = z.object({
  playlistId,
  videoIds: z
    .array(z.string().trim().min(1))
    .min(1)
    .max(ASSISTANT_PLAYLIST_MAX_SONGS)
    .describe(
      "videoId values of the songs to remove, as returned by get_playlist_songs for this playlist",
    ),
});
