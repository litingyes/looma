---
title: Vite+ compatibility
description: Compatibility notes for Vite 8.4 and Vite+ 1.8.
section: development
order: 40
---

# Phase 0: Vite+ / TanStack Start compatibility

## Result

The app runs on **Vite 8.4** for dev/build. **Vite+ 1.8** is used for `vp check`, `vp lint`, and `vp fmt`.

## What failed

Aligning `vite` to `@voidzero-dev/vite-plus-core@8.3.8001` (the Vite+ 1.8 core) makes `vp dev` fail:

```text
error when starting dev server:
Error: cannot install vite dev server middleware for TanStack Start
since the SSR environment is not a RunnableDevEnvironment
```

Without the middleware opt-in, the same Vite+ core returns `404 Not Found` for the app; TanStack Start's dev middleware is never installed. This reproduces with:

- `vite-plus` 1.8.0 / core 8.3.8001 (Vite 8.3.8)
- `@tanstack/react-start` 1.170.0
- `@tanstack/start-plugin-core` 1.173.0

Vite 8.4.0 + the same TanStack Start versions work normally.

## Decision

For v0.1, keep the product unblocked:

- `pnpm dev` / `pnpm build` → Vite 8.4
- `vp check` / `vp lint` / `vp fmt` → Vite+ 1.8

Revisit when TanStack Start supports Vite+ core's dev environment. Do not patch `node_modules` or fork the plugin for v0.1.

## Reproduce

```bash
# add override
# overrides:
#   vite@*: npm:@voidzero-dev/vite-plus-core@8.3.8001
pnpm install
vp dev --port 3002
curl -I http://localhost:3002/
```
