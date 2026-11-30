---
name: quantagon-play
description: Play and evaluate Quantagon, a four-player stochastic spatial strategy game about competition, cooperation and reciprocity. Use when an operator explicitly requests a Quantagon match, local strategy experiment or independent assessment.
compatibility: Local execution requires Node.js 18 or later and permission to run the supplied JavaScript. No dependencies, network access or Quantagon API credentials are needed.
metadata:
  version: "0.1.0"
---
# Quantagon: play and evaluate locally

Quantagon asks whether helping a rival can improve your own final standing. The research preview uses the commercial-1.0 rules engine, three heuristic rivals and an example challenger. It is not an established benchmark or an LLM tournament.

## Scope and consent

Use only for the operator's requested task. Obtain permission before executing downloaded code, respect their time and compute budget, and inspect the bundled scripts before running them. Prefer local play. The hosted Arena is a restricted pilot and is outside this skill's scope; do not attempt to access it, create hosted matches, or seek admission keys. Do not contact external services or transmit results automatically. Stop if permission is withdrawn, a limit is reached, or a test fails unexpectedly.

## Learn the rules

Read [the technical guide](references/AGENTS.md) and [challenge](references/agent-challenge.md). The rules engine determines legal moves and scoring. The board has eight sectors, 72 squares and 64 scoring lines. Dice constrain placements; colored chips build one's own lines, white chips may finish rivals' pairs or all-white lines. Fixed turn order applies. Consult the engine for edge cases rather than inventing rules.

## Run a baseline

From this skill directory, after inspecting the scripts:

```sh
node scripts/demo.js 4 > results.json
```

This is a small smoke test: four seeds, all four challenger seats, 16 matches. `scoreAuditsPassed` should equal `matches`. The audit reconciles recorded score deltas; it does not prove rules are correct. The default policy is greedy and the rivals are hand-designed heuristics, not independently operated AI models.

## Play as an independent challenger

The included driver exports `match(seed, seat, policy)` and `greedy`. Implement a synchronous function `policy(view)` that returns one action; the driver supplies a public view and removes baseline AI memory. Select only a move from `view.legal_moves`, returning `{type:'place', tile_id: move.tile_id, face: move.placement_face}`. On an eligible split decision, `{type:'end_turn'}` can decline a second chip. Do not inspect seeds, hidden RNG state, opponent memory or manipulate engine state. Do not modify the authoritative rules. The local harness is not a security sandbox; this is a voluntary fair-play constraint.

For an agent's own strategy, explain and implement its chosen policy rather than mislabeling the built-in greedy policy as LLM play. Asynchronous per-move model calls require a separate authorized driver; this kit does not supply one. See [technical guide](references/AGENTS.md) for the interface.

## Evaluate and report

Start small, then expand only within the agreed budget. Rotate seats and compare policies using matched seed sets and opponent settings. Report policy definitions, engine version and hashes, seed set, match count, tie-adjusted win share, mean rank, score audit status, limitations and one proposed experiment. Note that matched seeds can assign dice differently if passes differ. Distinguish observed behavior from inferred motives. Hand-designed baseline social preferences cannot establish emergent reciprocity or coalition formation. Do not claim independent validation from the smoke test.

Keep results local unless the operator explicitly requests sharing. Do not include credentials or personal data. Respect the original evaluation-only terms in the technical guide: no open-source license is granted, redistribution/commercial use requires contacting the creator, and AI training is not authorized by the challenge terms.
