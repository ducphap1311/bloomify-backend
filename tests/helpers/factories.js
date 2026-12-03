import { randomUUID } from "node:crypto";
import User from "../../src/models/user.model.js";
import Song from "../../src/models/song.model.js";
import { createJWT } from "../../src/services/auth.service.js";

export const PASSWORD = "Passw0rd!";

export const DAY_MS = 24 * 60 * 60 * 1000;

export const createUser = (overrides = {}) =>
  User.create({
    username: "tester",
    email: `user-${randomUUID()}@test.com`,
    password: PASSWORD,
    ...overrides,
  });

export const createGoogleUser = (overrides = {}) =>
  User.create({
    username: "google tester",
    email: `google-${randomUUID()}@test.com`,
    googleId: `google-${randomUUID()}`,
    ...overrides,
  });

export const makeTrack = (overrides = {}) => {
  const id = randomUUID();

  return {
    videoId: `vid-${id}`,
    title: `Song ${id}`,
    author: "Artist",
    thumbnail: "https://img.test/thumb.jpg",
    duration: "3:30",
    ...overrides,
  };
};

export const youtubeSearch = (tracksByQuery) => ({
  search: async (query) => ({
    results: (tracksByQuery[query] ?? []).map((track) => ({
      type: "Video",
      id: track.videoId,
      title: { text: track.title },
      author: { name: track.author },
      thumbnails: [{ url: track.thumbnail }],
      length_text: { text: track.duration },
    })),
  }),
});

export const createSongs = (count, overrides = {}) =>
  Song.insertMany(Array.from({ length: count }, () => makeTrack(overrides)));

export const bearer = (user) => `Bearer ${createJWT(user)}`;

export const backdate = (Model, _id, fields) =>
  Model.collection.updateOne({ _id }, { $set: fields });
