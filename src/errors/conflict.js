// libs
import { StatusCodes } from "http-status-codes";
// errors
import { CustomError } from "./custom-error.js";

export class Conflict extends CustomError {
  constructor(message, code) {
    super(message);
    this.statusCode = StatusCodes.CONFLICT;
    this.code = code;
  }
}
