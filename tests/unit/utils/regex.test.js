import { describe, expect, it } from "vitest";
import { escapeRegex } from "../../../src/utils/regex.js";

describe("escapeRegex", () => {
  it("escapes every regex special character", () => {
    expect(escapeRegex(".*+?^${}()|[]\\")).toBe(
      "\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\",
    );
  });

  it("leaves plain strings unchanged", () => {
    expect(escapeRegex("Son Tung MTP")).toBe("Son Tung MTP");
  });

  it("produces a regex that only matches the literal input", () => {
    const regex = new RegExp(escapeRegex("a.b"));

    expect(regex.test("a.b")).toBe(true);
    expect(regex.test("axb")).toBe(false);
  });

  it("does not break RegExp on inputs like '(' or '['", () => {
    expect(() => new RegExp(escapeRegex("(abc["))).not.toThrow();
  });
});
