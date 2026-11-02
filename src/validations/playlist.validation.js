// libs
import * as z from "zod";

export const createPlaylistBody = z.object({
  name: z.string("Playlist name is required"),
  description: z.string("Description must be a string").optional(),
});
