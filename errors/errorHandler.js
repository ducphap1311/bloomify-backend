// errors
import { CustomError } from "./CustomError.js";

export const errorHandler = (err, req, res, next) => {
  if (err instanceof CustomError) {
    return res.status(err.errorCode).json({ msg: err.errorMessage });
  }

  res.status(500).json({ msg: "Something went wrong, try later!" });
};
