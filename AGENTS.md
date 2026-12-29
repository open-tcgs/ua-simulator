# Engine development

This repository contains the standalone Union Arena rules engine and shared
schemas. It also runs as a Git submodule in a consuming application.

## Start work

- Run `git status --short --branch` here. A submodule often starts at a detached
  commit. Create a topic branch from that commit before editing. Preserve local
  changes and any unpublished commits. Never force a checkout or reset a child
  to match its parent.
- Use Node 22.x (22.13 or later) or Node 24+ and Yarn Classic. From this directory run
  `yarn install --frozen-lockfile`. Do not depend on packages hoisted from a host.
- When nested, read the host's agent guidance too. Use
  `git rev-parse --show-superproject-working-tree` to locate it. Keep host
  code, data, credentials and private workflow files outside this repository.

When the parent provides `yarn engine:dev <new-branch>`, run it from the
parent root for a fresh topic. To resume, inspect the child and switch to
your existing child branch. Read the parent's engine change skill if present.

## Change and verify

- Rules and runtime utilities live under `src/game/`. Shared Zod schemas live
  under `src/types/`. Define contracts once in their owning modules. Import types
  directly from those modules. Preserve public runtime barrels and the package
  export map. Keep UI, registries, training and server dependencies out.
- For a behavior change, add focused Vitest regression coverage alongside the
  implementation. Check resolution, targeting, pending choices, replay and
  hidden information where applicable. Update schemas and behavior together.
- The engine owns [the digest](docs/ENGINE_DIGEST.md) and the generated
  [capabilities](capabilities/ENGINE_CAPABILITIES.json). When a mechanic
  changes, update the digest and any execution patterns in
  `scripts/generate-capabilities.ts`. Run `yarn generate-capabilities` and
  include the generated file in the same engine commit. Never hand-edit it.
- Run `yarn vitest run <test-file>` for focused tests and `yarn verify` before
  submitting. Verification runs `yarn lint` on `src/game`, then checks
  capabilities, types, tests, the build and export contracts.
  Never edit generated `dist/` files to fix a build.

## Deliver

Follow the [review comment guide](docs/review-comments.md) for PR feedback.

Commit and push the engine branch first. Open a separate engine PR.
When nested, run the host checks, including deck regressions, against your
local source. Report engine and host verification separately. Do not publish
packages or change deployment pins as a side effect of testing.

Follow the [release numbering policy](README.md#private-releases). After a
successful private release, run `yarn engine:update` at the parent root
with a clean child to select the latest compatible patch. Select a new
release line explicitly, for example `yarn engine:update 0.2.0`. Commit
the gitlink and deployment lockfile together. The deployment manifest
changes only on first adoption or a range change. Keep
tokens out of Git URLs, tracked files and logs.
