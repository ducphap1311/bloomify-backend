import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { embed } from "../../../src/integrations/voyage.js";
import { ServiceUnavailable } from "../../../src/errors/index.js";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("VOYAGE_API_KEY", "voyage-test-key");
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe("embed", () => {
  it("sends the texts with the model and input type", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ data: [{ index: 0, embedding: [0.1, 0.2] }] }),
    );

    await embed(["How much is Premium?"], "query");

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.voyageai.com/v1/embeddings");
    expect(options.headers.Authorization).toBe("Bearer voyage-test-key");
    expect(JSON.parse(options.body)).toEqual({
      input: ["How much is Premium?"],
      model: "voyage-3.5",
      input_type: "query",
    });
  });

  it("returns the embeddings in the order of the texts", async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        data: [
          { index: 1, embedding: [2] },
          { index: 0, embedding: [1] },
        ],
      }),
    );

    expect(await embed(["first", "second"], "document")).toEqual([[1], [2]]);
  });

  it("throws ServiceUnavailable when the api key is missing", async () => {
    vi.stubEnv("VOYAGE_API_KEY", "");

    await expect(embed(["Hi"], "query")).rejects.toThrow(ServiceUnavailable);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws when the Voyage API answers with an error", async () => {
    fetchMock.mockResolvedValue(new Response("bad key", { status: 401 }));

    await expect(embed(["Hi"], "query")).rejects.toThrow(
      "Voyage API error 401: bad key",
    );
  });
});
