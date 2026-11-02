// libs
import * as z from "zod";

export const requiredString = (message) => z.string(message).min(1, message);

export const trackBody = z.object({
  videoId: z
    .string("video id is required")
    .trim()
    .min(1, "video id is required"),
  title: z.string("title must be a string").optional(),
  author: z.string("author must be a string").optional(),
  thumbnail: z.string("thumbnail must be a string").optional(),
  duration: z.string("duration must be a string").optional(),
});

export const songIdsBody = z.object({
  songIds: z
    .array(
      z.string("songIds must only contain ids"),
      "songIds must be a non-empty array",
    )
    .min(1, "songIds must be a non-empty array"),
});

export const keywordQuery = z.object({
  q: z.string("q must be a single value").optional(),
});

export const searchQuery = z.object({
  q: z.string("Query is required").trim().min(1, "Query is required"),
});
