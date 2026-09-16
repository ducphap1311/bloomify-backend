// libs
import youtubei from "youtubei.js";

let innertubePromise;

export const getInntertubePromise = () => {
  if (!innertubePromise) {
    innertubePromise = youtubei.create();
    return innertubePromise;
  }

  return innertubePromise;
};

export const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const filterSongsByKeyword = (songs, q) => {
  const keyword = q?.trim().toLowerCase();

  if (!keyword) return songs;

  return songs.filter(
    (song) =>
      song.title.toLowerCase().includes(keyword) ||
      song.author.toLowerCase().includes(keyword),
  );
};
