---
title: Vite+ 兼容性
description: Vite 8.4 与 Vite+ 1.8 的兼容性记录。
section: development
order: 40
---

# Phase 0：Vite+ / TanStack Start 兼容性

## 结论

应用的 dev/build 运行在 **Vite 8.4** 上；`vp check`、`vp lint` 和 `vp fmt` 使用 **Vite+ 1.8**。

## 失败原因

把 `vite` 对齐到 `@voidzero-dev/vite-plus-core@8.3.8001`（Vite+ 1.8 的核心）后，`vp dev` 启动失败：

```text
error when starting dev server:
Error: cannot install vite dev server middleware for TanStack Start
since the SSR environment is not a RunnableDevEnvironment
```

如果不显式开启 middleware，同一个 Vite+ 核心会对应用返回 `404 Not Found`；TanStack Start 的 dev middleware 从未安装。以下组合可以复现：

- `vite-plus` 1.8.0 / core 8.3.8001（Vite 8.3.8）
- `@tanstack/react-start` 1.170.0
- `@tanstack/start-plugin-core` 1.173.0

Vite 8.4.0 + 相同的 TanStack Start 版本可以正常工作。

## 决定

v0.1 先保证产品可以继续开发：

- `pnpm dev` / `pnpm build` → Vite 8.4
- `vp check` / `vp lint` / `vp fmt` → Vite+ 1.8

等 TanStack Start 支持 Vite+ core 的 dev environment 后再重新评估。v0.1 不 patch `node_modules`，也不 fork 插件。

## 复现

```bash
# 添加 override
# overrides:
#   vite@*: npm:@voidzero-dev/vite-plus-core@8.3.8001
pnpm install
vp dev --port 3002
curl -I http://localhost:3002/
```
