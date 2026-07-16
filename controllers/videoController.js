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

module.exports = searchVideo;
