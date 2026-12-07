// libs
import * as z from "zod";

export const createPlaylistBody = z.object({
  name: z.string("Playlist name is required"),
  description: z.string("Description must be a string").optional(),
});

export const renamePlaylistBody = z.object({
  name: z
    .string("Playlist name is required")
    .trim()
    .min(1, "Playlist name is required")
    .max(100, "Playlist name must be at most 100 characters"),
});
