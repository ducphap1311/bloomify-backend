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
  songIdsBody,
  trackBody,
} from "../../validations/common.validation.js";
import { FREE_LIMITS } from "../../constants/index.js";

const tags = ["Liked songs"];

export const likedSongPaths = {
  "/liked-songs": {
    get: {
      tags,
      summary: "List liked songs",
      description: "q filters by title or author.",
      parameters: queryFrom(keywordQuery),
      responses: {
        200: json("Liked songs, in the user's order", {
          type: "object",
          properties: {
            total: { type: "integer" },
            songs: listOf("LikedSong"),
          },
        }),
        ...errors(400, 401),
      },
    },
    post: {
      tags,
      summary: "Like a song",
      description: `Saves the song if it is new. Free plan: up to ${FREE_LIMITS.LIKED_SONGS} liked songs.`,
      requestBody: jsonBody(fromZod(trackBody)),
      responses: {
        201: json("Liked", {
          type: "object",
          properties: { song: ref("Song") },
        }),
        403: error("Free plan limit reached (code PLAN_LIMIT_REACHED)"),
        ...errors(400, 401),
      },
    },
  },
  "/liked-songs/{songId}": {
    delete: {
      tags,
      summary: "Unlike a song",
      parameters: [pathParam("songId", "Song _id")],
      responses: {
        204: noContent("Unliked, or was not liked"),
        ...errors(400, 401),
      },
    },
  },
  "/liked-songs/reorder": {
    patch: {
      tags,
      summary: "Reorder liked songs",
      description: "songIds must contain every liked song exactly once.",
      requestBody: jsonBody(fromZod(songIdsBody)),
      responses: {
        204: noContent("Reordered"),
        ...errors(400, 401),
      },
    },
  },
};
