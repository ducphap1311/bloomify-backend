// libs
const { YouTube } = require("youtube-sr");

const searchVideo = async (req, res) => {
  const { q } = req.query;
  if (!q)
    return res.status(400).json({ error: "Something went wrong, try later!" });

  try {
    const videos = await YouTube.search(q, { limit: 20, type: "video" });

    const results = videos.map((v) => ({
      videoId: v.id,
      title: v.title,
      author: v.channel?.name,
      thumbnail: v.thumbnail?.url,
      duration: v.durationFormatted,
      views: v.views,
    }));

    res.json(results);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Something went wrong, try later!" });
  }
};

module.exports = searchVideo;
