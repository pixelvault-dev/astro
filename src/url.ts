/**
 * URL and srcset builders for PixelVault's edge image transform pipeline.
 *
 * Mirrors the serve worker's discrete dimension whitelist, named presets,
 * quality steps, and safety rules (signed URLs, SVG/PDF passthrough).
 */

/** Default PixelVault CDN hostname. */
export const DEFAULT_CDN_HOST = "img.pixelvault.dev";

/**
 * Discrete width/height whitelist enforced by PixelVault's serve worker.
 * Requests snap UP to the nearest value to bound edge cache variants.
 */
export const ALLOWED_DIMENSIONS = [
  16, 32, 48, 64, 96, 128, 200, 256, 320, 400, 512, 640, 800, 1024, 1200, 1600,
  2000, 2400, 3000, 4000,
] as const;

/** Default responsive breakpoints used when building automatic srcsets. */
export const DEFAULT_RESPONSIVE_WIDTHS = [320, 640, 800, 1200, 1600, 2000] as const;

/** Discrete quality steps supported by PixelVault (`auto` omits `q`). */
export const ALLOWED_QUALITY_STEPS = [60, 75, 85] as const;

/** Discrete DPR steps supported by PixelVault (`1` is a no-op). */
export const ALLOWED_DPR_STEPS = [1, 1.5, 2] as const;

/** Built-in named size presets and their output boxes. */
export const BUILT_IN_PRESETS = {
  s: { width: 256, fit: "scale-down" },
  m: { width: 640, fit: "scale-down" },
  l: { width: 1280, fit: "scale-down" },
  social: { width: 1200, height: 630, fit: "cover" },
  square: { width: 1080, height: 1080, fit: "cover" },
  portrait: { width: 1080, height: 1350, fit: "cover" },
} as const;

export type BuiltInPreset = keyof typeof BUILT_IN_PRESETS;
export type PixelVaultPreset = BuiltInPreset | (string & {});
export type PixelVaultFit = "scale-down" | "contain" | "cover" | "crop" | "pad";
export type PixelVaultFormat = "auto" | "webp" | "avif" | "jpg" | "jpeg" | "png";
export type PixelVaultQuality = "auto" | 60 | 75 | 85 | number;
export type PixelVaultGravity =
  | "auto"
  | "face"
  | "left"
  | "right"
  | "top"
  | "bottom"
  | `${number}x${number}`;
export type PixelVaultFlip = "h" | "v" | "hv";
export type PixelVaultTrim = "border" | "auto";
export type PixelVaultMetadata = "none" | "copyright" | "keep";
export type PixelVaultOverlayPosition =
  | "bottom-right"
  | "bottom-left"
  | "top-right"
  | "top-left"
  | "center";

export interface PixelVaultTransformOptions {
  /** Named preset (`s`, `m`, `l`, `social`, `square`, `portrait`, or a custom project preset). Overrides `width`/`height`. */
  size?: PixelVaultPreset;
  /** Target width in pixels (snapped up to `ALLOWED_DIMENSIONS`). */
  width?: number;
  /** Target height in pixels (snapped up to `ALLOWED_DIMENSIONS`). */
  height?: number;
  /** Resize/crop fit mode. Defaults to `scale-down` on the CDN. */
  fit?: PixelVaultFit;
  /** Output image format. Use `"auto"` for Accept-based WebP/AVIF negotiation. */
  format?: PixelVaultFormat;
  /** Output quality (`"auto"`, `60`, `75`, `85`, or any number snapped to the nearest step). */
  quality?: PixelVaultQuality;
  /** Device pixel ratio multiplier (`1`, `1.5`, `2`). */
  dpr?: number;
  /** Auto-trim uniform outer borders (`"border"` or `"auto"`). */
  trim?: PixelVaultTrim;
  /** Set to `false` to flatten an animated GIF/WebP to its static first frame. */
  anim?: boolean;
  /** EXIF / copyright / C2PA metadata policy. */
  metadata?: PixelVaultMetadata;
  /** AI background removal (`"foreground"`). */
  segment?: "foreground";
  /**
   * Background fill color (hex, `rgb()`/`rgba()`, or CSS color name) for `segment` or `fit="pad"`.
   * `"blur"` (with `fit="pad"`, `width` and `height`) fills the padding with a blurred copy of the image.
   */
  background?: string;
  /** Crop anchor when `fit` is `"cover"` or `"crop"`. */
  gravity?: PixelVaultGravity;
  /** Face-crop tightness (`0.0`–`1.0`) when `gravity="face"`. */
  zoom?: number;
  /** Gaussian blur strength (`0`–`250`). */
  blur?: number;
  /** Sharpen strength (`0`–`10`). */
  sharpen?: number;
  /** Rotation in degrees (rounded to nearest right angle: `90`, `180`, `270`). */
  rotate?: number;
  /** Mirror horizontally, vertically, or both. */
  flip?: PixelVaultFlip;
  /** Brightness multiplier (`1` = no change). */
  brightness?: number;
  /** Contrast multiplier (`1` = no change). */
  contrast?: number;
  /** Saturation multiplier (`0` = grayscale, `1` = no change). */
  saturation?: number;
  /** Same-project raster image path to tile edge-to-edge as a watermark. */
  tile?: string;
  /** Same-project raster image path to place once as a watermark. */
  watermark?: string;
  /** Anchor position for `watermark`. */
  watermarkPos?: PixelVaultOverlayPosition;
  /** Opacity for `watermark` (`0.25`–`1`). */
  watermarkOpacity?: number;
  /** Target width in px for `watermark` (`32`–`512`). */
  watermarkWidth?: number;
  /** Text overlay (`1`–`120` chars). */
  text?: string;
  /** Fill color for `text`. */
  textColor?: string;
  /** Font size in px for `text` (`16`–`128`). */
  textSize?: number;
  /** Anchor position for `text`. */
  textPos?: PixelVaultOverlayPosition;
  /** Opacity for `text` (`0.25`–`1`). */
  textOpacity?: number;
}

export interface BuildUrlBehaviorOptions {
  /** Snap `width` and `height` up to `ALLOWED_DIMENSIONS` in generated URLs. Defaults to `true`. */
  snapDimensions?: boolean;
  /** When `true`, emit only `?size=<preset>` and drop arbitrary transform params (for `strict_transforms` projects). */
  strictPresets?: boolean;
}

const NON_TRANSFORMABLE_EXTENSIONS = /\.(?:svg|pdf)$/i;

/**
 * Snap a pixel dimension UP to the nearest allowed PixelVault grid value.
 * Values above 4000 clamp to 4000; non-positive or non-finite values return `undefined`.
 */
export function snapDimension(value: number): number | undefined {
  if (!Number.isFinite(value) || value <= 0) return undefined;
  for (const allowed of ALLOWED_DIMENSIONS) {
    if (value <= allowed) return allowed;
  }
  return ALLOWED_DIMENSIONS[ALLOWED_DIMENSIONS.length - 1];
}

/** Snap a numeric quality value to PixelVault's discrete step (`60`, `75`, or `85`). */
export function normalizeQuality(quality: PixelVaultQuality): "auto" | 60 | 75 | 85 | undefined {
  if (quality === "auto") return "auto";
  if (typeof quality !== "number" || !Number.isFinite(quality) || quality <= 0) {
    return undefined;
  }
  let best: 60 | 75 | 85 = ALLOWED_QUALITY_STEPS[0];
  let bestDist = Math.abs(quality - best);
  for (const step of ALLOWED_QUALITY_STEPS) {
    const dist = Math.abs(quality - step);
    if (dist < bestDist) {
      best = step;
      bestDist = dist;
    }
  }
  return best;
}

/** Snap DPR to PixelVault's discrete steps (`1.5` or `2`); `1` returns `undefined` (no-op). */
export function normalizeDpr(dpr: number): 1.5 | 2 | undefined {
  if (!Number.isFinite(dpr) || dpr <= 0) return undefined;
  let best: number = ALLOWED_DPR_STEPS[0];
  let bestDist = Math.abs(dpr - best);
  for (const step of ALLOWED_DPR_STEPS) {
    const dist = Math.abs(dpr - step);
    if (dist < bestDist) {
      best = step;
      bestDist = dist;
    }
  }
  return best === 1 ? undefined : (best as 1.5 | 2);
}

/** Normalize a hostname string (strips protocol/path/port and lowercases). */
export function normalizeHostname(host: string): string {
  const trimmed = host.trim().toLowerCase();
  if (!trimmed) return "";
  if (trimmed.includes("://")) {
    try {
      return new URL(trimmed).hostname.toLowerCase();
    } catch {
      return "";
    }
  }
  return trimmed.replace(/\/.*$/, "").replace(/:\d+$/, "");
}

/**
 * Return `true` when `src` is an HTTP(S) URL hosted on `img.pixelvault.dev`
 * or one of the configured custom domains.
 */
export function isPixelVaultUrl(src: string, customDomains: readonly string[] = []): boolean {
  let parsed: URL;
  try {
    parsed = new URL(src);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (host === DEFAULT_CDN_HOST) return true;
  for (const domain of customDomains) {
    const normalized = normalizeHostname(domain);
    if (normalized && host === normalized) return true;
  }
  return false;
}

/**
 * Return `true` when a PixelVault URL carries an HMAC signature (`token` & `expires`).
 * Mutating query params on a signed URL invalidates its signature and returns `403`.
 */
export function isSignedPixelVaultUrl(src: string): boolean {
  try {
    const url = new URL(src);
    return url.searchParams.has("token") && url.searchParams.has("expires");
  } catch {
    return false;
  }
}

/** Return `true` when the URL targets an SVG or PDF asset that should not be raster-transformed. */
export function isNonTransformableAsset(src: string): boolean {
  try {
    const url = new URL(src);
    return NON_TRANSFORMABLE_EXTENSIONS.test(url.pathname);
  } catch {
    return NON_TRANSFORMABLE_EXTENSIONS.test(src);
  }
}

/**
 * Build a PixelVault CDN URL with edge transform query parameters.
 *
 * Signed URLs and SVG/PDF assets are returned unchanged so signatures are never
 * broken and non-raster assets are never mutated.
 */
export function buildPixelVaultUrl(
  src: string,
  transforms: PixelVaultTransformOptions = {},
  behavior: BuildUrlBehaviorOptions = {},
): string {
  if (!src) return src;

  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return src;
  }

  if (isSignedPixelVaultUrl(src) || isNonTransformableAsset(src)) {
    return src;
  }

  const snapDimensions = behavior.snapDimensions ?? true;
  const strictPresets = behavior.strictPresets ?? false;
  const p = url.searchParams;

  if (strictPresets) {
    if (transforms.size) {
      p.set("size", transforms.size);
    }
    return url.toString();
  }

  if (transforms.size) {
    p.set("size", transforms.size);
    p.delete("w");
    p.delete("h");
  } else {
    if (transforms.width !== undefined) {
      const w = snapDimensions ? snapDimension(transforms.width) : Math.round(transforms.width);
      if (w && w > 0) p.set("w", String(w));
    }
    if (transforms.height !== undefined) {
      const h = snapDimensions ? snapDimension(transforms.height) : Math.round(transforms.height);
      if (h && h > 0) p.set("h", String(h));
    }
  }

  if (transforms.fit) p.set("fit", transforms.fit);

  if (transforms.format) {
    const fmt = transforms.format === "jpeg" ? "jpg" : transforms.format;
    p.set("fmt", fmt);
    p.delete("format");
  }

  if (transforms.quality !== undefined) {
    const q = normalizeQuality(transforms.quality);
    if (q !== undefined) p.set("q", String(q));
  }

  if (transforms.dpr !== undefined) {
    const dpr = normalizeDpr(transforms.dpr);
    if (dpr !== undefined) p.set("dpr", String(dpr));
  }

  if (transforms.trim) p.set("trim", transforms.trim);
  if (transforms.anim === false) p.set("anim", "false");
  if (transforms.metadata) p.set("metadata", transforms.metadata);
  if (transforms.segment) p.set("segment", transforms.segment);
  if (transforms.background) p.set("background", transforms.background);
  if (transforms.gravity) p.set("gravity", transforms.gravity);
  if (transforms.zoom !== undefined && Number.isFinite(transforms.zoom)) {
    p.set("zoom", String(transforms.zoom));
  }
  if (transforms.blur !== undefined && Number.isFinite(transforms.blur) && transforms.blur > 0) {
    p.set("blur", String(transforms.blur));
  }
  if (transforms.sharpen !== undefined && Number.isFinite(transforms.sharpen) && transforms.sharpen > 0) {
    p.set("sharpen", String(transforms.sharpen));
  }
  if (transforms.rotate !== undefined && Number.isFinite(transforms.rotate)) {
    const normalized = ((Math.round(transforms.rotate / 90) * 90) % 360 + 360) % 360;
    if (normalized === 90 || normalized === 180 || normalized === 270) {
      p.set("rotate", String(normalized));
    }
  }
  if (transforms.flip) p.set("flip", transforms.flip);
  if (
    transforms.brightness !== undefined &&
    Number.isFinite(transforms.brightness) &&
    transforms.brightness > 0 &&
    transforms.brightness !== 1
  ) {
    p.set("brightness", String(transforms.brightness));
  }
  if (
    transforms.contrast !== undefined &&
    Number.isFinite(transforms.contrast) &&
    transforms.contrast > 0 &&
    transforms.contrast !== 1
  ) {
    p.set("contrast", String(transforms.contrast));
  }
  if (
    transforms.saturation !== undefined &&
    Number.isFinite(transforms.saturation) &&
    transforms.saturation >= 0 &&
    transforms.saturation !== 1
  ) {
    p.set("saturation", String(transforms.saturation));
  }

  if (transforms.tile) p.set("tile", transforms.tile);
  if (transforms.watermark) {
    p.set("watermark", transforms.watermark);
    if (transforms.watermarkPos) p.set("watermark_pos", transforms.watermarkPos);
    if (transforms.watermarkOpacity !== undefined && Number.isFinite(transforms.watermarkOpacity)) {
      p.set("watermark_opacity", String(transforms.watermarkOpacity));
    }
    if (transforms.watermarkWidth !== undefined && Number.isFinite(transforms.watermarkWidth)) {
      p.set("watermark_width", String(Math.round(transforms.watermarkWidth)));
    }
  }

  if (transforms.text) {
    p.set("text", transforms.text);
    if (transforms.textColor) p.set("text_color", transforms.textColor);
    if (transforms.textSize !== undefined && Number.isFinite(transforms.textSize)) {
      p.set("text_size", String(Math.round(transforms.textSize)));
    }
    if (transforms.textPos) p.set("text_pos", transforms.textPos);
    if (transforms.textOpacity !== undefined && Number.isFinite(transforms.textOpacity)) {
      p.set("text_opacity", String(transforms.textOpacity));
    }
  }

  return url.toString();
}

export interface BuildSrcSetOptions extends BuildUrlBehaviorOptions {
  /** Candidate widths in pixels. Snapped and deduplicated against `ALLOWED_DIMENSIONS`. */
  widths?: readonly number[];
  /** Optional aspect ratio (`width / height`) to scale `height` proportionally across srcset entries. */
  aspectRatio?: number;
}

/**
 * Generate a deduplicated HTML `srcset` attribute string aligned to PixelVault's
 * dimension whitelist. Returns `undefined` for signed URLs, SVGs/PDFs, or when
 * a fixed `size` preset is requested.
 */
export function buildPixelVaultSrcSet(
  src: string,
  transforms: PixelVaultTransformOptions = {},
  options: BuildSrcSetOptions = {},
): string | undefined {
  if (!src || isSignedPixelVaultUrl(src) || isNonTransformableAsset(src)) {
    return undefined;
  }
  if (transforms.size || options.strictPresets) {
    return undefined;
  }

  const snapDimensions = options.snapDimensions ?? true;
  const rawWidths = options.widths && options.widths.length > 0
    ? options.widths
    : DEFAULT_RESPONSIVE_WIDTHS;

  const uniqueWidths = new Set<number>();
  for (const w of rawWidths) {
    const resolved = snapDimensions ? snapDimension(w) : Math.round(w);
    if (resolved && resolved > 0) uniqueWidths.add(resolved);
  }

  const sorted = Array.from(uniqueWidths).sort((a, b) => a - b);
  if (sorted.length === 0) return undefined;

  const ratio =
    options.aspectRatio && Number.isFinite(options.aspectRatio) && options.aspectRatio > 0
      ? options.aspectRatio
      : transforms.width && transforms.height && transforms.width > 0 && transforms.height > 0
        ? transforms.width / transforms.height
        : undefined;

  return sorted
    .map((w) => {
      const entryTransforms: PixelVaultTransformOptions = {
        ...transforms,
        width: w,
        height: ratio && transforms.height !== undefined ? Math.round(w / ratio) : undefined,
      };
      const entryUrl = buildPixelVaultUrl(src, entryTransforms, { snapDimensions });
      return `${entryUrl} ${w}w`;
    })
    .join(", ");
}
