# Union Arena engine

Read [README.md](README.md) for the public API and standalone verification commands. Use Node 22.22.1 and Yarn Classic. Run commands from the engine root.

## Before editing

- Check `git status --short --branch` and `git rev-parse --show-superproject-working-tree`. Preserve local edits. A submodule normally starts detached. Create a named branch at the pinned revision before changing files. Do not advance to the tip of main implicitly.
- In the app checkout, also read the parent AGENTS.md and engine change skill. For a fresh topic run `yarn engine:dev <new-branch>` from the parent root. To resume, inspect the child status and switch to the existing child branch.
- Keep shared rules and schemas in this repository. Keep app adapters, card data, deck suites, presentation and AI in the parent. Do not introduce dependencies on a parent checkout, including type-only imports.

## Change and verify

- Preserve documented entry points and barrel imports. Import types from their owning modules. Define each runtime contract once in the owning Zod schema.
- Add focused Vitest regression coverage for a rule change. Exercise both the allowed action and a relevant failure or boundary case. Keep the client smoke test in the integration lane.
- Run `yarn install --frozen-lockfile` and `yarn verify`. Verification covers type checking, tests, package builds, declarations and consumer exports. Do not commit generated dist files or edit installed dependencies.
- For a change used in the app, run the parent checks documented in its AGENTS.md, including deck regressions. Report the two repositories' results separately.

## Deliver

Push the child branch and open the engine PR first. Keep app changes in a separate parent PR. Never publish a package or advance a parent pin just to test a local change.

After an approved merge and successful private release, select the released commit in a clean child checkout. From the parent run `yarn engine:adopt <run-id>`. Review the submodule log and both deployment files. Commit the gitlink and frozen inputs together in the parent. Do not put registry tokens in Git URLs, tracked files or logs.
