---
type: package guide
title: Simulator presentation components
description: Build and exercise data-independent components separately from the engine and private app.
---

# Simulator presentation components

Use `yarn --cwd ui install --frozen-lockfile`, then `yarn --cwd ui dev`, `yarn --cwd ui test`, or `yarn --cwd ui build` from the repository root. The workshop uses synthetic interaction text and no external services.

The workshop exercises the live and replay board shells, hand and resolution portals, command slots, dialogs, and the action rail with synthetic labels. It does not replace the production app or publish a package. Follow the [UI migration plan](../docs/ui-migration.md) for host integration. The rules engine has no dependency on this directory.

## Local package rehearsal

From a clean exact Git commit with the frozen install, a temporary directory outside the repository, and a Git version that supports `archive --mtime`, run `node ui/scripts/pack-rehearsal.mjs <new-output.tgz>`. It rebuilds the renderer, fixes archive metadata, and records the source commit and SHA-256. The output directory must support hard links for atomic publication. Re-running in the same toolchain with a new filename should print the same SHA-256. The tarball contains the ESM renderer, TypeScript declarations, layout CSS, this guide and the MIT license; it excludes the demo, source fixtures, registry and any host asset or configuration. React and React DOM are peers so the app and the package share one context.

In the host entrypoint load `@open-tcgs/ui/layout.css` once. For Tailwind CSS v4, add `@source '<relative path to node_modules>/@open-tcgs/ui/dist-lib/index.js';` to the host stylesheet so its own Tailwind build generates the renderer's utilities alongside the app's theme. The package exports layout CSS but intentionally does not add a second Tailwind preflight or theme.

Applications that own their controller and existing resolution hooks should use the shell, main field and portal exports under a single shared `ResolutionPortalProvider`. For overlapping resolution prompts, mount every `OverlaySurface` under the same board frame. The unframed fallback supports one resolution surface at a time. The all-in-one `BoardSurface` is useful for simple hosts with no pre-existing portal provider. Read public opponent counts and already authorized display fields in the host; pass views and callbacks, never the opponent's private state.

Building and packing locally does not publish the UI or change any engine version. Pin a reviewed exact artifact before connecting a hosted preview.
