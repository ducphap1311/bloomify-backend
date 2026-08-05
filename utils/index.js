// libs
import youtubei from "youtubei.js";
import crypto from "node:crypto";

let innertubePromise;

export const getInntertubePromise = () => {
  if (!innertubePromise) {
    innertubePromise = youtubei.create();
    return innertubePromise;
  }

  return innertubePromise;
};

export const generateRefreshToken = () => {
  const raw = crypto.randomBytes(40).toString("hex");
  const hash = crypto.createHash("sha256").update(raw).digest("hex");
  return { raw, hash };
};

export const hashToken = (raw) =>
  crypto.createHash("sha256").update(raw).digest("hex");
