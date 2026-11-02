// libs
import * as z from "zod";
// validations
import { keywordQuery } from "./common.validation.js";

export const historyQuery = keywordQuery.extend({
  page: z.string("page must be a single value").optional(),
  limit: z.string("limit must be a single value").optional(),
});
