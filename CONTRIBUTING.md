---
type: contributor guide
title: Contributing to the simulator
description: Set up standalone checks and keep source changes separate from private content.
---

# Contributing

Use Node 22.x (22.13 or later) or Node 24+ and Yarn Classic. Open focused changes from a topic branch. Include a short description, test results, and a screenshot for visible UI changes.

- **Rules engine:** From the repository root, run `yarn install --frozen-lockfile` and `yarn verify`. For a rules fix, reproduce the issue through the rules entry point and add focused coverage. See the [engine guide](README.md).
- **Presentation components:** Run `yarn --cwd ui install --frozen-lockfile`, `yarn --cwd ui test`, and `yarn --cwd ui build`. Use `yarn --cwd ui dev` to try the components in a standalone browser workshop. Keep real card data, decks, artwork, branded media, deployment settings and credentials out of the workshop. Build examples with synthetic data.
- **Changes spanning both:** Verify the combined change at the relevant app entry point too. Passing a standalone workshop test does not establish compatibility with the full application.

The [MIT license](LICENSE) applies to the repository's software, not to third-party assets or intellectual property. Do not add a third-party dependency or asset unless its terms permit the intended use and required notices are preserved.
