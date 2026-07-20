// libs
const express = require("express");
const app = express();
const cors = require("cors");
// routes
const videoRouter = require("./routes/videoRoute");
// middlewares
const notFound = require("./middlewares/notFound");
// configs
require("dotenv").config();
// others
const { connectDB } = require("./db/connectDB");

app.use(
  cors({
    origin: "*",
  }),
);
app.use("/api/v1/videos", videoRouter);
app.use(notFound);

const start = async () => {
  try {
    await connectDB();
    const port = process.env.PORT || 5000;
    app.listen(port, () => console.log(`Server is listening on port ${port}`));
  } catch (error) {
    console.log(error);
  }
};

if (require.main === module) {
  start();
}

module.exports = app;
