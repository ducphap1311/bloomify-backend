// libs
import * as z from "zod";
// services
import * as playlistService from "./playlist.service.js";
import * as songService from "./song.service.js";
// errors
import {
  BadRequest,
  CustomError,
  ServiceUnavailable,
} from "../errors/index.js";
// others
import {
  addSongsToPlaylistInput,
  createPlaylistInput,
  listPlaylistsInput,
  searchSongsInput,
} from "../validations/assistant.validation.js";
import { mapWithLimit } from "../utils/concurrency.js";
import {
  ASSISTANT_ACTIONS,
  ASSISTANT_SEARCH_CONCURRENCY,
  ASSISTANT_SEARCH_MAX_PER_QUESTION,
  ASSISTANT_SEARCH_RESULTS_PER_QUERY,
  ASSISTANT_TOOL_STATUS,
  ASSISTANT_TOOLS,
  FREE_LIMITS,
} from "../constants/index.js";

const TOOL_FAILED_MSG =
  "The tool failed. Tell the user it did not work and to try again later.";

const TOOLS = [
  {
    name: ASSISTANT_TOOLS.SEARCH_SONGS,
    description: `Search the Bloomify catalog for songs. Call this before creating a playlist or adding songs, to get the videoId of every song you want to use. Send all the songs you are looking for in one call, one query per song. Returns up to ${ASSISTANT_SEARCH_RESULTS_PER_QUERY} matches per query, each with its videoId, title, channel and duration.`,
    schema: searchSongsInput,
  },
  {
    name: ASSISTANT_TOOLS.LIST_PLAYLISTS,
    description:
      "List the user's playlists with their playlistId, name and number of songs. Call this when the user refers to a playlist they already have, for example to add songs to it.",
    schema: listPlaylistsInput,
  },
  {
    name: ASSISTANT_TOOLS.CREATE_PLAYLIST,
    description:
      "Create a new playlist in the user's library with the given songs. Call this once search_songs has returned the songs you want. It fails when the user already has a playlist with the same name or has reached the playlist limit of their plan.",
    schema: createPlaylistInput,
  },
  {
    name: ASSISTANT_TOOLS.ADD_SONGS_TO_PLAYLIST,
    description:
      "Add songs to a playlist the user already has. Songs that are already in the playlist are skipped.",
    schema: addSongsToPlaylistInput,
  },
];

const toDefinition = ({ name, description, schema }) => {
  const { $schema: _dialect, ...input_schema } = z.toJSONSchema(schema);

  return { name, description, input_schema };
};

export const ASSISTANT_TOOL_DEFINITIONS = TOOLS.map(toDefinition);

const SCHEMAS = new Map(TOOLS.map(({ name, schema }) => [name, schema]));

const isSavable = ({ videoId, title, author, thumbnail, duration }) =>
  Boolean(videoId && title && author && thumbnail && duration);

const searchQuery = async (query) => {
  try {
    const tracks = await songService.searchSongs(query);

    return tracks
      .filter(isSavable)
      .slice(0, ASSISTANT_SEARCH_RESULTS_PER_QUERY);
  } catch (error) {
    return error;
  }
};

const toResult = (id, content, isError = false) => ({
  type: "tool_result",
  tool_use_id: id,
  content,
  ...(isError && { is_error: true }),
});

export const createToolbox = (userId, { onTool, onAction } = {}) => {
  const found = new Map();
  let searched = 0;

  const tracksOf = (videoIds) => {
    const unknown = videoIds.filter((videoId) => !found.has(videoId));

    if (unknown.length) {
      throw new BadRequest(
        `Unknown videoId: ${unknown.join(", ")}. Use only videoId values returned by ${ASSISTANT_TOOLS.SEARCH_SONGS} while answering the current message.`,
      );
    }

    return videoIds.map((videoId) => found.get(videoId));
  };

  const handlers = new Map([
    [
      ASSISTANT_TOOLS.SEARCH_SONGS,
      async ({ queries }) => {
        const unique = [...new Set(queries)];

        const left = ASSISTANT_SEARCH_MAX_PER_QUESTION - searched;

        if (unique.length > left) {
          throw new BadRequest(
            `Search queries left for this message: ${left}. Send fewer queries or work with the songs you already found.`,
          );
        }

        searched += unique.length;

        const outcomes = await mapWithLimit(
          unique,
          ASSISTANT_SEARCH_CONCURRENCY,
          searchQuery,
        );
        const failures = outcomes.filter((outcome) => outcome instanceof Error);

        if (failures.length) {
          console.error(
            `[assistant] ${failures.length} of ${unique.length} song searches failed: ${failures[0].message}`,
          );
        }

        if (failures.length === unique.length) {
          throw new ServiceUnavailable(
            "Song search is not available right now",
          );
        }

        return {
          results: unique.map((query, index) => {
            const tracks = Array.isArray(outcomes[index])
              ? outcomes[index]
              : [];

            tracks.forEach((track) => found.set(track.videoId, track));

            return {
              query,
              songs: tracks.map(({ videoId, title, author, duration }) => ({
                videoId,
                title,
                channel: author,
                duration,
              })),
            };
          }),
        };
      },
    ],
    [
      ASSISTANT_TOOLS.LIST_PLAYLISTS,
      async () => ({
        playlists: (await playlistService.getPlaylists(userId)).map(
          ({ _id, name, songCount }) => ({
            playlistId: String(_id),
            name,
            songCount,
          }),
        ),
      }),
    ],
    [
      ASSISTANT_TOOLS.CREATE_PLAYLIST,
      async ({ name, description, videoIds }) => {
        const tracks = tracksOf(videoIds);
        const playlist = await playlistService.createPlaylist(userId, {
          name,
          description,
        });
        const playlistId = String(playlist._id);
        let songCount;

        try {
          ({ songCount } = await playlistService.addSongsToPlaylist(
            playlistId,
            userId,
            tracks,
          ));
        } catch (error) {
          await playlistService
            .deletePlaylist(playlistId, userId)
            .catch(() => {});

          throw error;
        }

        const created = { playlistId, name: playlist.name, songCount };

        onAction?.({ type: ASSISTANT_ACTIONS.PLAYLIST_CREATED, ...created });

        return created;
      },
    ],
    [
      ASSISTANT_TOOLS.ADD_SONGS_TO_PLAYLIST,
      async ({ playlistId, videoIds }) => {
        const { playlist, added, duplicates, overLimit, songCount } =
          await playlistService.addSongsToPlaylist(
            playlistId,
            userId,
            tracksOf(videoIds),
          );

        if (added) {
          onAction?.({
            type: ASSISTANT_ACTIONS.SONGS_ADDED,
            playlistId,
            name: playlist.name,
            songCount,
            added,
          });
        }

        return {
          playlistId,
          name: playlist.name,
          added,
          alreadyInPlaylist: duplicates,
          songCount,
          ...(overLimit > 0 && {
            notAdded: `${overLimit} songs were left out because the Free plan is limited to ${FREE_LIMITS.SONGS_PER_PLAYLIST} songs per playlist`,
          }),
        };
      },
    ],
  ]);

  const runTool = async ({ id, name, input }) => {
    const report = (status) => onTool?.({ id, name, status });

    report(ASSISTANT_TOOL_STATUS.RUNNING);

    try {
      const handler = handlers.get(name);

      if (!handler) throw new BadRequest(`Unknown tool: ${name}`);

      const parsed = SCHEMAS.get(name).safeParse(input);

      if (!parsed.success) {
        throw new BadRequest(
          `Invalid input:\n${z.prettifyError(parsed.error)}`,
        );
      }

      const result = await handler(parsed.data);

      report(ASSISTANT_TOOL_STATUS.DONE);

      return toResult(id, JSON.stringify(result));
    } catch (error) {
      report(ASSISTANT_TOOL_STATUS.FAILED);

      if (error instanceof CustomError)
        return toResult(id, error.message, true);

      console.error(`[assistant] tool ${name} failed: ${error.message}`);

      return toResult(id, TOOL_FAILED_MSG, true);
    }
  };

  return {
    run: (toolUses) => Promise.all(toolUses.map(runTool)),
  };
};
