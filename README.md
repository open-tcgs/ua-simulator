---
type: package guide
title: Union Arena engine
description: Build the private engine, use its public imports and verify the Node and browser contracts.
---

# Union Arena engine

Use the [standalone MCP server](mcp/README.md) to look up mechanics, validate
card definitions, and run isolated games with synthetic cards.

## Engine capabilities

[The digest](docs/ENGINE_DIGEST.md) explains the supported mechanics.
[The capability index](capabilities/ENGINE_CAPABILITIES.json) lists action
and condition shapes, enums and execution patterns. Edit the digest alongside
the behavior, then run `yarn generate-capabilities` from this repository.
Review and commit the generated index alongside the source. Run
`yarn verify:capabilities` for a read-only check. The full `yarn verify`
command includes this check and the generator tests.

Generation reads local schemas and handler registries. It needs no application
checkout, registry data, credentials or Git history. The digest checksum uses
LF line endings and the output omits timestamps and commit IDs. The release
manifest identifies the source commit. Private packages include both files
under `source/` at the same relative paths.

## Private releases

After verification, each commit landing on main publishes an exact private
`@open-tcgs/engine` version and creates the matching `vX.Y.Z` Git tag after
a cold install succeeds. PRs only rehearse packaging.

- The first release on the current line is `0.1.0`. For a compatible fix,
  leave `RELEASE_LINE` alone. Each subsequent first-parent commit adds one patch.
- For a new feature, advance the minor line (for example `0.2`). For a
  breaking change, select the next major line (for example `1.0`). Review
  the change with the implementation. The patch resets to zero.
- Rebuilding a commit selects the same version. Never move a release tag
  or overwrite a published package. Use a new commit for fixes.
- Each GitHub Release retains the verified `package.json` and `yarn.lock` after Actions artifacts expire. The generated lock records the source commit for builds without Git metadata. The deployment manifest declares a compatible range such as `^0.1.0`.
  Yarn resolves the exact published version first, then writes the range
  using only that isolated cache. A cold frozen install checks the version,
  package commit and shipped files before the tag becomes visible.
  The consuming app updates its lockfile and submodule together.
- The number is assigned to the packed manifest. The private development
  workspace retains its own package name and version. For a local rehearsal
  use a full Git checkout, run `yarn verify`, then run
  `node scripts/package-release.mjs <new-output-directory>`.


This private package implements game rules and shared Zod schemas. It runs without an application, card registry, AI or presentation plugins.

## Standalone verification

Use Node 22.12 or newer and Yarn Classic in a clean copy of this directory.

```sh
yarn install --frozen-lockfile
yarn verify
```

Run `yarn test:unit` for isolated rules or `yarn test` to include the boardgame.io client smoke test. `yarn type-check` includes tests. `yarn build` emits the package and its declaration graph. After building, `yarn check:exports` checks strict NodeNext and bundler resolution, Node import and require identity, and a Vite browser bundle using the package's own exports.

## Supported imports

```ts
import { createGame, utils } from '@ua/engine';
import { CardSchema } from '@ua/engine/types';
import { matchesName } from '@ua/engine/utils/cards';
import { getDeckSizeError } from '@ua/engine/utils/decks';
import type { DeckDefaults, SetupData } from '@ua/engine/game/setupGame';
import type { CardInstance } from '@ua/engine/types/card/publicTypes';
import type { GameState } from '@ua/engine/types/gameState/state';
```

- `@ua/engine` provides `createGame`, `redactPrivateDeckWindowState` and `utils`. CommonJS consumers can use `const { createGame, utils } = require('@ua/engine')`.
- `@ua/engine/utils` shares the card, deck, Raid and logging helpers with the root namespace. The cards and decks subpaths expose focused barrels.
- `@ua/engine/types` provides the runtime validators `CardSchema`, `AnyCardSchema`, `ApCardSchema` and `CardAbilitySchema`. Use type-only imports from the three owning modules shown above. Other internal paths are private.

Call `createGame({ playerOne: makeDeckA, playerTwo: makeDeckB })` with factories returning fresh arrays of card instances. A setup deck overrides its factory. The game excludes local sandbox moves by default. Supply a logger with `utils.setEngineLogger(logger)`.

## Build and dependency boundaries

Keep the complete package `dist` directory together. Browser bundlers use ES modules. Node import and require share the CommonJS implementation. The host's separate `yarn build:engine` command still produces one standalone `dist/engine/index.cjs` with external dependencies.

Public entry points have declarations in `dist/declarations`. The private graph keeps eight recursive Zod modules as TypeScript so the consumer can infer the exact schema types without expanding them past the declaration serializer's limit. These files are type dependencies only. The build resolves source aliases to package-local paths.

The compiled package shares boardgame.io's native Immer 9 dependency by default. CI installs the tarball and resumes a Raid play with both native and adapter dependencies. For the source app, keep one [Immer adapter](vendor/immer-compat/README.md) for boardgame.io and the engine. Yarn Classic resolves dependencies from the installing project's settings. When embedding the package, carry over the adapter resolution and the `ts-toolbelt` 6.3.6 pin for strict checking of boardgame.io's declarations. The newer 6.15.5 declarations exceed TypeScript's recursion limit in this graph.
