// libs
import { StatusCodes } from "http-status-codes";
import * as z from "zod";
// errors
import { CustomError } from "../errors/custom-error.js";
// others
import { AVATAR_MAX_BYTES } from "../constants/index.js";

const handleValidatorError = (err) => {
  const errors = {};

  for (const key in err.errors) {
    errors[key] = err.errors[key].message;
  }

  return {
    msg: Object.values(errors)[0] ?? "Invalid input",
    errors,
  };
};

const handleZodError = (err) => {
  const errors = {};

  for (const issue of err.issues) {
    const key = issue.path.join(".") || "input";

    errors[key] ??= issue.message;
  }

  return {
    msg: err.issues[0]?.message ?? "Invalid input",
    errors,
  };
};

const handleUniqueError = (err) => {
  const field = Object.keys(err.keyValue)[0];
  const msg = `${err.keyValue[field]} is already used`;

  return {
    msg,
    errors: { [field]: msg },
  };
};

export const errorHandler = (err, req, res, _next) => {
  if (err instanceof CustomError) {
    return res.status(err.statusCode).json({
      msg: err.message,
      ...(err.code && { code: err.code }),
    });
  }

  if (err instanceof z.ZodError) {
    return res.status(StatusCodes.BAD_REQUEST).json(handleZodError(err));
  }

  if (err.name === "ValidationError") {
    return res.status(StatusCodes.BAD_REQUEST).json(handleValidatorError(err));
  }

  if (err.name === "CastError") {
    return res.status(StatusCodes.BAD_REQUEST).json({
      msg: `${err.value} is not a valid id`,
    });
  }

  if (err.name === "MulterError") {
    return res.status(StatusCodes.BAD_REQUEST).json({
      msg:
        err.code === "LIMIT_FILE_SIZE"
          ? `Image must be ${AVATAR_MAX_BYTES / 1024 / 1024}MB or smaller`
          : `Upload error: ${err.message}`,
    });
  }

  if (err.expose && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ msg: err.message });
  }

  const dupErr =
    err.code === 11000 ? err : err.cause?.code === 11000 ? err.cause : null;
  if (dupErr) {
    return res.status(StatusCodes.BAD_REQUEST).json(handleUniqueError(dupErr));
  }

  res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({
    msg: "Something went wrong, try later!",
    ...(process.env.NODE_ENV !== "production" && { err }),
  });
};
