import { describe, expect, it } from "vitest";
import imageService, { type PixelVaultImageServiceConfig } from "./image-service.js";

const SAMPLE = "https://img.pixelvault.dev/proj_abc123/img_xyz789.jpg";

function makeConfig(config: PixelVaultImageServiceConfig = {}) {
  return {
    domains: ["img.pixelvault.dev", ...(config.domains ?? [])],
    remotePatterns: [],
    endpoint: { route: "/_image" },
    service: {
      entrypoint: "@pixelvault-dev/astro/image-service",
      config,
    },
  } as any;
}

describe("pixelvaultImageService", () => {
  it("transforms img.pixelvault.dev URLs with Astro props and defaults fmt=auto", () => {
    const config = makeConfig();
    const validated = imageService.validateOptions!(
      {
        src: SAMPLE,
        width: 750.4,
        height: 499.6,
        fit: "cover",
        position: "face",
        quality: "high",
      },
      config,
    ) as any;

    const url = imageService.getURL(validated, config) as string;
    const p = new URL(url).searchParams;
    expect(p.get("w")).toBe("800");
    expect(p.get("h")).toBe("512");
    expect(p.get("fit")).toBe("cover");
    expect(p.get("gravity")).toBe("face");
    expect(p.get("fmt")).toBe("auto");
    expect(p.get("q")).toBe("85");

    // Without a box-fit mode, width+height stay as HTML attrs while CDN scales by w only
    const proportionalUrl = imageService.getURL(
      { src: SAMPLE, width: 800, height: 450 },
      config,
    ) as string;
    const pp = new URL(proportionalUrl).searchParams;
    expect(pp.get("w")).toBe("800");
    expect(pp.get("h")).toBeNull();
  });

  it("transforms configured custom domains", () => {
    const config = makeConfig({ domains: ["cdn.mybrand.com"] });
    const url = imageService.getURL(
      { src: "https://cdn.mybrand.com/img_1.jpg", width: 400, format: "webp" },
      config,
    );
    expect(url).toBe("https://cdn.mybrand.com/img_1.jpg?w=400&fmt=webp");
  });

  it("passes through local ImageMetadata, non-PixelVault URLs, signed URLs, and SVGs untouched", () => {
    const config = makeConfig();

    const local = { src: "/_astro/hero.abc.png", width: 1200, height: 800, format: "png" as const };
    expect(imageService.getURL({ src: local, width: 600 }, config)).toBe("/_astro/hero.abc.png");
    expect(imageService.getSrcSet!({ src: local, widths: [400, 800] }, config)).toEqual([]);

    const external = "https://images.unsplash.com/photo-123";
    expect(imageService.getURL({ src: external, width: 600 }, config)).toBe(external);

    const signed = `${SAMPLE}?token=sig&expires=1999999999`;
    expect(imageService.getURL({ src: signed, width: 600 }, config)).toBe(signed);
    expect(imageService.getSrcSet!({ src: signed, widths: [400, 800] }, config)).toEqual([]);

    const svg = "https://img.pixelvault.dev/proj_1/logo.svg";
    expect(imageService.getURL({ src: svg, width: 200 }, config)).toBe(svg);
  });

  it("builds snapped, deduplicated srcSet entries for widths and dpr entries for densities", () => {
    const config = makeConfig();

    const widthEntries = imageService.getSrcSet!(
      { src: SAMPLE, width: 800, height: 400, widths: [340, 350, 800] },
      config,
    ) as any[];
    expect(widthEntries.map((e) => e.descriptor)).toEqual(["400w", "800w"]);
    expect(widthEntries[0].transform.width).toBe(400);
    expect(widthEntries[0].transform.height).toBe(200);

    const densityEntries = imageService.getSrcSet!(
      { src: SAMPLE, width: 400, height: 300, densities: [1, 1.5, 2] },
      config,
    ) as any[];
    expect(densityEntries.map((e) => e.descriptor)).toEqual(["1x", "1.5x", "2x"]);
    expect(densityEntries[0].transform.dpr).toBeUndefined();
    expect(densityEntries[1].transform.dpr).toBe(1.5);
    expect(densityEntries[2].transform.dpr).toBe(2);
  });

  it("strips Astro and PixelVault transform props from HTML attributes and honors priority", () => {
    const config = makeConfig();
    const attrs = imageService.getHTMLAttributes!(
      {
        src: SAMPLE,
        width: 800,
        height: 600,
        fit: "cover",
        format: "auto",
        quality: "high",
        segment: "foreground",
        blur: 30,
        priority: true,
        alt: "Hero",
        class: "rounded",
      },
      config,
    ) as Record<string, unknown>;

    expect(attrs).toEqual({
      alt: "Hero",
      class: "rounded",
      width: 800,
      height: 600,
      loading: "eager",
      decoding: "sync",
      fetchpriority: "high",
    });
  });
});
