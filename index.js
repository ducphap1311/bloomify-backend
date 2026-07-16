// libs
const express = require("express");
const app = express();
const cors = require("cors");
// routes
const videoRouter = require("./routes/videoRoute");
const notFound = require("./middlewares/notFound");

app.use(
  cors({
    origin: "*",
  }),
);

app.use("/api/v1/videos", videoRouter);
app.use(notFound);

if (require.main === module) {
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`Server is listening on port ${port}`));
}

module.exports = app;
