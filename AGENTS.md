# Engine development

This repository contains the standalone Union Arena rules engine and shared
schemas. It also runs as a Git submodule in a consuming application.

## Start work

- Run `git status --short --branch` here. A submodule often starts at a detached
  commit. Create a topic branch from that commit before editing. Preserve local
  changes and any unpublished commits. Never force a checkout or reset a child
  to match its parent.
- Use Node 22.12 or newer and Yarn Classic. From this directory run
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
- Run `yarn vitest run <test-file>` for focused tests and `yarn verify` before
  submitting. Verification checks types, tests, the build and export contracts.
  Never edit generated `dist/` files to fix a build.

## Deliver

Commit and push the engine branch first. Open a separate engine PR.
When nested, run the host checks, including deck regressions, against your
local source. Report engine and host verification separately. Do not publish
packages or change deployment pins as a side effect of testing.

After approval and a successful private release, select the exact released
commit in a clean child checkout. A squash merge changes the commit ID.
For hosts using the release workflow, run `yarn engine:adopt <run-id>` at
the parent root. Review `git diff --cached --submodule=log` and commit the
gitlink and both frozen deployment files together in the parent PR. Keep
tokens out of Git URLs, tracked files and logs.
