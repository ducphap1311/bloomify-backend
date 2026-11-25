import SwaggerParser from "@apidevtools/swagger-parser";
import * as z from "zod";
import { describe, expect, it } from "vitest";
import { openapiDocument } from "../../../src/docs/openapi/index.js";
import { fromZod, queryFrom } from "../../../src/docs/openapi/helpers.js";
import { apiRoutes } from "../../../src/routes/index.js";

const toOpenApiPath = (path) =>
  path.replace(/:(\w+)/g, "{$1}").replace(/(.)\/$/, "$1");

const expressOperations = () =>
  apiRoutes.flatMap(({ path, router }) =>
    router.stack
      .filter((layer) => layer.route)
      .flatMap(({ route }) =>
        Object.keys(route.methods).map(
          (method) =>
            `${method.toUpperCase()} ${toOpenApiPath(path + route.path)}`,
        ),
      ),
  );

const documentedOperations = () =>
  Object.entries(openapiDocument.paths).flatMap(([path, item]) =>
    Object.keys(item).map((method) => `${method.toUpperCase()} ${path}`),
  );

const operationsOf = (predicate) =>
  Object.entries(openapiDocument.paths).flatMap(([path, item]) =>
    Object.entries(item)
      .filter(([, operation]) => predicate(path, operation))
      .map(([method]) => `${method.toUpperCase()} ${path}`),
  );

describe("openapiDocument", () => {
  it("is a valid OpenAPI document", async () => {
    await expect(
      SwaggerParser.validate(structuredClone(openapiDocument)),
    ).resolves.toBeDefined();
  });

  it("documents every API route and nothing else", () => {
    expect(documentedOperations().toSorted()).toEqual(
      expressOperations().toSorted(),
    );
  });

  it("marks only auth routes as public", () => {
    const publicOperations = operationsOf(
      (path, operation) => operation.security !== undefined,
    );

    expect(publicOperations.length).toBeGreaterThan(0);
    expect(publicOperations.every((op) => op.includes(" /auth/"))).toBe(true);
  });

  it("tags every operation with a declared tag", () => {
    const declared = new Set(openapiDocument.tags.map((tag) => tag.name));
    const untagged = operationsOf(
      (path, operation) =>
        operation.tags?.length !== 1 || !declared.has(operation.tags[0]),
    );

    expect(untagged).toEqual([]);
  });
});

describe("fromZod", () => {
  it("converts a schema without the $schema dialect", () => {
    const schema = z.object({ name: z.string().trim().min(1) });

    expect(fromZod(schema)).toEqual({
      type: "object",
      properties: { name: { type: "string", minLength: 1 } },
      required: ["name"],
    });
  });
});

describe("queryFrom", () => {
  it("turns each property into a query parameter", () => {
    const schema = z.object({ q: z.string(), page: z.string().optional() });

    expect(queryFrom(schema)).toEqual([
      { name: "q", in: "query", required: true, schema: { type: "string" } },
      {
        name: "page",
        in: "query",
        required: false,
        schema: { type: "string" },
      },
    ]);
  });
});
