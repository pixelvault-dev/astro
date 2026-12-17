# @pixelvault-dev/astro

[![npm version](https://img.shields.io/npm/v/@pixelvault-dev/astro)](https://www.npmjs.com/package/@pixelvault-dev/astro)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

Official Astro integration for [PixelVault](https://pixelvault.dev), the [image hosting API](https://pixelvault.dev/image-hosting-api/) for developers and AI agents:

1. **`<PixelVaultImage />`** — typed Astro component with responsive `srcset` aligned to PixelVault's dimension whitelist and full support for all edge transforms (`size` presets, `segment`, `gravity="face"`, effects, watermarks, text overlays).
2. **Astro Image Service (`ExternalImageService`)** — lets Astro's built-in `<Image />`, `<Picture />`, and `getImage()` offload resizing and AVIF/WebP negotiation to `img.pixelvault.dev` (or your custom domain) with zero build-time Sharp processing.
3. **Content Layer Loader (`pixelvaultLoader`)** — syncs images, videos, or audio from your PixelVault project into a typed Astro Content Collection at build time.

Works with **Astro 5 and Astro 6**. Zero runtime dependencies.

## Install

```bash
npm install @pixelvault-dev/astro
```

---

## 1. `<PixelVaultImage />` component

Use `<PixelVaultImage />` anywhere — even without registering the Astro integration (so you can keep Astro's default Sharp pipeline for local files if you prefer).

```astro
---
import PixelVaultImage from "@pixelvault-dev/astro/PixelVaultImage.astro";
---

<!-- Responsive image with automatic WebP/AVIF negotiation -->
<PixelVaultImage
  src="https://img.pixelvault.dev/proj_xyz/img_abc.jpg"
  width={800}
  height={450}
  widths={[400, 800, 1200]}
  sizes="(max-width: 800px) 100vw, 800px"
  alt="Product screenshot"
/>

<!-- Portrait cut-out with face-aware crop and background removal -->
<PixelVaultImage
  src="https://img.pixelvault.dev/proj_xyz/img_portrait.jpg"
  width={400}
  height={400}
  fit="cover"
  gravity="face"
  zoom={0.7}
  segment="foreground"
  background="white"
  priority
  alt="Team member"
/>

<!-- Named built-in or custom preset -->
<PixelVaultImage
  src="https://img.pixelvault.dev/proj_xyz/img_hero.jpg"
  size="social"
  alt="Blog hero"
/>
```

Signed URLs (`?token=…&expires=…`), SVGs, and PDFs are passed through untouched so signatures are never invalidated.

---

## 2. Astro Image Service integration

Register `pixelvault()` in `astro.config.mjs` to allow `img.pixelvault.dev` (plus any custom domains) and offload `<Image />` / `<Picture />` / `getImage()` to PixelVault's edge:

```js
// astro.config.mjs
import { defineConfig } from "astro/config";
import pixelvault from "@pixelvault-dev/astro";

export default defineConfig({
  integrations: [
    pixelvault({
      // Optional custom domains attached to your PixelVault projects:
      domains: ["cdn.example.com"],
      // Default format when <Image> omits `format` (default: "auto"):
      defaultFormat: "auto",
      // Set to false if you want to keep Sharp for local assets and only
      // configure remote image domains + use <PixelVaultImage />:
      imageService: true,
    }),
  ],
});
```

Then use Astro's standard `<Image />`:

```astro
---
import { Image } from "astro:assets";
---

<Image
  src="https://img.pixelvault.dev/proj_xyz/img_abc.jpg"
  width={800}
  height={450}
  widths={[400, 800, 1600]}
  sizes="(max-width: 800px) 100vw, 800px"
  alt="Hosted on PixelVault"
/>
```

Requested `widths` are snapped up and deduplicated against PixelVault's discrete dimension whitelist (`16`–`4000`), keeping your edge cache hit rate high and avoiding redundant unique transforms. Local ESM-imported images, non-PixelVault remote URLs, signed URLs, and SVGs pass through untouched.

---

## 3. Content Layer loader (`pixelvaultLoader`)

Pull images, videos, or audio from PixelVault into an Astro Content Collection at build time. Reads `PIXELVAULT_API_KEY` from the environment by default.

```ts
// src/content.config.ts
import { defineCollection } from "astro:content";
import { pixelvaultImagesLoader } from "@pixelvault-dev/astro/loader";

const gallery = defineCollection({
  loader: pixelvaultImagesLoader({
    folder: "portfolio",
    kind: "image",
    // Optional filters: collectionId, tag, q, metadata, maxItems
  }),
});

export const collections = { gallery };
```

Render your collection with `<PixelVaultImage />`:

```astro
---
import { getCollection } from "astro:content";
import PixelVaultImage from "@pixelvault-dev/astro/PixelVaultImage.astro";

const photos = await getCollection("gallery");
---

{photos.map(({ data }) => (
  <PixelVaultImage
    src={data.branded_url ?? data.url}
    width={data.width ?? 800}
    height={data.height ?? 600}
    widths={[400, 800, 1200]}
    sizes="(max-width: 768px) 100vw, 33vw"
    alt={data.description?.alt ?? data.filename ?? ""}
  />
))}
```

For videos and audio, use `pixelvaultVideosLoader()` or `pixelvaultAudioLoader()` (or `pixelvaultLoader({ resource: "videos" | "audio" | "images" })`).

---

## URL helpers

The low-level helpers are exported from the root entrypoint for Open Graph meta tags, RSS feeds, or custom components:

```ts
import { buildPixelVaultUrl, buildPixelVaultSrcSet } from "@pixelvault-dev/astro";

const ogImage = buildPixelVaultUrl(heroUrl, { size: "social", format: "auto" });
const srcset = buildPixelVaultSrcSet(heroUrl, { format: "auto" }, { widths: [400, 800, 1200] });
```

## Documentation & Links

- [Astro integration docs](https://pixelvault.dev/docs/astro/)
- [Image transforms reference](https://pixelvault.dev/docs/transforms/)
- [Contributing](./CONTRIBUTING.md)
- [Changelog](./CHANGELOG.md)

## License

[MIT](./LICENSE) © PixelVault
