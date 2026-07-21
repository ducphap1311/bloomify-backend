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
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(async (req, res, next) => {
  try {
    await connectDB(process.env.MONGO_URI);
    next();
  } catch (error) {
    next(error);
  }
});

app.use("/api/v1/videos", videoRouter);
app.use(notFound);

if (require.main === module) {
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`Server is listening on port ${port}`));
}

module.exports = app;
