// libs
import mongoose from "mongoose";

let connectionPromise = null;

const connectDB = (url) => {
  if (!connectionPromise) {
    connectionPromise = mongoose.connect(url).catch((error) => {
      connectionPromise = null;
      throw error;
    });
  }
  return connectionPromise;
};

export default connectDB;
