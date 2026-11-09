// others
import connectDB from "../config/db.js";

export const connectDatabase = async (req, res, next) => {
  try {
    await connectDB(process.env.MONGO_URI);
    next();
  } catch (error) {
    next(error);
  }
};
