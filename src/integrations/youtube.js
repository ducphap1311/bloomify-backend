// libs
import youtubei from "youtubei.js";

let innertubePromise;

export const getInnertube = () => {
  if (!innertubePromise) {
    innertubePromise = youtubei.create();
  }

  return innertubePromise;
};
