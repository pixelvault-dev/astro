import { describe, expect, it } from "vitest";
import {
  buildPixelVaultSrcSet,
  buildPixelVaultUrl,
  isNonTransformableAsset,
  isPixelVaultUrl,
  isSignedPixelVaultUrl,
  normalizeDpr,
  normalizeQuality,
  snapDimension,
} from "./url.js";

const SAMPLE = "https://img.pixelvault.dev/proj_abc123/img_xyz789.jpg";

describe("snapDimension", () => {
  it("snaps up to PixelVault's discrete whitelist and clamps at 4000", () => {
    expect(snapDimension(1)).toBe(16);
    expect(snapDimension(347)).toBe(400);
    expect(snapDimension(348)).toBe(400);
    expect(snapDimension(400)).toBe(400);
    expect(snapDimension(1201)).toBe(1600);
    expect(snapDimension(9000)).toBe(4000);
  });

  it("returns undefined for non-positive or non-finite numbers", () => {
    expect(snapDimension(0)).toBeUndefined();
    expect(snapDimension(-50)).toBeUndefined();
    expect(snapDimension(Number.NaN)).toBeUndefined();
    expect(snapDimension(Number.POSITIVE_INFINITY)).toBeUndefined();
  });
});

describe("normalizeQuality / normalizeDpr", () => {
  it("normalizes quality to auto or discrete steps", () => {
    expect(normalizeQuality("auto")).toBe("auto");
    expect(normalizeQuality(50)).toBe(60);
    expect(normalizeQuality(70)).toBe(75);
    expect(normalizeQuality(92)).toBe(85);
    expect(normalizeQuality(0)).toBeUndefined();
  });

  it("normalizes DPR to 1.5 or 2 and drops 1", () => {
    expect(normalizeDpr(1)).toBeUndefined();
    expect(normalizeDpr(1.4)).toBe(1.5);
    expect(normalizeDpr(2)).toBe(2);
    expect(normalizeDpr(3)).toBe(2);
  });
});

describe("URL guards", () => {
  it("matches canonical and custom PixelVault hostnames", () => {
    expect(isPixelVaultUrl(SAMPLE)).toBe(true);
    expect(isPixelVaultUrl("https://cdn.example.com/img_1.jpg", ["cdn.example.com"])).toBe(true);
    expect(isPixelVaultUrl("https://cdn.example.com/img_1.jpg", ["https://CDN.EXAMPLE.COM/"])).toBe(true);
    expect(isPixelVaultUrl("https://other.example.com/img_1.jpg", ["cdn.example.com"])).toBe(false);
    expect(isPixelVaultUrl("/local/image.png")).toBe(false);
  });

  it("detects signed URLs and non-transformable assets", () => {
    expect(isSignedPixelVaultUrl(`${SAMPLE}?token=abc&expires=1700000000`)).toBe(true);
    expect(isSignedPixelVaultUrl(`${SAMPLE}?w=400`)).toBe(false);
    expect(isNonTransformableAsset("https://img.pixelvault.dev/proj_1/logo.svg")).toBe(true);
    expect(isNonTransformableAsset("https://img.pixelvault.dev/proj_1/doc.PDF")).toBe(true);
    expect(isNonTransformableAsset(SAMPLE)).toBe(false);
  });
});

describe("buildPixelVaultUrl", () => {
  it("builds standard resize, format, quality, and dpr params", () => {
    const out = buildPixelVaultUrl(SAMPLE, {
      width: 347,
      height: 220,
      fit: "cover",
      format: "jpeg",
      quality: 82,
      dpr: 2,
    });
    const url = new URL(out);
    expect(url.searchParams.get("w")).toBe("400");
    expect(url.searchParams.get("h")).toBe("256");
    expect(url.searchParams.get("fit")).toBe("cover");
    expect(url.searchParams.get("fmt")).toBe("jpg");
    expect(url.searchParams.get("q")).toBe("85");
    expect(url.searchParams.get("dpr")).toBe("2");
  });

  it("lets named size presets override w and h", () => {
    const out = buildPixelVaultUrl(`${SAMPLE}?w=400&h=300`, {
      size: "social",
      width: 800,
      height: 600,
      format: "auto",
    });
    const url = new URL(out);
    expect(url.searchParams.get("size")).toBe("social");
    expect(url.searchParams.get("w")).toBeNull();
    expect(url.searchParams.get("h")).toBeNull();
    expect(url.searchParams.get("fmt")).toBe("auto");
  });

  it("emits only size in strictPresets mode", () => {
    const out = buildPixelVaultUrl(
      SAMPLE,
      { size: "avatar", width: 400, format: "webp", blur: 30 },
      { strictPresets: true },
    );
    expect(out).toBe(`${SAMPLE}?size=avatar`);
  });

  it("encodes effects, watermarks, and text overlays while dropping identity no-ops", () => {
    const out = buildPixelVaultUrl(SAMPLE, {
      segment: "foreground",
      background: "white",
      gravity: "face",
      zoom: 0.7,
      blur: 30,
      sharpen: 1,
      rotate: -90,
      flip: "h",
      brightness: 1, // identity → omitted
      contrast: 1.25,
      saturation: 0, // grayscale → kept
      anim: false,
      trim: "border",
      metadata: "copyright",
      watermark: "img_logo.png",
      watermarkPos: "bottom-right",
      watermarkOpacity: 0.75,
      watermarkWidth: 128,
      text: "DEMO",
      textColor: "#ffffff",
      textSize: 48,
      textPos: "center",
      textOpacity: 0.5,
    });
    const p = new URL(out).searchParams;
    expect(p.get("segment")).toBe("foreground");
    expect(p.get("background")).toBe("white");
    expect(p.get("gravity")).toBe("face");
    expect(p.get("zoom")).toBe("0.7");
    expect(p.get("blur")).toBe("30");
    expect(p.get("sharpen")).toBe("1");
    expect(p.get("rotate")).toBe("270");
    expect(p.get("flip")).toBe("h");
    expect(p.get("brightness")).toBeNull();
    expect(p.get("contrast")).toBe("1.25");
    expect(p.get("saturation")).toBe("0");
    expect(p.get("anim")).toBe("false");
    expect(p.get("trim")).toBe("border");
    expect(p.get("metadata")).toBe("copyright");
    expect(p.get("watermark")).toBe("img_logo.png");
    expect(p.get("watermark_pos")).toBe("bottom-right");
    expect(p.get("watermark_opacity")).toBe("0.75");
    expect(p.get("watermark_width")).toBe("128");
    expect(p.get("text")).toBe("DEMO");
    expect(p.get("text_color")).toBe("#ffffff");
    expect(p.get("text_size")).toBe("48");
    expect(p.get("text_pos")).toBe("center");
    expect(p.get("text_opacity")).toBe("0.5");
  });

  it("never mutates signed URLs, SVGs, or PDFs", () => {
    const signed = `${SAMPLE}?token=sig_abc&expires=1900000000`;
    expect(buildPixelVaultUrl(signed, { width: 400, format: "webp" })).toBe(signed);

    const svg = "https://img.pixelvault.dev/proj_abc123/logo.svg";
    expect(buildPixelVaultUrl(svg, { width: 400 })).toBe(svg);

    const pdf = "https://img.pixelvault.dev/proj_abc123/doc.pdf";
    expect(buildPixelVaultUrl(pdf, { width: 400 })).toBe(pdf);
  });
});

describe("buildPixelVaultSrcSet", () => {
  it("snaps and deduplicates widths into sorted w descriptors", () => {
    const srcset = buildPixelVaultSrcSet(
      SAMPLE,
      { format: "auto" },
      { widths: [700, 347, 348, 1200] },
    );
    expect(srcset).toBe(
      [
        `${SAMPLE}?w=400&fmt=auto 400w`,
        `${SAMPLE}?w=800&fmt=auto 800w`,
        `${SAMPLE}?w=1200&fmt=auto 1200w`,
      ].join(", "),
    );
  });

  it("scales height proportionally when width and height are both given", () => {
    const srcset = buildPixelVaultSrcSet(
      SAMPLE,
      { width: 800, height: 400, fit: "cover", format: "auto" },
      { widths: [400, 800] },
    );
    expect(srcset).toContain("w=400&h=200&fit=cover&fmt=auto 400w");
    expect(srcset).toContain("w=800&h=400&fit=cover&fmt=auto 800w");
  });

  it("returns undefined for signed URLs, SVGs, and preset transforms", () => {
    expect(
      buildPixelVaultSrcSet(`${SAMPLE}?token=abc&expires=999`, { format: "auto" }),
    ).toBeUndefined();
    expect(
      buildPixelVaultSrcSet("https://img.pixelvault.dev/proj_1/icon.svg", { format: "auto" }),
    ).toBeUndefined();
    expect(buildPixelVaultSrcSet(SAMPLE, { size: "m" })).toBeUndefined();
  });
});
