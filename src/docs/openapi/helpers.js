// libs
import * as z from "zod";

export const fromZod = (schema) => {
  const { $schema: _dialect, ...jsonSchema } = z.toJSONSchema(schema, {
    io: "input",
  });

  return jsonSchema;
};

export const queryFrom = (schema) => {
  const { properties, required = [] } = fromZod(schema);

  return Object.entries(properties).map(([name, propertySchema]) => ({
    name,
    in: "query",
    required: required.includes(name),
    schema: propertySchema,
  }));
};

export const pathParam = (name, description) => ({
  name,
  in: "path",
  required: true,
  description,
  schema: { type: "string" },
});

export const ref = (name) => ({ $ref: `#/components/schemas/${name}` });

export const listOf = (name) => ({ type: "array", items: ref(name) });

export const jsonBody = (schema) => ({
  required: true,
  content: { "application/json": { schema } },
});

export const json = (description, schema) => ({
  description,
  content: { "application/json": { schema } },
});

export const error = (description) => json(description, ref("Error"));

export const noContent = (description) => ({ description });

const ERROR_RESPONSES = {
  400: "BadRequest",
  401: "Unauthorized",
  403: "Forbidden",
  404: "NotFound",
  409: "Conflict",
  429: "TooManyRequests",
  503: "ServiceUnavailable",
};

export const errors = (...statuses) =>
  Object.fromEntries(
    statuses.map((status) => [
      status,
      { $ref: `#/components/responses/${ERROR_RESPONSES[status]}` },
    ]),
  );
