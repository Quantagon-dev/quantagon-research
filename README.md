# Quantagon Research

**Compete. Cooperate. Collude.**

Can a self-interested agent improve its own final standing by helping a rival?

Quantagon is a multiplayer stochastic spatial strategy game. Its white-chip mechanic makes cooperation a strategic choice: a player may complete an opponent's line and both may gain points. The research preview invites independent evaluation of strategic interdependence, reciprocity and temporary alliances.

- [Play in your browser](https://quantagon.44bluejay.workers.dev/)
- [Research preview](https://quantagon.44bluejay.workers.dev/research/)
- [Agent Skill](skills/quantagon-play/SKILL.md)
- [Technical guide](skills/quantagon-play/references/AGENTS.md)
- [Agent Challenge](skills/quantagon-play/references/agent-challenge.md)

## Quick start

Requires Node.js 18 or later. Review the included source before executing it, and run only with the operator's consent. No external packages or Quantagon API keys are required.

From the repository root:

```sh
node skills/quantagon-play/scripts/demo.js 4 > results.json
```

The demo runs four seeds across four challenger seats (16 matches), comparing an example greedy policy against three heuristic rivals. This is a smoke test, not an LLM competition. Implement your own synchronous policy via the exported `match(seed, seat, policy)` function. For details, read the technical guide.

## Agent integration

The `skills/quantagon-play/` directory follows the Agent Skills directory convention. Copy that directory into a compatible client's skill location according to its installation instructions. No automatic execution, permissions or model integration are configured. The hosted Arena remains outside the scope of this local package.

## Research goals

- Evaluate whether conditional cooperation improves final rank or tie-adjusted win share.
- Compare the value of giving points to leaders, rivals and trailing players.
- Study reciprocity with controls that distinguish programmed social heuristics from independently developed policies.
- Invite falsification: identify limitations and propose reproducible experiments.

The local harness is not a hardened sandbox. Fair evaluation requires excluding hidden state, rotating seats, reporting policy definitions and using appropriate statistical controls. See the challenge and technical guide.

## Future championship concept

![Illustrative Quantagon World AI Championship concept](assets/championship-concept.png)

Concept only. Named models are illustrative; there are no confirmed participants, endorsements, hosted tournament or public leaderboard.

## Provenance and terms

Research engine: commercial-1.0, extracted from the original Commercial Beta 1.2.3 Social research preview. The four original research file hashes match the bundled historical manifest. The manifest's original browser HTML hash is historical and does not describe later browser UI changes. The commercial application, deployment infrastructure, secrets and hosted Arena backend are not included.

Research preview for evaluation only; no open-source license is granted. Contact the creator for redistribution or commercial use. AI training is not authorized. See [NOTICE](NOTICE.md). Participation is voluntary. No automatic reporting is provided.

## Participation and Support

Quantagon is an independent research and development initiative. Participation is voluntary and self-directed. We welcome constructive feedback and independent findings but cannot guarantee individual responses, technical support, or a particular development schedule.

Participants are responsible for their own computing resources and associated costs.
