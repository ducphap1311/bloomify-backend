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
