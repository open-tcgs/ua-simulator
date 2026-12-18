---
type: package guide
title: Simulator presentation components
description: Build and exercise data-independent components separately from the engine and private app.
---

# Simulator presentation components

Use `yarn --cwd ui install --frozen-lockfile`, then `yarn --cwd ui dev`, `yarn --cwd ui test`, or `yarn --cwd ui build` from the repository root. The workshop uses synthetic interaction text and no external services.

The workshop exercises the live and replay board shells, hand and resolution portals, command slots, dialogs, and the action rail with synthetic labels. It does not replace the production app or publish a package. Follow the [UI migration plan](../docs/ui-migration.md) for host integration. The rules engine has no dependency on this directory.
