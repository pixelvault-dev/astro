import type { ExternalImageService, ImageMetadata, ImageTransform } from "astro";
import {
  buildPixelVaultUrl,
  isNonTransformableAsset,
  isPixelVaultUrl,
  isSignedPixelVaultUrl,
  normalizeDpr,
  normalizeQuality,
  snapDimension,
  type PixelVaultFit,
  type PixelVaultFlip,
  type PixelVaultFormat,
  type PixelVaultGravity,
  type PixelVaultMetadata,
  type PixelVaultOverlayPosition,
  type PixelVaultPreset,
  type PixelVaultQuality,
  type PixelVaultTransformOptions,
  type PixelVaultTrim,
} from "./url.js";

export interface PixelVaultImageServiceConfig {
  /** Additional custom domains mapped to PixelVault projects (e.g. `["cdn.example.com"]`). */
  domains?: string[];
  /** Default output format when `<Image>` does not specify one. Defaults to `"auto"`. */
  defaultFormat?: PixelVaultFormat;
  /** Default quality when `<Image>` does not specify one. */
  defaultQuality?: PixelVaultQuality;
  /** Snap widths/heights up to PixelVault's discrete whitelist. Defaults to `true`. */
  snapWidths?: boolean;
  /** Emit only `?size=<preset>` transforms (for `strict_transforms` projects). Defaults to `false`. */
  strictPresets?: boolean;
}

const PIXELVAULT_FIT_SET = new Set<string>(["scale-down", "contain", "cover", "crop", "pad"]);
const PIXELVAULT_FORMAT_SET = new Set<string>(["auto", "webp", "avif", "jpg", "jpeg", "png"]);
const PIXELVAULT_GRAVITY_SET = new Set<string>(["auto", "face", "left", "right", "top", "bottom"]);
const COORD_GRAVITY_RE = /^(?:0(?:\.\d+)?|1(?:\.0+)?)x(?:0(?:\.\d+)?|1(?:\.0+)?)$/;

const ASTRO_QUALITY_MAP: Record<string, PixelVaultQuality> = {
  low: 60,
  mid: 75,
  high: 85,
  max: 85,
  auto: "auto",
};

const STRIPPED_HTML_ATTRS = new Set([
  "src",
  "width",
  "height",
  "format",
  "quality",
  "densities",
  "widths",
  "formats",
  "layout",
  "priority",
  "fit",
  "position",
  "background",
  "inferSize",
  // PixelVault-specific transform props
  "size",
  "dpr",
  "trim",
  "anim",
  "metadata",
  "segment",
  "gravity",
  "zoom",
  "blur",
  "sharpen",
  "rotate",
  "flip",
  "brightness",
  "contrast",
  "saturation",
  "tile",
  "watermark",
  "watermarkPos",
  "watermarkOpacity",
  "watermarkWidth",
  "text",
  "textColor",
  "textSize",
  "textPos",
  "textOpacity",
]);

function isImageMetadata(src: ImageTransform["src"]): src is ImageMetadata {
  return typeof src === "object" && src !== null && "src" in src && typeof src.src === "string";
}

function mapFit(fit: unknown): PixelVaultFit | undefined {
  if (typeof fit !== "string") return undefined;
  if (PIXELVAULT_FIT_SET.has(fit)) return fit as PixelVaultFit;
  if (fit === "fill") return "cover";
  return undefined;
}

function mapFormat(format: unknown, fallback?: PixelVaultFormat): PixelVaultFormat | undefined {
  if (typeof format === "string") {
    const lower = format.toLowerCase();
    if (PIXELVAULT_FORMAT_SET.has(lower)) return lower as PixelVaultFormat;
  }
  return fallback;
}

function mapQuality(quality: unknown, fallback?: PixelVaultQuality): PixelVaultQuality | undefined {
  if (quality === undefined || quality === null) return fallback;
  if (typeof quality === "string") {
    const mapped = ASTRO_QUALITY_MAP[quality.toLowerCase()];
    if (mapped !== undefined) return mapped;
    const numeric = Number(quality);
    if (Number.isFinite(numeric)) return normalizeQuality(numeric);
    return fallback;
  }
  if (typeof quality === "number") {
    return normalizeQuality(quality);
  }
  return fallback;
}

function mapPositionToGravity(position: unknown): PixelVaultGravity | undefined {
  if (typeof position !== "string") return undefined;
  const lower = position.trim().toLowerCase();
  if (PIXELVAULT_GRAVITY_SET.has(lower)) return lower as PixelVaultGravity;
  if (COORD_GRAVITY_RE.test(lower)) return lower as PixelVaultGravity;
  return undefined;
}

function getTargetDimensions(options: ImageTransform): {
  targetWidth?: number;
  targetHeight?: number;
} {
  let targetWidth = typeof options.width === "number" ? options.width : undefined;
  let targetHeight = typeof options.height === "number" ? options.height : undefined;

  if (isImageMetadata(options.src)) {
    const aspectRatio = options.src.width / options.src.height;
    if (targetHeight && !targetWidth) {
      targetWidth = Math.round(targetHeight * aspectRatio);
    } else if (targetWidth && !targetHeight) {
      targetHeight = Math.round(targetWidth / aspectRatio);
    } else if (!targetWidth && !targetHeight) {
      targetWidth = options.src.width;
      targetHeight = options.src.height;
    }
  }

  return { targetWidth, targetHeight };
}

function extractTransforms(
  options: ImageTransform,
  config: PixelVaultImageServiceConfig,
): PixelVaultTransformOptions {
  const fit = mapFit(options.fit);
  const isBoxFit =
    fit === "cover" || fit === "crop" || fit === "contain" || fit === "pad";
  const gravity =
    mapPositionToGravity(options.gravity) ??
    (fit === "cover" || fit === "crop" ? mapPositionToGravity(options.position) : undefined);

  const width = typeof options.width === "number" ? options.width : undefined;
  const height = typeof options.height === "number" ? options.height : undefined;

  const transforms: PixelVaultTransformOptions = {
    size: typeof options.size === "string" ? (options.size as PixelVaultPreset) : undefined,
    width,
    height: isBoxFit || width === undefined ? height : undefined,
    fit,
    format: mapFormat(options.format, config.defaultFormat ?? "auto"),
    quality: mapQuality(options.quality, config.defaultQuality),
    dpr: typeof options.dpr === "number" ? options.dpr : undefined,
    trim: options.trim === "border" || options.trim === "auto" ? (options.trim as PixelVaultTrim) : undefined,
    anim: typeof options.anim === "boolean" ? options.anim : undefined,
    metadata:
      options.metadata === "none" || options.metadata === "copyright" || options.metadata === "keep"
        ? (options.metadata as PixelVaultMetadata)
        : undefined,
    segment: options.segment === "foreground" ? "foreground" : undefined,
    background: typeof options.background === "string" ? options.background : undefined,
    gravity,
    zoom: typeof options.zoom === "number" ? options.zoom : undefined,
    blur: typeof options.blur === "number" ? options.blur : undefined,
    sharpen: typeof options.sharpen === "number" ? options.sharpen : undefined,
    rotate: typeof options.rotate === "number" ? options.rotate : undefined,
    flip: options.flip === "h" || options.flip === "v" || options.flip === "hv" ? (options.flip as PixelVaultFlip) : undefined,
    brightness: typeof options.brightness === "number" ? options.brightness : undefined,
    contrast: typeof options.contrast === "number" ? options.contrast : undefined,
    saturation: typeof options.saturation === "number" ? options.saturation : undefined,
    tile: typeof options.tile === "string" ? options.tile : undefined,
    watermark: typeof options.watermark === "string" ? options.watermark : undefined,
    watermarkPos: typeof options.watermarkPos === "string" ? (options.watermarkPos as PixelVaultOverlayPosition) : undefined,
    watermarkOpacity: typeof options.watermarkOpacity === "number" ? options.watermarkOpacity : undefined,
    watermarkWidth: typeof options.watermarkWidth === "number" ? options.watermarkWidth : undefined,
    text: typeof options.text === "string" ? options.text : undefined,
    textColor: typeof options.textColor === "string" ? options.textColor : undefined,
    textSize: typeof options.textSize === "number" ? options.textSize : undefined,
    textPos: typeof options.textPos === "string" ? (options.textPos as PixelVaultOverlayPosition) : undefined,
    textOpacity: typeof options.textOpacity === "number" ? options.textOpacity : undefined,
  };

  return transforms;
}

function isTransformableRemotePixelVault(
  src: ImageTransform["src"],
  config: PixelVaultImageServiceConfig,
): src is string {
  if (typeof src !== "string") return false;
  if (!isPixelVaultUrl(src, config.domains)) return false;
  if (isSignedPixelVaultUrl(src) || isNonTransformableAsset(src)) return false;
  return true;
}

const pixelvaultImageService: ExternalImageService<PixelVaultImageServiceConfig> = {
  validateOptions(options, imageConfig) {
    const config = imageConfig.service.config ?? {};
    const validated: ImageTransform = { ...options };

    if (typeof validated.width === "number") {
      validated.width = Math.round(validated.width);
    }
    if (typeof validated.height === "number") {
      validated.height = Math.round(validated.height);
    }

    if (isTransformableRemotePixelVault(validated.src, config) && !validated.format) {
      validated.format = config.defaultFormat ?? "auto";
    }

    return validated;
  },

  getURL(options, imageConfig) {
    if (isImageMetadata(options.src)) {
      return options.src.src;
    }

    const config = imageConfig.service.config ?? {};
    if (!isTransformableRemotePixelVault(options.src, config)) {
      return options.src;
    }

    const transforms = extractTransforms(options, config);
    return buildPixelVaultUrl(options.src, transforms, {
      snapDimensions: config.snapWidths ?? true,
      strictPresets: config.strictPresets ?? false,
    });
  },

  getSrcSet(options, imageConfig) {
    const config = imageConfig.service.config ?? {};
    if (!isTransformableRemotePixelVault(options.src, config)) {
      return [];
    }
    if (options.size || config.strictPresets) {
      return [];
    }

    const snapWidths = config.snapWidths ?? true;
    const { targetWidth, targetHeight } = getTargetDimensions(options);
    const aspectRatio =
      targetWidth && targetHeight && targetWidth > 0 && targetHeight > 0
        ? targetWidth / targetHeight
        : undefined;

    const { width: _w, height: _h, widths, densities, ...rest } = options;

    if (densities && densities.length > 0 && targetWidth) {
      const parsedDensities = densities
        .map((d) => (typeof d === "number" ? d : Number.parseFloat(d)))
        .filter((d) => Number.isFinite(d) && d > 0)
        .sort((a, b) => a - b);

      const seenDescriptors = new Set<string>();
      const result = [];
      for (const density of parsedDensities) {
        const descriptor = `${density}x`;
        if (seenDescriptors.has(descriptor)) continue;
        seenDescriptors.add(descriptor);

        const dpr = normalizeDpr(density);
        if (dpr !== undefined || density === 1) {
          result.push({
            descriptor,
            transform: {
              ...rest,
              width: targetWidth,
              height: targetHeight,
              ...(dpr !== undefined ? { dpr } : {}),
            },
          });
        } else {
          const scaledWidth = Math.round(targetWidth * density);
          result.push({
            descriptor,
            transform: {
              ...rest,
              width: snapWidths ? (snapDimension(scaledWidth) ?? scaledWidth) : scaledWidth,
              height: aspectRatio ? Math.round(scaledWidth / aspectRatio) : undefined,
            },
          });
        }
      }
      return result;
    }

    if (widths && widths.length > 0) {
      const uniqueWidths = new Set<number>();
      for (const w of widths) {
        if (!Number.isFinite(w) || w <= 0) continue;
        const resolved = snapWidths ? snapDimension(w) : Math.round(w);
        if (resolved && resolved > 0) uniqueWidths.add(resolved);
      }

      const sorted = Array.from(uniqueWidths).sort((a, b) => a - b);
      return sorted.map((width) => ({
        descriptor: `${width}w`,
        transform: {
          ...rest,
          width,
          height: aspectRatio && options.height !== undefined ? Math.round(width / aspectRatio) : undefined,
        },
      }));
    }

    return [];
  },

  getHTMLAttributes(options) {
    const { targetWidth, targetHeight } = getTargetDimensions(options);
    const attributes: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(options)) {
      if (!STRIPPED_HTML_ATTRS.has(key) && value !== undefined) {
        attributes[key] = value;
      }
    }

    if (targetWidth !== undefined) attributes.width = targetWidth;
    if (targetHeight !== undefined) attributes.height = targetHeight;

    if (options.priority) {
      attributes.loading = attributes.loading ?? "eager";
      attributes.decoding = attributes.decoding ?? "sync";
      attributes.fetchpriority = attributes.fetchpriority ?? "high";
    } else {
      attributes.loading = attributes.loading ?? "lazy";
      attributes.decoding = attributes.decoding ?? "async";
    }

    return attributes;
  },
};

export default pixelvaultImageService;
