# Engine MCP server

This local development server exposes seven tools over stdio. It runs the
rules in this checkout without an application, card registry, or credentials.
The MCP SDK and Vite loader are development dependencies. The production
engine has no MCP imports.

## Connect a client

Use Node 22.x (22.13 or later) or Node 24+ and Yarn Classic. From the engine root, run
`yarn install --frozen-lockfile`. Set your MCP client's working directory
to the same root and use this command.

```sh
node node_modules/vite-node/dist/cli.mjs mcp/index.ts
```

The equivalent Yarn command is `yarn --silent mcp:engine`. Keep `--silent`
so Yarn's startup banner stays off the JSON-RPC stream.

## Try a scenario

Call `start_scenario` with these arguments to give player zero a card to draw.

```json
{
  "viewer": "0",
  "playerZero": {
    "apAvailable": 3,
    "deck": [{ "id": "draw-1", "name": "Scout", "power": 2000 }]
  }
}
```

1. Call `get_decision` with the returned `scenarioId` and `viewer` set to
   `"0"`. Read the current `stateId` and available moves.
2. Call `submit_move` with that `scenarioId`, `playerId` set to `"0"`,
   `move` set to `"payApDraw"`, `args` set to `[]`, and `expectedStateId`
   set to the current state ID. For a pending choice, pass its decision
   token as `expectedDecision`.
3. Call `inspect_trace` with the same `scenarioId` and `viewer` set to
   `"1"` to check what the opponent can see.
4. Call `close_scenario` with the `scenarioId` to stop the scenario client.

The complete `submit_move` input, including the scenario ID, arguments and
guards, can be at most 8 KiB (8,192 UTF-8 bytes of compact JSON). Larger inputs
return a tool error before the move runs or consumes a trace entry.

Each scenario owns one local client. A move and its trace update finish together
before the next request runs. Closing a scenario returns the final trace count
and rejects subsequent moves and reads. Each scenario records up to 1,000
submissions by default, including rejected moves. At that limit, further moves
fail before dispatch. Inspect the trace and close the scenario. Hosts can set
`maxTraceEntries` on `ScenarioManager` to change the limit.

Start in `main` (the default), `combat`, or `end`. Use `runInitialStartOfTurn`
only with `main`. Decision stages require pending game state, so reach them
through moves. Explicit card IDs must be unique across both seats, including
cards under other cards.

Use this server only in a trusted development environment. The `developer`
view includes hidden information and is the default when starting a scenario.
Player views are useful for testing redaction. Any client can request either
seat or the developer view.

Player prompts list the plays the engine can identify from that seat's view.
For example, an event that targets an opposing hand card with a particular
affinity may be missing when the opponent's hand is masked. An omitted play
can still succeed because the engine checks submissions against the full
state. Use the `developer` view to investigate these cases in tests. Keep its
results out of player-facing responses.

## Check a card definition

- Call `inspect_capability` with `{"query":"draw","category":"action"}` for
  live registration, schema fields, source locations, and matching digest
  sections. Omit the query to list capabilities.
- Call `validate_candidate` with a `candidate` object to check the engine's
  card or AP schema. This check does not establish gameplay correctness.
- For a main-deck card, pass its definition in `start_scenario.candidateOverrides`
  keyed by card number. Use the same number in a zone seed. Without a card
  provider, every numbered seed must resolve to an override or its alias.

Hosts can supply a [card provider](scenario/scenarioGame.ts) through
`ScenarioManager` and register their own analysis tools through
[`createEngineMcpServer`](server.ts). Keep private card data and host-specific
validation in the consuming project. Run `yarn vitest run mcp` to exercise the
[stdio client](server.test.ts) and standalone scenarios.

## Dependency notes

The SDK accepts several Zod versions. Keep its Yarn resolution aligned with
the engine so tool schemas type-check. The direct development dependency on
`content-disposition` keeps Koa's compatible 0.5 declarations visible to
boardgame.io. Express uses its own 2.x copy. Run `yarn verify` after dependency
updates to check both the MCP tools and strict consumer declarations.
