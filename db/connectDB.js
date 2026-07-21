// libs
const mongoose = require("mongoose");

let connectionPromise = null;

const connectDB = (url) => {
  if (!connectionPromise) {
    connectionPromise = mongoose.connect(url);
  }
  return connectionPromise;
};

module.exports = { connectDB };
