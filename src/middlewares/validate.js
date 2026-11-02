export const validate = (schemas) => (req, res, next) => {
  for (const [key, schema] of Object.entries(schemas)) {
    Object.defineProperty(req, key, {
      value: schema.parse(req[key] ?? {}),
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }

  next();
};
