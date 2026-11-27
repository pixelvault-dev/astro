import type { Loader, LoaderContext } from "astro/loaders";

export const DEFAULT_API_BASE_URL = "https://api.pixelvault.dev";

export type PixelVaultResource = "images" | "videos" | "audio";

export interface PixelVaultDescription {
  status: "ready" | "pending" | "failed";
  alt?: string;
  caption?: string;
  tags?: string[];
  text?: string;
  error?: string;
  started_at?: string;
}

export interface PixelVaultImageItem {
  id: string;
  kind: "image" | "pdf";
  url: string;
  branded_url?: string;
  mime_type: string;
  size: number;
  width: number | null;
  height: number | null;
  filename: string | null;
  folder: string | null;
  metadata: Record<string, unknown> | null;
  description: PixelVaultDescription | null;
  created_at: string;
}

export interface PixelVaultMediaItem {
  id: string;
  kind: string;
  url: string;
  branded_url?: string;
  mime_type: string;
  size: number;
  filename: string | null;
  folder: string | null;
  metadata?: Record<string, unknown> | null;
  created_at: string;
  [key: string]: unknown;
}

export interface PixelVaultLoaderOptions {
  /**
   * PixelVault secret API key (`pv_live_...`).
   * Falls back to `process.env.PIXELVAULT_API_KEY` when omitted.
   */
  apiKey?: string;
  /** API base URL. Defaults to `"https://api.pixelvault.dev"`. */
  apiBaseUrl?: string;
  /** Which PixelVault media resource to load. Defaults to `"images"`. */
  resource?: PixelVaultResource;
  /** Filter to assets belonging to a specific PixelVault collection ID. */
  collectionId?: string;
  /** Filter to assets stored under a specific folder. */
  folder?: string;
  /** Filter images by an AI-generated tag (`resource: "images"` only). */
  tag?: string;
  /** Full-text search over AI descriptions (`resource: "images"` only). */
  q?: string;
  /** Metadata containment filter (every key/value pair must match). */
  metadata?: Record<string, string | number | boolean>;
  /**
   * Filter `GET /v1/images` entries by `kind` (`"image"` or `"pdf"`).
   * Useful when a project stores both images and PDFs.
   */
  kind?: "image" | "pdf";
  /** Items fetched per API page (1–100). Defaults to `100`. */
  perPage?: number;
  /** Optional cap on total items loaded into the collection. */
  maxItems?: number;
  /** Custom `fetch` implementation (defaults to global `fetch`). */
  fetch?: typeof globalThis.fetch;
  /** Optional Zod schema passed through to Astro's Content Layer. */
  schema?: Extract<Loader, { schema?: unknown }>["schema"];
}

interface ListResponse<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    per_page: number;
  };
}

function resolveApiKey(explicit?: string): string {
  const key = explicit ?? (typeof process !== "undefined" ? process.env?.PIXELVAULT_API_KEY : undefined);
  if (!key || !key.trim()) {
    throw new Error(
      "pixelvaultLoader requires an API key. Pass `apiKey` or set the PIXELVAULT_API_KEY environment variable.",
    );
  }
  return key.trim();
}

function buildListUrl(
  baseUrl: string,
  resource: PixelVaultResource,
  page: number,
  perPage: number,
  options: PixelVaultLoaderOptions,
): string {
  const base = baseUrl.replace(/\/+$/, "");
  const url = new URL(`${base}/v1/${resource}`);
  url.searchParams.set("page", String(page));
  url.searchParams.set("per_page", String(perPage));

  if (options.collectionId) {
    url.searchParams.set("collection_id", options.collectionId);
  }
  // /v1/videos and /v1/audio support server-side `folder` filtering;
  // /v1/images filters `folder` client-side after fetching.
  if (options.folder && resource !== "images") {
    url.searchParams.set("folder", options.folder);
  }
  if (options.tag && resource === "images") {
    url.searchParams.set("tag", options.tag);
  }
  if (options.q && resource === "images") {
    url.searchParams.set("q", options.q);
  }
  if (options.metadata && Object.keys(options.metadata).length > 0) {
    url.searchParams.set("metadata", JSON.stringify(options.metadata));
  }

  return url.toString();
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: { code?: string; message?: string } };
    if (body?.error?.message) {
      return body.error.code
        ? `${body.error.code}: ${body.error.message}`
        : body.error.message;
    }
  } catch {
    // Ignore non-JSON error bodies.
  }
  return `${response.status} ${response.statusText}`.trim();
}

/**
 * Astro Content Layer loader that syncs images, videos, or audio from a
 * PixelVault project into a typed Content Collection at build time.
 */
export function pixelvaultLoader(options: PixelVaultLoaderOptions = {}): Loader {
  const resource: PixelVaultResource = options.resource ?? "images";
  const baseUrl = options.apiBaseUrl ?? DEFAULT_API_BASE_URL;
  const perPage = Math.min(100, Math.max(1, Math.floor(options.perPage ?? 100)));
  const maxItems = options.maxItems !== undefined && options.maxItems > 0
    ? Math.floor(options.maxItems)
    : undefined;

  const loader: Loader = {
    name: `pixelvault-${resource}-loader`,
    ...(options.schema !== undefined ? { schema: options.schema } : {}),
    async load(context: LoaderContext) {
      const apiKey = resolveApiKey(options.apiKey);
      const fetchImpl = options.fetch ?? globalThis.fetch;
      if (typeof fetchImpl !== "function") {
        throw new Error("pixelvaultLoader requires global `fetch` (Node 18+) or a custom `fetch` option.");
      }

      const seenIds = new Set<string>();
      let page = 1;
      let totalFetchedFromApi = 0;
      let totalFromApi = Number.POSITIVE_INFINITY;
      let storedCount = 0;

      context.logger.info(`Loading PixelVault ${resource} into "${context.collection}"...`);

      while (totalFetchedFromApi < totalFromApi) {
        if (maxItems !== undefined && storedCount >= maxItems) break;

        const endpoint = buildListUrl(baseUrl, resource, page, perPage, options);
        const response = await fetchImpl(endpoint, {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: "application/json",
            "X-PixelVault-Client": "pixelvault-astro",
          },
        });

        if (!response.ok) {
          const detail = await readErrorMessage(response);
          throw new Error(`PixelVault API error (${response.status}) while loading ${resource}: ${detail}`);
        }

        const payload = (await response.json()) as ListResponse<PixelVaultMediaItem>;
        const items = Array.isArray(payload.data) ? payload.data : [];
        totalFromApi = typeof payload.meta?.total === "number" ? payload.meta.total : items.length;
        totalFetchedFromApi += items.length;

        for (const item of items) {
          if (maxItems !== undefined && storedCount >= maxItems) break;
          if (!item || typeof item.id !== "string") continue;

          if (resource === "images" && options.folder && item.folder !== options.folder) {
            continue;
          }
          if (resource === "images" && options.kind && item.kind !== options.kind) {
            continue;
          }

          seenIds.add(item.id);
          const data = await context.parseData({
            id: item.id,
            data: item as Record<string, unknown>,
          });
          const digest = context.generateDigest(data);
          context.store.set({
            id: item.id,
            data,
            digest,
          });
          storedCount += 1;
        }

        if (items.length < perPage) break;
        page += 1;
      }

      // Remove entries that no longer exist in PixelVault (or no longer match filters).
      for (const existingId of context.store.keys()) {
        if (!seenIds.has(existingId)) {
          context.store.delete(existingId);
        }
      }

      context.logger.info(`Loaded ${storedCount} PixelVault ${resource} into "${context.collection}".`);
    },
  };

  return loader;
}

/** Convenience wrapper for `pixelvaultLoader({ ...options, resource: "images" })`. */
export function pixelvaultImagesLoader(
  options: Omit<PixelVaultLoaderOptions, "resource"> = {},
): Loader {
  return pixelvaultLoader({ ...options, resource: "images" });
}

/** Convenience wrapper for `pixelvaultLoader({ ...options, resource: "videos" })`. */
export function pixelvaultVideosLoader(
  options: Omit<PixelVaultLoaderOptions, "resource"> = {},
): Loader {
  return pixelvaultLoader({ ...options, resource: "videos" });
}

/** Convenience wrapper for `pixelvaultLoader({ ...options, resource: "audio" })`. */
export function pixelvaultAudioLoader(
  options: Omit<PixelVaultLoaderOptions, "resource"> = {},
): Loader {
  return pixelvaultLoader({ ...options, resource: "audio" });
}
