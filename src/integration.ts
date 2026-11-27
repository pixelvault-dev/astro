import type { AstroIntegration } from "astro";
import {
  DEFAULT_CDN_HOST,
  normalizeHostname,
  type PixelVaultFormat,
  type PixelVaultQuality,
} from "./url.js";
import type { PixelVaultImageServiceConfig } from "./image-service.js";

export interface PixelVaultIntegrationOptions {
  /**
   * Custom domains connected to your PixelVault projects (e.g. `["cdn.example.com"]`).
   * `img.pixelvault.dev` is always included automatically.
   */
  domains?: string[];
  /**
   * Register PixelVault's `ExternalImageService` as Astro's `image.service` so
   * `<Image>` / `<Picture>` / `getImage()` offload resizing to PixelVault's edge.
   *
   * Set to `false` if you want to keep Astro's default Sharp image service for
   * local files and only use `<PixelVaultImage>` + `pixelvaultLoader`.
   *
   * Defaults to `true`.
   */
  imageService?: boolean;
  /** Default output format for Astro `<Image>` transforms. Defaults to `"auto"`. */
  defaultFormat?: PixelVaultFormat;
  /** Default quality for Astro `<Image>` transforms. */
  defaultQuality?: PixelVaultQuality;
  /** Snap requested widths/heights up to PixelVault's discrete whitelist. Defaults to `true`. */
  snapWidths?: boolean;
  /**
   * Enable when your PixelVault project has `strict_transforms` turned on.
   * Only named `?size=<preset>` transforms are emitted. Defaults to `false`.
   */
  strictPresets?: boolean;
}

/**
 * Astro integration for PixelVault.
 *
 * Adds `img.pixelvault.dev` (plus any configured custom domains) to Astro's
 * allowed remote image domains and optionally registers PixelVault's
 * `ExternalImageService` for `<Image>` / `<Picture>` / `getImage()`.
 */
export function pixelvault(options: PixelVaultIntegrationOptions = {}): AstroIntegration {
  const customDomains = Array.from(
    new Set(
      (options.domains ?? [])
        .map(normalizeHostname)
        .filter((d) => d.length > 0 && d !== DEFAULT_CDN_HOST),
    ),
  );
  const allDomains = [DEFAULT_CDN_HOST, ...customDomains];
  const enableImageService = options.imageService ?? true;

  return {
    name: "@pixelvault-dev/astro",
    hooks: {
      "astro:config:setup": ({ updateConfig, logger }) => {
        const serviceConfig: PixelVaultImageServiceConfig = {
          domains: customDomains,
          defaultFormat: options.defaultFormat ?? "auto",
          defaultQuality: options.defaultQuality,
          snapWidths: options.snapWidths ?? true,
          strictPresets: options.strictPresets ?? false,
        };

        updateConfig({
          image: {
            domains: allDomains,
            ...(enableImageService
              ? {
                  service: {
                    entrypoint: "@pixelvault-dev/astro/image-service",
                    config: serviceConfig,
                  },
                }
              : {}),
          },
        });

        if (enableImageService) {
          logger.info(
            `Configured PixelVault image service for ${allDomains.join(", ")}`,
          );
        } else {
          logger.info(
            `Configured PixelVault remote image domains: ${allDomains.join(", ")}`,
          );
        }
      },
    },
  };
}
