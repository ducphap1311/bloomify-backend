export const handleValidatorError = (err) => {
  const errors = {};

  for (const key in err.errors) {
    errors[key] = err.errors[key].message;
  }

  return {
    status: "error",
    errors,
  };
};

export const handleUniqueError = (err) => {
  const field = Object.keys(err.keyValue)[0];
  return {
    status: "error",
    errors: {
      [field]: `${err.keyValue[field]} is already used`,
    },
  };
};
