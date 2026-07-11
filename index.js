// libs
const express = require("express");
const path = require("path");
const YouTube = require("youtube-sr").default;
const app = express();
// routes
const videoRouter = require("./routes/videoRoute");

app.use("/api/v1/videos", videoRouter);

app.listen(5000, () => console.log("Server is listening on port 5000"));
