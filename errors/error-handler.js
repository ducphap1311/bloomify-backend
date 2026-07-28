// errors
import { CustomError } from "./custom-error.js";

export const errorHandler = (err, req, res, next) => {
  if (err instanceof CustomError) {
    return res.status(err.statusCode).json({ msg: err.message });
  }

  console.log(err);
  res.status(500).json({ msg: "Something went wrong, try later!" });
};
