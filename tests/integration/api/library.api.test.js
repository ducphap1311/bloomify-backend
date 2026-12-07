import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import app from "../../../src/app.js";
import { getInnertube } from "../../../src/integrations/youtube.js";
import { bearer, createUser, makeTrack } from "../../helpers/factories.js";

vi.mock("../../../src/integrations/youtube.js", () => ({
  getInnertube: vi.fn(),
}));

const mockSearch = (tracks) =>
  getInnertube.mockResolvedValue({
    search: vi.fn(async () => ({
      results: tracks.map((track) => ({
        type: "Video",
        id: track.videoId,
        title: { text: track.title },
        author: { name: track.author },
        thumbnails: [{ url: track.thumbnail }],
        length_text: { text: track.duration },
      })),
    })),
  });

const client = async () => {
  const user = await createUser();
  const auth = bearer(user);

  return {
    user,
    get: (path) => request(app).get(path).set("Authorization", auth),
    post: (path, body) =>
      request(app).post(path).set("Authorization", auth).send(body),
    patch: (path, body) =>
      request(app).patch(path).set("Authorization", auth).send(body),
    del: (path) => request(app).delete(path).set("Authorization", auth),
  };
};

describe("songs", () => {
  it("searches YouTube and marks liked results", async () => {
    const api = await client();
    const liked = makeTrack();
    const other = makeTrack();
    await api.post("/api/v1/liked-songs", liked);
    mockSearch([liked, other]);

    const res = await api.get("/api/v1/songs/search?q=lofi");

    expect(res.status).toBe(200);
    expect(res.body.map((song) => [song.videoId, song.isLiked])).toEqual([
      [liked.videoId, true],
      [other.videoId, false],
    ]);
  });

  it("returns a stored song by id", async () => {
    const api = await client();
    const liked = await api.post("/api/v1/liked-songs", makeTrack());

    const res = await api.get(`/api/v1/songs/${liked.body.song._id}`);

    expect(res.status).toBe(200);
    expect(res.body.song._id).toBe(liked.body.song._id);
  });
});

describe("liked songs", () => {
  it("likes, lists, reorders and unlikes songs", async () => {
    const api = await client();
    const a = (await api.post("/api/v1/liked-songs", makeTrack())).body.song;
    const b = (await api.post("/api/v1/liked-songs", makeTrack())).body.song;

    const listed = await api.get("/api/v1/liked-songs");
    const reordered = await api.patch("/api/v1/liked-songs/reorder", {
      songIds: [a._id, b._id],
    });
    const afterReorder = await api.get("/api/v1/liked-songs");
    const unliked = await api.del(`/api/v1/liked-songs/${a._id}`);
    const afterUnlike = await api.get("/api/v1/liked-songs");

    expect(listed.status).toBe(200);
    expect(listed.body.songs.map((s) => s._id)).toEqual([b._id, a._id]);
    expect(reordered.status).toBe(204);
    expect(afterReorder.body.songs.map((s) => s._id)).toEqual([a._id, b._id]);
    expect(unliked.status).toBe(204);
    expect(afterUnlike.body).toMatchObject({ total: 1 });
  });

  it("rejects a like without a videoId", async () => {
    const api = await client();

    const res = await api.post("/api/v1/liked-songs", { title: "x" });

    expect(res.status).toBe(400);
    expect(res.body.msg).toBe("video id is required");
  });
});

describe("playlists", () => {
  it("goes through the whole playlist lifecycle", async () => {
    const api = await client();

    const created = await api.post("/api/v1/playlists", { name: "Mix" });
    const id = created.body.playlist._id;
    const first = await api.post(`/api/v1/playlists/${id}/songs`, makeTrack());
    const second = await api.post(
      `/api/v1/playlists/${id}/songs`,
      makeTrack({ title: "Lofi beat" }),
    );
    const list = await api.get("/api/v1/playlists");
    const renamed = await api.patch(`/api/v1/playlists/${id}`, {
      name: "  Road trip  ",
    });
    const filtered = await api.get(`/api/v1/playlists/${id}?q=lofi`);
    const reordered = await api.patch(`/api/v1/playlists/${id}/songs/reorder`, {
      songIds: [second.body.song._id, first.body.song._id],
    });
    const removed = await api.del(
      `/api/v1/playlists/${id}/songs/${first.body.song._id}`,
    );
    const deleted = await api.del(`/api/v1/playlists/${id}`);
    const gone = await api.get(`/api/v1/playlists/${id}`);

    expect(created.status).toBe(201);
    expect([first.status, first.body.song.position]).toEqual([201, 0]);
    expect([second.status, second.body.song.position]).toEqual([201, 1]);
    expect(list.body.playlists).toMatchObject([{ name: "Mix", songCount: 2 }]);
    expect(renamed.status).toBe(200);
    expect(renamed.body.playlist).toMatchObject({ _id: id, name: "Road trip" });
    expect(filtered.body.playlist).toMatchObject({
      name: "Road trip",
      songCount: 2,
      songs: [{ title: "Lofi beat" }],
    });
    expect(reordered.status).toBe(204);
    expect(removed.status).toBe(204);
    expect(deleted.status).toBe(204);
    expect(gone.status).toBe(404);
  });

  it("rejects a blank or too long playlist name", async () => {
    const api = await client();
    const created = await api.post("/api/v1/playlists", { name: "Mix" });
    const path = `/api/v1/playlists/${created.body.playlist._id}`;

    const blank = await api.patch(path, { name: "   " });
    const tooLong = await api.patch(path, { name: "a".repeat(101) });

    expect([blank.status, blank.body.msg]).toEqual([
      400,
      "Playlist name is required",
    ]);
    expect([tooLong.status, tooLong.body.msg]).toEqual([
      400,
      "Playlist name must be at most 100 characters",
    ]);
  });

  it("routes the search endpoint before the playlist id route", async () => {
    const api = await client();
    const created = await api.post("/api/v1/playlists", { name: "Mix" });
    mockSearch([makeTrack()]);

    const res = await api.get(
      `/api/v1/playlists/${created.body.playlist._id}/songs/search?q=lofi`,
    );

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      expect.objectContaining({ isInPlaylist: false, isLiked: false }),
    ]);
  });

  it("hides another user's playlist", async () => {
    const owner = await client();
    const stranger = await client();
    const created = await owner.post("/api/v1/playlists", { name: "Mine" });

    const res = await stranger.get(
      `/api/v1/playlists/${created.body.playlist._id}`,
    );

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ msg: "Playlist not found" });
  });
});

describe("history", () => {
  it("records, lists and clears plays", async () => {
    const api = await client();
    const track = makeTrack();

    const recorded = await api.post("/api/v1/history", track);
    const page = await api.get("/api/v1/history?limit=1&page=1");
    const cleared = await api.del("/api/v1/history");
    const empty = await api.get("/api/v1/history");

    expect(recorded.status).toBe(204);
    expect(page.status).toBe(200);
    expect(page.body).toMatchObject({
      total: 1,
      page: 1,
      limit: 1,
      hasMore: false,
      songs: [{ videoId: track.videoId, playCount: 1 }],
    });
    expect(cleared.status).toBe(204);
    expect(empty.body.total).toBe(0);
  });
});
