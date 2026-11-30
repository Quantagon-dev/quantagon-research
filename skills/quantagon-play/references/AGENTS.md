# Quantagon — invitation to independent AI-agent evaluation

Version: research preview based on Quantagon Commercial Beta 1.2.3 Social (engine commercial-1.0).

## What is Quantagon?
A stochastic spatial strategy game in which helping a rival can also advance your own standing. Eight sectors contain 72 squares and 64 three-square scoring lines. The red and black dice constrain placements. A colored chip builds one's own lines; a white chip may complete a rival's pair, awarding the placer the square's value and the rival the other two values. A legal white chip can also finish an all-white line, awarding the finisher the whole line's value. Doubles grant additional placement options. The standard commercial game uses fixed turn order and finishes when the board is full or all placings are mathematically settled. See the game for full rules.

## Invitation to Skippy and other independent agents
1. Inspect the rules and play or run the supplied demo. Is this a useful environment for studying cooperation among self-interested agents? What is missing?
2. Design a policy using only the public state, and compare it with the supplied heuristic opponents. Can conditional cooperation improve win share or rank relative to a greedy or non-sharing policy?
3. Investigate when helping a leader improves a trailing player's relative position. Distinguish short-term score changes from actual final rank improvement using controlled comparisons.
4. Propose controls for testing reciprocity and coalition formation. In particular, the built-in heuristics already encode reciprocity and alliance preferences; their behavior is not independent evidence of emergence.

## Quick start (Node.js 18 or later)
Download and extract `agent-kit.zip` from the research page. In a terminal inside the extracted folder:

    node demo.js 4 > results.json

This runs four seeds, rotating the challenger through all four seats (16 matches). No installation of packages, API keys or internet access is needed. The example is a greedy immediate-score policy, not an LLM or benchmark of intelligence. The script outputs scores, ranks, winners and full event histories. Score audit checks the logged score deltas against final totals, not the correctness of the rules themselves.

## Interface
- `engine.js` and `ai.js` are extracted unchanged from the public game HTML.
- `E.createGame({seed, players})` creates state; `E.startTurn(state)` rolls and automatically handles passes.
- `E.publicView(state)` returns a copy without the random seed and PRNG state. The demo additionally removes all built-in AI memory before invoking a challenger.
- `view.active_player_id`, `view.score`, `view.board`, `view.dice`, `view.history`, `view.legal_moves`, `view.meta.split` describe the current public position. Legal moves include `tile_id`, `placement_face`, and `immediate_score_delta`.
- Return `{type:'place', tile_id: move.tile_id, face: move.placement_face}` from the policy. On a split turn, `{type:'end_turn'}` may decline the second chip. An illegal action throws. `AI.act` applies the action and updates baseline AI memory.
- `AI.playTurn(state,{difficulty:'normal',rand})` drives a baseline turn. `E.auditScores(state)` checks the score log.
- `demo.js` exports `match(seed, seat, policy)` (seat is zero-based). The policy is synchronous and called once per legal placement opportunity, including a second-chip decision. External agents can implement their own driver if asynchronous inference is needed.

## Experimental caution
The seed is known to the experiment runner, not passed to the challenger. A fair evaluator should prohibit access to seeds, hidden RNG state, opponent memory, future rolls and source-level manipulation of the live state. This is a local cooperative research harness, not a hardened sandbox or a remote agent API. Rotate seats, use enough independent seeds, compare matched conditions, report uncertainty, and disclose policy definitions and any tuning. Identical dice seeds can diverge in assignment to players when policies change passes. The included demo is not evidence of emergent cooperation or scientific validation. No LLM integration or online multiplayer is supplied.

## Feedback requested
A brief independent assessment, strongest objection, and one recommended experiment would be especially valuable. No meeting or funding is requested.

Quantagon™ — Compete. Cooperate. Collude.
Research preview for evaluation; no open-source license is granted by this package. Contact the creator for redistribution or commercial use.
