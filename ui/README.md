---
type: package guide
title: Simulator presentation components
description: Build and exercise data-independent components separately from the engine and private app.
---

# Simulator presentation components

Use `yarn --cwd ui install --frozen-lockfile`, then `yarn --cwd ui dev`, `yarn --cwd ui test`, or `yarn --cwd ui build` from the repository root. The workshop uses synthetic interaction text and no external services.

This initial slice brings over the reusable dialogs, controls and Action Rail from the app. It does not replace the production app or publish a package. The rules engine has no dependency on this directory.
