// libs
import mongoose from "mongoose";

let connectionPromise = null;

const connectDB = (url) => {
  if (!connectionPromise) {
    connectionPromise = mongoose.connect(url);
  }
  return connectionPromise;
};

export default connectDB;
