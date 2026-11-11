import { describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { validate } from "../../../src/middlewares/validate.js";

const searchQuery = z.object({
  q: z.string("Query is required").trim().min(1, "Query is required"),
});

describe("validate", () => {
  it("replaces req.body with parsed data, strips unknown keys and calls next", () => {
    const req = { body: { q: "  lofi  ", isAdmin: true } };
    const next = vi.fn();

    validate({ body: searchQuery })(req, {}, next);

    expect(req.body).toEqual({ q: "lofi" });
    expect(next).toHaveBeenCalledOnce();
  });

  it("overrides req.query even though Express 5 defines it as a getter", () => {
    const req = Object.create({
      get query() {
        return { q: "  lofi  " };
      },
    });

    validate({ query: searchQuery })(req, {}, vi.fn());

    expect(req.query).toEqual({ q: "lofi" });
  });

  it("parses an empty object when the request part is missing", () => {
    const req = {};

    validate({ body: z.object({ q: z.string().optional() }) })(
      req,
      {},
      vi.fn(),
    );

    expect(req.body).toEqual({});
  });

  it("applies every schema it is given", () => {
    const req = { body: { q: " a " }, query: { q: " b " } };

    validate({ body: searchQuery, query: searchQuery })(req, {}, vi.fn());

    expect(req.body).toEqual({ q: "a" });
    expect(req.query).toEqual({ q: "b" });
  });

  it("throws a ZodError and does not call next on invalid data", () => {
    const req = { body: { q: "   " } };
    const next = vi.fn();

    expect(() => validate({ body: searchQuery })(req, {}, next)).toThrow(
      z.ZodError,
    );
    expect(next).not.toHaveBeenCalled();
  });
});
