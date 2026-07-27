export class CustomError extends Error {
  constructor(errorCode, errorMessage) {
    super(errorMessage);
    this.errorCode = errorCode;
  }
}

export const createCustomError = (errorCode, errorMessage) => {
  return new CustomError(errorCode, errorMessage);
};
