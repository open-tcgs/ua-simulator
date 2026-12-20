---
type: dependency guide
title: boardgame.io and Immer compatibility
description: Runtime adapter for the legacy boardgame.io producer interface.
---
# boardgame.io / Immer compatibility

This package provides Immer 11.1.16 through both named exports and the default
producer required by boardgame.io 0.50.2. Yarn must resolve all imports of
`immer` to this package so actor, browser, server and tests use one runtime.
The implementation is pinned under the separate dependency name `immer-runtime`.

Auto-freezing and strict iteration remain enabled. Plain-object shallow copying
uses Immer's faster loose mode. The optional array-method plugin is not enabled.
No move rules, plugin order or INVALID_MOVE handling are replaced.

This adapter exports runtime values only. Import any implementation-owned types
directly from `immer-runtime`; it does not introduce a type barrel.

Dependency upgrades require full engine, deck, observation and browser checks,
plus matched host game/feature/training parity and throughput measurements.
