// others
import {
  error,
  errors,
  json,
  listOf,
  pathParam,
  queryFrom,
  ref,
} from "./helpers.js";
import { searchQuery } from "../../validations/common.validation.js";

const tags = ["Songs"];

export const songPaths = {
  "/songs/search": {
    get: {
      tags,
      summary: "Search songs on YouTube",
      parameters: queryFrom(searchQuery),
      responses: {
        200: json("Search results", listOf("SearchResult")),
        ...errors(400, 401, 429),
      },
    },
  },
  "/songs/{id}": {
    get: {
      tags,
      summary: "Get a saved song",
      parameters: [pathParam("id", "Song _id")],
      responses: {
        200: json("The song", {
          type: "object",
          properties: { song: ref("Song") },
        }),
        400: error("Invalid id, or the song does not exist"),
        ...errors(401),
      },
    },
  },
};
