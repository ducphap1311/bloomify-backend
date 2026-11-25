// others
import {
  errors,
  fromZod,
  json,
  jsonBody,
  noContent,
  queryFrom,
  ref,
} from "./helpers.js";
import { trackBody } from "../../validations/common.validation.js";
import { historyQuery } from "../../validations/history.validation.js";
import { HISTORY_PAGE_SIZE, HISTORY_WINDOW_MS } from "../../constants/index.js";

const tags = ["History"];
const windowDays = HISTORY_WINDOW_MS / (24 * 60 * 60 * 1000);

export const historyPaths = {
  "/history": {
    get: {
      tags,
      summary: "List recently played songs",
      description: `Last ${windowDays} days, newest first. page starts at 1, limit defaults to ${HISTORY_PAGE_SIZE} (max 50), q filters by title or author.`,
      parameters: queryFrom(historyQuery),
      responses: {
        200: json("A page of history", ref("HistoryPage")),
        ...errors(400, 401),
      },
    },
    post: {
      tags,
      summary: "Record a play",
      requestBody: jsonBody(fromZod(trackBody)),
      responses: {
        204: noContent("Recorded"),
        ...errors(400, 401),
      },
    },
    delete: {
      tags,
      summary: "Clear history",
      responses: {
        204: noContent("Cleared"),
        ...errors(401),
      },
    },
  },
};
