import { describe, expect, it, vi } from "vitest";
import { pixelvault } from "./integration.js";

describe("pixelvault Astro integration", () => {
  it("registers img.pixelvault.dev, custom domains, and the image service by default", () => {
    const integration = pixelvault({
      domains: ["https://CDN.example.com/", "cdn.example.com", "img.pixelvault.dev"],
      defaultFormat: "webp",
      defaultQuality: 75,
    });

    const updateConfig = vi.fn();
    const logger = { info: vi.fn() } as any;

    integration.hooks["astro:config:setup"]!({
      updateConfig,
      logger,
    } as any);

    expect(updateConfig).toHaveBeenCalledTimes(1);
    expect(updateConfig).toHaveBeenCalledWith({
      image: {
        domains: ["img.pixelvault.dev", "cdn.example.com"],
        service: {
          entrypoint: "@pixelvault-dev/astro/image-service",
          config: {
            domains: ["cdn.example.com"],
            defaultFormat: "webp",
            defaultQuality: 75,
            snapWidths: true,
            strictPresets: false,
          },
        },
      },
    });
  });

  it("skips registering image.service when imageService is false", () => {
    const integration = pixelvault({
      domains: ["media.example.com"],
      imageService: false,
    });

    const updateConfig = vi.fn();
    const logger = { info: vi.fn() } as any;

    integration.hooks["astro:config:setup"]!({
      updateConfig,
      logger,
    } as any);

    expect(updateConfig).toHaveBeenCalledWith({
      image: {
        domains: ["img.pixelvault.dev", "media.example.com"],
      },
    });
  });
});
