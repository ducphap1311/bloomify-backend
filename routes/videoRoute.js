// libs
const express = require("express");
const router = express.Router();
// controllers
const searchVideo = require("../controllers/videoController");

router.route("/search").get(searchVideo);

module.exports = router;
