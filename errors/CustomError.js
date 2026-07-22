export class CustomError extends Error {
  constructor(errorCode, errorMessage) {
    super();
    this.errorCode = errorCode;
    this.errorMessage = errorMessage;
  }
}

export const createCustomError = (errorCode, errorMessage) => {
  return new CustomError(errorCode, errorMessage);
};
