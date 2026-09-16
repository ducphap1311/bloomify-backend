export const handleValidatorError = (err) => {
  const errors = {};

  for (const key in err.errors) {
    errors[key] = err.errors[key].message;
  }

  return {
    msg: Object.values(errors)[0] ?? "Invalid input",
    errors,
  };
};

export const handleUniqueError = (err) => {
  const field = Object.keys(err.keyValue)[0];
  const msg = `${err.keyValue[field]} is already used`;

  return {
    msg,
    errors: { [field]: msg },
  };
};
