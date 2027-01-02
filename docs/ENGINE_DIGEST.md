---
type: Engine Reference
title: Card engine capabilities and patterns
trigger: model_decision
description: Authoritative reference for card engine capabilities and patterns.
---

# ENGINE_DIGEST.md

## Native card instances

A physical main-deck copy stores gameCardId, cardNumber and runtime fields.
Use resolveCardDefinition for printed values and getPrintedAbilities for
abilities bound to the copy. The host installs a synchronous lookup before
native play. Scoped simulations can use withCardDefinitions. Full cards
remain readable for legacy matches. Rule-name comparisons use the resolved
definition when no live name replacement applies.

## Raid base identity and departure discards

For a source's current location, `zoneCheck` with `value: "raidBase"` requires
the source to be the exact base of a Raided character on the specified
player's field. Combine it with `zoneCheck` for `field` using `anyOf` when a
passive applies in either location. Other attachments and cards being
inspected in a deck window do not qualify.

For a mandatory discard equal to the departing source's attachment count,
use `sideline` with `target: "choice"`, `restrictions: { zones: ["hand"] }`
and `dynamicCount` using `cardsUnderCount` on `triggeringCardPreviousState`.
Filter attachments on the count itself. With no selection bounds or other
hand filters, the pending action requires the exact count or the entire
hand if shorter. Explicit optional selection bounds retain their usual meaning.

For the `cardsUnderCount` condition and dynamic count, a face-down visibility filter counts both private
attachments and their hidden player-view placeholders. Other restrictions
still use the card data available in the current state.

## Rest-only protection and field-operation payments

A protection rule may qualify exact `actions: ["switchState"]` block enforcement
with `targetState: "resting"`. It blocks a matching effective resting/Freeze/positive
numeric rest operation, while allowing active/ready, zero, unrelated operations
and absent operation context. Unqualified rules retain their existing behavior.
Requested/effective state context is passed through candidate discovery, restriction
matching, confirmation revalidation and execution, including passive grants.

Rest-self and rest-target costs use the pure `canPayFieldOperationCost` query before
payment; all groups and resumed selections revalidate. Cost protection honors the
actual source/controller and actual operation block rules, while ignoring cannot-
choose rules and targeting taxes. Complete rest payments are captured before AP,
source rest or usage mutations. An unpaid/invalid operation cannot resolve a paid
branch. Automatic ready and ordinary rule/attack rest retain their existing rules.
The helper currently implements the rest arm; sideline payments remain a separate
implementation stream.

Keep choose protection separate from rest-only protection. For source-kind rules,
use canonical affinity names and explicit excludedSourceTimings where printed/FAQ
scope excludes triggers. Timed exact-target grants retain their original expiry
controller even after the granting card leaves play.

## Departed Raid bases and private attachments

- `copyBaseAbilities {source: "matchingCards", sourceRestrictions, timings}` automatically copies
  the indicated timings from every matching donor. Direct Raid conditions are checked against the
  donor at copy time and removed from the granted ability. Other conditions remain on the copy.
- `gainAbility.deriveFromSource` applies the same donor check when listing eligible choices and
  granting the copy. The granted ability retains its other conditions and original cost.
- `copyBaseAbilities {source: "triggeringRaidBase", activation: "chooseOne"}`
  activates exactly one captured direct-base ability with timing `onPlayed` or
  `onSidelined` (the default set). It requires the source's canonical committed
  field-to-sideline context and prior Raid snapshot. Missing/foreign provenance
  produces no prompt; there is no last-under-card fallback. The optional native
  choice lists individual abilities plus decline. The selected full definition
  runs once as an ephemeral ability of the departed top, retaining conditions,
  costs, OPT, optionality and nested choices. It does not add `tempAbilities`.
  Legacy live/saved-result copying is unchanged; duration, resultKey and
  triggerCopiedOnPlayed do not apply to this closed source mode.
- `reveal {sourceZone: "under", source: "triggeringDeparture", saveResultAs: "..."}`
  publicly reveals the private attachments captured at the host's committed
  field-to-sideline departure that are still in the owner's sideline. A following
  `moveToZone` action can move those exact cards using `target: "savedResult"` and
  the matching `resultKey`. Public Raid layers are excluded.
  For "reveal up to one" add `target: "choice"`, `count: 1` and
  `restrictions: { minSelection: 0, maxSelection: 1 }` to that reveal. The
  controller can decline even a single eligible card. Only the confirmed card
  is revealed and saved, and no selection prompt opens for an empty group.
- Movement snapshots preserve exact direct-base identity and immutable printed
  abilities before stack splitting. Private attachment provenance is redacted
  from opposing/spectator active, pending and buffered trigger contexts. This is
  a player-view projection; normal sideline visibility is unchanged.
- Existing actions compose public reveal then private attachment: reveal an exact
  hand choice with saveResultAs, then placeUnder with target `choice`,
  sourceRestrictions.savedResultKey and destinationTarget `source`. The native
  source confirmation selects the same saved card; the host is already bound.
  Capture successful under movement with saveResultAs and gate subsequent effects
  with savedResultCount. A target `self` alone does not select that saved hand card.

## Attack Phase start and reveal-to-bottom responses

- `onAttackPhaseStart` runs once for the turn player after all Main Phase
  end work resolves, before declaring an attack or processing Attack Phase
  end. A self `scheduleDelayedAbility` with duration `turn` can target
  this window and survives source departure. `onCombatBegin` still runs
  per attack.
- `onOpponentAttackPhaseStart` observes the same Attack Phase entry from the
  non-turn player's field, even when no attack is declared. An
  `opponentDecision` action is chosen by the turn player. When both timings
  have eligible triggers, the usual simultaneous-trigger ordering applies.
- `onRevealedToDeckBottom` observes the exact card publicly revealed from
  hand and then successfully put on the bottom of its owner's deck by the
  same ability resolution. Use `triggerZones: ["hand"]` and
  `revealEvent: { from: "hand", sourceOwner: "self" }` for a self-owned
  reveal response. Ordinary `onRevealed` still responds to the reveal.
  Private looks, top placement, and later unrelated movement do not
  satisfy the bottom-placement timing.

## Turn-scoped energy generation

`duringYourTurn` and `duringOpponentsTurn` energy-generation passives, including
front-line generation, use the authoritative current turn rather than card owner
or viewer seat. Eligibility and amount share that turn identity, and both players'
cached energy refreshes at turn boundaries. Do not add an activation menu or
extra authored conditions to simulate this timing.

## KMR semantic follow-up contracts (2026-10-28)

- Ordinary `deRaid` may capture its exact promoted base with `saveResultAs`.
  With `detachBase: true`, capture the exact base arriving at its requested destination instead. Each action clears its result first;
  a failed de-Raid leaves an empty result. A following Raid play may use
  `raidOptions: { baseTarget: "savedResult", baseResultKey: "..." }` to bind
  exactly one live legal base from that resolution. Missing, multiple or stale
  results do not fall back to a generic base. Captured-base effect Raids complete
  automatically without another base-selection prompt; ordinary/choice Raids stay
  interactive even with one legal base. Buffered triggers and genuine trigger
  ordering are retained, and the owning resolver continues after Raid completion.
  Capture the revealed hand card
  separately with the existing reveal/saved-result target contract.
- `historyCheck.value: "completedRaidThisTurn"` accepts an optional captured
  completion `phase`, counts durable successful Raid events even after the top
  leaves, and does not infer completion from movement. Its closed filters are
  `sourceRestrictions` (name/type/excludeSource), `targetField: "self"`,
  `apCostPaid`, count/operator and phase.
  `abilityPlayedExactInstanceThisTurn` checks the exact resolving character's
  completed play/Raid events for controller ability provenance. When the
  character's play supplied the trigger, only that play occurrence counts.
  Later movement never establishes that history. It accepts only count/operator
  qualifiers.
- Triggered abilities may declare a nonempty `triggerDeduplicationKey`. Eligible
  abilities sharing that key resolve at most once per controller and trigger
  collection event. A later event gets a fresh scope; this is not `namedOPT`.
- A block protection rule with `actions: ["modifyBP"]` may declare
  `modifierSign: "negative"`. Resolved negative amounts are blocked; zero and
  positive amounts are allowed. The sign qualifier is rejected with tax
  enforcement or unrelated action types. Omitting it preserves all-sign protection.
  Interactive BP changes and returns to hand allow choosing a card immune
  to that operation. Explicit choose and all-action blocks still prevent selection.
  Check operation immunity on application, including conditional amounts with
  trigger context and paused batch continuation. Keep area and cost checks intact.
- Area actions preserve canonical area context through restriction matching,
  target enumeration, application and replacement continuation. Choose-only
  protection does not block an area action; explicit action/all immunity still does.
- Base-only suppression never projects into legacy all-ability or timing flags
  that also affect gained abilities. Timed effects are evaluated live;
  cleanup removes their metadata without overwriting independent legacy suppression.
  Turn-end maintenance clears durationless legacy flags at their existing boundary;
  base abilities resume at the declared expiry.

## KMR shared engine contracts (2026-10-27)

- Printed Raid restrictions and reveal history use captured printed Raid metadata,
  including stepped targets. Temporary Raid permission does not change printed
  identity. Private reveals do not create public reveal history.
- `triggeringCard` is an exact contextual target for `moveToZone`, `switchState`, and `modifyBP`. It uses the card recorded by the trigger. Explicit
  zero selections remain zero, including during automatic-target hydration.
- Effect Raid supports `effectRaid.baseTarget: "choice"` for a legal chosen base;
  success bonuses apply only after that Raid succeeds. A separate continuous ability
  may declare `raidPolicy: "mandatoryIfAble"` for its own printed Life Trigger.
  Normal Raid triggers retain their usual decline behavior.
- `onMainPhaseStart` fires for the incoming turn player after turn-start work
  drains. `onRemoved` records actual entry to removal with previous state and
  cause. For an optional `onRemoved` response buffered behind a resolving
  ability, AP affordability is checked when the response can be offered and
  again when the player pays. Raid event phase is captured before interactive
  on-play responses.
- `scheduleDelayedAbility` has two closed modes: opponent `onTurnStart` with a
  nonempty saved-result key and `untilStartOfNextTurn`, or self
  `onMainPhaseEnd` or `onAttackPhaseStart` with duration `turn`. The schedule survives source departure.
  Phase schedules must not be encoded as `delayedTrigger` card observers.
- `historyCheck.value: "attackedThisTurn"` matches declaration-time identity
  snapshots and accepts `from: "frontLine"` or `from: "energyLine"` to filter by
  the recorded declaration line. The line stays the same if the attacker moves
  or leaves the field. Use `targetField: "self"`, `operator: "=="`, and `count: 0`
  for "none of your characters has attacked from that line this turn." Older
  records without a line count only when the line filter is omitted. Restrictions
  can match declaration-time identity fields. Set `restrictions.excludeSource`
  to true for "another character". This omits every declaration by this
  instance, including the current attack. Other copies still count.
- `switchState.saveRestedAs` saves only active characters actually switched to
  resting and their current BP. Use the key with `savedResultCount` and
  `dynamicBpMax` with source `savedResultBpSum`. A prevented rest saves nothing.
  A failed selection sum or skipped empty prompt clears earlier IDs and BP
  snapshots under the same key.
- For a departing source, `dynamicCount` with source `cardsUnderCount` and
  `checkProperty: "triggeringCardPreviousState"` reads the matching departure
  snapshot. Filter face-down cards with `restrictions: { visibility: "private" }`.
  Without that property the count uses the live stack.
- `moveToZone.saveResultAs` records exact successful arrivals and their pre-move
  BP. `dynamicBpMax: { source: "savedResultBpSum", resultKey: "..." }` sums that
  resolution's captured moved instances, not a fresh field search.
- `sideline.saveRaidBaseAs` or `moveToZone.saveRaidBaseAs` to `sidelined`
  saves the public Raid base of each successfully sidelined field character
  in a separate result. Use `savedResultCount` and `restrictions.savedResultKey`
  with `zones: ['sidelined']` to recover only those exact cards after replaying
  the tops. A prevented departure or an unraided character saves no base.
- `moveToZone.saveDisplacedResultAs` records the cards the line's owner placed
  into removal to make room when the move lands on a full line. Gate "if no card
  was placed into removal due to this move" with `savedResultCount` `== 0` on that
  key, plus `savedResultCount >= 1` on the move's `saveResultAs` so nothing
  happens when no card moved (UEX02BT/JJK-3-012). Only Front Line, Energy Line,
  or `otherLine` destinations accept it. A printed mandatory "choose one" move
  must set `minSelection: 1`/`maxSelection: 1`; non-optional event
  `moveToZone`/`sideline` choices cannot be skipped while a legal target exists.
- Departure prevention may explicitly include `ability` to cover own as well as
  opposing ability effects. Omitting departure causes preserves opponent-only
  behavior. Costs, battle and rules retain their distinct causes.
- `onOwnAbilityDraw` observes one committed hand-draw action when the actual
  recipient controls the ability that drew the cards. A multi-card draw
  triggers once. Turn-start draws, AP draws, placement into Life and a zero-card
  result do not qualify. Use `duringYourTurn` and `triggerPhase: main` for the
  printed own Main Phase gate, plus `onlyTurnPlayed: false` when the source must
  have been on the field before the current turn.
- `onBecameActive` is a self timing for a character already on the field whose
  rest counter reaches zero. It includes maintenance, effect and combat ready
  transitions. Entering the field active and decrementing a counter that stays
  positive do not trigger it. Start-phase ready responses finish before the
  normal draw. Use the ability's own phase, controller and Raid conditions
  for printed qualifiers.
- `battleLossStaysSelf` is a closed combat-local action for the actual blocker
  in a life-targeting attack. Author a paid response under `whenBlocking`.
  After successful payment, the source stays if it loses that battle. The stay
  takes precedence over the winner's replacement destination. Battle results
  and subsequent combat processing still occur.
- `battleLossToEnergyLineSelf` is a closed loser-owned replacement evaluated
  against the actual combat pair. Under Bill's provisional ruling (2026-10-28),
  an eligible defender-owned self replacement overrides the attacker's battle-loss
  destination. Move directly to the final destination without intermediate
  sideline/removal events. This precedence awaits an official ruling; it is not
  a general ordering rule for all replacement effects.
- For a card treated as having no Trigger in hand and deck (UAPR/SHY-P-002),
  use a standalone continuous ability with `actions: []` and
  `treatAsNoTrigger: { zones: ["hand", "deck"] }`. This changes
  `hasAnyTrigger`, `hasTriggerType`, and `excludeTriggerTypes` in those
  zones, including deck-origin windows. Keep its printed Life Trigger.
- `placeUnder.transferMode: "privateGroup"` selects one host and transfers
  its face-down attachments under the fixed source without marking it Raided.
  Each attachment retains its private or hidden visibility. A transfer does
  not trigger a sideline watcher. A later departure uses the receiving host.
  Face-up Raid layers are not hidden attachments.
- `placeUnder.saveResultAs` records only selected hosts that actually arrive
  at `under`; transferred private-group children are not separate results. A
  declined pre-move replacement records the host after its resumed arrival, while
  an accepted replacement that keeps the host in place records nothing.
- `underCardSidelineInstead.departureCauses` is an optional closed filter for
  `opponentAbility` and `opponentTrigger`. It uses recorded ability provenance
  (`sourcePlayerId`, plus `onTrigger` timing and matching resolving ability ID
  for the latter) and fails closed when provenance is missing. Omitting it
  preserves legacy all-departure behavior.
- `underCardSidelineInstead.departureDestinations` optionally filters the original
  destination: `sidelined`, `removal`, `hand`, `deck`, `life`, or `under`. For
  retirement-only text, use `["sidelined"]`. This is independent of `destinationZone`,
  which selects where the consumed under-card goes.
- Damage-trigger suppression respects the continuous ability's conditions and
  ability suppression, including temporary abilities.
- `transferRaidTop` directly Raids the resolving top onto another legal
  front-line base. By default the base must be active. With
  `hasAttackedThisTurn: false`, a resting base that has not attacked is also
  eligible. Explicit `isResting` restrictions still apply. A readied attacker
  fails the history check. The old base remains with the old unit's rest state; effects
  received by the old unit are cleared. The new top gets its on-play timing;
  the restored old base does not. There is no intermediate off-field zone.
- `handToSidelineRequiredEnergy.alternate` supplies an optional per-instance
  reference profile only for own hand-to-sideline ability movement/payment.
  It does not change ordinary play costs or printed card identity.
- A continuous `nameReplacement: { name: "..." }` derives the current field name
  from live conditions and suppression. Printed identity remains available for
  printed-name rules. Multiple authored replacements on one card are rejected;
  conflicting runtime grants fail closed to printed identity.
- `nameReplacement: { name: "...", intrinsic: true }` is a closed, actionless
  continuous base-definition rule. Its live conditional identity applies across
  owned persistent zones and transient resolution/deck-window contexts only when
  the authoritative owner is known. Temporary grants and stale field suppression
  do not create off-field identity; ordinary field replacement suppression and
  conditions remain unchanged. Unknown transient ownership fails closed to the
  printed name, and intrinsic evaluation never activates unrelated abilities.
- A continuous `conditionalAlias: { name: "..." }` is a separate effect from
  `nameReplacement`. While its live conditions hold, the card keeps its printed
  name and is also treated as the alias name. The alias is evaluated live and is
  visible to name filters (including `excludeName`), `cardExists` target names
  and distinct effective-name counts, same-name `selectionRelation`, Raid name
  matching, "has <X> under" checks, and recorded play/sideline/attack history
  aliases. Like `nameReplacement`, it applies only while the card is on the
  field unless `intrinsic: true`, which applies in every owned zone and must be
  actionless. An active live `nameReplacement` wins: while a replacement is
  active, only the replacement name counts and conditional aliases are ignored.
  Use it for text like "this card is also treated as <Sadaharu>" that keeps the
  original name; use `nameReplacement` when the text replaces the name.
- `dynamicBpMax` `fieldCount` accepts opt-in `distinctNames: true` to count
  distinct card names instead of cards. When `restrictions.name` lists literal
  names, the count is how many of those listed names at least one matching card
  has, so duplicate copies count once and a card with a conditional alias
  contributes each listed name it has. Otherwise it counts distinct rule names.
  Without `distinctNames`, `fieldCount` still counts cards.

## Optional paid responses: decide before payment (2026-10-23)

For an optional triggered response that requires an interactive payment, offer
one native activation/decline decision **before** payment. Once accepted, its
payment and required follow-up must complete; do not offer an ability-wide
Cancel/Skip during payment, placement, or field replacement.

DST/1-045 uses `optional: true`, empty top-level `actions`, and one
`choices` branch containing the hand `cost` and required self-play action. The
resolver offers its native optional confirmation, then automatically selects
that single paid branch without a second branch menu. Keep the printed energy
and reveal eligibility gates on the ability. The optional-confirmation phase
checks the sole branch's cost affordability without paying it, so an impossible
payment produces no activation prompt. Do not add payment availability as an
ability condition: it is rechecked after paying and can then be false. Moving
this interactive cost to the ability level starts payment before the optional confirmation and loses the initial
decline decision.

The selected paid branch is retained in the active resolution, and abandonment
moves reject cancellation throughout its cost and ensuing placement. A legal
zero-target selection on a printed "up to" effect remains a separate decision;
it must not abandon later required actions. This pattern adds no card-specific
runtime flag and does not change Main number-prompt cancellation.

An automatic `playCard` targeting `self` on a fixed line can also follow a
confirmed selection through `executeIfCount`. Once the count passes and that
action owns a field-replacement prompt, the player must choose a replacement.
UA59BT/UPD-1-017 uses this sequence to keep its shared numeric limit and allow
zero discards before committing the return.

For printed optional AP payment after a required step, use
`resolveActionsBeforeChoice: true`, the required actions, and a paid branch with
`cost.ap`. Give the other branch empty actions so it is the only valid outcome
when the payment is unaffordable. This models paying AP, with any following draw
required once paid. A single eligible parent choice can run a conditional
required step before its children, so the original condition is checked before
the effect it governs. During pre-choice targeting, confirm zero when allowed
to proceed to the payment decision.

## Automatic draw authoring (2026-10-23)

Bill's simulator convention is that **draws resolve automatically**. Do not add
`Draw N` / `Draw 0` buttons, a draw-count declaration, or a draw/decline
choices menu for a draw action, including "draw up to one" or "you may draw one"
(see the printed "you may" rule below for the one permitted opt-in).
Resolve the applicable count from `count`, `dynamicCount`, or `conditionalCount`;
use action conditions when a draw only happens after a qualifying event/result.
A false condition skips the action without asking the player to choose zero.

Keep real non-draw decisions, printed costs, timing/Raid gates, and ordered
follow-ups. In particular, a mandatory discard after drawing still requires a
hand-card selection.

Printed "you may" (Bill, 2026-10-24): for consistency, a printed "you may"
ability, including "you may draw N" and "draw up to N" (引いてもよい / まで引く),
is ability-level `optional: true` (the engine Use/Skip prompt) with plain
`{ "type": "draw", "count": N }` actions. This applies even when the free draw is
the only optional part. Use draws automatically and then runs the follow-ups
(e.g. "If you do, place one card from your hand into your sideline"); Skip does
nothing. Use this default unless a card-specific exception is documented here.

For `UA25BT/AND-1-062`, preserve the controller's choice of zero, one,
or two cards when the opponent does not sideline a character. Use
`drawChoice: { "min": 0 }` on the conditional draw.

For `UA58BT/DGM-1-009` and `UA58BT/DGM-1-037`, the opponent may decline the
draw after their character was placed on the bottom of their deck. Use
`targetPlayer: "opponent"` and `drawChoice: { "min": 0, "max": 1 }` on the
conditional draw. Apply the same range to the controller's conditional draw
on `UA58BT/DGM-1-038` after the controller's own character returns to hand.
These decisions preserve the movement that has already resolved.

For a conditional upgrade, use the conditional Raid play pattern described under
`conditionalCount`: draw one normally, draw two automatically when SampleMystic is on
your field, then discard exactly one. The corresponding registry entry still
contains a legacy one/two choice menu; that menu is a normalization finding,
not the authoring pattern to copy.

## REZ contextual references, continuation choices and provenance (2026-09-05)

- A continuous `revealedReference: { sourceZone: "hand", effectiveType: "character",
baseBp: 4000 }` declaration applies only when an own hand card is publicly
  revealed by the resolving ability and immediately captured with `saveBpReference`.
  Its actual type and BP remain unchanged. `lastMovedCardMatch.savedBpReferenceKey`
  tests that snapshot; ordinary card matching retains the printed identity.
- `addBpReferenceModifier` adds a turn-scoped reference modifier, with `amount`,
  `optional`, `referenceRestrictions` and `duration: "turn"`. It survives departure
  of its source. Separate copies stack and receive separate optional decisions.
  Hand-only restrictions match the saved original zone, including nested `anyOf`.
- `CardChoice.choices` supports child decisions. The selected parent's cost and
  actions complete before its children are offered; all steps share the same
  resolution and saved results. Use this for draw-then-place and pay-then-reveal
  decisions; never move a later decision before the action that supplies its data.
  Modal conversions retain later selected branches, costs and named OPTs. The
  recursive `noValidChoiceContinuation` records an already-selected later branch
  to execute when all child options become invalid; ordinary nested choices
  without that explicit continuation still end normally.
- Card-level `limitOverflowDestination: "sidelined"` sends this card to its
  owner's sideline when chosen for hand or line limit removal. Use it only
  for the printed overflow rule. Ordinary removal and costs keep their destinations.
- Add `allySideline: { affinity, excludeName, includeRaidBase: true }` inside
  optional removal to protect a different qualifying character on either of
  your lines. Use a `zoneCheck` condition for the provider's required line.
  Accepting before a sideline moves the character and its direct Raid base to
  removal together. Unraided characters qualify. Other attachments split
  normally. Field sideline costs ask before spending AP and still pay on
  acceptance. A hand discard or ordinary return to hand is not a sideline.
- A continuous `departureReplacement: { destinationZone: "removal", optional: true }`
  offers the controller a choice before this card leaves a field line via battle
  or a resolving ability. With `limitOverflowDestination: "sidelined"`, this
  choice also applies to line displacement before the incoming card is placed
  (Q2379). It never applies to hand overflow. Put threshold conditions on the
  ability. This requires
  a resumable movement and does not interrupt synchronous cost payments.
- A continuous `departureReplacement: { destinationZone: "hand",
excludedDestinations: ["hand"], sourceOwner: "opponent" }` grant redirects field
  departures caused by an opponent's ability. It excludes field-line movement,
  battle, own abilities and existing returns to hand. Grant it through `gainAbility`
  with the printed duration, such as `untilStartOfNextTurn`; leaving clears it.
- `historyCheck` with `value: "playedThisTurn", from: "deck"` uses the play event's
  `originalSourceZone`, including cards staged through hand by a reveal/window.
  Use `countMode: "sourcePlay"` to check only the source's triggering play.
  Missing or mismatched occurrences fail closed. Without this mode even a
  `cardId: "source"` restriction counts all matching plays of that instance.
  `value: "restedThisTurn", cause: "ability", sourceOwner: "self"` uses recorded
  controller/ability provenance and includes ability costs, excluding attack rests.

## REZ references, intrinsic types and unblocked timing (2026-09-05)

- `addEffectiveType.intrinsic: true` marks a self-only identity rule that also
  applies outside the field, including cards under a host. Ordinary field auras
  remain field-scoped. Use this for Puck's printed all-zone event identity;
  do not mark an aura affecting other cards intrinsic.
- `saveBpReference` with a nonempty `resultKey` snapshots the last revealed/moved
  card's current BP, owner and original zone before subsequent movement clears
  runtime state. Capture immediately after the hand reveal, while still in hand.
- A continuous ability may declare `bpReferenceModifier: { amount: 1000,
optional: true, referenceRestrictions: { zones: ["hand"], type: "character",
targetField: "self" } }`. Its source conditions and suppression still apply.
  This changes only the saved reference, never the actual hand/deck card's BP.
- Consume the reference with `dynamicBpMax: { source: "savedBpReference",
resultKey: "revealed-hand-bp" }`, or a `bpMin` condition with
  `savedBpReferenceKey`. Resolver preflight offers each eligible optional
  adjustment once, before target selection or the condition comparison. Decline
  continues the owning ability with the unadjusted value. Pure queries do not
  open prompts. References are scoped to the active resolution and redacted
  from other players' views.
- For reveal-and-bottom effects, use explicit hand reveal selection, then
  `saveBpReference`, then `moveToZone` targeting `lastMovedCard` with
  `destinationZone: "deck", moveLocation: "bottom"`. A reveal's direct deck
  destination alone does not express bottom placement.
- A granted `continuous` self `modifyBP` ability with condition `inBattle`
  applies during the recipient's character battles. It follows both participants
  in a block or Snipe through battle resolution, including Impact. It stays
  inactive while choosing a blocker and during direct Life attacks. The grant
  duration controls how long future battles can use the bonus.
- `whenBlocking` is dispatched after a defender declares a block. A Snipe
  target participates in a battle through the unblocked attack path. Its
  blocking abilities stay inactive.
- `onAttackUnblocked` is the trigger window after block declaration and before
  damage. Snipe uses the same unblocked window before its battle. Preserve
  `onAttackEnd` for effects that actually occur at attack end.
- Hand-origin Activate Main abilities must explicitly declare the hand
  `zoneCheck`; public activation still checks costs, conditions and required
  energy. Do not invent a named once-per-turn restriction when none is printed.
- `fulfillsRequiredEnergy` checks the candidate's effective energy requirement
  against its controller's available energy. `canRaid` checks Raid prerequisites and bases; modal choice evaluation supplies
  `raidAdmission` to check field entry and play restrictions as well. Other
  matching callers must supply that callback for full admission. Use these for modal eligibility rather than treating
  `ignoreEnergy: false` as a card-matching condition or guessing bases by name.
- With `resolveActionsBeforeChoice`, completed setup actions stay completed if
  all conditional branches become ineligible; they must not be replayed.

## TTG event-bound and field-owned rules (2026-08-30)

- `CardRestrictions.raidBaseName` matches the actual `raidedCard` in a raided
  host's stack, not an arbitrary attached card. `fromTriggeringDeparture: true`
  restricts candidates to the departed top or its captured stack; pair it with
  the appropriate resulting-zone restriction. `fromTriggeringDeparture: "bottom"`
  instead matches only the bottommost captured under-card of a departed raided
  character, failing closed for missing, empty, or non-Raid snapshots.
  `fromTriggeringDeparture: "raidBase"` matches the exact Raid base ID captured
  when the raided character left either field line.
- `placeUnder.destinationTarget: "triggeringCard"` binds to the current
  trigger host and fails closed if that legal host has left. It does not offer a
  different matching host as a fallback.
- `gainEnergyGeneration.dynamicCount` accepts the native dynamic-count shape,
  including `source: "cardsUnderCount"`, `perCount`, and visibility restrictions.
- A Raid keyword can require `onlySteppedRaid: true` and
  `steppedRaidTargetNotRaidedThisTurn: true`. The latter requires game-state
  context and rejects a target played/Raided in current-turn history.
- `playCard` with `raid: true` can capture `raidOptions: { baseTarget: "self",
nameLimitKey: "<shared-effect-key>", bpBonus: 1000 }`. Only that source can be
  the Raid base. Successful completion buffs the live Raid top and consumes its
  name for that player/effect/turn. A keyed effect also excludes names from
  all Raids that player completed this turn, including normal Raids and tops
  that have left play. Declined and failed Raids do not consume a name.
- Card-level `fieldPlayRestrictions: CardRestrictions[]` prohibits matching
  incoming cards while its owner is on the player's field and its continuous
  ability is not suppressed. This applies to normal and effect plays, including
  queued placement/Raid, but not ordinary field movement.
- `preventAttacking.playerAttackLimit` installs a player-wide turn cap using
  all attacks already declared that turn. It also covers later entrants and
  remains until expiry even if the originating card leaves.

> Authoritative reference for the card ability translation agent.
> Source: `src/game/`, `src/types/actions/actionTypes.ts`, `src/types/actions/deckWindow.ts`, and `src/types/actions/schemas.ts`.

---

## Important: Read ENGINE_CAPABILITIES.json First

All ActionTypes, ConditionTypes, field names, enum values, and runtime execution
patterns are in `ENGINE_CAPABILITIES.json`, generated from source.

Run `yarn verify:capabilities` before translation. The selected engine revision
or package identifies the source, and `digestSha256` links the index to this
document. When engine support changes, update the digest in the engine repo,
run `yarn generate-capabilities` there and commit both references together.

Use the index for field discovery. Only fields required by every variant appear
in `requiredFields`. For example, `scheduleDelayedAbility` requires `resultKey`
when `triggerPlayer` is `opponent` even though the self branch allows omission.
Validate the chosen branch against its Zod schema before writing a card.

This file contains translation strategy, pattern examples, known failure modes,
and invariants. It is the _how to think_ reference, not the authoritative type
catalog. Do not use a type name that is not in `ENGINE_CAPABILITIES.json`.

---

## Translation Output Contract

- For Anthropic batch translation, output one raw JSON object:
  `{ "cardNumber": string, "abilities": CardAbility[] }`.
- Do not include a preamble, explanation, markdown, code fence, or comments.
- If the card has no non-trigger abilities, output `"abilities": []`.
- Ability `id` must be unique: `<cardNumber>-<timing>-<shortDescription>`. Duplicate IDs break OPT tracking silently.
- Every ability must include a non-empty `description`.
- Each ability `description` must match the original printed text segment for
  that specific ability exactly. Do not omit this field and do not rely on the
  card-level description as a UI fallback.

### Card-Level Translation Fields

Some printed text changes how a card is identified while it is still in a
hidden/source zone rather than adding an executable ability. Use card-level
fields for those cases instead of inventing a continuous action.

**Permanent prohibited field entry**

Use `prohibitedFieldEntryZones` when a card permanently cannot enter one or
more field lines. This is a card-intrinsic rule, not a continuous ability or a
play restriction, so it applies from hand, deck, sideline, resolution, and
either field line through normal play, effect movement, pending placement,
deck-window placement, and swaps.

```json
"prohibitedFieldEntryZones": ["energyLine"]
```

The attempted entry is cancelled without paying costs, replacing a field card,
or recording movement. It does not make the card immobile: a card prohibited
from Energy Line may still enter Front Line and move Energy Line → Front Line.
If the card is currently ability-suppressed on its owner's field, the printed
rule is suppressed as well; stale suppression outside the field does not
bypass the rule.

**Deck-only alternate AP cost**

For SYN/1-016, use `"apCost": 2, "alternateDeckApCost": 1`. While in the
deck or a deck-origin look window, either value can satisfy both `apMin` and
`apMax`. The alternate value never changes payment. A free play still needs
a separate AP waiver.

**Deck-only alternate required energy**

Use `alternateRequiredEnergy` when a card says it may be treated as a different
required-energy/color profile while in deck, such as "treat this card as if its
required energy is [Green x3] while in your deck."

```json
"alternateRequiredEnergy": [
  {
    "zones": ["deck"],
    "requiredEnergy": 3,
    "color": "green"
  }
]
```

This is additive, not a substitution. While the card is in deck or in an active
deck window sourced from deck, it can match either its printed profile or an
active alternate profile. Outside deck/deck-window contexts, only its printed
profile applies unless another supported effect changes it. Color and required
energy must match the same profile; do not rely on a printed color plus an
alternate energy value from a different profile.

**Alternate required energy in all locations**

Use the literal `"all"` for cards like TRK/1-035 ([Bandai Q805–Q809](https://www.unionarena-tcg.com/jp/faq/list.php?series=UA17BT)).
This also applies to detached cards and revealed cards. A single profile must
satisfy the color and energy bounds together. The field sum uses the highest
matching energy once per character. Play and Raid payments still use the
normal cost calculation, and original-energy bounds only inspect printed energy.

```json
"alternateRequiredEnergy": [{ "zones": "all", "requiredEnergy": 5, "color": "blue" }]
```

**Comparing active front-line characters**

Use `fieldComparison` with `value: "frontLine"` and a state filter to count
characters on each front line at resolution. The controller is the left operand.
Set `isResting` to true to compare resting characters instead. Without a filter
the condition still compares raw field properties, including array lengths.

```json
{
  "type": "fieldComparison",
  "value": "frontLine",
  "operator": "<",
  "restrictions": { "type": "character", "isResting": false }
}
```

**Current field required energy**

For a threshold on the total required energy of your characters, use this single
source in `aggregateCount`. Each character on either of your field lines contributes
its highest active required-energy profile once, including resting characters.
Sites, cards underneath, off-field cards and virtual count bonuses do not contribute.

```json
{
  "type": "aggregateCount",
  "operator": ">=",
  "value": 25,
  "sources": [
    {
      "source": "zoneAggregate",
      "zone": "field",
      "targetField": "self",
      "mode": "sum",
      "property": "requiredEnergy",
      "restrictions": { "type": "character" }
    }
  ]
}
```

**Continuous count contribution**

Use `countContribution` on a continuous ability when printed text makes the
source card count as additional matching cards for its controller's abilities.
This is a read-time contribution, not an action or a global zone-size change.

```json
{
  "timing": "continuous",
  "description": "When counting [SampleGroup] affinity cards with one of your abilities, you may treat this character as if it were two cards.",
  "actions": [],
  "countContribution": {
    "amount": 1,
    "restrictions": { "affinity": "SampleGroup" }
  }
}
```

- The source must already be in the evaluated query's matching candidate set.
- Contributions apply only to the source controller's ability count and stack
  once per eligible source card.
- `excludeSource`, distinct/unique-property counts, raw zone lengths, costs,
  and unrelated restrictions do not receive a contribution.

**Pre-play event target selection**

Use `prePlayTargetSelection` for event cards whose AP cost depends on the card
chosen as the event target. The engine chooses the target before paying the
event's play AP cost, filters out targets the player cannot afford after target
specific reductions, then resumes the event's normal `onPlayed` ability with
the chosen target available as `lastChosen`.

Do not model the pre-payment target choice as a separate printed ability. Keep
the event effect itself in the normal `onPlayed` ability and target
`lastChosen` when the effect acts on the pre-selected card.

```json
"prePlayTargetSelection": {
  "restrictions": {
    "type": "character",
    "affinity": "Eastern Federation",
    "zones": ["frontLine"],
    "targetField": "self"
  },
  "apCostModifiers": [
    {
      "restrictions": { "name": "Sample Rider" },
      "reduction": { "ap": 1 }
    }
  ]
}
```

#### Controller-only intrinsic actions

Use `intrinsicMovementRestriction: { "onlyByControllerAbility": true }` for
"cannot move except by one of your abilities." This applies to movement between
field lines, including Step and swaps; it does not prevent being played or
removed to hand/sideline/deck. Retain separate printed play restrictions.
Add `destinationZone: "frontLine"` (or `"energyLine"`) when the printed rule applies only to movement into that line.

Use `intrinsicMovementRestriction: { "onlyBySourceAbility": true, "destinationZone": "frontLine" }`
when only this card's own effect may move it to the front line. The ability
must come from the moving instance under its controller. Other copies, allies,
opponents and ordinary movement cannot use the exception. Suppression lifts
the printed restriction. Use exactly one of the two movement exceptions.

Use `intrinsicReadyRestriction: { "onlyByControllerAbility": true }` for
"cannot be switched to active except by one of your abilities." Automatic ready
and opponent abilities fail; the controller's abilities can ready the card.
A stronger `preventReady` effect still blocks those abilities. One-time numeric
ready-prevention counters are consumed at their maintenance timing without
making an intrinsically restricted card active (MST Q2205).

Both printed intrinsic restrictions are disabled by blanket base-ability
suppression only while the card is on its controller's field.

## Raid Card Invariants

If a card has `raidTargets` or `raidTargetRestrictions` defined:

1.  **Keyword**: Must include `"raid": { "name": "raid", "value": 1 }` in the `keywords` object.
2.  **Mandatory Trigger**: Must include an `onTrigger` ability with `triggerType: "raid"` and a `raid` action.
3.  **Mandatory Activation/Movement**: Must include an `onPlayed` ability with condition `{ "type": "isRaided" }` that handles `switchState: active` and `moveToZone: frontLine` (optional if in Energy Line).
    - The engine resolves this activation only for the character that just completed a Raid, before its printed When Played abilities. Repeating When Played does not repeat Raid readiness or movement.
    - "May move to the front line" is a real player choice. Never place `moveToZone: frontLine` directly in the activation's `actions`; use both `move-to-front` and `stay-in-energy` choices from the canonical pattern below.
    ```json
    {
      "id": "<cardNumber>-onPlayed-raid-activation",
      "timing": "onPlayed",
      "description": "Raid: Switch to active. May move to the front line.",
      "conditions": [{ "type": "isRaided" }],
      "actions": [{ "type": "switchState", "target": "self", "state": "active" }],
      "choices": [
        {
          "id": "move-to-front",
          "description": "Move to the front line.",
          "actions": [{ "type": "moveToZone", "target": "self", "destinationZone": "frontLine" }],
          "conditions": [{ "type": "zoneCheck", "value": "energyLine" }]
        },
        {
          "id": "stay-in-energy",
          "description": "Stay in the energy line.",
          "actions": [],
          "conditions": [{ "type": "zoneCheck", "value": "energyLine" }]
        }
      ]
    }
    ```
4.  **Description Gating**: Parse the card description for the `<img alt="Raid" .../>` icon.
    - Any ability appearing **before** the Raid icon is un-gated.
    - **Any ability** (except `onTrigger`) appearing **after** the Raid icon MUST have a condition: `{ "type": "isRaided" }`.
    - A `<br>` line break or a later timing icon such as `When Played` does not end Raid gating. For example, `Raid ...<br>When Played: Draw a card.` means the draw only occurs when the card was Raided.

**Structured Raid target restrictions**

Use `raidTargets` for exact card names, card numbers, and simple energy-range
Raid clauses. Use `raidTargetRestrictions` when a Raid clause is naturally a
restriction object, such as "Raid on a character with [Four Sample Weapons]
affinity." `raidTargets` and `raidTargetRestrictions` are OR'd together, so a
card may use both for mixed named and affinity-based Raid clauses.

```json
"raidTargets": ["FixtureCG FixtureCH"],
"raidTargetRestrictions": [
  { "type": "character", "affinity": "Four Sample Weapons" }
]
```

Raid target matching rejects targets that are already Raided or that have their
own printed Raid support (`raidTargets` or `raidTargetRestrictions`). Temporary
Raid target permission is still modeled with the granted replacement effect
below.

### Temporary Raid Target Permission

Some card text grants a character permission to be used as a Raid target, such as:
"Your character cards with Raid can perform Raid on this character."

Model this as a granted continuous ability on the chosen target. The granted
ability must contain a `replacementEffect` action with `effectType: "raidTarget"`.
Normal Raid target matching also recognizes the granted ability text, but the
explicit replacement marker is required for trigger Raid pre-validation and
trigger Raid target validation. It applies to non-Raid target cards that are
not already Raided.

```json
{
  "type": "gainAbility",
  "target": "choice",
  "duration": "turn",
  "restrictions": {
    "color": ["yellow"],
    "excludeRaid": true,
    "zones": ["frontLine", "energyLine"],
    "targetField": "self"
  },
  "grantedAbility": {
    "id": "<cardNumber>-granted-raidTarget",
    "timing": "continuous",
    "description": "Your character cards with [Raid] can perform Raid on this character.",
    "actions": [{ "type": "replacementEffect", "effectType": "raidTarget" }]
  }
}
```

A `raidTarget` permission may carry `restrictions` that describe the Raid card
(the source). `name` and `hasRaid: true` keep their existing behavior; every
other supported field is checked against the Raid source with the normal card
filters (`checkCardMatch`), for example
`{ "affinity": "Yorozuya", "hasRaid": true }` or
`{ "type": "character", "name": { "type": "regex", "value": "DEN-O" } }`.
Supported fields are `name`, `excludeName`, `type`, `color`, `affinity`,
`affinityOtherThan`, `notAffinity`, `hasAnyAffinity`, `hasRaid`, `excludeRaid`,
`cardNumber`, `cardId`, `energyMin`, `energyMax`, `baseRequiredEnergyMin`,
`baseRequiredEnergyMax`, `bpMin`, `bpMax`, `baseBpMin`, `baseBpMax`, `apMin`,
`apMax`, `hasTriggerType`, `excludeTriggerTypes`, `hasAnyTrigger`, and `anyOf`
of those. Any other restriction field, including selection fields such as
`maxSelection`, fails card validation, including inside nested `anyOf` branches
and permissions granted through `gainAbility`.

### Stepped Raid and Raid Prerequisites

**Stepped Raid (`steppedRaidTargets`)**

When a card specifies it can raid on top of an already-raided character (e.g. "You can raid this card onto the raid source of a <FixtureAZ> or <FixtureAY> in Raid State by placing the top card of that character face-down under its raid source card"), specify `steppedRaidTargets` on the top level and in `keywords.raid`.

```json
"steppedRaidTargets": ["FixtureAZ", "FixtureAY"],
"keywords": {
  "raid": {
    "name": "raid",
    "value": 1,
    "steppedRaidTargets": ["FixtureAZ", "FixtureAY"]
  }
}
```

When a stepped raid occurs, the existing top card of the target character is tucked face-down (`visibility: "private"`) under the raid card, preserving the original raid base and existing cards under it.

**Raid Prerequisites (`raidPrerequisites`)**

When a card specifies prerequisites that must be met before raiding (e.g. "This card can only raid if there is a <FixtureDC> on your area" or "This card can only raid if there are <FixtureDW> and <FixtureBQ> on your area"), define `raidPrerequisites` on `keywords.raid` as an array of `CardCondition` objects.

```json
"keywords": {
  "raid": {
    "name": "raid",
    "value": 1,
    "steppedRaidTargets": ["FixtureAZ", "FixtureAY"],
    "raidPrerequisites": [
      {
        "type": "cardExists",
        "targetCardName": "FixtureDC",
        "restrictions": { "zones": ["frontLine", "energyLine"] }
      }
    ]
  }
}
```

---

## Optional menu selection

For up to one or two distinct options, set `minChoices: 0` and `maxChoices: 1` (default) or `2`. For one optional pick per matching field card, set `maxChoices` to a `fieldCount` with `baseValue: 0`, `perCount: 1` and the matching restrictions. Only the controller’s field is supported. Omit `restrictions.targetField` or set it to `self`. The limit is captured when the menu opens and capped at the available choices. Picking may stop early. Selected options resolve in printed order, including when selected in reverse. [Bandai Q2473 and Q2474](https://www.unionarena-tcg.com/jp/faq/list.php?series=EX18BT)

For MGS-2-015, use `resolveActionsBeforeChoice: true` with a `sideline` action targeting `choice` from the controller's hand (`targetField: "self"`, `minSelection: 0`, `maxSelection: 1`, `saveResultAs: "pitch"`). Set `choiceCountUpgrade: { resultKey: "pitch", maxChoices: 2 }` on the ability. Only a completed sideline grants the extra pick.

## Where to put `choices`

Translating agents often mistakenly embed the `choices` array inside an action object or effect type. **This is fundamentally invalid and will fail parsing.**

Put the initial `choices` menu on `CardAbility`. For a pay-then-choose branch, put the nested `choices` menu on the corresponding `CardChoice` alongside its `actions`. Keep branch menus out of individual actions.

**Pattern**: "Choose one of the following:" or "Do X. You may do Y instead."

- **Auto-select**: If only 1 valid choice remains (e.g. costs can't be paid for others), it auto-selects.
- For a later optional step on a fixed card (UA03NC/BLK-2-002 and 010), use one
  conditional branch with `minChoices: 0`, `maxChoices: 1` and
  `resolveActionsBeforeChoice: true`. A final `playLookedCards` window completes
  placement and remainder ordering before the branch checks the current field.
  Finishing without a choice preserves earlier actions.
- **Ordering**: Top-level `actions` normally execute after branch selection and before the selected branch's actions. Set `resolveActionsBeforeChoice: true` when printed text requires those actions to resolve before the player selects a branch. On an Event, an unconditional opening `chooseTarget` with a positive minimum and only field zones must have enough legal candidates before the card can be used.
- **Required opening target**: Set `requireLegalOpeningTarget: true` on an Event's On Play ability or an Activate Main ability when the first applicable operation requires a target before payment. Author a positive selection minimum and put any mutually exclusive opening operations in action order with board-state conditions. A required prompt on the admitted non-optional ability cannot be skipped while a legal selection exists. Target choices that depend on earlier results are checked during resolution.
- Use `chooseAllIf` for an ability's own conditions for resolving all valid choices. Set `allowChoiceSelectionOverride: true` on a choose-one ability that a matching field effect may convert.
- **Optional conversion**: `modifyChoiceSelectionMode` can set `optionalOnUse: true`
  to ask whether to convert each matching modal ability when it resolves. Declining
  leaves the field effect available; accepting consumes one `useLimit`. Use
  `useLimit: 1`, `abilityTiming: "onPlayed"`, `duration: "turn"`, and purple
  restrictions for UE20BT/TSK-2-057. The unused effect expires at turn
  end. Omitting `optionalOnUse` preserves automatic conversion; omitting
  `useLimit` preserves unlimited uses during the duration. This optionality
  belongs to the later conversion, not to the ability that installs the effect
  and restores AP.

```json
{
  "id": "<cardNumber>-onPlayed-choices",
  "timing": "onPlayed",
  "actions": [{ "type": "draw", "count": 1 }],
  "choices": [
    {
      "id": "option-a",
      "description": "Sideline a 2000 BP character",
      "actions": [
        { "type": "sideline", "target": "opponentChoice", "restrictions": { "bpMax": 2000 } }
      ]
    },
    {
      "id": "option-b",
      "description": "Pay cost to sideline 4000 BP character",
      "cost": { "resting": true },
      "actions": [
        { "type": "sideline", "target": "opponentChoice", "restrictions": { "bpMax": 4000 } }
      ]
    }
  ]
}
```

**Conditional Branches**:

```json
{
  "choices": [
    {
      "id": "default",
      "description": "Move to energy",
      "actions": [{ "type": "moveToZone", "target": "self", "destinationZone": "energyLine" }]
    },
    {
      "id": "conditional",
      "description": "Sideline instead",
      "conditions": [{ "type": "cardExists", "restrictions": { "name": "Sample Scout" } }],
      "actions": [{ "type": "sideline", "target": "self" }]
    }
  ]
}
```

---

## Action Chaining & Composite Branching

Complex cards often require branching logic based on the _result_ of a previous action (e.g., "Look at top 5. If revealed is X, do Y, instead do Z").

### The `lastMovedCardMatch` Pattern

Every movement action (like `reveal` or `moveToZone`) populates a hidden context: `lastMovedCardId`. Subsequent actions in the same array can check this card's properties using a condition.

**Usage**: "Add to hand. If Event, sideline it instead."

1.  **Action 1**: `moveToZone` to `hand`.
2.  **Action 2**: `moveToZone` (target: `lastMovedCard`) to `sidelined` if `lastMovedCardMatch` is `event`.
3.  **Action 3**: `sideline` (interactive) if `lastMovedCardMatch` is **NOT** `event`.

```json
"actions": [
  {
    "type": "moveToZone",
    "target": "choice",
    "destinationZone": "hand"
  },
  {
    "type": "moveToZone",
    "target": "lastMovedCard",
    "destinationZone": "sidelined",
    "conditions": [{
      "type": "lastMovedCardMatch",
      "restrictions": { "type": "event" }
    }]
  },
  {
    "type": "sideline",
    "target": "choice",
    "conditions": [{
      "type": "lastMovedCardMatch",
      "restrictions": { "anyOf": [{ "type": "character" }, { "type": "site" }] }
    }]
  }
]
```

If a Character can also count as an Event, both conditions can match. Put the two outcomes in separate ability choices with `resolveActionsBeforeChoice: true` so the controller selects exactly one after seeing the card.

**Why this matters**: Chaining is preferred over bloating individual `ActionHandlers` with branching logic.

`lastMovedCardMatch.baseRequiredEnergyMin` compares the matched card's printed
`requiredEnergy` value before current energy reductions. Use it for wording such
as "6 or more base required energy"; the generic `energyMin` restriction checks
the card's current effective requirement instead.

---

## Timings

Use `onSidelineEntry` for a card's own “when this card is placed into your
sideline” response when the wording applies to any origin. It triggers once
after the committed entry, including life cleanup and cards released from
a Raid stack or face-down attachments. It does not trigger on departure from
the sideline or reordering within it. Field suppression at departure prevents
the response. Ordinary `onSidelined` keeps its existing origin rules. EX11BT/ARK-2-053 is the all-origin example.

| Timing           | Scanning Scope  | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| :--------------- | :-------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onPlayed`       | **Both Fields** | Triggers when any card is played.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `onAttack`       | **Both Fields** | Triggers when any character begins an attack.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `onAttackWin`    | **Both Fields** | Triggers for the attacking character after it wins a blocked/Snipe battle, after BP comparison and battle-loss movement. Orders alongside Impact on an attacking win and resolves before end-of-attack effects. Use for text like "When this character attacks and wins a battle."                                                                                                                                                                                                                   |
| `onBlockWin`     | **Both Fields** | Triggers only for the exact declared blocker after it wins an ordinary life-attack battle. A winning Snipe target is excluded. Queued context keeps attacker-relative battleResult (loss), which existing blocker conditions invert. Resolves before end-of-attack processing and never enters attacker Impact.                                                                                                                                                                                      |
| `onBattleWin`    | **Both Fields** | Triggers after an actual battle for the winning attacker, declared blocker, or Snipe defender. The winner is the triggering card. Use `triggeringCardIsSource` for "this character wins." The result stays attacker-relative. Attacking wins order alongside Impact. The defender processes revealed Life Triggers after those effects.                                                                                                                                                              |
| `onAttackEnd`    | **Both Fields** | Triggers at the true end of the attack, after normal/Impact life reveals and life trigger resolution. Use for text like "At the end of this character's attack."                                                                                                                                                                                                                                                                                                                                     |
| `whenBlocking`   | **Self Field**  | Triggers when the source card is declared as a blocker.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `onSidelined`    | **Both Fields** | Triggers when any card moves to the sideline.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `onAnyAttackEnd` | **Both Fields** | Triggers when any character finishes an attack.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `activateMain`   | **Self Card**   | Triggers when the player manually activates this card during Main Phase.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `duringYourTurn` | **Self Card**   | Passive check active while it's the owner's turn.                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `onResting`      | **Self Card**   | Triggers explicitly when this card transitions to resting.                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `whenRaidedOn`   | **Both Fields** | Triggers when a character is raided onto. Injected candidate collection ensures the base character (now under the raid card) evaluates its abilities, with `triggeringCardPreviousState` preserving pre-raid state such as attached cards. For stepped Raid, the base is the original card identified by `raidedCard`, not the previous top tucked face-down. `causeCardId` identifies the new Raid character; use `causeRestriction` with a `cardsUnderCount` restriction to check its attachments. |

If a declared blocker leaves the Front Line before battle, the attack reaches
`onAttackEnd` without Life damage or a battle result. Effects conditioned on
`battleResult` do not match that attack. This includes Sunraku (SNF-1-007)
retiring at 0 BP after its blocking ability (Bandai Q1413).

Raid cards may have `activateMain` abilities that are usable even when the card
was played without Raid, if that printed ability appears before the Raid icon.
Only add `{ "type": "isRaided" }` to an `activateMain` ability when the printed
text is Raid-gated by position or explicitly requires the card to be Raided.

---

## Synthetic Patterns (The Observer Pattern)

For “at the end of an attack by one of your characters,” use `onAttackEnd` with
`{ "type": "triggeringCardMatch", "attackingPlayer": "self" }`. It matches
the committed attacking side after battle and Life triggers, even if the
attacker has left play. It includes the source and its allies. Use a separate
line, Raid, or attack-count condition when the printed text requires it. Keep
`isNotSource` for an attack by another character; an unqualified
`onAttackEnd` still listens to the source's own attack.
Only `onAttackEnd` uses this qualifier to deliver the event to additional
observers. In other timings it filters an already eligible ability only when
the trigger identifies the exact attacker.

Complex triggers like **"When an opponent's character [attacks/is played/is sidelined]"** are implemented by observing global events from across the field.

### Pattern: When an opponent attacks

Combine `onAttack` with `isNotSource` and `duringOpponentsTurn`.

**JSON Example (FixtureBK FixtureBL)**:

```json
{
  "id": "UE16BT-KGR-1-006-onAttack-peek",
  "timing": "onAttack",
  "description": "When one of your opponent's characters attacks, you may...",
  "optional": true,
  "conditions": [
    { "type": "isNotSource" },
    { "type": "duringOpponentsTurn" },
    { "type": "zoneCheck", "value": "frontLine" }
  ],
  "actions": [{ "type": "lookAtTopDeck", "lookId": "look-1", "count": 1, "visibility": "look" }]
}
```

### Pattern: When an opponent character is played

Combine `onPlayed` with `isNotSource` and `duringOpponentsTurn`.

**JSON Example**:

```json
{
  "id": "example-onPlayed-observer",
  "timing": "onPlayed",
  "conditions": [
    { "type": "isNotSource" },
    { "type": "duringOpponentsTurn" },
    { "type": "causeRestriction", "causeRestriction": { "type": "character" } }
  ],
  "actions": [...]
}
```

---

## Implemented ActionTypes

Every action below is available for translation. Use the exact named fields shown here. Do not fall back to legacy overloaded `value` fields when a named property exists.

### Shared Action Fields

All legacy action types inherit these optional fields unless noted otherwise:

- `conditions?: CardCondition[]`
- `executeIfCount?: { operator, value }`
- `isInteractive?: boolean`
- `chosenTargets?: string[]`
- `validTargets?: string[]`
- `targetGroups?: Array<{ count, restrictions? } | { minCount?, maxCount, restrictions? }>` for actions that choose multiple target groups.
- `minSelection?: number`
- `maxSelection?: number`
- `resultKey?: string`
- `saveResultAs?: string`

Common helper fields used by some actions:

- `dynamicCount`
- `conditionalCount`
- `dynamicValue`
- `conditionalValue`
- `conditionalRestrictions`

### Causal-source trigger target

`target: "causalSource"` means the exact card identified by the resolving
trigger context's `causeCardId`. It is supported only by `gainAbility` and
`gainKeyword`; do not use it with other action types.

- It is an automatic event reference, not a player choice: do not add
  `isInteractive: true`, `chosenTargets`, `validTargets`, `minSelection`, or
  `maxSelection`.
- It never falls back to the resolving ability source, `triggeringCardId`,
  `lastMovedCard`, or a matching card elsewhere on the field.
- The referenced card must still exist and satisfy the action restrictions,
  including explicit field-zone restrictions. It is not retargeted if it has
  left play.
- Causal references intentionally bypass targeting protection because printed
  “that character” wording identifies an event participant rather than asking
  a player to choose a target.

```json
{
  "type": "gainKeyword",
  "target": "causalSource",
  "keyword": "doubleAttack",
  "duration": "turn",
  "restrictions": {
    "name": "Sample Captain",
    "zones": ["frontLine", "energyLine"],
    "targetField": "self"
  }
}
```

Saved-result chaining:

- `reveal`, `sideline`, and replacement-aware movement can persist card ids with `saveResultAs`; `searchZone` and some movement actions can save moved ids with `resultKey`.
- Later actions in the same resolution can use `target: "savedResult"` plus `resultKey` to act on exactly those saved cards.
- A follow-up `moveToZone` or `playCard` can use `restrictions` to narrow a saved reveal batch. These filters use the saved cards' current properties and zones. An eligible card outside the saved batch is never substituted.
- Canonical Zod validation requires a nonblank `resultKey` for `savedResult` and `savedResultRemainder`. A target accepted by the general vocabulary is not usable on an action without a supported `resultKey` field. `target: "targetGroup"` likewise requires a nonblank `targetGroup` identifier.
- Declared selection bounds must satisfy `minSelection <= maxSelection`, including action/restriction mixed-location bounds. Do not encode contradictory bounds and rely on runtime precedence.
- Use `target: "savedResultRemainder"` when a previous `playCard` or saved-result consumer may have consumed some saved ids and the next action should operate only on the unconsumed remainder.
- Conditions can use `savedResultCardMatch` with the same `resultKey` to branch on the saved card properties. Do not put `resultKey` on arbitrary actions unless the action explicitly supports saved-result targeting.
- Numeric choices can be saved with `chooseScalar.resultKey`; later conditions can use `savedScalarComparison` to compare that saved number against the last moved/revealed card's `requiredEnergy`.

### Target Group And Selection Relation Helpers

`chooseTarget`, `sideline`, `swap`, and other interactive target actions can use
`targetGroups` when one prompt must collect cards from different buckets.

- Exact groups use `{ "count": 1, "restrictions": { ... } }`.
- Range groups use `{ "minCount": 0, "maxCount": 2, "restrictions": { ... } }`.
- Range groups allow optional selections; exact groups must be fully satisfied.
- `selectionRelation: { "type": "sharedAttribute", "attribute": "currentBp" }`
  requires all selected targets to share current BP. Use this for text like
  "choose any number of characters with the same BP."
- `selectionRelation: { "type": "sharedAttribute", "attribute": "name" }`
  checks whether targets share a card name. When a live name replacement is
  active, only the replacement name counts (even if it equals the printed
  name); otherwise the card's names are `treatedAsNames` (or the printed name
  when unset) plus its plain lookup `aliases`, which count as additional card
  names. Use this for text like "if the chosen characters have the same card
  name".

```json
{
  "type": "sideline",
  "target": "opponentChoice",
  "targetGroups": [{ "minCount": 0, "maxCount": 2, "restrictions": { "zones": ["frontLine"] } }],
  "selectionRelation": { "type": "sharedAttribute", "attribute": "currentBp" }
}
```

### Interactive Target Ownership

- `target: "opponentChoice"` selects cards on the opponent's field, but the ability's controller makes the selection.
- `target: "opponentDecision"` selects cards on the opponent's field and gives that opponent control of the target-selection step.
- For `moveToZone` and `sideline`, an opponent choosing their own card is exempt from choose-only protection, including choose-only targeting taxes. All-action rules still use the ability's original source.
- `targetGroups` are resolved in array order. The UI prompts for each group in order and previous group choices are available while validating later groups. Use this for pairings like "choose a blocker, then choose the attacker it must block."

### Selection Bounds: Optional ("Up to N") vs Mandatory ("Choose N")

In Union Arena, the difference between "up to N" and "Choose N" determines whether an effect can legally be confirmed with zero targets:

- **Optional Selection ("Up to N"):**
  - **Wording:** _"Choose up to N..."_, _"Add up to N..."_, _"Play up to N..."_.
  - **Rules:** The player may choose any count from $0$ up to $N$. Confirming 0 targets (declining) is legally valid even if eligible targets exist.
  - **Modeling:**
    - Must specify `target: "choice"` (or `"opponentChoice"`).
    - Must specify `minSelection: 0` (either top-level on the action or within `restrictions`).
    - Must specify `maxSelection: N` (or `count: N`).
    - _Caution:_ If `maxSelection` is omitted on actions like `playCard` or `modifyBP`, the engine defaults `maxSelection` to Infinity, allowing the player to illegally pick multiple cards.

- **Mandatory Selection ("Choose N" / "N"):**
  - **Wording:** _"Choose one character..."_, _"Place three cards..."_, _"Add one card..."_.
  - **Rules:** If any legal targets exist, the player **must** choose $N$. They cannot confirm 0 targets. (The effect only resolves with 0 targets if no valid targets exist in the target zone).
  - **Modeling:**
    - Must specify `target: "choice"` (or `"opponentChoice"`).
    - Must specify `minSelection: N` (either top-level or within `restrictions`).
    - Must specify `maxSelection: N` (or `count: N`).
    - _Caution:_ In `getSelectionBounds()`, the engine defaults `minSelection` to `0` whenever `minSelection` is omitted on non-hand-discard actions (`switchState`, `modifyBP`, `sideline`, `searchZone`). If you write `count: 1` or `maxSelection: 1` without `minSelection: 1`, the player will be able to confirm an empty selection (0 targets) and illegally bypass the mandatory effect.
    - For a mandatory opening `sideline` choice on an Event whose legal candidates are known before play, `requiresTargetOnEventPlay: true` checks the authored selection minimum before spending AP. The resolver still advances to independent actions when a legally chosen card stays on the field. Leave this unset for later choices that depend on earlier actions.

### Core Legacy Actions

**`draw`**

- Purpose: Draw cards to hand or life.
- Properties: `targetPlayer?`, `count?`, `dynamicCount?`, `conditionalCount?`, `destinationZone?`, `drawChoice?`.

```json
{ "type": "draw", "count": 1 }
```

- To make the opponent draw, use `"targetPlayer": "opponent"`.
- Draw the resolved count automatically; do not author numeric draw-choice
  prompts or `Draw 0` alternatives. Conditional draws use `conditions`,
  `executeIfCount`, or `conditionalCount`, as appropriate to the printed chain.
- `drawChoice` remains an implemented legacy/runtime field, but it is not the
  current card-authoring convention. Its presence in the capability/schema
  inventory is not a recommendation to add a prompt. Use it for the explicit
  card-specific exceptions documented above and for an optional opening draw
  of one with a printed continuation (STG-1-043 and STG-1-066). Use
  `drawChoice: { "min": 0 }` to offer inline Draw/Skip. Gate the continuation on
  the actual draw count only when the print says "if you do."

**`chooseScalar`**

- Purpose: Ask the resolving player to choose a number and save it for later actions in the same resolution.
- Properties: `resultKey`, plus either inclusive `min`/`max` bounds or an explicit `options` array.
- Use this for printed text such as "select a required energy amount" when a later reveal or comparison depends on the selected number.

```json
{ "type": "chooseScalar", "resultKey": "selected-required-energy", "min": 0, "max": 8 }
```

**`chooseTarget`**

- Purpose: Choose and remember a target for later `lastChosen` actions without otherwise modifying that card.
- Properties: `target`, `count?`, `restrictions?`, `targetGroups?`, `saveMode?`.
- Use this when printed text chooses a parent or reference card, then a later action operates relative to that chosen card.

```json
{
  "type": "chooseTarget",
  "target": "choice",
  "restrictions": { "zones": ["frontLine", "energyLine"], "targetField": "any", "maxSelection": 1 }
}
```

**`sideline`**

- Purpose: Move one or more target cards to sideline.
- Properties: `target`, `count?`, `saveResultAs?`, `restrictions?`, `targetGroups?`, `selectionRelation?`, `conditionalRestrictions?`, `dynamicCount?`, `dynamicValue?`.
- Movement events from `sideline` are recorded as ability-caused direct
  sideline moves: `zoneChangeCause.category: "ability"` and
  `zoneChangeCause.kind: "directSideline"`. Multiple cards sidelined by one
  action share a `movementBatchId`, so later restrictions/history checks can
  reason about the batch.

```json
{ "type": "sideline", "target": "opponentChoice", "restrictions": { "bpMax": 3000 } }
```

**`playCard`**

- Purpose: Play a card during effect resolution.
- Properties: `target`, `minSelection?`, `maxSelection?`, `playState?`, `destinationZone?`, `destinationZoneAfterPlay?`, `restrictions?`, `zones?`, `raid?`, `paySelectedCardCost?`, `resultKey?`.
- Use `zones` as the source location for new translations.
- Set `emptySlotsOnly: true` on a selected ordinary field play that explicitly requires vacant slots. Each offered line must fit without replacement and leave room for the other selected cards.
  For a freely placed, no-additional-cost group of non-Raid units from the hand, collect every line choice before the group enters. Collect its enabled When Played abilities against the full board.
  Setting `triggerOnPlayed: false` suppresses When Played abilities and preserves simultaneous entry.
  A group with `destinationZoneAfterPlay` uses sequential placement.
- Set `playStateByLine: { frontLine: "resting", energyLine: "active" }` when a card enters in a different state depending on its placement line. The ordinary field play sets its entry state when the destination is committed, including after field replacement. Omitted lines use their ordinary state. Use this option independently of `playState`, `conditionalValue`, and Raid entry. Events are ineligible.
- Use `target: "savedResult"` with `resultKey` only when an earlier action in the same resolution saved exact card ids, such as a `reveal` action.
- Pair `target: "savedResult"` with `maxSelection` when the player should choose only some of the saved cards to play.
- Always specify `minSelection` and `maxSelection` when playing "up to N" cards (e.g. `minSelection: 0`, `maxSelection: 1`). Omitting `maxSelection` allows unbounded multiple plays.

```json
{
  "type": "playCard",
  "target": "choice",
  "minSelection": 0,
  "maxSelection": 1,
  "playState": "active",
  "zones": ["sidelined"],
  "restrictions": { "color": ["purple"], "energyMax": 3, "apMax": 1 }
}
```

For the post-return portion of a `raidTopReturnToHandInstead` replacement,
`playCard` may use the action-scoped target `"directReturnedRaidBase"`. It is
valid only with `playState: "resting"`, `zones: ["sidelined"]`, and
restrictions including `energyMax`. The target is the exact direct Raid base
captured by the matching post-return trigger; it never permits selecting
another sideline card.

Use the fixed `sourceRaidBase` target for the ability source’s recorded Raid base.
Stepped Raid retains the exact ID of the original bottom card. Use `departedRaidBase`
for the base captured by the source’s departure trigger, even when it has already
split into the sideline. Set `playState` on `playCard`. Use `saveResultAs` when later
actions apply to the card that successfully entered play.

**`switchState`**

- Purpose: Set a card to active, resting, or freeze.
- Properties: `target`, `state`, `count?`, `restrictions?`.
- Use `state: "freeze"` for "cannot be set to active the next 1 time" / "the next
  time it would set to active, it doesn't" (issue #686). The Japanese reads
  "次の1回アクティブにならない" (will not become active the next one time) — a
  one-shot statement with no duration language. The freeze skips the next
  ready attempt, which can come from an effect or from turn maintenance.
  Overlapping freezes skip the same attempt and preserve any longer existing
  rest duration. A card keeps its freeze when moving between field lines, and loses
  it when leaving the field, including when placement stores a copy of the card. See [Bandai's rules FAQ, Q85–Q86 and Q104](https://www.unionarena-tcg.com/jp/pdf/qa_rule.pdf).

```json
{ "type": "switchState", "target": "self", "state": "active" }
```

**`createStateChangeRestriction`**

- Purpose: Prevent a named resting-to-active transition for each exact target.
- Properties: `target`, `restrictionKind`, `fromState`, `toState`, `duringPhases`, `duration`.
- Use `restrictionKind: "preventReady"` to block both automatic maintenance and ordinary
  effect-driven ready transitions. `"preventAutomaticReady"` blocks only automatic ready.
- A selected `whileSourceOnField` ready lock or ability suppression ends when either
  the exact source or the chosen character leaves the field. Replaying either
  instance does not restore the link. Suppression still applies to printed
  departure triggers when the chosen character leaves (Bandai Q1035 and Q1076).
- `duration: "whileSourceOnFrontLine"` follows the chosen character between field lines.
  Moving the provider off its Front Line, suppressing its abilities or removing the
  target from the field ends the link. Returning the provider does not restore it.
  Use `preventAutomaticReady` with `duringPhases: ["start", "end"]` for GMR/1-007.
- `duration: "untilEndOfTargetOwnersNextAttackPhase"` is a target-owned fixed rest lock:
  it persists while the target remains in either field line, survives source movement or
  removal, and expires after that target owner's next attack-phase-end callback queue
  fully drains. Use it only for genuinely durational printings ("until the end of ...
  next attack phase", e.g. MST-1-054, BLC-1-085). Do not use it for the
  one-shot "cannot be set to active the next 1 time" wording — that is a freeze effect
  (see `switchState` above); do not substitute `untilStartOfNextTurn` for it either.
- `duration: "turn"` is a target-owned rest lock that applies while the exact target
  remains on either field line, survives source departure and attack-phase release,
  and is removed by the normal end-turn field-effect cleanup.
- `duration: "untilStartOfNextTurn"` likewise follows the target's current
  field presence and expires at the start of the effect controller's next turn,
  before the start-of-turn trigger and ready steps.
- Create this action after the `switchState: "resting"` action that established the
  affected targets. Use `lastChosen` for a prior optional selection and
  `opponentEnergyLine` for the all-opposing-energy-line portion of an instead branch.

```json
{
  "type": "createStateChangeRestriction",
  "target": "lastChosen",
  "restrictionKind": "preventReady",
  "fromState": "resting",
  "toState": "active",
  "duringPhases": ["start", "end"],
  "duration": "untilEndOfTargetOwnersNextAttackPhase"
}
```

**`modifyBP`**

- Purpose: Change BP for a duration or based on conditions.
- Properties: `target?`, `count?`, `amount?`, `duration?`, `conditionalDuration?`, `restrictions?`, `conditionalValue?`, `dynamicValue?`, `dynamicCount?`.
- For a printed replacement duration on a resolving BP action, use `conditionalDuration: [{ conditions, duration }]`. The first matching branch sets the duration once, at resolution, for every recipient. With no match, the ordinary duration applies. For Gold Ship (UPD-1-035), check its Energy Line before the following move and scale BP from the hand remaining after the cost. For Taiki Shuttle (UPD-1-087), check Taiki's Front Line, regardless of the ally's line.
- Use `count` for the number of targets, optionally computed with the shared count
  schema. Use `amount` for the BP change per target or `dynamicCount` to compute
  that BP change.
- Use `duration: "attack"` for a resolved BP change limited to the current
  battle. It stays applied through battle outcomes and their Life triggers,
  then expires before attack-end abilities.

```json
{ "type": "modifyBP", "target": "self", "amount": 2000, "duration": "turn" }
```

**`modifyNextBpRange`**

- By default, the resolving player gains `amount` on the next qualifying BP-range choice.
- Use `targetField: "opponent"` (MGS-2-071) or `"self"` to widen only that side's field Characters. A mixed-side choice spends the bonus only if a qualifying Character on that side is selected, even if already in printed range. Omit the field or use `"any"` for an unrestricted choice.
- For every qualifying choice this turn, use `useLimit: "unlimited"` with `duration: "turn"` (the default). A resolved Event grants the bonus even after it leaves play.
- Active modifiers stack additively. Only limited modifiers are spent when the player selects at least one target with a qualifying `bpMax`, `bpMin`, or `dynamicBpMax` restriction. Empty selections and effects that apply to all matching cards leave the modifiers available.

```json
{ "type": "modifyNextBpRange", "amount": 1000, "duration": "turn" }
```

**`modifyBpRange`**

- Passive-only action with `amount`, evaluated from the controller's field at
  target-query time. Use a continuous ability with the printed zone and Raid
  conditions for persistent BP-range auras.
- Adjusts specified `bpMax`, `bpMin`, and `dynamicBpMax`, including nested `anyOf`
  branches. Applies to the choosing player's abilities, including Color Triggers.
- Stacks with temporary `modifyNextBpRange` effects, but is never consumed.
  Suppression and leaving the required zone disable the aura; resting alone does not.

```json
{ "type": "modifyBpRange", "amount": 1000, "scope": { "rangeTargetField": "opponent" } }
```

Use `scope.rangeTargetField` to adjust the range for chosen field Characters on one side. Mixed-side choices evaluate each candidate separately, including during Color Triggers.

**`gainKeyword`**

- Use `{"type":"gainKeyword","target":"self","keyword":"cantBeRaided","duration":"turn"}`
  for “This character cannot be Raided” until turn end. The recipient is
  unavailable as a base for normal, stepped, effect, and Life Trigger Raids
  while the grant is active. Other bases remain available.

- Purpose: Grant a keyword or keyword entry.
- Properties: `target?`, `keyword`, `count?`, `dynamicKeywordCount?`, `duration?`, `restrictions?`, `conditionalValue?`.
- Author a cross-card grant as `gainKeyword` with `target: "all"` on a passive
  ability. The provider's timing, zone, and conditions govern the grant. Field
  recipients are matched on every keyword read, including current line and
  `cardsUnderCount`. With no `targetField` the grant applies to the provider's
  side. Use `excludeSource` for printed "other" recipients. Leave `duration`
  unset for new passive grants. Existing Togo Shiba data with
  `duration: "turn"` uses the live passive lifetime.
- Use `dynamicKeywordCount` on a resolving ability for a computed keyword value,
  such as Damage (+1) per complete group of three cards in removal. A zero
  result skips the grant.
- Use `dynamicKeywordCount: { source: "savedResultKeywordValue", resultKey,
keyword, baseValue: 0, perCount: 1 }` to copy the current `damage+` or `impact+`
  stacks from exactly one saved character on the field. An empty result, multiple
  results, or a card that has left the field contributes zero.
- Set `firstAttackThisTurn: true` for a fixed `impact` or `snipe` grant that applies only to the chosen character's first attack that turn. Omit `duration` and `conditionalValue`. Snipe is offered at declaration, and the grant expires when that attack or turn ends.
- Supported unblockable keywords include `cantBeBlockedBpMax`, `cantBeBlockedBpMin`, and `cantBeBlockedEnergyMin`.
- `forceBlock` requires any eligible blocker if one exists. Both Skip and blocker selection use `getRequiredBlockerIdsForCurrentAttack`, which checks the current attacker's live keyword after attack effects. A paired blocker, mandatory defender or narrower BP requirement keeps its priority. With no legal blocker the attack can proceed unblocked. The combat state's `forceBlockActive` records declaration time only.
- `mustBlockIfAble` is a defender-side keyword for printed text like "This character must block your opponent's attacks if able." Do not confuse it with `forceBlock` / `forceBlockPair`: those represent attacker-side or paired effects that constrain which attacker a blocker must block.
- A resting character cannot declare a normal attack or Snipe from either line. Recheck at each declaration, including the first attack from Main. A character switched back to active may attack again if otherwise eligible.
- `mustAttackIfAble` is an attacker-side keyword for printed text like "This character must attack if able." While any character with this keyword can legally attack, only such characters may declare attacks (including Snipe), in any order. Recheck eligibility after each attack. The controller cannot end combat or the turn while one remains able.
- Grant `attackFromEnergyLine` in a continuous ability for permission that
  follows the ability's current conditions, or give it a duration on a resolving
  ability for stored permission. The permission applies to normal attacks,
  Snipe when otherwise eligible, and mandatory-attack checks.
- `immobile` blocks manual and ability-driven movement between Front Line and Energy Line. Use a movement-phase restriction when the text limits only that phase.

```json
{ "type": "gainKeyword", "target": "self", "keyword": "impact", "duration": "turn" }
```

**`removeKeyword`**

- Purpose: Temporarily remove or suppress a keyword from a target.
- Properties: `target?`, `keyword`, `count?`, `duration?`, `restrictions?`.
- Use this for printed text like "loses [Nullify Impact]" or "loses
  [Impact]" where keyword queries must treat the keyword as absent.
- Do not model keyword loss with `suppressAbilities`; that only suppresses
  ability timings and does not affect keyword checks.
- For battle text like "the character battling this character loses [Nullify
  Impact] for the duration of this battle", use `target: "battleOpponent"` with
  a continuous/source-scoped ability. That passive shape is consumed by the
  keyword query path during combat.
- For field-aura text like "all characters on the opponent's field lose
  [Step]", use a `continuous` ability with `target: "opponentAll"` (or
  `"opponentFrontLine"` / `"opponentEnergyLine"` / `"all"`) plus field
  `restrictions` (`zones`, `targetField: "opponent"`). The passive sync builds
  `targetMode: "restriction"` field effects evaluated live at query time, so
  printed, temporary, and raided live-grant keywords are all suppressed while
  the source's conditions (e.g. `zoneCheck: frontLine`) hold, and late entrants
  are covered. Suppression is effective, not destructive: printed
  `card.keywords` remain; assert with `hasEffectiveKeyword` /
  `getEffectiveMergedKeywordValue`, never raw `card.keywords`.

For exact keyword-value matching, combine `hasEffectiveKeyword` with
`hasEffectiveKeywordValue` (a finite positive integer). The value is compared
against the live effective merged value after temporary grants and removals;
name-only `hasEffectiveKeyword` remains presence matching.

```json
{
  "type": "removeKeyword",
  "target": "battleOpponent",
  "keyword": "nullifyImpact",
  "duration": "attack"
}
```

**`moveToZone`**

- Purpose: Move cards between zones.
- Properties: `target`, `destinationZone`, `destinationCardId?`, `restrictions?`, `duration?`, `moveLocation?`, `remainingCardsPosition?`, `faceUpOnTop?`, `resultKey?`.
- `destinationZone: "otherLine"` flips front line and energy line relative to the current location.
- Use `target: "savedResult"` with `resultKey` to move the exact cards saved earlier in this resolution.
- Set `sourceZone: "under"` to move attached cards directly. Use `target: "self"`
  or `"lastChosen"` to identify the host, or `target: "choice"` with
  `parentRestrictions` to select cards beneath eligible hosts. `restrictions`
  applies to the cards underneath. For a choice, `count: "all"` lets the player
  select any number of eligible attachments, subject to authored selection bounds.
  With an automatic target it moves all eligible attachments. Use `detachBase: true`
  for a direct zone move of the Raid base. Author a printed play with `playCard`.

```json
{ "type": "moveToZone", "target": "self", "destinationZone": "frontLine" }
```

**`gainEnergyGeneration`**

For passive field-wide energy gains, use `gainEnergyGeneration` and `generateEnergyFromFrontLine` with `target: "all"` and no duration. Use `fieldGrantColor` for a fixed granted color and `baseEnergyGenerationMax` to filter by original generation before effects.

- Purpose: Add energy generation to cards for a duration.
- Properties: `target?`, `amount`, `duration?`, `restrictions?`.

```json
{ "type": "gainEnergyGeneration", "target": "self", "amount": 1, "duration": "turn" }
```

**`replacementEffect`**

- `{ "type": "replacementEffect", "effectType": "drawRedirect" }`
  redirects a hand draw an opponent would receive from your ability. Draw the
  committed count from your own deck, and credit the cards actually drawn to
  you. The original draw chooser still confirms any variable count. Ordinary
  turn draws and deck-to-Life placement follow their own rules.
- Use live ability timing and conditions for a card provider. Grant that
  ability to a card with `gainAbility`, or resolve the replacement with
  `duration: "turn"` to grant the controller the effect for the turn.

- Purpose: Register a replacement effect.
- Properties: `effectType`, `duration?`, `restrictions?`, `triggerSubstitution?`,
  `activationMatcher?`, `targetReplacement?`, `oneShot?`, `consume?`.
- Supported `effectType` values include:
  - `"sacrificeInstead"`: substitute another matching card for a sideline move.
    With `replacementCost: { "resting": true, "placeFromHandToSideline": true,
"sidelineCount": 2 }`, the controller may instead rest the provider and
    sideline exactly two chosen hand cards to keep the protected card in place.
    Use `restrictions` to identify the protected ally, `departureCauses`
    to qualify the opponent ability (use `["opponentEvent"]` for MSS-1-034),
    and `departureDestinations` to list eligible off-field destinations.
    Include `sidelined`, `hand`, `deck`, `removal`, `under`, and `life`
    when the printed text covers any field departure. Declining resumes the
    original move. Both parts of the cost settle after the final choice.
  - `"sidelineOtherInstead"`: lets the threatened character's controller sideline
    another card matching `replacementRestrictions` instead. Set
    `departureCauses: ["opponentAbility"]` to match the opponent's authored
    sideline, even if another controller can resolve abilities during that turn.
    Omit `departureCauses` for the existing unfiltered replacement. A printed
    `oncePerTurn` limit is spent when the substitute is used. A field substitute's
    mandatory `selfSidelineToRemoval` also pays this replacement. The substitute
    moves to Removal and produces no sideline event. Other redirects do not pay.
  - `"sidelinedToEnergyLine"`: replace an opponent's sideline move with movement to energy.
  - `"battleLossToEnergyLine"`: replace battle-loss sideline movement with energy-line movement.
  - `"battleLossToRemoval"`: when active on the winning attacker, replace only that
    battle loss with direct movement to Removal. It is source-scoped, does not
  - `"battleLossToDeckBottom"` moves the defeated opponent directly to the bottom
    of their deck when the provider attacks and wins. Author any win draw
    separately as `onAttackWin` with `isSource`.
  - `"battleLossHandToDeckBottom"` is a live passive rewrite of an existing
    `battleLossToHand` on a friendly winning attacker. Supply `restrictions`
    with `targetField: "self"`, `type: "character"` and a single `name` pattern.
    Gate the provider with its printed line condition. Neither replacement
    overrides an eligible loser-owned replacement.
  - `"battleLossToHand"`: when active on the winning attacker, replace only that
    battle loss with direct movement to hand. It is source-scoped, does not
    apply to ordinary sideline moves, and is not blocked by `immobile`.
  - `"sidelineHandCardInstead"`: prompt for a hand-card replacement before a protected character is sidelined.
  - `"sidelineLifeCardInstead"`: prompt for a life-card replacement placed to Outside Area instead of a protected character leaving the area.
  - `"zeroBpToRemoval"`: replaces retirement caused by BP reduction to 0 or less with placement into the Removal Area instead.
  - `"preventOpponentRest"`: passive on the affected character. An opposing ability cannot rest it, but a freeze still skips the next eligible ready step.
  - `"cannotReturnToHand"`: passive on the affected character. It can still be chosen for a return-to-hand effect. A return cannot settle, including when offered as a cost.
  - `"sidelineAtAttackPhaseEndInstead"`: passive on the affected character. An opponent-ability sideline is replaced with a turn-duration `onCombatPhaseEnd` self-sideline. Battle losses, controller abilities, and rule-based 0 BP departures are outside its scope.
  - `"doesNotLeaveInstead"`: prevents a field departure caused by an eligible ability effect. The default is opponent effects; explicit `departureCauses: ["ability"]` includes own effects. Conditions and the ability's printed usage limits still apply; this effect is not inherently once per turn.
  - `"raidTopSidelineInstead"`: a strict, self-scoped pre-leave replacement for a
    Raided character. It requires `directRaidBaseRestrictions`,
    `departureCauses`, and hand-only `replacementRestrictions`. It is eligible
    only for a direct `raidedCard` base (never a deeper attached card) and for
    battle or an ability whose recorded `sourcePlayerId` is the opponent. On
    acceptance it sidelines the selected hand card and only the Raid top;
    the direct base and any nested Raid suffix remain in their original field
    position. It applies to sideline, removal, hand, deck, and life departures;
    movement to `under` is unsupported. Missing controller provenance fails
    closed. Do not add a destination, duration, or legacy replacement fields.
  - `"sidelineRaidTopInstead"`: a continuous optional replacement for a Raided
    character sidelined by battle, an ability, or BP reduction to zero. The
    controller may place just the Raid top into the sideline without paying a
    cost. Its direct base stays in the same slot with the stack's active or
    resting state. The top's movement enters the sideline without activating
    When Sidelined abilities. Use this for EVA-1-041.
  - `"raidTopReturnToHandInstead"`: a mandatory, self-scoped replacement for
    a qualifying Raided top. It redirects any field departure (including
    movement to `under`) to that top's controller hand without a prompt. The
    usual Raid stack split still places the exact direct base in its resulting
    zone. After the split, `onRaidedTopReturnedToHand` is dispatched only for
    this replacement and carries the returned top, direct base, prior hidden
    attachments/count, and direct base resulting zone. Pair it with
    `directReturnedRaidBaseRestriction` and the strict `playCard`
    `directReturnedRaidBase` target above for an optional direct-base replay.
  - `"moveToEnergyInstead"` is an optional continuous replacement on the
    front line. Set `departureCauses: ["opponentAbility"]` and `optional: true`.
    The owner can move the source to energy before it leaves the field or
    receives a negative modifyBP from an opponent, including a conditional or
    dynamic reduction. Automatic effects that attach the source under a card
    also offer this choice. Declining resumes the original operation. Suspended
    reductions count only original targets still in their original zones and
    dispatch BP triggers before the next action. If displacement
    would prevent entry into a full energy line, the displaced card stays in
    place and the original effect resumes. Battle, costs and rule retirements
    do not qualify.
  - `"placeTopDeckUnderInstead"` is a passive optional replacement for this
    character being sidelined by an opponent ability. Author `optional: true`
    and `departureCauses: ["opponentAbility"]`. For a face-down count gate use
    `cardsUnderCount` with `restrictions: { visibility: "private" }`.
    The host is the only choice. Acceptance places the current top card face
    down under it. An empty deck or decline allows the departure. For a
    temporary grant use `gainAbility` with the printed duration.
  - `"underCardSidelineInstead"`: a self-scoped replacement effect on a character
    with private under-cards. When the character would leave the field, the player
    may choose to detach 1 face-down (private) under-card to `sidelined` (or
    `destinationZone`) instead. Accepting detaches the selected under-card and
    cancels the character's zone change, keeping the host character on the field.
  - `"sidelineSourceInstead"`: optional source sacrifice from the Front Line for
    another matching own field character. Closed fields require
    `departureDestinations:["sidelined"]`,
    `excludeDepartureKinds:["bpReductionToZero"]`, `protectedRestrictions` and
    `optional:true`. Required sideline-cost payment is excluded. Protection is
    checked before offering; acceptance must actually sideline the source before
    canceling the protected departure. Decline or failed payment resumes once.
  - `"sidelineRaidBaseInstead"`: the same closed sideline-only filter, paying the
    exact direct `raidedCard` base rather than another attachment. Preserve printed
    own-turn, Raid and once-per-turn gates. Successful payment clears the top's
    Raid identity while retaining its line, state and unrelated attachments.
    `onSuccess:{actions:[{type:"draw",count:1}]}` queues draw only after actual
    payment, preserving it after Raid gates end. BP-zero cleanup remains a rule
    departure. Successful substitution counts as zero original cards sidelined.
    These sideline replacements can pause even fixed self-targeted actions.
    Scheduled retirement abilities must enter the normal ability queue before
    execution so an accepted or declined replacement has a continuation frame.
  - `"raidTarget"`: mark this card as a temporary legal target for an `onTrigger` Raid ability.
  - `"targetPromptReplacement"`: one-shot field effect that rewrites the target
    prompt of the next matching ability activation while preserving the
    original ability source.

```json
{
  "type": "replacementEffect",
  "effectType": "sacrificeInstead",
  "restrictions": { "name": "Sample Guardian" },
  "departureCauses": ["opponentTrigger"]
}
```

`departureCauses` filters departure reasons (`"battle"`, `"trigger"`, `"opponentAbility"`, `"opponentEffect"`, `"opponentCharacter"`, `"opponentEvent"`, `"opponentTrigger"`, `"bpReductionToZero"`). `"opponentTrigger"` requires exact provenance: `category === 'ability'`, `timing === 'onTrigger'`, `sourcePlayerId === opponent`, and `sourceAbilityId` matching the actually resolving ability.

Example: "You may choose an opposing front-line character instead of a character
on your field for the next Activate: Main ability on a <Random Token> card you
activate this turn."

```json
{
  "type": "replacementEffect",
  "effectType": "targetPromptReplacement",
  "duration": "turn",
  "oneShot": true,
  "consume": "onReplacementTargetConfirmed",
  "activationMatcher": {
    "controller": "self",
    "timing": "activateMain",
    "sourceRestrictions": { "name": "Random Token" }
  },
  "targetReplacement": {
    "replace": {
      "type": "chooseTarget",
      "target": "choice",
      "count": 1,
      "restrictions": {
        "zones": ["frontLine", "energyLine"],
        "targetField": "self",
        "type": "character",
        "minSelection": 1,
        "maxSelection": 1
      }
    },
    "with": {
      "type": "chooseTarget",
      "target": "choice",
      "count": 1,
      "restrictions": {
        "zones": ["frontLine"],
        "targetField": "opponent",
        "type": "character",
        "minSelection": 1,
        "maxSelection": 1
      }
    },
    "replaceStrategy": "firstMatchingAction",
    "branchMode": "offerOriginalAndReplacement"
  }
}
```

**`suppressAbilities`**

- Purpose: Silence abilities on target cards.
- Properties: `target`, `targetMode?`, `suppressedTimings?`, `duration?`, `scope?`, `restrictions?`.
- Use `targetMode: "liveField"` with `target: "all"` and `duration: "turn"` for
  a resolved effect on the acting player's current field. Restrictions are
  evaluated as cards enter, leave, or change identity. Use this mode with
  `suppressedTimings: ["duringYourTurn"]`. Allowed restriction fields are
  `name`, `type`, `targetField: "self"`, and `zones` (Front Line and/or Energy Line).
  Both lines are the default. The effect survives the source leaving the field and ends with the turn.
  This mode returns one installed effect. Omit it for instance-scoped targets.
- `scope: "base"` removes printed abilities and keywords while retaining gained
  abilities/keywords and already resolved BP changes. Use an explicit duration.
  Omitted scope preserves the existing all-ability behavior.
- `duration: "untilEndOfTargetOwnersNextAttackPhase"` captures each target's owner
  and lasts through that owner's next attack-phase-end callback queue. It does
  not depend on the source remaining on the field. Departure triggers observe
  the old suppression state before the effect is discarded for a later field
  entry. Printed departure triggers remain suppressed; gained ones survive.
- `turn` and `untilStartOfNextTurn` durations remain available. Timed suppression
  is tracked separately from legacy durationless suppression flags.

```json
{
  "type": "suppressAbilities",
  "target": "choice",
  "suppressedTimings": ["duringYourTurn"],
  "duration": "turn"
}
```

**`preventApReadyByAbilities`**

Use `{ "type": "preventApReadyByAbilities", "duration": "turn" }` for
EX18BT/MGS-2-024 after drawing three. This player rule survives the source
leaving and blocks AP restoration from abilities for the rest of this turn,
including Finals, optional AP selections and legacy AP `switchState`.
Spending AP, readying characters, the other player's AP and regular phase
readiness are unchanged. Subsequent actions still resolve.

**`selfChoosesIf` on an opponent-controlled menu**

For “whichever your opponent chooses … whichever you choose instead” (GMR/1-036),
set `choicePlayer: "opponent"` on every branch (at least two). Put the nonempty
array of `cardExists` checks in `selfChoosesIf.conditions` on the ability. If all
pass when the menu opens, the controller chooses. Use one saved target before the
menu and gate each branch on that result. The override affects only the menu.

**Optional placement changing a target limit**

For SYN/1-072 keep both sentences together in the printed ability description.
At the start of that clause, offer `placeUnder` with a 0–1 source choice of
Mystere on either allied line, `destinationTarget: "source"`,
`visibility: "private"` and `saveResultAs: "placedMystere"`. Follow it with
`sideline` for up to one opposing Front Line character with `bpMax: 2000`.
Use `conditionalRestrictions` to set `bpMax: 4000` only when
`savedResultCount` for `placedMystere` equals one. Choosing no opposing
character after payment leaves Mystere under the source.

**`replaceIf` on a single targeted action**

For mandatory “instead” text use one `target: "choice"` with shared restrictions
and `maxSelection: 1`. Set `minSelection: 0` only for “up to one”. All
`replaceIf.conditions` must be `cardExists` checks and must pass together.
The pending ability determines its action before target legality and taxes are
checked. The chosen action uses the original chooser and selection limits.
There is no second target prompt and no fallback if the outcome is prevented.

- For a return to hand (`moveToZone`) or a turn-long `preventBlocking`, set
  `replaceIf.with: "sideline"` (SHY/1-040, BLK/1-065, TRK/1-062, SYN/1-094).
- For `sideline`, set `replaceIf.with: "remove"` to place the card in the
  removal area (GMR/1-080).

**`restandAp`**

- Purpose: Restore AP by switching used/rested AP cards to active.
- For an amount based on active AP, use `dynamicCount: { source: "apCount", state: "active", baseValue: 0, perCount: 1 }`. It counts the controller's available, unused AP Line cards when the action resolves.
- Properties: `count?`, `selectionMin?`, `selectionMax?`.
- `restandAp` is an automated resolution. With only `count`, it restores up to
  that many used AP cards without requiring a player action. This is the normal
  translation for printed wording such as “choose up to N of your AP cards and
  switch them to active”: do not turn generic AP restoration into an avoidable
  interaction prompt.
- Do not add `selectionMin` / `selectionMax` merely because the printed text
  says “choose.” Those fields are reserved for an already-supported,
  behaviorally meaningful AP-identity decision; a prompt whose only purpose is
  deciding which otherwise fungible AP cards to restand is contrary to the
  product's action automation policy.
- Test automated AP restoration by playing/resolving the card through the
  public path and asserting the resulting AP readiness or available AP count.
  Do not require `submitApSelection` for the generic effect.
- Do not model AP cards with `apZone`, `isAp`, or `cardType: "ap"`
  restrictions. Those fields are not valid schema.

```json
{ "type": "restandAp", "count": 1 }
```

```json
{ "type": "restandAp", "count": 1, "selectionMin": 0, "selectionMax": 1 }
```

**`triggerAbility`**

- Purpose: Trigger a card ability by timing or by exact ability id.
- Properties: `abilityTiming?`, `abilityId?`, `asSource?`, `target?`, `restrictions?`.
- Use `abilityTiming` for normal timing-based triggers such as `onPlayed`.
- When `target: "lastMovedCard"` resolves to no card, skip the trigger. An optional movement that moved nothing cannot activate the source card instead. Omitted targets retain the default source behavior.
- For “return one of your characters to hand, then activate its When Sidelined ability,” use `triggerAbility` with `target: "lastMovedCard"` and `abilityTiming: "onSidelined"`. A field-to-hand return by the same resolving ability supplies the returned character and its captured departure state, including the exact Raid base for `fromTriggeringDeparture: "raidBase"`. Ordinary returns and mandatory Raid-top return replacements both supply this departure state. Explicit When Sidelined activation only runs the chosen character's ability. Actual sideline events register and dispatch sideline observers. Any later movement of that character invalidates the captured departure.
- Use `abilityId` only when the text points at one exact embedded ability.
- For an Activate Main that makes the source activate a chosen character's printed When Played ability, use `asSource: true`, `abilityTiming: "onPlayed"` and `target: "choice"` with one allied field character. The chosen card supplies the printed ability and its Raid eligibility. The activating character pays costs and receives self effects. No play event or Raid activation is repeated. Omit `asSource` for an ordinary replay by the chosen character.
- For an attacker that activates another character's printed When Attacking abilities as its own, use `asSource: true` with `abilityTiming: "onAttack"` and `target: "choice"`. Restrict the choice to one character on your field using `targetField: "self"`, `type: "character"`, field line zones, and `maxSelection: 1`. For “up to one,” set `minSelection: 0`. Each printed When Attacking ability resolves in order with the attacker as source, including costs and self targets. Choosing zero skips this effect. The action continues the existing attack.
- For “If this character has 4000 or more BP, it gains '[When Attacking] Draw a card'”, put `bpMin` on a `continuous` ability and grant the attack with `gainAbility`, `target: "self"`, no duration, and `grantedAbility.timing: "onAttack"`. A borrower checks the printed grant on the donor at selection. For “[When Attacking] If this character has 4000 or more BP, draw a card”, put `bpMin` directly on `onAttack` so the attacker checks its own BP.
- For a borrowed ability from a printed Raid section, author the existing direct `isRaided` condition on the donor's ability. It is checked against the donor before borrowing. Costs and other source conditions still use the borrowing character.

```json
{ "type": "triggerAbility", "target": "self", "abilityTiming": "onPlayed" }
```

**`lineMove`**

- For a simultaneous group, first save a single `chooseTarget` under a `resultKey`.
  On the optional second `chooseTarget`, use the same key with `saveMode: "append"`,
  `restrictions.sameLineAsSavedResult` and `restrictions.excludeSavedResultKey` set to that key.
  The line comparison uses exactly one saved card on your field before movement.
  A missing, departed or ambiguous anchor cannot match.
- Set `lineMove.simultaneous: true`, `target: "choice"`, `restrictions.targetField: "self"`
  and `restrictions.savedResultKey` to bind every saved source. Assign one move
  or swap per member. Swap partners must be distinct and on the other line.
  The batch commits before movement triggers and does not allow displacement.

- Use `mode: "moveOrSwap"` when a card can move to the other line or swap with a character there. The resolver checks both participants' destination restrictions and records both movements on a swap.
- Use `target: "self"`, `isInteractive: true`, and `restrictions: { "type": "character", "minSelection": 1, "maxSelection": 1 }` when the printed ability moves its own character. Moving into a full line uses the standard field-replacement prompt.
- For an effect that chooses one or more sources, use `target: "choice"` and author the allowed selection bounds.

**`swap`**

- Purpose: Swap cards between lines using restrictions.
- Properties: `target`, `restrictions?`, `targetGroups?`, `selectionRelation?`.
- To swap the source with one chosen partner, use `target: "choice"` and `restrictions.maxSelection: 1`. Set `minSelection: 1` for a mandatory choice. Use `sameLine: false` for a partner on the opposite line.
- A cost-free, optional `onAttack` or `onAttackEnd` ability with a single swap action spends its once-per-turn use when the player confirms a legal swap partner. Declining leaves the use available for a later attack.
- Use `targetGroups` when a card must choose one card from each of multiple zones, such as one front-line character and one energy-line character. The selected cards become `lastChosen` for follow-up actions in the same resolution.
- A `swap` can add `selectionRelation` with `attribute: "name"` as a resolution-time condition, not a pick restriction. The prompt opens whenever otherwise-legal targets exist, and players may choose and confirm any otherwise-legal targets (even if no matching pair exists on the board). At execution, the swap happens only if the chosen pair (or the chosen partner and implicit source for a single-partner `swap`) shares a card name — using only an active live name replacement when present, otherwise `treatedAsNames` or the printed name, plus any plain lookup `aliases` (for example, TKN/1-072 DEVIL JIN with alias JIN KAZAMA shares a card name with TKN/1-069 JIN KAZAMA). If the relation is not satisfied, nothing moves and the ability resolves normally. Make the ability `optional` so the player can decline; declining resolves with no swap.
- Use `target: "lastChosen"` to swap exactly two characters already selected by this ability. A shorter selection cannot swap with the source. For a rest effect with a subsequent optional swap, select the pair with `chooseTarget`, rest `lastChosen`, and offer the swap choice only when `savedResultCount` is two.

```json
{
  "type": "swap",
  "target": "choice",
  "restrictions": {
    "targetField": "self",
    "type": "character",
    "zones": ["frontLine", "energyLine"],
    "sameLine": false,
    "minSelection": 1,
    "maxSelection": 1
  }
}
```

```json
{
  "type": "swap",
  "target": "choice",
  "targetGroups": [
    {
      "count": 1,
      "restrictions": { "targetField": "opponent", "type": "character", "zones": ["frontLine"] }
    },
    {
      "count": 1,
      "restrictions": {
        "targetField": "opponent",
        "type": "character",
        "zones": ["energyLine"],
        "energyGenerationMax": 1
      }
    }
  ]
}
```

**`gainAbility`**

- For a passive grant that triggers only when an attack goes unblocked, use
  `grantedAbility.timing: "onAttackUnblocked"` with no duration. Use `target: "self"`
  on the attacker or `target: "all"` with recipient restrictions on a field provider.
  The engine checks current conditions when the attack is confirmed unblocked,
  before damage. The attacker is the source. Borrowing [When Attacking] abilities
  at declaration does not include this later trigger.

- For a field provider that gives your characters a [When Attacking] ability,
  use a passive timing (such as `duringYourTurn`), `target: "all"`, no duration
  and `grantedAbility.timing: "onAttack"`. Put recipient filters on the grant.
  At attack declaration the live attacker receives the trigger and is its source
  for BP comparisons, self effects and under-card selection. The provider must
  still be on your field and eligible when the attack is declared.

- For a printed passive that grants the character its own ability when it
  attacks and wins a battle, use `target: "self"`, no duration, and
  `grantedAbility.timing: "onAttackWin"`. The grant checks its conditions when
  the attack win triggers, after battle-loss movement and before Impact.
  The attacker's ordinary ability queue applies the granted ability's
  conditions, costs, and once-per-turn limit. Each attacker has its own use.
  Raid and de-Raid reset this instance's recorded use along with its printed
  abilities. Named once-per-turn limits retain their player-wide scope.

- A granted ability with `oncePerTurn: true` is tracked for each granting card and recipient. Different cards granting the same ability to one recipient each grant a separate use.
- To grant an area BP aura, put a static `modifyBP` targeting `all` in the granted passive ability and filter the recipients with its `restrictions`. For a card already on the field, the aura takes effect as soon as the grant resolves and follows the grant's lifetime.

- Purpose: Grant a complete ability object or ability bundle.
- Properties: `target?`, `grantedAbility`, `duration?`, `restrictions?`.

```json
{
  "type": "gainAbility",
  "target": "self",
  "duration": "turn",
  "grantedAbility": {
    "id": "example-onAttack-buff",
    "timing": "onAttack",
    "description": "When this card attacks, it gets +1000 BP during this turn.",
    "actions": [{ "type": "modifyBP", "target": "self", "amount": 1000, "duration": "turn" }]
  }
}
```

**`reduceRequiredEnergy`**

- Purpose: Lower required energy for matching cards.
- Target and blocker thresholds use the card controller's reductions, including
  all-location auras. Ordinary and explicit effective-energy bounds use the
  same field value as the `cardExists` property `effectiveRequiredEnergy`.
  A movement's own recorded value takes precedence. Saved and last-moved
  card checks can fall back to departure history only while the card is
  outside both field lines. Returning to a line restores live energy checks.
  Field values exclude reductions scoped by `appliesTo` or `raidBase`.
  Dynamic limits use the effect player's perspective. Base required-energy
  filters retain printed values.
- Properties: `target?`, `amount`, `duration?`, `restrictions?`, `appliesTo?`, `raidBase?`, `raidBaseRestrictions?`.
- For a resolved ability that discounts every matching card in your hand through the turn, use `target: "all"`, `duration: "turn"`, and `restrictions: { "targetField": "self", "zones": ["hand"], ... }`. The reduction follows the current contents of the hand, survives the source becoming a Raid base, and applies to each qualifying play until turn end.
- For “when this card Raids onto a qualifying character,” author a passive
  action with `target: "self"`, `appliesTo: ["raid"]`, and
  `raidBaseRestrictions` containing `affinity` or `cardsUnderCount`.
  Both conditions must hold if authored together. The reduction checks the
  chosen base's current affinity and attachments. The card can still Raid onto
  other legal bases at its usual cost.
- For “when a card performs Raid on this character,” use `appliesTo: ["raid"]`
  and `raidBase: "self"` on the base's continuous cross-card reduction. It applies
  only when that exact provider is the selected base; other copies do not stack.
  Generic Raid auras omit `raidBase`. Cost previews evaluate bases individually.

```json
{ "type": "reduceRequiredEnergy", "target": "self", "amount": 1, "duration": "turn" }
```

**`raid`**

- Purpose: Execute a raid on the source card.
- Authored Raid Life Triggers contain only `{ id, timing: "onTrigger", triggerType: "raid" }`. The constructor supplies the following runtime action; do not copy it into card data:
  ```json
  {
    "type": "raid",
    "target": "choice",
    "restrictions": {
      "matchesRaidSource": true,
      "zones": ["frontLine", "energyLine"],
      "maxSelection": 1
    }
  }
  ```
- For non-trigger abilities that grant permission to raid from an alternate zone (e.g., `onSidelined`), no action-specific fields are needed:
  ```json
  { "type": "raid" }
  ```

**`setEffectiveTypeChoice`**

Use an explicit pair of choices on the provider to allow or decline a scoped continuous substitution. Set `choiceKey` to the grant's key, `use` to `playHistory` or `playCost`, and `enabled` to true or false. The decision applies to that controller and provider for this turn until changed. It never overrides the grant's conditions, source restrictions or zones. A Main choice must be made before the relevant play or resolution. It cannot interrupt an effect already resolving.

```json
{ "type": "setEffectiveTypeChoice", "choiceKey": "substitute", "use": "playCost", "enabled": true }
```

**`addEffectiveType`**

- Purpose: Treat matching cards as an additional type for restriction matching without replacing their printed type or changing normal character/event resolution.
- Required properties: `effectiveType`, `restrictions`, and explicit `targetZones`.
- For `playedThisTurn`, scoped grants use the play's `originalSourceZone` for `targetZones`. Older events without an origin fall back to the recorded destination. Explicit `anyOf` branch zones still check the card's current location.
- Optional `abilitySourceRestrictions`: scopes the added type so only restriction checks evaluated on behalf of a matching ability source card observe it (for example, your yellow `<Terrible Tornado>` and `<Hellish Blizzard>` effects). Evaluated against the evaluating source card's live identity without recursing into effective-type rules. When omitted, the treatment applies globally.
- For an optional scoped field grant, supply a nonempty `choiceKey`. Explicit card selections still offer both types. Play history and resolved play cost reductions use printed types by default for this grant. Each can be enabled separately with `setEffectiveTypeChoice`. Other restriction checks retain both types. Model alternative outcomes with mutually exclusive choices, not two sequential conditional actions. Omit the key for mandatory treatment.
- For a static `continuous` ability, omit `duration`: the treatment is read from the active source at query time.
- For a resolving ability, set `duration` to `"turn"` or `"permanent"`; this creates an owner-scoped field effect that expires with the normal field-effect lifecycle.
- Restrictions are evaluated against printed properties, so use `excludeName: "FixtureFG"` for "other than FixtureFG." Include every affected zone explicitly; the full card-area list is `frontLine`, `energyLine`, `hand`, `deck`, `sidelined`, `removal`, `life`, and `under`.

```json
{
  "type": "addEffectiveType",
  "effectiveType": "event",
  "duration": "turn",
  "restrictions": { "type": "character" },
  "targetZones": [
    "frontLine",
    "energyLine",
    "hand",
    "deck",
    "sidelined",
    "removal",
    "life",
    "under"
  ]
}
```

For the immediate previous hand use, use `historyCheck.previousHandUse` with
`handUseMatch: { name, raid?, requiredEnergyMin?, beforeSourcePlay? }`.
The filter tests the immediately preceding use, including hand Raid and a genuine
hand Event use. Character placement by an effect, Life Raid, and Raid stack
transfer do not count as hand use. Use `beforeSourcePlay: true` on a When Played
ability to check the last hand use before that source's exact entry, including
when an effect placed the source on the field. An AP discount for a card in hand
uses the latest use and a separate `zoneCheck: hand` on the ability.
Preserve the Raid gate on printed clauses after a Raid icon.

**`setPlayEntryState`**

- `{ "type": "setPlayEntryState", "affinity": "Example Opening", "state": "active", "duration": "turn", "uses": 1 }` makes the controller’s next matching card played onto the field enter active. Use `"uses": "all"` for every matching play this turn.
- Ordinary plays, effect plays and Raids count at placement, including cards already entering active. Events and moves between lines do not count. Author any independent next hand-use discount separately with `reducePlayCost`.

**`reducePlayCost`**

- Purpose: Lower AP and/or energy for play-cost evaluation.
- Properties: `reduction`, `restrictions?`, `dynamicEnergyMax?`, `useLimit?`, `useLimitPer?`, `untilNextPlayOf?`, `appliesTo?`, `duration?`, `playStateOverride?`.
- On a resolving ability, `useLimitPer:"requiredEnergy"` discounts one matching
  play per distinct printed required energy this turn. Only committed plays
  spend values. Cost previews and modified energy payments leave the printed
  value unchanged. Omit `useLimit` and `untilNextPlayOf` in this mode.
- On a resolving ability, `dynamicEnergyMax` computes and stores the printed
  required-energy ceiling when the reduction is created. It keeps other
  restrictions and the resulting ceiling persists until the reduction expires.
- `playStateOverride:"active"` pairs active entry with the same transient next-play
  reduction. Use `untilNextPlayOf`, ordinary `appliesTo:["play"]` and `duration:"turn"`.
  Both restriction sets, including their source zones, must match for pricing,
  entry and consumption. Apply state before OnPlayed. Failed/unmatched/Raid/effect
  plays retain it, including queued effect plays; turn end expires it. A returned
  source can itself consume the paired transient effect.

```json
{ "type": "reducePlayCost", "reduction": { "ap": 1 }, "restrictions": { "name": "Sample Shopkeeper" } }
```

**`winGame`**

- Purpose: Record a card-effect win for the specified player.
- Properties: `winner`.
- Supported winners: `"self"` and `"opponent"`.
- Use this for alternate win conditions. The action writes pending game-end
  state; the game boundary converts that state to boardgame.io gameover. Do not
  try to call boardgame.io events from card JSON.
- A resolved `winGame` terminates the active resolution chain; later actions in
  the same ability should not be used to prompt or mutate after the win.

```json
{ "type": "winGame", "winner": "self" }
```

**`grantCostReplacement`**

- Purpose: Replace an AP component of an `activateMain` cost. Use a passive self action for an ongoing replacement. A resolved action grants the replacement to its resolved targets for the rest of the turn.
- Properties: `target?`, `timing`, `replace`, `with`, `optional?`, `restrictions?`, `nextMatchingActivation?`.
- For a resolved “next Activate Main this turn loses Pay 1 AP” (UAPR/SYN-P-003), omit `target`, use `nextMatchingActivation: true`, `timing: "activateMain"`, `optional: false`, `replace: { ap: 1 }`, `with: {}` and `restrictions: { targetField: "self", name: "Daisy Ogre", color: ["red"] }`. Match the source at activation, including later entrants. Only a committed activation with a 1 AP component spends the waiver. Other costs and the original cost history remain intact.
- For a targeted waiver, use `chooseTarget` followed by `target: "lastChosen"` and `with: {}`. Other cost components still apply. An optional replacement lets the player choose among affordable payments.

```json
{
  "type": "grantCostReplacement",
  "target": "lastChosen",
  "timing": "activateMain",
  "replace": { "ap": 1 },
  "with": {},
  "optional": true
}
```

**`reduceExtraDrawCost`**

- Purpose: Lower the AP cost of the active player's extra draw/AP draw while the passive is active.
- Properties: `amount`.

```json
{ "type": "reduceExtraDrawCost", "amount": 1 }
```

**`placeUnder`**

- Use `sourceRestrictions` to filter the cards being placed and
  `destinationRestrictions` to filter their host. Use `visibility: "private"`
  when the placement is face-down.
- Set `savedResultKey` in either restriction object to admit only exact instances
  saved under that key in the current resolution. A missing or empty result
  admits no instances. A destination restriction still uses the host selection
  flow unless `destinationTarget` binds an explicit host.
- Use `sourceRestrictions.zones: ["under"]` to select attachments under Field hosts
  on the selected side. For a private transfer use `sourceRestrictions.visibility:
"private"` and `visibility: "private"`.
- For a choice of undercards, use `parentRestrictions` to constrain the
  original Field host separately from the attachment and receiving host. Use
  `{ "type": "character" }` when cards under Sites are ineligible.
- Use `destinationTarget` to bind to an existing target such as `"source"`.
  Omit it to let the player select a host when multiple hosts qualify.

**`searchZone`**

- Purpose: Search a non-deck zone (e.g. `sidelined`, `removal`, `life`) and move matching cards.
- Properties: `target`, `count?`, `restrictions`, `destinationZone`, `showEmptySelection?`.
- Use `showEmptySelection: true` with `minSelection: 0` when the player must see an empty picker and confirm to continue. Failed action conditions leave this picker empty.

> [!IMPORTANT]
> In Union Arena, zone searches (salvage from sideline/removal, life recovery, cost payment) are **player-interactive choices**. You **must** specify `"target": "choice"` (or `"opponentChoice"`). If `target` is omitted, the engine treats the action as non-interactive and auto-moves the first matching card(s) without prompting the player!

- For **"Add up to one [X] from your sideline to your hand"** (optional/declineable):

```json
{
  "type": "searchZone",
  "target": "choice",
  "count": 1,
  "destinationZone": "hand",
  "restrictions": {
    "zones": ["sidelined"],
    "minSelection": 0,
    "maxSelection": 1,
    "type": "character"
  }
}
```

- For **"Add one [X] from your sideline to your hand"** (mandatory selection):

```json
{
  "type": "searchZone",
  "target": "choice",
  "count": 1,
  "destinationZone": "hand",
  "restrictions": {
    "zones": ["sidelined"],
    "minSelection": 1,
    "maxSelection": 1,
    "type": "character"
  }
}
```

- For **costs** (e.g. "Place three cards from your sideline into your removal area"):

```json
{
  "type": "searchZone",
  "target": "choice",
  "count": 3,
  "destinationZone": "removal",
  "restrictions": {
    "zones": ["sidelined"],
    "minSelection": 3,
    "maxSelection": 3
  }
}
```

- **Non-interactive searches:** The only legitimate non-interactive `searchZone` is an unconditional sweep such as _"Place all cards from your sideline into your removal area"_ (`count: "all"`, no `target`).

**`placeFromDeck`**

- Purpose: Blindly move cards from a Deck edge to another zone.
- For `whenRaidedOn`, set `destinationZone: "under"` and `destinationTarget: "causalSource"` to place the card face down under the raider on your field. The base is the triggering card. `placeUnder` accepts the same causal binding and still checks its host restrictions. Both actions require the captured host to remain on the field.
- Properties: `count?`, `dynamicCount?`, `sourceEdge?`, `destinationZone`, `restrictions?`, `saveResultAs?`. Use only one count form. `sourceEdge` defaults to `"top"`; set it to `"bottom"` for bottom-first movement without a look or reveal.
- `savedResultPrintedStat` reads one exact saved card by `resultKey`. Use `stat: "requiredEnergy"`, `"basePower"`, `"apCost"`, or `"energyGeneration"`. These are printed values. Generation ignores temporary changes and field grants. When adding a constant, gate the follow-up on a successful saved movement. Empty, missing, and multiple-card results contribute zero. The card may change zones while the resolution is active.
- `saveResultAs` records the IDs of cards successfully moved by this action in
  the current resolution. Later actions can use that saved result for exact
  card targeting or matching.

```json
{ "type": "placeFromDeck", "count": 1, "destinationZone": "under" }
```

**`deRaid`**

- Purpose: Remove the top raid card and restore the base card.
- When a Raid top leaves and its base stays on the field, the base keeps the
  active or resting state. A skip of the next ready applied to the former top,
  such as a yellow Color Trigger, does not carry over to the base.
- Properties: `target`, `destinationZone?`, `restrictions?`, `moveLocation?`, `detachBase?`, `visibility?`, `saveResultAs?`.
- A `moveToZone` choice from `under` with `detachBase: true` only offers direct Raid bases of eligible hosts. Both movement forms support `saveResultAs` for the detached card.
- For an optional hand pitch followed by mandatory detachment, use `cost: { placeFromHandToSideline: true }` and a first `moveToZone` choice with `sourceZone: "under"`, `detachBase: true`, and `minSelection: 1`. The hand cost is offered only when a valid base exists. Paying commits the required base choice.
- Use `detachBase: true` when the effect moves a base card from under the raided character instead of removing the top raid card.
- Use `visibility: "public"` for face-up life placement.

```json
{ "type": "deRaid", "target": "self", "destinationZone": "sidelined" }
```

```json
{
  "type": "deRaid",
  "target": "self",
  "destinationZone": "life",
  "moveLocation": "top",
  "detachBase": true,
  "visibility": "public"
}
```

**`reveal`**

- Purpose: Reveal cards from a source zone, optionally moving them.
- Properties: `count?`, `dynamicCount?`, `target?`, `restrictions?`, `sourceZone?`, `destinationZone?`, `isPublic?`, `faceUpOnTop?`, `parentRestrictions?`, `saveResultAs?`.

```json
{ "type": "reveal", "count": 1, "sourceZone": "deck", "isPublic": true }
```

Set `sourceZone: "under"` for an under-card reveal. For an interactive reveal in
place, `parentRestrictions` filters hosts and `restrictions` filters the cards
underneath. Use `saveResultAs` to refer to the revealed cards in a later decision.
After a standalone reveal, `moveToZone` can move the saved card and `playCard`
can play it from under its host. Use `raid: true` and the applicable
`raidOptions` when the effect permits an effect Raid onto a legal base.

```json
{
  "type": "reveal",
  "sourceZone": "under",
  "target": "choice",
  "count": 1,
  "destinationZone": "none",
  "saveResultAs": "revealed-under-card",
  "parentRestrictions": {
    "targetField": "self",
    "zones": ["frontLine"],
    "cardId": "source"
  },
  "restrictions": { "type": "character" }
}
```

**`preventAttackDamage`**

Use `{ "type": "preventAttackDamage", "target": "self", "duration": "thisAttack" }`
for an attacking source that deals no damage in this attack (UAPR/SYN-P-002).
Gate this on the saved choice when the printed effect requires selecting an ally.
Prevents direct and Impact damage only. Blocking, battles, separate ability
damage and subsequent attacks still resolve.

**`dealDamage`**

- Purpose: Deal direct damage by removing life and triggering any revealed trigger cards.
- Properties: `target?`, `count?`.
- Omit `target` to damage the opponent. Use `target: "self"` only for self-damage. Use `count`; `amount` and `target: "opponent"` are not valid.
- Opponent damage dealt by an ability opens a mandatory face-down Life selection for the ability's controller when more Life cards remain than the damage count. Resolve any damage replacement first, then select exactly the resulting damage count. If all remaining Life cards must be revealed, selection is automatic.
- Life cards taken as damage become public as they enter Resolution. This applies to attack, Impact and ability damage, so players can see the faces while ordering or resolving their triggers. Life cards still in the pile keep their existing visibility.

```json
{ "type": "dealDamage", "count": 1 }
```

```json
{ "type": "dealDamage", "target": "self", "count": 1 }
```

**`orderDeck`**

- Purpose: Reorder the top portion of the deck.
- Properties: `count?`, `allowSplit?`.

```json
{ "type": "orderDeck", "count": 3 }
```

**`grantTargetingProtection`**

- Purpose: Grant targeting protection entries for a duration.
- Properties: `target`, `protections`, `duration?`.
- A resolved grant with `scope: "playerField"`, `target: "all"`, explicit
  restrictions, and a duration of `"turn"` or `"untilStartOfNextTurn"` installs
  one controller-owned rule even if no cards currently match. In restrictions,
  omit `targetField` or use `"self"` for the controller's field, `"opponent"`
  for the other field or `"any"` for both. The rule includes later arrivals
  and expires at the stated turn boundary. Source departure and suppression
  do not remove it. For MSS-1-056, use `targetField: "any"`, character type,
  and sideline protection with `sources: ["ability"]` and `sourceOwner: "any"`.
  This prevents sideline
  ability costs, while battle and zero-BP departures still apply.
  Tax conditions are evaluated from the paying player's perspective. Use
  `targetField: "opponent"` in a tax condition that checks the protected player's field.
  Use this scope for effects granted to a player. Ordinary continuous grants
  and effects on selected instances keep their existing scopes.

```json
{
  "type": "grantTargetingProtection",
  "target": "self",
  "duration": "turn",
  "protections": [{ "actionType": "switchState", "sourceOwner": "opponent" }]
}
```

**`generateEnergyFromFrontLine`**

- Purpose: Let front-line cards generate energy. The action updates aggregate energy immediately,
  so subsequent actions in the same resolution can check the new total.
- Properties: `target?`, `restrictions?`, `duration?`, `onlyTurnPlayed?`, `color?`.

```json
{ "type": "generateEnergyFromFrontLine", "target": "self", "duration": "turn" }
```

**`preventHandPlay`**

- Purpose: Prevent the acting player from playing cards from hand for the rest of the turn.
- Properties: `duration?`, `cardType?`.
- Omit `cardType` for a blanket hand-play lock. Use `cardType: "event"` to
  block the controller's Event cards in hand during normal and effect use.

```json
{ "type": "preventHandPlay", "duration": "turn", "cardType": "event" }
```

**`preventMovement`**

- Purpose: Create a temporary movement restriction. Omit `scope` for manual line movement between `frontLine` and `energyLine`.
- Properties: `target?`, `targetCardIds?`, `sourceZone?`, `destinationZone?`, `scope?`, `duration?`.
- Use `scope: "targetTurnLineMovement"` with `duration: "untilStartOfNextTurn"` for an opponent's character that cannot change lines during its controller's next turn. It covers manual and effect-driven line changes. Raiding over the selected character clears its restriction.
- For an unqualified “this character cannot move” grant, use `gainKeyword` with `keyword: "immobile"`. It blocks both manual and ability-driven line changes. A Raid over the affected character clears the grant.
- Frostleaf (ARK-1-079) pairs the default manual-movement restriction with `grantTargetingProtection` rules for `moveToZone` to each field line and `sourceOwner: "self"`, so abilities controlled by the affected character’s controller cannot move it.
- For a self-life movement restriction, use `scope: "ownAbility"`, `target: "self"`, `sourceZone: "life"`, `destinationZone: "sidelined"`, and `duration: "turn"`. Block the controller's own life-to-sideline movement through abilities and their costs. Preserve any independent actions before the blocked move, including the opponent sideline and Damage (2) grant. Normal damage and the opponent's effects are outside this scope.
- With `target: "lastChosen"`, the restriction is scoped to the exact cards selected by the preceding action. Use this for "those characters cannot move"; do not model it as a broad player/zone lock.
- `sourceZone` and `destinationZone` are optional filters. Omit both when the text says a card simply cannot move.

```json
{ "type": "preventMovement", "target": "lastChosen", "duration": "untilStartOfNextTurn" }
```

Card-targeted attack and block restrictions end for each chosen card when that
card leaves the field. Moving between the two field lines keeps the
restriction. A card that returns to the field starts a new field presence even
when it keeps its game-card ID. Other chosen cards retain their restrictions.

**`preventBlocking`**

Use `attackerRestrictions` to check the current attacker when a recipient tries
to block. Select the recipient with `restrictions` or a previous choice. Each
attack is checked independently. Missing attackers do not match. Combine with
`blockingScope` when both conditions must hold. This scoped grant does not count
as an unconditional block prohibition for `hasActionRestriction`.

```json
{
  "type": "preventBlocking",
  "target": "lastChosen",
  "duration": "turn",
  "attackerRestrictions": { "name": { "type": "regex", "value": "Deviluke" } }
}
```

- Purpose: Create a temporary defender-side block prohibition from a triggered or activated ability.
- Properties: `target?`, `targetCardIds?`, `duration?`, `restrictions?`.
- Use `hasActionRestriction: { kinds: ['attack', 'block'], sourceRestrictions: { affinity: 'Seigi Chojin' } }` in card restrictions to match a targeted prohibition from either listed action. The source affinity is captured when the effect resolves. Omit `sourceRestrictions` to accept any source. The check excludes player attack quotas, attack-specific scopes, and passive prohibitions. Use `savedResultCardMatch` to test a selected character after an earlier menu option grants the prohibition.
- Use `preventBlocking` / `preventAttacking` only in imperative (triggered/activated) abilities that apply temporary `fieldEffects`. For continuous/passive prohibitions (e.g. `"This character cannot attack or block"` or `"This character can only attack and block if ..."`), use `replacementEffect` with `effectType: "cannotAttack"` or `effectType: "cannotBlock"` instead — continuous/passive `preventAttacking` and `preventBlocking` actions are rejected by `CardAbilitySchema`. This is not an attacker-side `unblockableBy` effect.

```json
{
  "type": "preventBlocking",
  "target": "opponentChoice",
  "duration": "turn",
  "restrictions": {
    "targetField": "opponent",
    "type": "character",
    "zones": ["frontLine"],
    "bpBelowBase": true
  }
}
```

**`forceBlockPair`**

- Purpose: Create a temporary defender-side block requirement that pairs one specific blocker with one specific attacker.
- Properties: `targetGroups?`, `attacker?`, `target?`, `restrictions?`, `duration?`.
- Use `attacker: "source"` with a single blocker choice when the card that grants the effect is the attacker. Set the blocker restrictions directly on the action.
- When both characters are chosen, `targetGroups` must contain exactly two groups. Group 1 selects the blocker. Group 2 selects the attacker. The order matters for both engine validation and UI prompts.
- Use this for text like "the chosen character must block the chosen attacking character if able." Do not model this as a global `preventBlocking` effect.

```json
{
  "type": "forceBlockPair",
  "duration": "turn",
  "targetGroups": [
    {
      "count": 1,
      "restrictions": {
        "targetField": "opponent",
        "type": "character",
        "zones": ["frontLine"]
      }
    },
    {
      "count": 1,
      "restrictions": {
        "targetField": "self",
        "type": "character",
        "zones": ["frontLine"],
        "currentAttacker": true
      }
    }
  ]
}
```

**`modifySnipeTargetRestrictions`**

- Purpose: Restrict which targets a specific Snipe attacker may choose.
- Properties: `target?`, `targetCardIds?`, `duration?`, `restrictions?`.
- Store Snipe restrictions on the attacking/source card. Do not model high-BP targets as globally protected from Snipe.
- Evaluate current-BP restrictions using the attacker's turn, including when checking Snipe availability before an attack has been declared. The same turn context applies to granted and continuous Snipe restrictions.

```json
[
  { "type": "gainKeyword", "target": "self", "keyword": "snipe", "duration": "turn" },
  {
    "type": "modifySnipeTargetRestrictions",
    "target": "self",
    "duration": "turn",
    "restrictions": {
      "targetField": "opponent",
      "type": "character",
      "zones": ["frontLine"],
      "bpMax": 2499
    }
  }
]
```

**`delayedTrigger`**

- Purpose: Register a temporary field-effect observer that triggers a nested ability later.
- Properties: `delayedAbility`, `abilityTiming?`, `abilityId?`, `triggerRestrictions?`, `duration?`, `useLimit?`, `repeatUntilExpiry?`.
- Set `triggerEvent: "completedRaid"` with `onPlayed` timing to observe the exact completed Raid. The observer joins simultaneous effects from that Raid. Replaying a When Played ability does not create a completed-Raid event.
- Use `repeatUntilExpiry: true` to observe every qualifying card event during the duration. Omit `useLimit` and `oncePerTurn` in that mode. The default observer still has one use.
- Use this for one-shot future triggers like "the next time a matching card is played this turn." The observer lives as a field effect; do not carry extra state on the source card.
- When a positive `triggerRestrictions.chosenByAbilityThisTurn.sourceAbilityId` names the registering ability itself, the observer remembers only targets chosen in that resolution. The observer waits for a confirmed target and tracks later choices in that resolution while it remains live. If every choice is declined, no observer is registered. Observers sharing a once-per-turn ID check that limit again before firing. Separate resolutions can watch the same or different targets independently. Other history queries still check the whole turn.
- Continuous abilities can also use `delayedTrigger` to observe matching activations while the source remains on the field. The source ability's `oncePerTurn` gate is preserved when the delayed observer fires.
- `delayedAbility` is required. The effective observer timing is `abilityTiming` when specified, otherwise `delayedAbility.timing`. It must be a card-event timing; turn/phase boundaries, `continuous`, and `duringYourTurn`/`duringOpponentsTurn` are rejected. `activateMain` is supported because its event supplies the activating source card.
- Supported observer durations are `turn`, `permanent`, and `untilStartOfNextTurn`; `attack` is rejected because the handler does not preserve that lifetime. `useLimit`, when present, must be a positive integer.

```json
{
  "type": "delayedTrigger",
  "abilityTiming": "onPlayed",
  "abilityId": "example-delayed-fixtureEX-draw",
  "duration": "turn",
  "useLimit": 1,
  "triggerRestrictions": {
    "targetField": "self",
    "type": "character",
    "name": "FixtureEX",
    "affinity": "WORLDA"
  },
  "delayedAbility": {
    "id": "example-delayed-fixtureEX-draw",
    "timing": "onPlayed",
    "optional": true,
    "actions": [{ "type": "draw", "count": 1 }]
  }
}
```

**`scheduleDelayedAbility`**

- Purpose: Schedule a one-shot nested ability for the start of the opponent's
  next turn, while retaining the exact cards selected earlier in the current
  resolution.
- Properties: `delayedAbility`, `triggerPlayer: "opponent"`, `resultKey`, and
  `duration: "untilStartOfNextTurn"`. These fixed values ensure the effect is
  not cleaned up before the opponent's turn begins. The nested ability timing
  must be `"onTurnStart"`.
- Use this for time-based effects such as “at the start of your opponent's next
  turn.” Do not use `delayedTrigger`: that action observes a future card event
  and requires a triggering card.
- The selected cards under `resultKey` are captured when the action resolves
  and become available to the nested ability as `target: "savedResult"` with
  the same `resultKey`. The scheduled effect fires once only when the stored
  player reaches the nested ability's timing.

```json
{
  "type": "scheduleDelayedAbility",
  "triggerPlayer": "opponent",
  "resultKey": "chosen-target",
  "duration": "untilStartOfNextTurn",
  "delayedAbility": {
    "id": "example-next-opponent-start",
    "timing": "onTurnStart",
    "actions": [{ "type": "sideline", "target": "savedResult", "resultKey": "chosen-target" }]
  }
}
```

### Top-Deck Window Actions

Use this family for new translations that inspect, reveal, choose, or place cards from the top of the deck.

**`lookAtTopDeck`**

- For the opposing hand owner to keep one card hidden, use `reveal` with
  `sourceZone:"hand"`, `target:"opponentDecision"`, `keepHidden:1`,
  `restrictions:{zones:["hand"],targetField:"opponent",minSelection:1,maxSelection:1}`
  and `saveResultAs`. Only the other cards are revealed and saved. Zero or
  one card skips the prompt. For an optional discard, follow with
  `moveToZone` targeting `choice` from the opposing hand, with
  `restrictions.savedResultKey` bound to the reveal and bounds 0–1. Use
  `draw` with `targetPlayer:"opponent"` and `executeIfCount:{operator:">=",value:1}`.
- A held selection or opponent random pick becomes public when staged in
  resolution. Only the selected card changes visibility. The remaining cards
  keep the window's visibility while the player orders them.
- On a private look at your own deck, `chooser:"opponentRandom"` plus
  `saveResultAs` chooses exactly one card uniformly with the match RNG on
  behalf of the opponent. Only that card is revealed. Resolve it from
  `resolution` with `target:"savedResult"` before ordering the remainder.
  Neither client submits the pick. A shorter deck uses the available cards.
  Use ordinary look windows for player selections.

- Purpose: Open a look window over the top of the deck (or, with `sourceZone:
"life"`, over the owner's Life Area).
- Properties: `lookId`, `count`, `conditionalCount?`, `visibility`, `deckOwner?`,
  `viewer?`, `sourceZone?`.
- `deckOwner` selects the source deck and destination zones. `viewer` selects
  who sees a private look. Each defaults independently to `"self"` relative
  to the player executing the look, including during an opponent's turn.
  A replacement chooser executing a look remains its default viewer even
  when another player owns the interrupted resolution. Public reveals
  stay public. Blind random picks require the default viewer.
- Player and spectator snapshots replace every face-down deck entry with a
  card back, including in the owner's view. A private window grants its viewer
  only the looked cards and current prompt. Earlier private results remain
  hidden. Cards publicly moved or visible in the current authorized window can
  be targeted by later actions. Ordering arguments in deck-window move logs
  are visible only to the player who submitted the move.
- For each player to look at their own deck, finish the first window before
  opening the second with a distinct ID, `deckOwner: "opponent"` and
  `viewer: "opponent"`. Set `decisionOwner: "deckOwner"` on its choice and
  ordering steps. The resolver-relative viewer settings grant viewing alone.
  For a private opponent deck window, `viewer: "deckOwner"` assigns viewing
  and the window decisions to the deck owner.
- A window selection into hand records the real source zone and ability cause.
  It does not count as drawing. When the opponent sees their own deck, a
  selection into hand with `selectedVisibility: "private"` stays private until
  that hand entry is publicly revealed or the card changes zones.
- Moving a window card to removal records its original zone and the resolving
  ability's cause, then queues removal triggers behind the resolving ability.
  This applies to selected cards, remaining cards, and destination choices.
- `sourceZone` defaults to `"deck"`. Use `"life"` with `count: "all"` (or a
  covering count) for printed "look at all cards in your Life Area" text; the
  resolver must be both owner and viewer (omit both or use `"self"`).
  Cross-player windows require a deck source. The Life pile still uses real
  card IDs for damage targeting, so private window visibility only applies
  to the window itself. Use `visibility: "look"` and pair it with a
  `placeRemainingLookedCards` `destination: "life"` remainder. Do not use
  `reveal` visibility with a life source.

```json
{ "type": "lookAtTopDeck", "lookId": "look-1", "count": 5, "visibility": "look" }
```

`lookAtTopDeck` accepts `sourceEdge: "bottom"` for a deck window. The default
is the top. Bottom windows list cards starting at the bottom, use the same
visibility and selection contracts as top windows, and retain the source edge
through placement and rollback. If a selected card is staged for play and the
play is cancelled, the next remainder action for that window determines whether
it returns to the bottom. Life windows continue opening from the top.

`draw` accepts the same `sourceEdge` for private draws. Use two ordinary ability
choices for a printed choice of deck end.

On selectors, `affinityOtherThan` matches a card with any named affinity outside
the given labels, including cards that have both an allowed affinity and
another. Multiple allowed labels use the same separators as card affinities.
A traitless card does not match. For a field with no outside affinity, use a
`zoneCount` of zero with that restriction.

**`moveLookedCards`**

For a public reveal, `decisionOwner: "opponentOfDeckOwner"` lets the other
player select cards without transferring ownership or changing the resolver.
To bottom one of three and take the rest, set both selection bounds to one,
use destination `bottom`, then `placeRemainingLookedCards` to `hand` with
`orderMode: "keep"`. Private looks retain their original decision owner.


- Purpose: Move selected looked cards to one destination.
- Properties: `lookId`, `destination`, `selectionMin`, `selectionMax`, `restrictions?`, `selectionSlots?`, `selectionStatSumMax?`, `orderMode?`, `selectedVisibility?`, `decisionOwner?`.
- Use `selectionSlots: [restrictionsA, restrictionsB]` with selection `0..2`
  for two optional picks with different criteria in the same window. Each
  picked card must fit a different slot. A card that matches both can fill
  either slot, and the order of the picks does not affect eligibility.
- `selectionStatSumMax: { "stat": "currentBp", "value": N }` is a native
  move-window group cap. It is evaluated with authoritative current BP values
  at both selection time and confirmation; it is not a generic restriction.
- For a private (`visibility: "look"`) top-deck window moving selected cards to
  `hand`, the selected cards are publicly revealed by default. Use
  `selectedVisibility: "private"` only when the printed text specifically keeps
  the selected card hidden. The field is invalid for non-hand destinations.
- This is a selected-card reveal lifecycle only: unselected looked cards remain
  private, and the selected card has normal private hand visibility after the
  transient public reveal.

```json
{
  "type": "moveLookedCards",
  "lookId": "look-1",
  "destination": "hand",
  "selectionMin": 0,
  "selectionMax": 2
}
```

**Private selected-hand exception**

```json
{
  "type": "moveLookedCards",
  "lookId": "look-1",
  "destination": "hand",
  "selectionMin": 0,
  "selectionMax": 1,
  "selectedVisibility": "private"
}
```

**`playLookedCards`**

- Purpose: Play selected looked cards directly from the look window.
- Properties: `lookId`, `selectionMin`, `selectionMax`, `restrictions?`, `playState?`, `raid?`, `holdForDisposition?`, `decisionOwner?`.
- `playState` accepts `"active"` or `"resting"`.
- For TOA promo Rinwell's private look, reveal a single selected card with `holdForDisposition: true` and put the paired `placeRemainingLookedCards` next. With `restrictions: { "energyMax": 2, "ignoreAp": true }` and `playState: "resting"`, the resolver orders the other cards before the selected card is added to hand or legally used on the controller's turn. It uses the exact public selection, retaining required energy and avoiding intermediate hand entry on the use branch.
- For "reveal the top card; add it to hand or play/Raid it instead", open a
  separate one-card `lookAtTopDeck` window with `visibility: "reveal"`, then use
  `playLookedCards` with selection `0..1`, printed name/energy restrictions and
  `raid: true`, followed by `placeRemainingLookedCards` to `hand`. Nonmatches
  automatically enter hand; the optional play is bound to the window's exact
  card. Do not reveal into hand and then author play/keep choice branches.
- A public reveal window records its reveal before placement. Moving its
  remainder into hand does not reveal the same card again. Presentation may
  animate the public face but never controls rule progression.

```json
{
  "type": "playLookedCards",
  "lookId": "look-1",
  "selectionMin": 1,
  "selectionMax": 1,
  "playState": "active"
}
```

**`placeRemainingLookedCards`**

- Purpose: Place the unselected remainder from a look window.
- Properties: `lookId`, `destination`, `orderMode?`, `decisionOwner?`.
- `destination` accepts the deck destinations plus `"life"` (remainder path
  only — `moveLookedCards` / `chooseLookedCardsDestination` cannot target
  life). Restoring to `"life"` keeps cards face-down and commits the exact
  submitted permutation; held life windows suppress false life-depletion
  gameovers until the window completes.

```json
{
  "type": "placeRemainingLookedCards",
  "lookId": "look-1",
  "destination": "bottom",
  "orderMode": "chooseOrder"
}
```

**`chooseLookedCardsDestination`**

- Purpose: Choose one destination for the entire looked group.
- Properties: `lookId`, `choices`, `orderMode?`, `faceUpOnTop?`, `decisionOwner?`, `selectedOnly?`.
- Use `selectedOnly: true` immediately after staging a selection with `moveLookedCards` to `top` or `bottom`. This reveals only the selected cards from a private window and decides where they go. With an empty selection, the destination prompt is skipped. Follow it with `placeRemainingLookedCards` to commit both placements.
- `decisionOwner` defaults to `"resolvingPlayer"`. Use `"deckOwner"` when
  the player whose deck is open must make the selection; it authorizes input
  only and does not transfer ability costs or continuation ownership.

```json
{ "type": "chooseLookedCardsDestination", "lookId": "look-2", "choices": ["top", "bottom"] }
```

**`useLookedCardsResult`**

- Purpose: Branch on result metadata produced by a look window.
- Properties: `lookId`, `source`.
- Use this immediately before the conditional follow-up, after any intervening
  `placeRemainingLookedCards`, when the follow-up depends on the look selection.
  Use `source: "selectedCount"` for whether a card was selected into hand.
  This restores the window's saved count to `lastActionResultCount`; it does not
  preserve that running count across subsequent actions. An empty remainder can
  reset the count to zero, so placing this action before the remainder can skip
  a required follow-up when the only looked card was selected.

```json
{ "type": "useLookedCardsResult", "lookId": "look-3", "source": "selectedCount" }
```

### Common Top-Deck Look Flows

**Look N, add up to M, bottom the rest**

```json
[
  { "type": "lookAtTopDeck", "lookId": "look-1", "count": 5, "visibility": "look" },
  {
    "type": "moveLookedCards",
    "lookId": "look-1",
    "destination": "hand",
    "selectionMin": 0,
    "selectionMax": 2
  },
  {
    "type": "placeRemainingLookedCards",
    "lookId": "look-1",
    "destination": "bottom",
    "orderMode": "chooseOrder"
  }
]
```

**Look N, add up to one, then if you added, do another effect**
Use `useLookedCardsResult` after placing the remainder, immediately before the
conditional effect, so `executeIfCount` reads the saved hand-selection count.

```json
[
  { "type": "lookAtTopDeck", "lookId": "look-1", "count": 3, "visibility": "look" },
  {
    "type": "moveLookedCards",
    "lookId": "look-1",
    "destination": "hand",
    "selectionMin": 0,
    "selectionMax": 1,
    "restrictions": { "affinity": "Sample Patrol" }
  },
  {
    "type": "placeRemainingLookedCards",
    "lookId": "look-1",
    "destination": "bottom",
    "orderMode": "chooseOrder"
  },
  { "type": "useLookedCardsResult", "lookId": "look-1", "source": "selectedCount" },
  {
    "type": "moveToZone",
    "target": "choice",
    "destinationZone": "sidelined",
    "count": 1,
    "minSelection": 1,
    "maxSelection": 1,
    "restrictions": { "zones": ["hand"] },
    "executeIfCount": { "operator": ">=", "value": 1 }
  }
]
```

**Look one, choose top or bottom**

```json
[
  { "type": "lookAtTopDeck", "lookId": "look-2", "count": 1, "visibility": "look" },
  { "type": "chooseLookedCardsDestination", "lookId": "look-2", "choices": ["top", "bottom"] }
]
```

**Avoid stale looked-card counts**

- If a conditional effect says "If you added/revealed/played a card..." and the
  looked-card selection is followed by another action before the conditional
  effect, insert `useLookedCardsResult` after the intervening actions and
  immediately before the conditional effect.
- Do not put `executeIfCount` after `placeRemainingLookedCards` and expect it to
  still refer to the earlier hand/play selection. It will likely read the
  remainder count instead.

---

## Cards Under (Attachments) Patterns

Translating agents often struggle with `cardsUnder` (cards attached beneath a base character). The engine natively supports placing, detaching, and triggering off of these cards.

### 1. Placing Cards Under

Use `moveToZone` with `destinationZone` set to `"under"`. By default, it attaches the target to the card activating the ability (`sourceCardId`).

```json
{
  "type": "moveToZone",
  "target": "choice",
  "destinationZone": "under",
  "restrictions": { "zones": ["hand"] }
}
```

_(Use `placeFromDeck` for blind placement from either Deck edge.)_

### 2. Detaching as an Action (and Chaining)

Use `moveToZone` with `sourceZone: "under"` to move a card from under the character.
Follow-up actions can use the moved-card count or card attributes:

- **Count scaling:** The next action can use `executeIfCount` or `dynamicCount` relying on `"lastActionResultCount"`.
- **Card stat scaling:** The detached card is tracked as `"lastMovedCard"`, so you can grant its BP or stats to the character using `dynamicValue`.

```json
[
  {
    "type": "moveToZone",
    "sourceZone": "under",
    "target": "self",
    "count": 1,
    "destinationZone": "sidelined"
  },
  {
    "type": "modifyBP",
    "target": "self",
    "dynamicValue": { "source": "lastMovedCard", "attribute": "requiredEnergy", "multiplier": 500 }
  }
]
```

### 3. Detaching as a Cost

If the ability _requires_ discarding an attached card to activate, it MUST be structured as a cost, not an action. Use `detachFromUnder` inside `cost`.

```json
{
  "cost": {
    "detachFromUnder": { "count": 1, "destinationZone": "hand" }
  }
}
```

### 4. Revealing From Under Without Detaching

Use `reveal` with `sourceZone: "under"` to reveal cards in place. A later action
can refer to the exact revealed cards through the saved result.

```json
[
  {
    "type": "reveal",
    "sourceZone": "under",
    "target": "choice",
    "count": 1,
    "destinationZone": "none",
    "saveResultAs": "under-reveal",
    "parentRestrictions": {
      "targetField": "self",
      "zones": ["frontLine"],
      "cardId": "source"
    },
    "restrictions": { "type": "character" }
  },
  {
    "type": "moveToZone",
    "target": "savedResult",
    "resultKey": "under-reveal",
    "destinationZone": "hand",
    "conditions": [
      {
        "type": "savedResultCardMatch",
        "resultKey": "under-reveal",
        "restrictions": { "affinity": "SampleClan" }
      }
    ]
  }
]
```

---

## Shared Action Helpers

These helpers are still part of the supported action contract and can be combined with the action types above when the card text needs them.

### `dynamicCount`

Computes action repetitions at runtime based on field conditions.

```json
{
  "type": "draw",
  "dynamicCount": {
    "source": "fieldCount",
    "restrictions": { "name": "Sample Officer" },
    "excludeSource": true
  }
}
```

- Restriction-based dynamic counts use the evaluating ability source. Played-card counts combine recorded types with scoped grants at the original play zone, without changing global history.
- Supported sources include `fieldCount`, `handCount`, `handCountDifference`, `sidelineCount`, `removalCount`, `energyCount`, `lastActionResultCount`, `cardsUnderCount`, `highestFieldBp`, `historyCheck`, `playedCardHistory`, `savedResultCount`, `zoneAggregate`, and `savedResultZoneAggregate`.
- For `historyCheck` counts of `playedCard` events, `restrictions.isRaided` uses the
  recorded play's Raid flag. The count survives a card leaving the field. Older
  events without that flag fall back to live card matching.
- Use `savedResultCount` with the prior action's `resultKey` and optional
  card restrictions to scale from matching cards in that result. For filtered
  zone counts use `zoneAggregate` with an explicit zone and restrictions.
- Use `"source": "handCountDifference"` to scale from one player's hand size minus another player's hand size. It defaults to opponent minus self and clamps below zero.

- Use `"source": "savedResultCount"` with the movement action's `resultKey`
  to count only the card IDs saved under that key in the current resolution.
  An empty or missing result counts as zero. Intervening actions do not affect
  the count unless they write to the same key. For one draw per saved card,
  set `baseValue: 0` and `perCount: 1`.

### `conditionalCount`

Lets an action use different counts when specific conditions match. The count
is resolved automatically, not presented as an amount menu. The base `count`
applies when no override matches; the last matching entry overrides it.

**Conditional Raid play reference — `UE23BT/IYS-1-059`:** preserve its on-play `isRaided`
gate, draw one by default or two when your field has SampleMystic, then sideline
exactly one hand card. The normalized action sequence is:

```json
[
  {
    "type": "draw",
    "count": 1,
    "conditionalCount": [
      {
        "conditions": [
          {
            "type": "cardExists",
            "restrictions": {
              "name": "SampleMystic",
              "zones": ["frontLine", "energyLine"],
              "targetField": "self"
            }
          }
        ],
        "count": 2
      }
    ]
  },
  {
    "type": "moveToZone",
    "target": "choice",
    "destinationZone": "sidelined",
    "minSelection": 1,
    "maxSelection": 1,
    "restrictions": { "zones": ["hand"], "targetField": "self" }
  }
]
```

There is one automatic draw and one genuine discard-selection decision. Do not
replace this with `draw-one` / `draw-two` branches or a `drawChoice`. This is the
normalized target shape; the current registry/test branch menu is not evidence
that the corresponding card has already been converted.

### `dynamicValue`

Takes attributes of the card previously moved in the chain.

```json
{
  "type": "modifyBP",
  "target": "self",
  "dynamicValue": {
    "source": "lastMovedCard",
    "attribute": "requiredEnergy",
    "multiplier": 500
  }
}
```

### `conditionalValue`

Lets an action use different named values when conditions match.

```json
{
  "type": "modifyBP",
  "target": "self",
  "conditionalValue": [
    {
      "conditions": [{ "type": "cardExists", "restrictions": { "name": "SampleOfficer" } }],
      "value": 5000
    }
  ]
}
```

### `conditionalRestrictions`

Adds conditional restriction overrides using AND logic inside each branch.

```json
{
  "type": "sideline",
  "target": "opponentChoice",
  "conditionalRestrictions": [
    {
      "conditions": [
        { "type": "historyCheck", "value": "restedThisTurn" },
        { "type": "cardExists", "restrictions": { "name": "SampleOfficer" } }
      ],
      "restrictions": { "bpMax": 5000 }
    }
  ]
}
```

---

## Implemented ConditionTypes

### `zoneCheck`

Evaluates rules against a specific zone.

- **Capacity Tests**: Supports `count` and `operator`.

```json
{
  "type": "zoneCheck",
  "value": "frontLine",
  "count": 4,
  "operator": "<",
  "checkOpponentField": true
}
```

Use `countReference: "frontLineLimit"` with `value: "frontLine"` when the
comparison must follow the field's effective front-line capacity, including
continuous front-line limit modifiers. It cannot be combined with `count`.

- **Previous Zone (From / Hand)**:

```json
{ "type": "zoneCheck", "value": "deck", "checkProperty": "previousZone" }
```

- **Destination Zone**: Use for movement-trigger text that requires the card to
  end in a specific zone, such as "added from your sideline to your hand."

```json
{ "type": "zoneCheck", "value": "hand", "checkProperty": "destinationZone" }
```

For an `onPlayed` watcher, `destinationZone` can read the exact triggering
card's recorded play destination. Use `value: "otherLine"` to compare that
destination with the watcher’s field line. Pair it with `isNotSource` and
`triggeringCardMatch` for the watched name and side. Later moves of the
triggering card, including a Raid's optional move to the Front Line, do not
change the recorded placement. The relative check requires a recorded play and
does not take `count` or `countReference`.

### `triggerReason`

Checks how an event occurred.

- **Values**: `"ability"`, `"cost"`, `"battle"`, `"fromHand"`.

### `causeRestriction`

Conditions based on the card that caused the trigger (`causeCardId`).
`causeRestriction: { "isSource": true }` compares that card with the resolving
ability's source, so self-caused removal can offer a different continuation from
removal caused by another friendly card. This is a cause predicate; it does not
choose a target or apply targeting protection.

```json
{
  "type": "causeRestriction",
  "causeRestriction": { "targetField": "self", "name": "SampleRanger" }
}
```

### Standard Flow Checks

- `historyCheck`: Matches `"sidelinedThisTurn"`, `"opponentSidelinedThisTurn"`, `"playedThisTurn"`, `"restedThisTurn"`, `"performedExtraDrawThisTurn"`, `"paidApCostThisTurn"`, `"triggerAbilityActivatedThisTurn"`, `"movedOutsideMovementPhaseThisTurn"`, `"movedToZoneThisTurn"`, `"revealedThisTurn"`, `"revealedFromDeckThisTurn"`.
- `historyCheck` / `playedThisTurn` can filter recorded play provenance with
  `cause`. Use `cause: "rule"` for ordinary card use, including ordinary Raid,
  when plays performed by an ability should be excluded.
- Use `countMode: "handUses"` on `playedThisTurn` when the text counts cards
  used from hand. It counts an Event used from hand through an effect and
  excludes a Character that an effect merely places from hand. For a play
  ability that counts earlier uses, use `countMode: "handUsesBeforeSourcePlay"`.
  It stops before the exact source play, including when it came from Removal.
- `sidelinedThisTurn` / `noSidelinedThisTurn` with filters use departure-time
  event snapshots. Supported fields: `from`, `targetField`, `count`/`operator`,
  and restrictions `name`, `excludeName`, `type`, `zones` (the departure zone),
  `targetField`, recursive `anyOf`. Zod rejects other fields/restrictions.
  Unfiltered legacy predicates preserve their global boolean behavior; filtered
  identity queries do not infer missing snapshots from a card's current state.
  For an own-field FixtureAX departure, specify `targetField: "self"` and
  `restrictions: { name: "FixtureAX", zones: ["frontLine", "energyLine"] }`.

- `historyCheck` / `abilityPlayedOrRaidedCharacterThisTurn`: a successful character
  play or Raid caused by an ability controlled by the evaluating player during
  the current turn. Ordinary play and ordinary Raid do not qualify. Successful
  ability plays/Raids record source ownership before on-play triggers.
- `historyCheck` / `completedRaidThisTurn`: a successful Raid by the evaluating
  player, including normal Raid. `sourceRestrictions` supports `name` (including
  aliases) and `type` against the completion snapshot. Use `excludeSource: true`
  to omit the evaluating instance by card ID. Other restriction keys fail closed.
  Optional `apCostPaid` matches the nonnegative integer AP paid for that Raid
  after discounts, independently of zone and any ability cost. Use zero for
  free Raids, including Life triggers. A missing payment on a historical
  event does not establish a specific amount. This remains true after the Raided card leaves play. Example:
  `{ "type": "historyCheck", "value": "completedRaidThisTurn",
"sourceRestrictions": { "name": ["FixtureFC", "FixtureFD"] } }`.
  A Raid trigger activation, declined Raid, failed Raid, or Get fallback is not
  a completed Raid.

- `"opponentSidelinedThisTurn"` is event-backed and player-relative: it scans current-turn `sidelined` events for cards owned by the evaluating player's opponent. Add `restrictions` when the text needs a narrower match, such as `{ "type": "character" }`.
- `"performedExtraDrawThisTurn"` is event-backed and player-relative: it checks whether the evaluating player performed an AP draw/extra draw during the current turn.
- `"paidApCostThisTurn"` is event-backed and player-relative: it checks whether the evaluating player paid an AP cost during the current turn. This includes ability AP costs and play AP costs.
  - Add `phase: "attack"` for text like "paid an AP cost during the attack phase this turn."
  - Add `paymentSource: "abilityCost"` for text like "paid an AP cost for an ability"; omit `paymentSource` when any AP cost should count.
  - Current payment phases are `"setup"`, `"start"`, `"movement"`, `"main"`, `"attack"`, and `"end"`. Attack-phase AP payments are inferred from combat/block stage, combat state, and combat ability timings; prefer explicit card text phase filters only when the card text requires them.
- `"triggerAbilityActivatedThisTurn"` is backed by the `abilityActivated` event. The event records `abilityId`, `playerId`, `timing`, and `sourceCardId`; this condition counts current-turn activations whose `timing` is `"onTrigger"`. With `targetField: "self"` it counts the evaluating player's triggers; with `"opponent"` it counts the other player's triggers; and with `"any"` it counts either player. Omit `targetField` to preserve the compatibility behavior of counting either player's triggers.

```json
{ "type": "historyCheck", "value": "paidApCostThisTurn", "phase": "attack" }
```

```json
{ "type": "historyCheck", "value": "triggerAbilityActivatedThisTurn" }
```

```json
{ "type": "historyCheck", "value": "triggerAbilityActivatedThisTurn", "operator": "==", "count": 0 }
```

- `"movedOutsideMovementPhaseThisTurn"` is event-backed and player-relative. Without `restrictions`, it is source-card-specific: it checks whether the source character moved between `frontLine` and `energyLine` during any phase other than movement. With `restrictions`, it checks whether a moved card controlled by that player matches those restrictions instead; use this for text like "When a character on your field moves outside of your Movement Phase". Raid movement from Energy Line to Front Line counts.
- `"movedToZoneThisTurn"` is event-backed and player-relative. It can filter
  movement events with `from`, `to`, `cause`, `sourceOwner`, `count`,
  `operator`, `targetField`, optional `restrictions` for the moved card, and
  optional `sourceRestrictions` for the movement source card. Use `restrictions.cardId: "source"` to match only the exact moved instance of the source card. Use it for text
  such as "if a card from your hand was placed into your sideline by one of your
  abilities this turn" or "if a card from your sideline was added to your hand
  by one of your abilities this turn."
  For a threshold measured in line-movement occurrences, add
  `countMode: "occurrences"`. It counts distinct recorded batches of successful
  ability movement between the Front and Energy Lines. A swap counts once.
  Costs, rule moves, same-line events, and events without a batch are excluded.
  For effects such as UAPR/MSS-P-004, specify `cause: "ability"` with this
  mode. The Raid procedure's optional advance counts as movement but does
  not count as movement by an effect (Bandai Q2376).
  Use `sourceOwner: "self"` for your own effects and `targetField: "self"`
  (the default) for your own moved cards. Omitting the mode counts matching
  card events as before.
- `"revealedThisTurn"` and `"revealedFromDeckThisTurn"` are event-backed and player-relative: they check whether a card was publicly revealed during the current turn (e.g. from top of deck or life).
  - Use `from: "deck"` (implicit for `"revealedFromDeckThisTurn"`).
  - Use `restrictions` such as `{ "energyMin": 5 }` or `{ "bpMin": 4000 }` to filter revealed cards based on snapshot properties.
  - Honors `targetField` (`"self"` / `"opponent"` / `"any"`), `to` (destination zone after reveal), `timing`, and `sourceOwner`.
  - Backed by $O(1)$ event snapshots (`cardSnapshot`) to avoid scanning zones during continuous passive evaluation.

```json
{ "type": "historyCheck", "value": "triggerAbilityActivatedThisTurn" }
```

```json
{ "type": "historyCheck", "value": "triggerAbilityActivatedThisTurn", "operator": "==", "count": 0 }
```

- `"movedOutsideMovementPhaseThisTurn"` is event-backed and player-relative. Without `restrictions`, it is source-card-specific: it checks whether the source character moved between `frontLine` and `energyLine` during any phase other than movement. With `restrictions`, it checks whether a moved card controlled by that player matches those restrictions instead; use this for text like "When a character on your field moves outside of your Movement Phase". Raid movement from Energy Line to Front Line counts.
- For a hand at least two cards smaller than the opponent’s, use `handCount` with `value: "opponent", operator: "<=", offset: -2`. The optional signed integer `offset` is added to the comparison threshold. Omission keeps the original threshold.
- `handCount` / `sidelineCount` / `removalCount` / `energyCheck` / `battleResult`: Generic operator and value comparisons. For a fixed purple-energy requirement, use `{ type: "energyCheck", operator: ">=", value: 3, color: "purple" }`. An omitted `color` reads aggregate energy. A specified color uses effective generation, including grants, eligible Front Line generation, and multipliers. Play-cost reductions do not change the threshold. `removalCount` additionally accepts `restrictions` and `distinctBy: "name"` to count distinct matching printed names in the removal area.
- `attackCount` compares committed attack declarations in the current turn. Omit `targetField` to count only the source instance. Use `self` or `opponent` for the specified side's total, or `any` for both sides combined. The current attack is already counted when its damage, block rules, and When Attacking abilities are evaluated. Use `operator: "=="` and `value: 1` for the first attack. For a continuous keyword active only while this character is attacking, also require `{ type: "cardExists", isSource: true, restrictions: { currentAttacker: true } }`. The condition cannot filter individual declarations by card restrictions.
- Use `{ type: "historyCheck", value: "cardsDrawnThisTurn", targetField: "self", count: 4 }` for a turn draw threshold. The comparison defaults to `>= 1`. Use `targetField: "opponent"` for the other player or `"any"` for their combined total. The engine sums the number of cards on committed draw records for the recipient, including turn-start, extra, and ability draws to hand. For a BP ceiling of 1000 per card drawn, use `dynamicBpMax: { source: "dynamicCount", count: { source: "cardsDrawnThisTurn", baseValue: 0, perCount: 1000 } }`. For the legacy dynamic `historyCheck` source, `historyType: "cardsDrawn"` counts draw records.
- To require that this character has moved during its current field stay, use `{ type: "historyCheck", value: "sourceLineMovesThisTurn" }`. It ignores moves before the source left and returned to the field.
- For +1000 BP per move of this character, use continuous `modifyBP` with `dynamicCount: { source: "sourceLineMovesThisTurn", baseValue: 0, perCount: 1000 }`. This reads the exact ability source's committed Front Line ↔ Energy Line moves in its current field stay and turn. It counts the source's half of a swap once and excludes play, same-line changes, other instances and history from earlier field stays.
- `duringYourTurn` / `duringOpponentsTurn`: Turn-window conditions usable inside `conditions`. Prefer timing `duringYourTurn` for passive BP/keyword grants; use the condition when an activated/triggered ability is only legal during that turn window.
- Movement-history conditions honor an optional `phase` filter against the recorded movement event. For "returned from your field to your hand during the attack phase", use `movedToZoneThisTurn`, `to: "hand"`, `phase: "attack"`, and alternatives for `from: "frontLine"` and `from: "energyLine"`.
- Use `{ type: "historyCheck", value: "characterDealtDamage", sourceOwner:
"self", targetField: "opponent" }` when a Character on your field must have
  dealt damage to the opponent this turn. It counts actually removed Life
  from unblocked attacks, Impact and Character effects. A hit records the
  dealer when damage commits and still qualifies after it moves or leaves.
  The default threshold is one Life card. Use `count` for a higher threshold.
- Use `historyCheck.value: "lostBattleThisTurn"` for an earlier battle loss
  on the ability controller's side. Set `restrictions.excludeSource: true`
  for another character. It uses committed results for both attackers and
  defenders, even after a loser moves or leaves the field.
- `onEndTurnPhaseStart` scans both field lines and hand. A hand ability must explicitly include `{ "type": "zoneCheck", "value": "hand" }` in its top-level `conditions`; ordinary field abilities do not activate from hand. Add `duringYourTurn` when the printed text restricts it to your end phase. For an optional fixed self-play with a fixed destination, set the action's `isInteractive: false` so the optional ability asks for confirmation instead of expecting a target-selection decision.

### `lineMovementEvent`

Checks the current triggering movement event when a card moved between field
lines. Use this for immediate triggers like "when your character moves from the
Energy Line to the Front Line."

- `targetField`: `"self"`, `"opponent"`, or `"any"`; defaults to `"self"`.
- `from` / `to`: optional source and destination zones.
- `phase`: optional turn phase filter.
- `restrictions`: optional restrictions for the moved card.

```json
{
  "type": "lineMovementEvent",
  "targetField": "self",
  "from": "energyLine",
  "to": "frontLine"
}
```

### `zoneCount`

Sums cards in one or more zones across one or more player fields, then compares
that total with `operator` and `value`.

- `zones`: one or more `ZonesSchema` values, such as `"life"`, `"hand"`, or
  `"sidelined"`.
- `fields`: optional array of `"self"` and/or `"opponent"`; defaults to
  `["self"]`.
- `restrictions`: optional card restrictions applied before counting.
- Use this for printed text like "the combined total of your life and your
  opponent's life is 4 or less."

```json
{
  "type": "zoneCount",
  "operator": "<=",
  "value": 4,
  "zones": ["life"],
  "fields": ["self", "opponent"]
}
```

When one ability cost places multiple cards from hand into the sideline, the
engine places the full payment before checking movement-trigger conditions.
Each card keeps its own movement event, with a common movement batch ID.
A hand-count condition observes the remaining hand after the full payment,
independent of the order in which the player selected the cards. Temporary
effects expire as each card moves. A moved card's own triggered abilities can
still use the abilities it had just before cleanup.

### `cardExists` with `isSource`

Checks whether the ability's host card (the source card) satisfies specified restrictions or properties while in the evaluated zone(s). Use `isSource: true` when printed text conditions on "this character" having a particular attribute (such as "if this character's required energy is 5 or more" or "if this character has 4000 BP or more").

- Contrast with `{ "type": "isSource" }`: `{ "type": "isSource" }` is strictly a trigger provenance observer marker (verifying whether the card triggering an event was the ability host). For property checks on the host character, use `cardExists` with `restrictions.isSource: true`.
- `isSource: true` can be combined with any standard restriction (e.g. `effectiveRequiredEnergyMin`, `hasEffectiveKeyword`, `isRaided`, `bpMin`).
- Symmetrically, `excludeSource: true` requires matching cards to NOT be the source card ("another character").

```json
{
  "type": "cardExists",
  "restrictions": {
    "isSource": true,
    "effectiveRequiredEnergyMin": 5,
    "zones": ["energyLine", "frontLine"]
  }
}
```

### `allCardsMatch`

Checks that all cards in the selected zones for the selected player match the restrictions.

- Empty matching zones currently pass, so add a separate `cardExists` condition if the text requires at least one card.
- Use this for field-wide conditions like "all characters on your front line have [Goddess] affinity."

```json
{
  "type": "allCardsMatch",
  "zones": ["frontLine"],
  "targetField": "self",
  "restrictions": { "type": "character", "affinity": "Goddess" }
}
```

### `savedResultCardMatch`

Checks exact card ids saved earlier in the current resolution against
restrictions. Use this after `reveal.saveResultAs` when a later action
depends on the properties of the revealed card.

- Missing `resultKey` fails the condition.
- This condition does not search zones; it only checks saved ids from the
  active resolution.

```json
{
  "type": "savedResultCardMatch",
  "resultKey": "under-reveal",
  "restrictions": { "affinity": "SampleClan" }
}
```

Bind a completed play with `saveResultAs` on `playCard` or `playLookedCards`.
For mixed entry, use `entryMode: "playOrRaid"` on `playCard`. To restrict the
actual recipients, set `target: "savedResult"`, the matching `resultKey`, and
`playEvent: { "fromZone": "removal", "raid": true }` on the follow-up action.
The same filter can narrow `savedResultCount` or test for any matching entry
with `savedResultCardMatch`. Only plays committed during this ability execution
contribute entries.

### `revealedEnergyComparison`

Open distinct public `lookAtTopDeck` windows for the resolver and opponent.
The condition `{ "type": "revealedEnergyComparison", "lookId": "mine", "otherLookId": "theirs", "operator": ">=" }`
compares the first revealed card in each window. Each side uses its highest
eligible required energy, including deck-only alternatives. A tie satisfies
`>=` and fails `<`. The snapshots persist through bottom placement and draws
within this resolution. Missing results, private looks and same-owner pairs
fail the comparison.

### `revealedEnergyPattern`

Use `{ "type": "revealedEnergyPattern", "lookId": "shown", "count": 3, "patterns": ["allEqual", "consecutive"] }` on a public reveal. The condition checks the exact number of revealed cards using their required energy at reveal time. Any listed pattern can match. Consecutive numbers may appear in any order, with no repeats or gaps. Private looks, short reveals and missing snapshots fail the check.

For SYN/1-062, reveal three cards, then use this condition on `placeRemainingLookedCards` to hand with `orderMode: "keep"`. Follow it with the normal mandatory one-card hand selection and chosen bottom order for any remaining cards.

### `savedResultEnergySum`

Compares the combined base `requiredEnergy` of the distinct card ids saved under
`resultKey` in the current resolution. Missing results and missing cards contribute
zero; unrelated cards in hand or sideline are not counted. For the effective
required energy of publicly revealed cards, set `effectiveFromRevealedLookId`
to the supplying deck window's look ID. Only the current window's captured
reveal events supply effective values. A saved card without a captured value
uses its printed requirement. The default mode uses printed requirements.

For UA56BT/TTG-1-012, use `sideline.saveResultAs` on the hand discard,
then gate the retirement branch with this condition. Set
`resolveActionsBeforeChoice: true` so the discard completes before branch selection.
The discard must allow one or more cards (a 50-card selection bound covers the
entire legal deck), and an empty hand still proceeds to AP restoration (Q2266).

```json
{
  "type": "savedResultEnergySum",
  "resultKey": "discarded-cards",
  "operator": ">=",
  "value": 15
}
```

### `savedScalarComparison`

Compares a number saved by `chooseScalar` against the last moved/revealed card.
Currently this is intended for required-energy comparisons after reveal/add
flows. Set `lookId` on each dependent condition to compare against a specific
public reveal even after drawing other cards. A missing named snapshot fails.
Equality accepts any required energy profile eligible at reveal time, while
inequality requires none to match. Ordered comparisons on a named window
use the highest value. Without a name, `useLookedCardsResult` with
`source: "topRevealedCard"` restores the reveal profiles for the last moved
card comparison.

- `resultKey`: key saved by a prior `chooseScalar`.
- `operator`: standard comparison operator.
- `attribute`: optional; defaults to `"requiredEnergy"`.
- Missing scalar values or missing last moved cards fail the condition.

```json
{
  "type": "savedScalarComparison",
  "resultKey": "selected-required-energy",
  "operator": "=="
}
```

### `isRaided`

Checks whether the source card is currently raided by default.

- Use `checkProperty: "currentState"` for the explicit current-state check.
- Use `checkProperty: "triggeringCardPreviousState"` when a trigger must know
  whether the triggering card was raided before the event resolved, such as
  "when a raided character is sidelined."

```json
{ "type": "isRaided", "checkProperty": "triggeringCardPreviousState" }
```

---

## Advanced Restrictions (`CardRestrictions`)

These restrict which cards actions and conditions consider. Combined via AND.

- **`notNamedOnField`**: With `true`, excludes candidates sharing a name or alias
  with any card currently on the evaluating player's front or energy line. With
  `false`, requires a match. Both sides use name/alias matching; opponent cards,
  cards under Raid stacks, and earlier choices are not comparison sources.
  Requires game and player context.

- **`names`**: `[string]` - Matches IF ANY of the names in the array match.
- **`anyOf`**: `CardRestrictions[]` - Matches if at least one full nested
  restriction object matches. Nested entries can use the same restriction fields
  as the parent.
- **`isResting`**: `boolean` - Verifies resting state.
- **`notAffinity`**: `string` - Excludes cards with the named affinity. Can be
  combined with `affinity` for "with X affinity without Y affinity."
- **`frozen`**: `boolean` - Matches cards that will remain resting the next time
  they would be switched to active.
- **`hasAttackedThisTurn`**: `boolean`.
- **`currentAttacker`**: `boolean` - Matches only the character that is
  currently attacking in the active combat state. Use this for "attacking
  character"; use `hasAttackedThisTurn` only for text that explicitly cares
  about prior attacks in the turn.
- **`energyGenerationMax`**: `number`. Compare stored generation including permanent gains exactly once. Exclude temporary gains and auras. Native player views retain the permanent delta without its source.
- **`effectiveEnergyGenerationMax`**: `number`. Compares the candidate's live energy generation, including continuous and temporary bonuses, using the candidate's controller.
- **`hasPrintedAbilityTiming`**: `AbilityTiming | AbilityTiming[]` - Matches
  cards with a base printed ability at the requested timing. Ignores temporary
  gained abilities and suppression state. An `onAttack` or `whenBlocking`
  listener gated by `isNotSource` observes another character and does not count
  as that card's own printed timing.
- **`hasAnyAffinity`**: `boolean` - Checks whether a card has at least one affinity or is completely vanilla without any.
- **`sameLine`** accepts `true` for the source’s field line and `false` for the other line. Both cards must occupy the controller’s Front Line or Energy Line. Use either value in card restrictions, including `cardExists` conditions and swap partner filters.
- **`restedThisTurn`**: `boolean | { sourceOwner: "self" | "opponent", cause?: "ability" }` - Boolean queries retain the existing any-rest history behavior. The object form requires a candidate-specific current-turn ability rest whose recorded controller matches self/opponent relative to the evaluating ability controller. Set `cause: "ability"` to count effects only. Omitting `cause` also counts ability costs (the existing default). Missing game/player/provenance fails closed. Any qualifying earlier event remains valid after readying; omit `isResting` unless printed text separately requires a currently-rested target.
- **`movedThisTurn`**: `{ betweenLines: true, excludePhase?: "movement" }` matches the candidate's own current-turn moves between Front and Energy Lines. Omit `excludePhase` to count ordinary movement. With `excludePhase: "movement"`, ordinary rule-based movement is excluded even when recorded during the engine's main stage. To test a card selected earlier in the ability, put the restriction inside `savedResultCardMatch`.
- **Distinct affinity count**: `cardExists` with `distinctBy: { property: "affinities", tokenContains: "High School" }` filters individual normalized affinity tokens of eligible cards and compares the unique token count. Supply `count` and `operator`. Use `excludeSource: true` for other cards.
- **Distinct card names**: Use `cardExists` with `distinctBy: { property: "effectiveName" }` when the text counts varieties of card names. Count each exact rule name once across matching cards. Author `treatedAsNames` on a card that explicitly replaces its displayed name with one or more other names. Ordinary lookup aliases contribute no extra names. A live name replacement contributes its replacement name. Keep `restrictions.uniqueProperty: "name"` for comparisons that group physical cards by one name value.
- Use `cardExists.distinctBy: { property: "triggerType" }` to compare how many
  distinct printed Trigger types eligible cards have. Provide `count` and
  `operator`. Include `restrictions.excludeSource: true` for “other” cards.
  Cards without a declared printed Trigger contribute zero.
- For scaling by Trigger types, use `zoneAggregate` with
  `mode: "distinct"` and `distinctBy: "triggerType"`. Pass this count to
  `dynamicBpMax: { source: "dynamicCount", count: ... }` for a BP cap.
- **Affinity declaration**: `{ type: "declareAffinity", resultKey: "school", tokenContains: "High School" }` offers unique matching tokens from both of the controller’s field lines. It continues without prompting when none qualify. An area `switchState` to `resting` may specify `affinityResultKey: "school"` to match the selected token. Use its `resultKey` with `savedResultCount` to count cards that actually switched to resting.
- **`bpBelowBase`**: `boolean` - Matches when current BP is below printed/base BP. Useful with `preventBlocking`.
- **`baseBpMin` / `baseBpMax`**: Restrict by printed/base BP instead of current BP.
- **`bpMin` / `bpMax`**: Restrict by effective current BP, including resolved changes and turn-dependent passives. Outside combat or a resolution with explicit turn context, use the current turn recorded in game state to evaluate the passive.
- **`statComparisons`**: general stat comparison predicates. Use this instead
  of inventing one-off fields for text like "BP higher than its base BP."
  Supported shape:

```json
{
  "statComparisons": [{ "stat": "bp", "op": ">", "value": "base" }]
}
```

Supported `stat` values currently include only `bp`. Supported `value` values
are `"base"`, `"current"`, or a number. Keep legacy `bpMin`/`bpMax` for
ordinary current BP range targeting; `statComparisons` is for explicit
comparisons such as current-vs-base.

- **`cardNumber`**: `string | string[]` - Matches exact card numbers or card
  numbers containing the provided string. Use this only when printed text
  references a card number range or exact card number; prefer `name` for normal
  named-card text.
- **`excludeTriggerTypes`**: `TriggerType[]` - Excludes cards with matching
  trigger types. Pair with `hasAnyTrigger` / `hasTriggerType` when a search text
  filters trigger cards but excludes a subset.
- **`chosenByAbilityThisTurn`**: checks whether the candidate was chosen by an
  ability this turn. Use `expected: false` for "not chosen" text and
  `sourceRestrictions` when the choosing ability's source must match. Use
  the authored `sourceAbilityId` for "this effect" when other effects on the
  same source should not count. An action's choice does not count against its
  own target restriction. Later actions, including actions in the same ability,
  see that choice.
- **`matchesChosenCardProperties`**: compares a candidate card to the card
  chosen earlier in the same active resolution. Supported properties:
  `"name"` and `"requiredEnergy"` (printed numeric energy, not reduced play cost).

```json
{
  "matchesChosenCardProperties": ["name"]
}
```

Use this for text like "play a card with the same card name as the chosen
character." It depends on a prior `chooseTarget`/choice result being present;
if no chosen reference card exists, the candidate does not match. Do not use
`uniqueProperty` for this. `uniqueProperty` de-duplicates selections; it does
not compare a candidate to a reference card. For "the same required energy as
the chosen card", use `matchesChosenCardProperties: ["requiredEnergy"]` after
`chooseTarget`; do not invent a preliminary energy-bucket menu.
Use `excludesChosenCardProperties: ["cardNumber"]` to reject another copy of
the chosen card's printed number. Alternate art keeps the same printed number.
For a Raid exchange, use the chosen outgoing top for this exclusion and
`deRaid.saveResultAs` to bind the replacement Raid to the promoted base.

- **`matchesSourceCardProperties`**: compares a candidate to the ability source.
  Use `["cardNumber"]` for the same printing or `["currentBp"]` for exact
  equality of effective BP. For a granted attack ability, the attacking
  character is the source. Use `dynamicBpMax.source: "sourceCurrentBp"` when
  targets at or below the source's BP are eligible.
- **`matchesSavedScalarRequiredEnergy`**: compares a candidate's printed
  `requiredEnergy` to a value saved by an earlier `chooseScalar` action in the
  same active resolution. Use it for scalar-filtered `moveLookedCards`
  selections. It requires `{ "resultKey": "..." }`, composes with other
  restrictions, and fails closed when the scalar result is absent; `0` is a
  valid saved value.
- **`allowedSelectionCounts`**: `number[]` - Restricts which selection counts
  can confirm an interactive choice, such as exactly 0 or 2. This is a
  cardinality rule, not a card-matching predicate. Pair it with
  `minSelection`/`maxSelection` when helpful for UI bounds.
- **`effectiveRequiredEnergyMin` / `effectiveRequiredEnergyMax`**: Restrict by current effective required energy after reductions.
- **`lastMovedCardMatch.baseRequiredEnergyMin`**: Restrict the previously moved card by its printed required energy before current reductions. Use this for "base required energy" wording rather than a generic `energyMin` restriction.
- **`cardsUnderCount`**: Restrict by the number of cards under a card, optionally with `visibility`. Use `checkProperty: "triggeringCardPreviousState"` for an `onSidelined` or other movement trigger that needs the cards attached immediately before the move split the stack.
- **`directRaidBaseRestriction`**: Condition for the exact direct base named by
  a Raided top's `raidedCard`. Use `{ "type": "directRaidBaseRestriction",
"restrictions": { "energyMin": 4 } }` for text that names "the base card".
  Use `"restrictions": { "affinity": "Sea" }` when the text names the base's
  affinity. Multiple supplied criteria apply to the same linked base.
  Do not use `cardsUnderCount` for this wording: it can match a deeper card in
  a nested Raid stack or a face-down attachment. This condition requires the
  linked direct base to occupy the first undercard slot.
  Use `bpMin` for a BP threshold. On the Raid top's own completed Raid, it
  reads the direct base's effective BP immediately before the Raid.
- **`hasRaid`**: `boolean` - Matches printed Raid support through exact or stepped targets, structured Raid target restrictions, or the printed Raid keyword. Temporary Raid permission does not count. Use `hasRaid: true` for printed Raid wording; keep `excludeRaid: true` for "without Raid."
- **`returnBaseToHand`**, **`ignoreEnergy`**, **`ignoreAp`**, **`isRaided`**, **`visibility`**: Supported specialist restrictions for play/effect flows. Use only when card text explicitly needs them.

**Dynamic BP Thresholds (`dynamicBpMax`)**:
Computes BP maximums via field math. The single-source shape is:

```json
{
  "restrictions": {
    "dynamicBpMax": {
      "source": "fieldCount",
      "baseValue": 3000,
      "perCount": 1000,
      "restrictions": { "name": "SampleOfficer" }
    }
  }
}
```

For additive thresholds, use `sources`. The final max is `baseValue` plus each source's `perCount * resolvedCount`.

```json
{
  "restrictions": {
    "dynamicBpMax": {
      "baseValue": 1000,
      "sources": [
        {
          "source": "fieldCount",
          "perCount": 500,
          "restrictions": { "affinity": "WORLDA", "targetField": "self" }
        },
        {
          "source": "handCount",
          "perCount": 500
        }
      ]
    }
  }
}
```

Other dynamic BP forms:

- Use `source: "dynamicCount"` with a nested `count` to apply the same
  scaling and grouping supported by action counts. For example, a threshold
  that starts at 3,000 and grows by 1,000 per earlier Event use can use:

  ```json
  {
    "source": "dynamicCount",
    "count": {
      "source": "playedCardHistory",
      "baseValue": 3000,
      "perCount": 1000,
      "cardType": "event",
      "excludeSourcePlay": true
    }
  }
  ```

  `playedCardHistory` counts the resolving player's plays this turn using
  their recorded printed and effective card types. Use `excludeSourcePlay`
  when the printed effect excludes the source Event being used. It skips the
  most recent play of that instance and preserves earlier plays of it.
  When switching between a fixed and computed threshold, author mutually
  exclusive restrictions. If both `bpMax` and `dynamicBpMax` apply, the
  smaller threshold wins.

- Use `"source": "zoneAggregate"` when a BP threshold counts cards from a
  specific zone or from more than one zone through additive `sources`. Use
  `"zone": "field"` for front line plus energy line, or a concrete zone such as
  `"sidelined"`. `targetField` supports `"self"`, `"opponent"`, or `"any"`.
- `{ "source": "lastMovedCard", "attribute": "requiredEnergy" | "power" | "apCost", "multiplier": number }`
- `{ "source": "lastMovedCard", "attribute": "currentBp", "multiplier": number }` captures the
  effective BP immediately before that card most recently moved from Front Line or Energy
  Line. It is available only for that resolution's latest movement result; a later
  non-field move, draw, reveal, or looked-card result clears it. `power` remains the
  moved card's printed BP and is not an alias for `currentBp`.
- `{ "source": "sourceCurrentBp", "multiplier": number, "offset": number }` multiplies the current BP of the source, then adds the offset. Both fields are optional. Use `offset: -1000` for a target at least 1000 BP below the source.

---

## Ability Costs (`AbilityCost`)

Must be fully afforded to cast an ability.

- **`restTarget`**: Rests one or more target cards as a cost. It supports either
  a single `restrictions` object or `targetGroups` for costs that must rest
  different kinds of cards at the same time.

```json
{
  "restTarget": {
    "targetGroups": [
      { "count": 1, "restrictions": { "name": "Sample Medic" } },
      { "count": 1, "restrictions": { "affinity": "Sample Corps" } }
    ]
  }
}
```

- **`sidelineTarget`**: Sidelines a chosen character from the controller's
  field as a cost. `restrictions` is required; `count` defaults to one.
  Candidate discovery and final payment revalidation use the actual sideline
  operation (`moveToZone` to `sidelined`, source context `cost`), so applicable
  blocking protection excludes a field character from payment while choose-only
  protection and targeting taxes do not. Sideline-self costs use the same
  controller/source-aware legality query before AP or other resources mutate.

```json
{
  "sidelineTarget": {
    "count": 1,
    "restrictions": { "affinity": "Research Unit" }
  }
}
```

- **`removeFromSidelineToRemoval`**: The boolean form pays with one arbitrary
  sideline card for legacy single-card costs. The object form makes the payment
  interactive and supports an exact `count` plus optional `restrictions`.

```json
{ "removeFromSidelineToRemoval": { "count": 4 } }
```

- **`returnToHand`**: Costs a bounce.

```json
{ "returnToHand": { "restrictions": { "affinity": "Ten Weapons" }, "fallbackSelf": true } }
```

- **`detachFromUnder`**: Costs a raid card detachment.

```json
{ "detachFromUnder": { "count": 1, "destinationZone": "hand" } }
```

---

## Play Restrictions & Card Properties

Card JSON can enforce play/state constraints directly without abilities.

Set `appliesToEffectMovement: true` on a hard `playRestrictions` entry when
the printed condition also restricts ability-driven moves and swaps between
field lines. For FixtureCW, use `zone: "frontLine"` with a `sidelineCount` condition
of at least 20. Play-only restrictions can omit the flag.

**Alternative Play Cost (Bypass AP/Energy)**:
`overrideBaseCost` explicitly bypasses base requirements.

```json
{
  "playRestrictions": [
    {
      "zone": "any",
      "condition": { "type": "always" },
      "cost": {
        "placeFromHandToSideline": true,
        "discardRestrictions": { "name": "FixtureCN FixtureCO" }
      },
      "overrideBaseCost": true
    }
  ]
}
```

**Forbidden Zones**:
Restricts placement from hand completely.

```json
{
  "playRestrictions": [
    {
      "zone": "any",
      "condition": { "type": "never" },
      "forbiddenZones": ["frontLine"]
    }
  ]
}
```

## Targeting Immunity & Protection Rules (Unified Schema)

The engine uses a unified `ProtectionRule` schema for both hard protection (blocking effects) and soft protection (targeting taxes/costs).

> [!NOTE]
> The legacy fields `targetingProtection` (on cards/abilities) and `targetingTax` (on abilities) are deprecated. Always use the unified `protection` array for new translations.

A `ProtectionRule` consists of:

- `sources`: `ProtectionSource[]` (optional, default `['ability']`). Can contain `'character'`, `'event'`, `'trigger'`, or `'ability'`.
- `triggerTypes`: `string[]` (optional). If `sources` contains `'trigger'`, you can filter by specific trigger types (e.g., `['onPlayed']`).
- `actions`: `ProtectedAction[]` (optional, default `['choose']`). Can contain `'choose'`, `'sideline'`, `'modifyBP'`, `'moveToZone'`, `'snipe'`, or `'all'`.
- `sourceOwner`: `"opponent" | "self" | "any"` (optional, default `"opponent"`).
- `destinationZone`: `FieldZone` (optional). Restricts protection to a specific `moveToZone` destination.
- `sourcePlayZones`: `Zone[]` (optional). Matches the exact original zone used to play the source card. Qualifies hand-only Event protection without treating an Event's Life Trigger as a play.
- `sourceRestrictions`: `CardRestrictions` (optional). Restricts matching sources (e.g., `{ "isRaided": false }`).
- `conditions`: `CardCondition[]` (optional). Extra conditions that must be met for the protection to apply.
- `protectedBy`: `string` (optional). The name of another card that must be on the field to enable this protection.
- `enforcement`: `{ mode: "block" | "tax", cost?: AbilityCost }` (optional, default `{ mode: "block" }`).
  - If `mode: "block"`, the action is completely prevented.
  - If `mode: "tax"`, the opponent must pay the specified `cost` to target this card.

Use `actions: ["snipe"]` to tax a Snipe target declaration. Use
`actions: ["choose", "snipe"]` on one rule when both targeting paths cost the same.
The attacker pays once before battle. Unaffordable targets are excluded at
declaration and checked again after attack triggers. Choose alone only taxes abilities.

Targeting taxes reserve AP, distinct hand cards and distinct active field cards. For a fixed two-card
payment, use one protection rule with `enforcement: { mode: "tax", cost: { placeFromHandToSideline: true, sidelineCount: 2 } }`.
A hand tax defaults to one card. Only fixed positive integer counts are supported.
The picker uses `discardRestrictions` and reserves eligible cards for later taxes.
The acting card cannot be discarded for its own hand tax. Confirm the full selection to pay.

For a tax that rests one of the chooser's active characters, use a standalone
`restTarget` cost. Restrictions apply to the paying player. For example,
`{"mode":"tax","cost":{"restTarget":{"restrictions":{"type":"character","zones":["frontLine"],"targetField":"self","bpMin":3000,"isResting":false}}}}`.
The acting character can pay if eligible. The picker rechecks effective BP,
zone and rest protection before committing. For sequential rest taxes, it
projects rest events, hand-to-sideline movements and AP payments in order.
The preview uses the same movement and AP history records as payment,
including the attack phase and used AP cards. When a later BP limit depends
on `lastMovedCard`, the picker considers each possible final discard while
preserving the order already selected. It offers only orders that
keep later payers eligible under the resulting BP modifiers. Validate
the action selection before opening the tax picker. After payment, resolve
the committed targets without reopening selection if the payment changed
a targeting restriction such as the choosing character's current BP.
This external cost comes from the protected card and does not count as
payment for the choosing ability. Ordinary ability rest costs still exclude
their own source. Grouped rest taxes, additional resources within the same
rest cost and dynamic hand counts are unsupported.

### Example: Hard Protection against Opponent Characters/Events

"Cannot be chosen by your opponent's character abilities or event cards."

```json
{
  "protection": [
    {
      "sources": ["character", "event"],
      "actions": ["choose"],
      "sourceOwner": "opponent",
      "enforcement": { "mode": "block" }
    }
  ]
}
```

### Example: Protection against Opponent Effects that reduce BP

"This card cannot have its BP reduced by your opponent's card effects."

```json
{
  "protection": [
    {
      "sources": ["ability"],
      "actions": ["modifyBP"],
      "modifierSign": "negative",
      "sourceOwner": "opponent",
      "enforcement": { "mode": "block" }
    }
  ]
}
```

### Example: Ward / Targeting Tax (Discard cost)

"Ward: Discard 1 card from your hand. (When this card is targeted by your opponent's ability, they must pay the ward cost to proceed)."

```json
{
  "protection": [
    {
      "sources": ["ability"],
      "actions": ["all"],
      "sourceOwner": "opponent",
      "enforcement": {
        "mode": "tax",
        "cost": { "placeFromHandToSideline": true }
      }
    }
  ]
}
```

## Per-Ability Zone Scoping — `triggerZones` (2026-09-03)

- **Field**: `CardAbility.triggerZones?: Zone[]` (`Zod z.array(ZonesSchema).optional()`) in `src/types/actions/abilitySchema.ts`.
- **Semantics**: If `triggerZones` is present on an ability, that ability may trigger **only** from the declared zones; otherwise the engine falls back to `ZONES_BY_TIMING[timing]` (`src/game/effectResolver/logic/zoneScanConfig.ts`). The check is enforced in both `collectTriggerCandidates` (scoped supplement scanning `hand/sidelined/deck` for `abilities`/`tempAbilities` that declare the zone) and `isCardInValidZoneForAbility` (zone validity).
- **Why not global**: `ZONES_BY_TIMING['onAttackEnd'] = BASE_ZONES` (`frontLine`+`energyLine`) is intentionally narrow. Expanding it globally to `[...BASE_ZONES,'hand']` for one card's `hand` observer would leak to all 100 field `onAttackEnd` cards (future `onAttackEnd: draw/+BP` would silently fire from `hand`). `triggerZones` keeps the global table narrow and makes zone scoping a per-ability primitive, future-proof for any `hand/sidelined/deck` observer without new `AbilityTiming` values.
- **Example — PC02BT/NIK-2-005 FixtureDH: FixtureDI (hand `onAttackEnd` Raid)**:

```json
{
  "id": "PC02BT/NIK-2-005-onAttackEnd-raidFromHand",
  "timing": "onAttackEnd",
  "triggerZones": ["hand"],
  "optional": true,
  "oncePerTurn": true,
  "conditions": [
    { "type": "isNotSource" },
    {
      "type": "triggeringCardMatch",
      "restrictions": {
        "name": "FixtureDH",
        "isRaided": false,
        "cardsUnderCount": { "operator": ">=", "value": 1, "visibility": "hidden" },
        "targetField": "self"
      }
    },
    { "type": "energyCheck", "operator": ">=", "value": 4 }
  ],
  "actions": [
    {
      "type": "raid",
      "target": "choice",
      "restrictions": { "name": "FixtureDH", "targetField": "self" }
    }
  ]
}
```

- **Invariants**: `isNotSource` is required for observer abilities (ability's source != triggering attacker). Hand-observer `onAttackEnd` is correlated via `triggerContext.attackerId` / `G.combat.attackerId`, not just `sourceCardId`. No new `AbilityTiming` or global zone expansion is needed for future hand observers.

### Printed required-energy targeting

Use `restrictions.baseRequiredEnergyMin` and `baseRequiredEnergyMax` for
inclusive bounds on printed `card.requiredEnergy`. Set both to the same value
for an exact requirement. These bounds are independent of effective-energy
reductions or alternate play profiles and apply to field selection too.
`energyMin` and `energyMax` continue to use effective energy.

### BP-decreased timing (`bpDecreased`)

- **Timing**: `bpDecreased` is triggered when a character's BP is lowered by an effect (e.g. `modifyBP` with `amount < 0`).
- **Context**: Provides `triggeringCardId`, `targetCardId`, `bpChangeSourceCardId`, `bpChangeSourcePlayerId`, `bpChangeAmount` (magnitude of decrease), and `bpChangeKind: 'decrease'`.
- **Usage**: Use for triggers such as "[1 Per Turn] When this character receives an effect that lowers BP, ...". Mandatory once-per-turn abilities reserve usage upon queuing to prevent self-retriggering during the same sequence.

### MMM continuous and reveal support

- `virtualZoneCountBonus: { targetZone: "sidelined", countedType: "event", amount: 1, stackingKey: "FixtureCP FixtureCQ" }` on a continuous field ability supplies a read-time bonus to ordinary controller-owned Outside Event counts. Same-key bonuses use their maximum. It does not create selectable cards or alter raw/distinct counts.
- `playPermission: { originZone: "removal", restrictions: ... }` on a live continuous field ability admits matching own Remove Area cards through normal main-phase play. Costs, restrictions and pre-play confirmation still apply; authorization is rechecked before payment. Use `excludeRaid` with exclusions for printed Raid cards.
- `zoneCheck` with `checkProperty: "previousZone"` honors `==` and `!=`; use complementary event self-move branches for origin-dependent destinations. Explicitly moved onPlayed Events are preserved by pending cleanup.
- `historyCheck: playedThisTurn` plus `restrictions.uniqueProperty: "name"` counts distinct play-time names from snapshots, including affinity, even after those cards leave current lookup. Without uniqueness, raw event counting remains.
- `onRevealed`, `triggerZones: ["deck"]`, and historical deck-origin/turn conditions support a card's own public reveal response. Private looks do not trigger it. This is separate from reveal-history queries.
- `intrinsicColorIdentity: { colors: "all", requiredEnergyColors: "all" }` declares all printed colors and coherent color/required-energy matching profiles while retaining scalar color and numerical energy admission.
- `allowMixedEnergyFromHand: true` lets a card in hand meet its effective required energy by combining generated energy of any colors. Its printed color still applies to card matching. Use this for EX03BT/IMS-2-053 and equivalent printed effects.

- For interactive `moveToZone` choices, `restrictions.selectionRequiredEnergyMin` validates the sum of selected cards' printed required energy before movement. It is an aggregate selection gate, not an individual energy restriction. Repeated or missing selected IDs are rejected.

### DST reveal responses, attachments, combat and selection support

- Hand reveal and opponent selection from the controller's hand remain existing behavior. Public hand reveals now extend `onRevealed`: exact revealed sources become eligible after restoration/movement, and responses are buffered behind the producing effect. `revealEvent: { from: "hand", sourceOwner: "self" }` checks captured causal ownership. Pair it with `isSource`, previous-zone and own-turn conditions as printed. Private looks do not emit this timing.
- Continuous `revealedRequiredEnergy: { sourceZone: "hand", sourceOwner: "self", profiles: [{ requiredEnergy: 3, color: "purple" }] }` supplies additive profiles for the exact own-effect hand reveal's saved scalar reference. Printed energy, normal play costs and targeting remain unchanged. Conditions and suppression are evaluated at capture. Stale references cannot apply to a later moved card. Equality matches any profile; inequality matches none.
- Continuous `readyRestriction: { fromState: "resting", toState: "active" }` is a live self restriction. Use `cardsUnderCount` with private visibility for face-down attachments. Automatic and effect ready paths consult it. Active entry does not itself rest a card; removing the qualifying attachment releases the restriction without a stored duration.
- `onUnderCardAddedToHand` identifies the original host of a successfully moved attachment. `underCardMovementEvent: { to: "hand", previousVisibility: "private" }` accepts private/hidden face-down state captured before extraction and requires original host and destination ownership to match the responding source. Host field scope is Front/Energy Line. Generic hand-entry events do not activate it.
- For a face-down attachment sent to your sideline from under a character on your field, use `onSidelined` with `{ "type": "zoneCheck", "checkProperty": "previousZone", "value": "under" }` and `{ "type": "underCardMovementEvent", "to": "sidelined", "previousVisibility": "private" }`. Use `isSource` for the detached card's own ability or `isNotSource` for an observer. Use `excludeHostName` to exclude the former host by effective name or alias. The engine snapshots the former host and the attachment's previous visibility before direct detachment or immediate stack cleanup. `triggeringCard` identifies the detached instance in the sideline.
- Immediate cleanup carries the former field host for its direct face-down attachments. A nested attachment has its own immediate parent. If a cost or recovery keeps attachments on a sidelined host, later direct detachment to the sideline and leftover cleanup use that departure's field identity. Cards recovered to hand do not trigger this sideline watcher.
- Passive `replacementEffect` with `effectType: "battleLossStays"` lets the defeated opposing character remain in place. It emits no departure and retains attachments. Normal battle completion, win triggers, Impact and Double Attack still apply. Keep printed turn/Raid gates.
- An executing blocker can use `replacementEffect` with `effectType: "battleLossStays"` and `duration: "attack"` for its own current battle. Gate the action on successful payment when required. A qualifying loser-owned stay takes precedence over the winner's battle-loss destination and expires when the attack finishes.
- Interactive `sideline` actions can use `restrictions.selectionStatSumMax: { stat: "currentBp", value: N }` for a combined current-BP budget. Qualifying `conditionalRestrictions` can supply or replace this action-wide cap. Discovery, selection, confirmation, and execution evaluate it in the ability controller's context. For mandatory selections, preflight compares the lowest-BP required picks with the cap. Put the cap on the action restrictions or conditional restrictions. The field cap requires an ungrouped selection with independent picks: targetGroups, selectionRelation, uniqueProperty, group-local caps, and caps nested inside anyOf are rejected.
- `restrictions.selectionStatSumMin: { stat: "currentBp" | "printedRequiredEnergy", value: N }` validates whole groups on `moveToZone` or resting `switchState` before mutation. Current BP uses authoritative owner context. Missing, repeated, ineligible, protected or already-rested cards fail as appropriate. It cannot coexist with legacy `selectionRequiredEnergyMin`; that movement gate remains supported.
- Normal and effect-driven `onPlayed` events capture their play phase, including after line-placement decisions.
- `triggerPhase: { value: "main" }` checks captured event phase, independent of later decision stages and history. Real rest events capture phase for effects and costs. Resolve an eligible draw automatically under the draw-authoring convention above, then perform the printed discard follow-up; do not add a draw/zero menu or substitute `duringYourTurn` for Main Phase.

### KJN exact-card removal permission (2026-10-23)

`placeFromDeck` with `destinationZone: "removal"` may specify
`grantPlayPermission: { "duration": "turn" }`. Each card actually moved into the
controller's removal receives an exact-gameCardId, player-owned permission through
turn end. No movement means no grant. The grant survives departure or suppression
of its source and uses normal energy/AP, placement and play restrictions. It does
not play the card immediately. Normal Raid is also available from permitted removal,
records `originalSourceZone: "removal"` and consumes origin-matching discounts before
on-play responses. The permission follows that engine instance for the rest of the
turn, including if it returns to removal; it never admits a same-name duplicate.
Continuous field-owned `playPermission` remains supported independently.

```json
{
  "type": "placeFromDeck",
  "count": 1,
  "destinationZone": "removal",
  "grantPlayPermission": { "duration": "turn" }
}
```

### Conditional attacker blocking restrictions

A continuous ability can declare `combatRestrictions: [{ "unblockableBy": { "isRaided": true } }]` with `actions: []`. Evaluate its conditions on the current attacker each time blockers are checked. The restriction only excludes matching defenders for that attacker.

### KJN conditional higher-BP blocking requirement (2026-10-23)

A continuous ability may declare `blockingRequirement: { "bp": "higherThanAttacker" }`
with `actions: []`. At block declaration, the engine first finds ordinary active,
legal Front Line blockers and compares their authoritative current BP with the
attacker. If any have strictly higher BP, only that subset may block and skipping
is forbidden. If none do, this declaration adds no restriction.

Defender `mustBlockIfAble` and matching `forceBlockPair` obligations are evaluated
within that permitted set. A lower/equal mandatory defender is unable to block
when a higher eligible defender activates the requirement. If an able mandatory
defender remains, an ordinary higher defender cannot substitute; multiple able
mandatory defenders allow defender choice. With no higher eligible defender,
independent obligations still apply normally. Suppression, ability conditions,
gained-ability lifetime and live BP changes are read at decision time. UI and
public moves consume the same required blocker query. No new target prompt or
stored blocker IDs are introduced.

A printed or granted continuous ability can also declare
`blockingRequirement: { "bp": "atMost", "value": 3000 }`. If an active,
otherwise legal blocker meets the current-BP ceiling, the defender must block
with one of those cards. If no blocker qualifies, ordinary blocking rules and
independent obligations apply. Use a turn-duration `gainAbility` for a temporary
grant. If both BP requirements apply, the ceiling narrows the higher-BP
requirement when their eligible sets overlap.

### KJN exact played-card result exclusion (2026-10-23)

`playCard.saveResultAs: "played"` saves the exact IDs successfully played by that
action in the active ability resolution. Immediate, deferred placement, field
replacement and queued-event completion save only actual successful plays;
selection, declined play and failed placement do not themselves save a card.
Deferred producers retain their source resolution identity. Later actions may
use `restrictions.excludeSavedResultKey: "played"` to exclude those IDs from both
prompt choices and authoritative target admission. A missing/empty saved result
excludes nothing. Existing include-only `savedResultKey` and saved-result target
consumption remain supported independently.

For a non-interactive follow-up filtered to successful entries in a current
zone, use `target: "all"` with both `restrictions.zones` and
`restrictions.savedResultKey`. Whole-line targets such as `energyLine` are
shortcuts for every card on that line; they do not apply the saved-result
identity filter. UA30BT/ARK-1-076 uses the filtered `all` shape so only
its actual Energy Line entry becomes active and unrelated resting cards stay
resting. Do not replace this identity/zone intersection with an aggregate count.

For UA52BT/KJN-1-074, save the optional hand/sideline play and use the key on
the subsequent bottom-deck choice. Keep `executeIfCount >= 1` and evaluate the
unique-name field count after placement. Do not add `excludeSource`: the source character itself
is a legal return. This is an exact instance exclusion, not a name/card-number
filter or turn-history rule. Another resolution of that ability in the same turn has its
own saved result and may return previously played cards.

Use `playCard.saveResultAs` for ordinary effect plays, forced Raid entry
(`raid: true`) or optional Raid entry (`entryMode: "playOrRaid"`). A successful
Raid saves the newly placed top card. The specialist target
`directReturnedRaidBase` still rejects `saveResultAs`.

### ARK effect entry mode

`playCard.entryMode: "playOrRaid"` authorizes each eligible selected character to enter ordinarily or Raid through the native placement/menu path. It is mutually exclusive with `raid: true`. Both forms support `saveResultAs` to capture the exact successful Raid top after placement. Use `placeUnder.destinationTarget: { type: "savedResult", resultKey }` when an attachment must go under that exact card. The host result must contain one card, and that card must still meet the destination restrictions. Preserve source/ability/correlation result ownership and revalidate follow-up targets. Mandatory Raid entry processing completes before the next entry; generated OnPlayed/whenRaidedOn abilities remain deferred until the producer effect finishes. See the ARK mixed-entry ordering note and official FAQ Q240/Q300.

Normal movement-phase line moves now use committed canonical movement dispatch, so onLineMoved observes actual successful from/to transitions with rule provenance exactly once; rejected/no-op moves do not emit a trigger. Ability-caused OnPlayed contexts carry the current causal source card, not a historical prior play.

### ARK lifecycle metadata

A continuous ability may author `optionalReadyAtEndPhase:true` with its printed
`duringYourTurn` condition. This creates a mandatory native Ready/Keep resting
choice only when ordinary end-phase maintenance would reduce that exact card's
rest counter from 1 to 0. Do not represent it with an optional switchState action
or a freeze flag. Already-active/frozen/prevented/departed sources do not receive
an inapplicable prompt. Multiple sources have independent choices; having no
other protection target does not remove the source's printed choice. The end-turn
cursor revalidates field presence, suppression and metadata before resuming normal
maintenance and advances the turn exactly once.

A continuous `damageReplacement:{minimum:2,replacementCount:1,optional:true}` is
the closed incoming-packet reduction contract. Keep printed Front Line and
once-per-turn gates. Direct damage, unblocked combat and Impact use separate
packet identities; never combine them. Native provider choices precede the
packet's life selection/removal. Decline/stale providers do not spend usage;
acceptance reserves the source and commits usage only after actual life removal.
Once the packet is one, another minimum-two provider cannot apply. Life triggers,
source-controller ownership and the interrupted action count/cursor are retained.
Packet choice payloads contain no private life identities. `damageLife` remains a
completed-operation atom, never a pending-choice boundary.

### Per-copy modal choice limits

Set `requireLegalFirstTarget: true` on a cost-free choice whose first action requires a target immediately. The menu uses that action's targeting restrictions, protection, movement legality, and payable targeting taxes. Keep separate printed board conditions on the choice, and use the ordinary selection rules for choices that allow zero targets.

Use `namedTurnLimit: { key, maxUses, commit: "firstTargetSelection" }` for a shared numeric limit consumed when the first target selection is confirmed with at least one card. Match the printed name in the key across origins or variants. An empty confirmation does not count.

Set `oncePerTurn: true` on a choice when the same source cannot choose that branch again this turn. Other copies remain eligible. Use `namedOPTsToMark` for printed shared limits.

A mandatory Activate Main menu becomes unavailable when every choice has reached its per-copy or named turn limit. A pre-choice target selection used solely to set up the menu also requires an available choice. An unused choice that permits zero targets still counts as an option. Optional menus, standalone root effects, and explicit continuations keep their resolution behavior.

### AND optional branches and combat restrictions

- An optional `onPlayed` ability can supply `optionalFallback` with a
  description, optional conditions, and actions. Only Skip advances to the
  fallback, which receives its own Use/Skip decision if eligible. Accepting
  either branch commits it. A separate entry starts fresh. Use
  `confirmOptionalBeforeActions: true` to offer confirmation before an
  interactive action on an optional on-play ability.
- A cost-free optional named `onPlayed` observer of a completed Raid whose
  first action uses `placeUnder` with `destinationTarget: "triggeringCard"`
  commits its shared turn limit when an attachment action actually places a
  card under the Raid. Skipping or making no attachment preserves the limit
  for a later Raid. Triggers in the same window keep their chosen order.
- To observe a Draw Trigger entering your sideline from Life, use `onSidelined`,
  `isNotSource`, `zoneCheck` with `checkProperty: "previousZone"` and
  `value: "life"`, and `triggeringCardMatch` with `targetField: "self"` and
  `hasTriggerType: "draw"`. A settled Life card keeps its Life origin for
  watchers after either Use or Skip. A cost-free optional `onSidelined`
  ability can use `confirmOptionalBeforeActions: true` to ask before drawing
  or paying by hand selection. Acceptance consumes its turn limit.
- A cost-free optional `whenRaidedOn` ability with automatic actions before
  a required choice (MGS-2-062) uses `confirmOptionalBeforeActions: true`.
  Declining leaves the deck intact. Acceptance commits the hand selection.
- A cost-free optional `onAttackEnd` ability can also set
  `confirmOptionalBeforeActions: true` to ask before any action executes.
  Declining preserves its named or per-card once-per-turn use. For FixtureAU,
  de-Raid to the deck bottom, save the promoted base, then gate the optional
  hand `playOrRaid` on that result. Use `paySelectedCardCost: true` with
  `ignoreAp: true` when the entry must meet its energy requirement.
- `preventAttacking` and `preventBlocking` support
  `untilEndOfTargetOwnersNextAttackPhase` for selected field instances. Reuse
  the exact target for both actions. The effect survives source departure and
  clears when the target leaves or its Attack Phase ends.
- A continuous ability with `opponentMustAttackIfAble: true` keeps the
  opponent in combat while any opposing character can legally attack. Put
  source zone, Raid, and other activation requirements on the ability.
- Continuous `snipeTargetRestrictions` narrows its source's Snipe targets
  using effective BP at offer and confirmation. Suppression disables the
  restriction and preserves independently granted Snipe.

### Line movement timing

A simultaneous own-line `moveToZone` can set `includeSource: true` and
`restrictions.excludeSource: true` to move the ability source with the chosen
cards. Conditional restrictions must preserve own-field selection and the
source exclusion. Selection bounds count only the chosen cards. An empty selection
does not move the source. Confirmation and replacement planning use the
whole batch. The controller chooses the required existing occupants for
Removal before any member of the batch moves.

- Use a choice of characters with `moveToZone.destinationZone: otherLine` and
  `simultaneous: true` when the printed effect moves the entire selection
  together. The owner chooses all required displacements before the incoming
  moves. Opposite-direction selections free their line slots in the batch.
- Use `lineMove.swapPartnerBp: higher` when the partner's current BP must exceed
  the BP of the character being moved. `allowFieldReplacement: true` permits
  the decision owner to displace an occupant when taking the move branch.
- `movedOutsideMovementPhaseThisTurn` supports `targetField: any` for cards
  that count line movement by either player outside the Movement Phase. Movement
  caused by an ability during the Movement Phase retains that phase.
