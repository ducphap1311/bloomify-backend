// libs
import { StatusCodes } from "http-status-codes";
// errors
import { CustomError } from "../errors/custom-error.js";
// utils
import {
  handleUniqueError,
  handleValidatorError,
} from "../utils/error-response.js";

export const errorHandler = (err, req, res, _next) => {
  if (err instanceof CustomError) {
    return res.status(err.statusCode).json({ msg: err.message });
  }

  if (err.name === "ValidationError") {
    return res.status(StatusCodes.BAD_REQUEST).json(handleValidatorError(err));
  }

  if (err.name === "CastError") {
    return res.status(StatusCodes.BAD_REQUEST).json({
      status: "error",
      errors: `${err.value} is not a valid id`,
    });
  }

  if (err.name === "MulterError") {
    return res.status(StatusCodes.BAD_REQUEST).json({
      msg:
        err.code === "LIMIT_FILE_SIZE"
          ? "Image must be 2MB or smaller"
          : `Upload error: ${err.message}`,
    });
  }

  const dupErr =
    err.code === 11000 ? err : err.cause?.code === 11000 ? err.cause : null;
  if (dupErr) {
    return res.status(StatusCodes.BAD_REQUEST).json(handleUniqueError(dupErr));
  }

  // Loi 500 phai duoc log lai, khong thi khong bao gio debug duoc tren production
  console.error(`[${req.method} ${req.originalUrl}]`, err);

  res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({
    msg: "Something went wrong, try later!",
    // chi tiet loi chi tra ve khi dev - tren production no lam lo noi bo
    ...(process.env.NODE_ENV !== "production" && { err }),
  });
};
