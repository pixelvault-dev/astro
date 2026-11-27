import { afterEach, describe, expect, it, vi } from "vitest";
import {
  pixelvaultAudioLoader,
  pixelvaultImagesLoader,
  pixelvaultLoader,
  pixelvaultVideosLoader,
} from "./loader.js";

function createMockContext(initialIds: string[] = []) {
  const map = new Map<string, any>(initialIds.map((id) => [id, { id, data: { id } }]));
  return {
    collection: "gallery",
    store: {
      set: vi.fn((entry: { id: string; data: any; digest?: string }) => {
        map.set(entry.id, entry);
      }),
      delete: vi.fn((id: string) => map.delete(id)),
      keys: () => map.keys(),
      entries: () => map.entries(),
      get: (id: string) => map.get(id),
    },
    meta: new Map(),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    parseData: vi.fn(async ({ data }: { id: string; data: Record<string, unknown> }) => data),
    generateDigest: vi.fn((data: unknown) => JSON.stringify(data)),
    _map: map,
  } as any;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("pixelvaultLoader", () => {
  const originalEnvKey = process.env.PIXELVAULT_API_KEY;

  afterEach(() => {
    if (originalEnvKey === undefined) {
      delete process.env.PIXELVAULT_API_KEY;
    } else {
      process.env.PIXELVAULT_API_KEY = originalEnvKey;
    }
  });

  it("paginates /v1/images, forwards filters, applies client-side folder/kind filters, and prunes stale entries", async () => {
    const calls: Array<{ url: string; headers: Headers }> = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, headers: new Headers(init?.headers) });
      const parsed = new URL(url);
      const page = Number(parsed.searchParams.get("page"));

      if (page === 1) {
        return jsonResponse({
          data: [
            { id: "img_1", kind: "image", folder: "blog", url: "https://img.pixelvault.dev/p/blog/img_1.jpg" },
            { id: "img_2", kind: "pdf", folder: "blog", url: "https://img.pixelvault.dev/p/blog/img_2.pdf" },
          ],
          meta: { total: 3, page: 1, per_page: 2 },
        });
      }
      return jsonResponse({
        data: [
          { id: "img_3", kind: "image", folder: "other", url: "https://img.pixelvault.dev/p/other/img_3.jpg" },
        ],
        meta: { total: 3, page: 2, per_page: 2 },
      });
    });

    const context = createMockContext(["img_stale"]);
    const loader = pixelvaultImagesLoader({
      apiKey: "pv_live_test123",
      collectionId: "col_abc",
      folder: "blog",
      tag: "hero",
      q: "sunset",
      metadata: { published: true },
      kind: "image",
      perPage: 2,
      fetch: mockFetch as any,
    });

    await loader.load(context);

    expect(calls).toHaveLength(2);
    const firstUrl = new URL(calls[0].url);
    expect(firstUrl.pathname).toBe("/v1/images");
    expect(firstUrl.searchParams.get("collection_id")).toBe("col_abc");
    expect(firstUrl.searchParams.get("tag")).toBe("hero");
    expect(firstUrl.searchParams.get("q")).toBe("sunset");
    expect(firstUrl.searchParams.get("metadata")).toBe('{"published":true}');
    expect(firstUrl.searchParams.get("folder")).toBeNull(); // filtered client-side for /v1/images
    expect(calls[0].headers.get("authorization")).toBe("Bearer pv_live_test123");
    expect(calls[0].headers.get("x-pixelvault-client")).toBe("pixelvault-astro");

    // Only img_1 matches folder="blog" AND kind="image"; img_stale is pruned
    expect(Array.from(context._map.keys())).toEqual(["img_1"]);
  });

  it("passes folder query param to /v1/videos and /v1/audio and respects maxItems", async () => {
    const requestedUrls: string[] = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      requestedUrls.push(String(input));
      return jsonResponse({
        data: [
          { id: "vid_1", kind: "video", folder: "demos", url: "https://img.pixelvault.dev/p/demos/vid_1.mp4" },
          { id: "vid_2", kind: "video", folder: "demos", url: "https://img.pixelvault.dev/p/demos/vid_2.mp4" },
        ],
        meta: { total: 2, page: 1, per_page: 100 },
      });
    });

    const videoCtx = createMockContext();
    await pixelvaultVideosLoader({
      apiKey: "pv_live_test",
      folder: "demos",
      maxItems: 1,
      fetch: mockFetch as any,
    }).load(videoCtx);

    expect(new URL(requestedUrls[0]).pathname).toBe("/v1/videos");
    expect(new URL(requestedUrls[0]).searchParams.get("folder")).toBe("demos");
    expect(Array.from(videoCtx._map.keys())).toEqual(["vid_1"]);

    const audioCtx = createMockContext();
    await pixelvaultAudioLoader({
      apiKey: "pv_live_test",
      folder: "episodes",
      fetch: mockFetch as any,
    }).load(audioCtx);
    expect(new URL(requestedUrls[1]).pathname).toBe("/v1/audio");
    expect(new URL(requestedUrls[1]).searchParams.get("folder")).toBe("episodes");
  });

  it("falls back to PIXELVAULT_API_KEY env var and throws clearly when missing", async () => {
    delete process.env.PIXELVAULT_API_KEY;
    const ctx = createMockContext();
    await expect(pixelvaultLoader().load(ctx)).rejects.toThrow(/PIXELVAULT_API_KEY/);

    process.env.PIXELVAULT_API_KEY = "pv_live_from_env";
    const mockFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer pv_live_from_env");
      return jsonResponse({ data: [], meta: { total: 0, page: 1, per_page: 100 } });
    });
    await pixelvaultLoader({ fetch: mockFetch as any }).load(ctx);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("surfaces PixelVault API error code and message on failure", async () => {
    const mockFetch = vi.fn(async () =>
      jsonResponse({ error: { code: "unauthorized", message: "Invalid API key." } }, 401),
    );
    const ctx = createMockContext();
    await expect(
      pixelvaultLoader({ apiKey: "pv_live_bad", fetch: mockFetch as any }).load(ctx),
    ).rejects.toThrow(/401.*unauthorized: Invalid API key\./);
  });
});
