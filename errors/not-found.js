import { CustomError } from "./custom-error.js";

export class NotFound extends CustomError {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}
