# Changelog

All notable changes to `@pixelvault-dev/astro` are documented in this file.

## 0.1.1 — 2026-12-04

- Update package metadata: set `homepage` to `https://pixelvault.dev/docs/astro/`, point `repository` and `bugs` to `pixelvault-dev/astro`.
- Add `@types/node` to `devDependencies` for standalone builds.

## 0.1.0 — 2026-11-27

Initial public release:

- **`<PixelVaultImage />`** Astro component with automatic `fmt=auto`, discrete width-snapped `srcset`, `priority` loading support, and typed props for all PixelVault edge transforms (`size` presets, background removal, face-aware crop, effects, watermarks, text overlays).
- **Astro Image Service & Integration (`pixelvault()`)** registering `img.pixelvault.dev` (plus custom domains) and offloading `<Image />`, `<Picture />`, and `getImage()` to PixelVault's edge while passing local assets, non-PixelVault URLs, signed URLs, and SVGs through untouched.
- **Content Layer Loaders** (`pixelvaultLoader`, `pixelvaultImagesLoader`, `pixelvaultVideosLoader`, `pixelvaultAudioLoader`) with pagination, filters, digest caching, and stale-entry pruning.
- **URL helpers** (`buildPixelVaultUrl`, `buildPixelVaultSrcSet`, `snapDimension`, `isPixelVaultUrl`, `isSignedPixelVaultUrl`, `isNonTransformableAsset`).
