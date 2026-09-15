// libs
import { StatusCodes } from "http-status-codes";
// errors
import { CustomError } from "./custom-error.js";

export class Forbidden extends CustomError {
  constructor(message, code) {
    super(message);
    this.statusCode = StatusCodes.FORBIDDEN;
    this.code = code;
  }
}
