---
type: Repository Guide
title: Responding to pull request comments
description: How to verify a finding and record the outcome in its GitHub thread.
---

# Responding to pull request comments

Read the full thread and check the claim against the current code, including
findings marked unverified. When authorized to post, reply directly in the
original inline thread. Otherwise, draft the reply for the user.

Start each decision with one of these words, followed by a short explanation.
Give the evidence that matters and omit the investigation log.

- **Fixed** — Describe the change and how you verified it.
- **Refuted** — Cite the code, rule, or test that disproves the claim.
- **Deferred** — Explain why a valid issue will wait and link the follow-up
  if one exists.

If evidence is missing, ask a question without a label. If the decision
changes, add a new labeled reply in the same thread. The tracker uses the
latest labeled reply from an approved author. Resolving the thread alone records no decision.

## Example replies

> Fixed — The action now rejects duplicate targets. The new regression test passes.

> Refuted — The action already rejects duplicate targets before applying damage.
> The duplicate-target test covers this path.

> Deferred — The replay also shows duplicate targets. We'll fix the display in
> the replay UI follow-up because this PR only changes action validation.
