// libs
import { StatusCodes } from "http-status-codes";
// errors
import { CustomError } from "./custom-error.js";

export class TooManyRequests extends CustomError {
  constructor(message, code) {
    super(message);
    this.statusCode = StatusCodes.TOO_MANY_REQUESTS;
    this.code = code;
  }
}
