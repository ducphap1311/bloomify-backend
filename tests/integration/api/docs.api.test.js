import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import app from "../../../src/app.js";

describe("API docs", () => {
  describe("when API_DOCS is on", () => {
    it("serves the OpenAPI document", async () => {
      vi.stubEnv("API_DOCS", "on");

      const res = await request(app).get("/api-docs/openapi.json");

      expect(res.status).toBe(200);
      expect(res.body.openapi).toBe("3.1.0");
      expect(res.body.paths["/auth/sign-in"]).toBeDefined();
    });

    it("serves the Swagger UI page", async () => {
      vi.stubEnv("API_DOCS", "on");

      const res = await request(app).get("/api-docs/");

      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toMatch(/text\/html/);
      expect(res.text).toContain("Bloomify API");
    });
  });

  describe("when API_DOCS is not on", () => {
    it.each([
      ["/api-docs/openapi.json", "off"],
      ["/api-docs/", "off"],
      ["/api-docs/openapi.json", ""],
    ])("answers 404 for %s with API_DOCS=%j", async (path, value) => {
      vi.stubEnv("API_DOCS", value);

      const res = await request(app).get(path);

      expect(res.status).toBe(404);
    });
  });
});
