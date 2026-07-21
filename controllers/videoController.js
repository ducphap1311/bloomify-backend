// models
const Video = require("../models/Video");

let innertubePromise;

const getInnertube = () => {
  if (!innertubePromise) {
    innertubePromise = import("youtubei.js").then(({ Innertube }) =>
      Innertube.create(),
    );
  }
  return innertubePromise;
};

const searchVideo = async (req, res) => {
  const { q } = req.query;
  if (!q)
    return res.status(400).json({ error: "Something went wrong, try later!" });

  try {
    const yt = await getInnertube();
    const search = await yt.search(q, { type: "video" });

    const videos = search.results
      .filter((v) => v.type === "Video")
      .slice(0, 20);

    const results = videos.map((v) => ({
      id: v.id,
      title: v.title?.text ?? "",
      author: v.author?.name ?? "",
      thumbnail: v.thumbnails?.[0]?.url ?? "",
      duration: v.length_text?.text ?? "",
      views: v.view_count?.text ?? v.short_view_count?.text ?? "",
    }));

    res.json(results);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Something went wrong, try later!" });
  }
};

const createFavoriteVideo = async (req, res) => {
  try {
    const newFavoriteVideo = await Video.create(req.body);
    res.status(201).json({ video: newFavoriteVideo });
  } catch (error) {
    console.log(error);
  }
};

const deleteFavoriteVideo = async (req, res) => {
  const { id } = req.params;

  try {
    const deletedVideo = await Video.findByIdAndDelete({ _id: id });
    res.status(201).json({ video: deleteFavoriteVideo });
  } catch (error) {
    console.log(error);
  }
};

const getFavoriteVideos = async (req, res) => {
  try {
    const favoriteVideos = await Video.find();
    res.status(200).json({ videos: favoriteVideos });
  } catch (error) {
    console.log(error);
  }
};

module.exports = {
  searchVideo,
  createFavoriteVideo,
  deleteFavoriteVideo,
  getFavoriteVideos,
};
