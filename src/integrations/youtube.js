// libs
import youtubei from "youtubei.js";

let innertubePromise;

export const getInnertube = () => {
  if (!innertubePromise) {
    innertubePromise = youtubei
      .create({ retrieve_player: false })
      .catch((error) => {
        innertubePromise = undefined;
        throw error;
      });
  }

  return innertubePromise;
};
