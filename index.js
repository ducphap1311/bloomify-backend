// libs
const express = require("express");
const app = express();
const cors = require("cors");
// routes
const videoRouter = require("./routes/videoRoute");
const notFound = require("./middlewares/notFound");

app.use(
  cors({
    origin: "http://localhost:3000",
  }),
);

app.use("/api/v1/videos", cors(), videoRouter);
app.use(notFound);

app.listen(5000, () => console.log("Server is listening on port 5000"));
