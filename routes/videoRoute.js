// libs
const express = require("express");
const router = express.Router();
// controllers
const {
  searchVideo,
  createFavoriteVideo,
  deleteFavoriteVideo,
  getFavoriteVideos,
} = require("../controllers/videoController");

router.route("/search").get(searchVideo);
router
  .route("/")
  .get(getFavoriteVideos)
  .post(createFavoriteVideo)
  .delete(deleteFavoriteVideo);
router.route("/:id").delete(deleteFavoriteVideo);

module.exports = router;
