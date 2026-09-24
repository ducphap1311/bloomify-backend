// libs
import { StatusCodes } from "http-status-codes";
// errors
import { CustomError } from "./custom-error.js";

export class BadRequest extends CustomError {
  constructor(message, code) {
    super(message);
    this.statusCode = StatusCodes.BAD_REQUEST;
    this.code = code;
  }
}
