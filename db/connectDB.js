const mongoose = require("mongoose");

const connectDB = async (url) => {
  try {
    await mongoose.connect(url);
  } catch (error) {
    console.log("Failed to connect to db: ", error);
  }
};

module.export = connectDB;
