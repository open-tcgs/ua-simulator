---
type: package guide
title: Union Arena simulator
description: Run a two-player game setup, integrate the rules engine, or explore the UI workshop.
---

# Union Arena simulator

This repository contains a two-player Union Arena rules engine built on
boardgame.io, shared Zod schemas for card data, and a separate [UI workshop](ui/README.md).
The engine handles game setup, turns, effect resolution, and what each player
can see. Your application supplies the cards and decks.

This is an independent fan project. It is unaffiliated with and is not endorsed
by Bandai or the owners of the represented franchises. Union Arena and related
marks and content belong to their respective owners.

- **Try the rules** with the [game setup test](#run-a-game-setup) using synthetic cards.
- **Run an isolated scenario** with the [standalone MCP server](mcp/README.md) and synthetic cards.
- **Explore the board** in the [UI workshop](ui/README.md), which runs independently of the engine.
- **Look up a mechanic** in the [engine digest](docs/ENGINE_DIGEST.md) or inspect the [machine-readable capability index](capabilities/ENGINE_CAPABILITIES.json).

## Run a game setup

Use **Node.js 22.x (22.13 or later) or Node 24+** and **Yarn Classic (1.x)**. From the repository root, run

```sh
yarn install --frozen-lockfile
yarn vitest run src/game/createGame.integration.test.ts
```

The [integration test](src/game/createGame.integration.test.ts) starts a local
boardgame.io client, submits both decks, chooses turn order, and keeps both
opening hands. It passes when the game enters play with the expected first
player and seven life cards per side. You can run it without a card registry,
credentials, or a host application.

## Use the engine

The checkout uses `@ua/engine`. Run `yarn build` to resolve its public imports
locally. If your application consumes the private GitHub Packages release,
use **`@open-tcgs/engine`** in place of `@ua/engine` in every import below.
Both packages expose the same subpaths.

`createGame` returns a boardgame.io game definition. The example below takes
two independently instantiated 50-card decks. **Each card must have a unique
`gameCardId` across both decks.** If both players use the same deck list,
instantiate it twice. The factories use `structuredClone` to copy each deck
for a new game, which preserves the existing IDs.

```ts
import { createGame } from '@ua/engine';
import type { CardInstance } from '@ua/engine/types/card/publicTypes';

export function gameForDecks(first: CardInstance[], second: CardInstance[]) {
  return createGame({
    playerOne: () => structuredClone(first),
    playerTwo: () => structuredClone(second),
  });
}
```

A deck supplied through `SetupData` overrides that player's factory. The game
excludes local sandbox moves by default. See the [client example](src/game/createGame.integration.test.ts)
for how to start the client and submit moves.

### Supported imports

| Entry point | What it provides |
| --- | --- |
| `@ua/engine` | `createGame`, `redactPrivateDeckWindowState`, and the `utils` namespace |
| `@ua/engine/utils` | Card, deck, Raid, and logging helpers, including `setEngineLogger` |
| `@ua/engine/utils/cards` | Card helpers such as `matchesName` |
| `@ua/engine/utils/decks` | Deck assembly and validation with `assembleGameReadyDeck` and `getDeckSizeError` |
| `@ua/engine/queries` | Read-only game-state queries for card status, power breakdown, restrictions, and keywords |
| `@ua/engine/testing` | Node test driver, card builders and local match helpers |
| `@ua/engine/types` | Zod validators `CardSchema`, `AnyCardSchema`, `ApCardSchema`, and `CardAbilitySchema` |

These three paths expose TypeScript types only.

```ts
import type { DeckDefaults, SetupData } from '@ua/engine/game/setupGame';
import type { CardInstance } from '@ua/engine/types/card/publicTypes';
import type { GameState } from '@ua/engine/types/gameState/state';
```

Other internal paths are private. The [package export map](package.json) defines the public API.

### Test a game rule

Use the testing entry point in Node. The default `SyntheticCardLoader` assigns
the requested card number to a mock card. Pass an object to `addCard` to specify
the card directly. Both forms accept per-instance overrides.

```ts
import { afterEach, expect, it } from 'vitest';
import { GameTestDriver, disposeActiveIntegrationMatches } from '@ua/engine/testing';

afterEach(disposeActiveIntegrationMatches);

it('seeds the hand', async () => {
  const driver = new GameTestDriver();
  const id = driver.addCard('MOCK-1', { zone: 'hand', overrides: { power: 3000 } });
  await driver.apply();
  expect(driver.findCard(id)?.power).toBe(3000);
});
```

To exercise real cards, pass an `ICardLoader` with a synchronous
`loadCard(cardNumber)` method that returns card data and throws for missing
cards. The constructor also accepts initial state overrides and a game
configured with local moves as its second and third arguments. Dispose
local clients after each test, including tests that throw.

## Verify a change

Run **`yarn verify`** before opening a pull request. It lints the game source, checks the capability
index, type-checks the project, runs the tests, builds the package, and checks
its exports. For a faster feedback loop, run individual steps.

| Command | Scope |
| --- | --- |
| `yarn lint` | ESLint for `src/game`, including movement boundaries, complexity, nesting and imports |
| `yarn test:unit` | Unit tests without integration tests |
| `yarn test` | All engine tests, including the boardgame.io client and capability generator |
| `yarn type-check` | TypeScript source and tests |
| `yarn build` | Runtime files and declarations in `dist/` |
| `yarn check:exports` | After a build, check NodeNext and bundler types, Node import and require identity, and a Vite browser bundle |

Use the core aliases for deep imports. Relative imports of `types` or `utils` may go up
one directory in moves and three in the effect resolver. The same bans on absolute
`src/types` and `src/utils` imports apply throughout `src/game`.

See [Contributing](CONTRIBUTING.md) for UI checks and changes that span both projects.

### Engine capabilities

When a mechanic changes, add a regression test alongside the implementation
and update the [digest](docs/ENGINE_DIGEST.md). Update execution patterns in
[the generator](scripts/generate-capabilities.ts) if needed. Run
`yarn generate-capabilities` and commit the regenerated
[index](capabilities/ENGINE_CAPABILITIES.json) with the change.
Use `yarn verify:capabilities` to check for drift without writing files.

The generator reads local schemas and handler registries. It normalizes the
digest to LF for its checksum and omits timestamps and commit IDs. Private
packages include the digest and index under `source/` at the same relative
paths. The release manifest records the source commit.

## Build and dependency boundaries

Keep the entire `dist/` directory together. Browser bundlers use ES modules.
Node imports and CommonJS calls such as `require('@ua/engine')` share one
CommonJS implementation. The host's separate `yarn build:engine` command
produces `dist/engine/index.cjs` with external dependencies.

Public declarations live in `dist/declarations/`. Eight recursive Zod modules
remain as type-only TypeScript dependencies so consumers can infer the exact
schema types within the declaration serializer's size limit. The build
rewrites source aliases to package-local paths.

The released package shares boardgame.io's native Immer 9 by default. When
embedding the source, configure the installing project's Yarn resolutions
so boardgame.io and the engine share one [Immer adapter](vendor/immer-compat/README.md).
Pin `ts-toolbelt` to `6.3.6` for strict checking of boardgame.io's declarations.
Version `6.15.5` exceeds TypeScript's recursion limit here. CI tests resuming
a Raid play with both dependency configurations.

## Private releases

The private package release works with either public or private source visibility.
Pull requests rehearse packaging. After verification, each commit landing
on `main` publishes a private `@open-tcgs/engine` version. A cold frozen
install checks the version, source commit, and shipped files before CI creates
the matching `vX.Y.Z` tag.

| Change | What to do with [`RELEASE_LINE`](RELEASE_LINE) |
| --- | --- |
| Compatible fix | Leave it unchanged. Each first-parent commit after the line starts adds one patch. |
| New feature | Advance the minor line, for example from `0.1` to `0.2`. |
| Breaking change | Advance the major line, for example from `0.2` to `1.0`. |

Each line starts at patch zero. Review line changes with the implementation.
Rebuilding a commit selects the same version. Never move a tag or overwrite
a published package. Make fixes in a new commit.

To rehearse locally, run `yarn verify` in a clean, full Git checkout, then run
`node scripts/package-release.mjs <new-output-directory>`. The script assigns
the release name and version only to the packed manifest.

Each GitHub Release retains the verified deployment `package.json` and
`yarn.lock`. Yarn resolves the exact version first, then writes the compatible
range (for example `^0.1.0`) using an isolated cache. The lockfile records the
source commit for builds without Git metadata. Update the consuming app's
lockfile and submodule together.

## License

The [MIT license](LICENSE) covers the software. Third-party artwork and other
intellectual property remain subject to their own terms.
