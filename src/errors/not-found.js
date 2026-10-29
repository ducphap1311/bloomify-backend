// libs
import { StatusCodes } from "http-status-codes";
// errors
import { CustomError } from "./custom-error.js";

export class NotFound extends CustomError {
  constructor(message) {
    super(message);
    this.statusCode = StatusCodes.NOT_FOUND;
  }
}
