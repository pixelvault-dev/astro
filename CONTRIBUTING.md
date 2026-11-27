# Contributing to `@pixelvault-dev/astro`

Contributions, bug reports, and feature requests are welcome.

## Local development

```bash
npm install
npm run typecheck
npm test
npm run build
```

## Guidelines

- Keep runtime dependencies at zero (`astro >= 5.0.0` is a peer dependency).
- Preserve compatibility with both Astro 5 and Astro 6.
- Never mutate signed PixelVault URLs (`?token=…&expires=…`), SVGs, or PDFs.
- Add or update unit tests in `src/*.test.ts` for behavioral changes.

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](./LICENSE).
