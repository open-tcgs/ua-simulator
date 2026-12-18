---
type: migration plan
title: Simulator UI migration
description: Move presentation code without taking the live clients off their qualified renderer or copying private card data.
---

# Simulator UI migration

## Landed in this candidate

- Standalone UI workshop with shared controls and action rail.
- Live board shell, field layout, command slots, resolution/hand portals, replay layout and table-flip animation. The host supplies rendered hand, field, and controls; the package does not inspect either player's state.
- Independent lockfile, build and test commands. The engine's npm package does not include this directory.

The workshop uses synthetic labels, not a simulated Union Arena match. The live app still runs its original renderer.

## Remaining work before cutover

1. **Install a real consumer.** Package UI code separately from the already-pinned engine; expose its supported renderer entry points and CSS. Make a private host preview pin an exact UI artifact alongside its unchanged engine. Temporarily keep the original renderer switchable. Run the same app entry points against both and compare 390×844, 844×390, tablet and desktop screenshots, portal behavior and (for app releases) renderer asset/OTA loading.
2. **Move field, hand and pending-resolution presentation.** Keep boardgame.io, legal-move projection, timers, undo and move dispatch in a host adapter first. Use one shared resolution portal provider for the existing controller hooks and all dialog/outlet consumers; do not nest an isolated provider around the host surface. Move the view components with explicit callbacks, preserving actual moves and animations. Test private look/deck choices and reconnect/replay from both seats. Never pass hidden identities into a view that needs only a count or card back.
3. **Move app screens using narrowly scoped host services.** The catalog, deck editor, card details, lobby, online/replay and AI routes call into host services today. Supply public card metadata, optional translations and asset URLs through injected providers. Keep the authoritative card registry, generated indexes, art/media rights, service configuration, auth, matchmaking, saved decks and downloads in the private host until separately qualified. Move synthetic tests alongside UI; keep real deck and Playwright scenarios with the registry consumer.
4. **Promote and remove duplicates after parity.** Only switch production once app- and candidate-shell checks pass: login, deck import/edit, local/AI, online turn and round trip, pending choices, replay, reconnect and signed OTA/rollback. Keep the prior renderer pinned for rollback and remove the duplicates after the release is confirmed stable. Do not change repo visibility as part of the migration.
