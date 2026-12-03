# WickGuard AI Agent (Day 4)

Off-chain agent for the Reactive Meets AI track. It is woken by on-chain
events — it never polls prices on its own initiative.

## How it works

```
Lasna: DecisionRequested(positionId, score, features...)   (V3, REVIEW band)
  -> agent polls eth_getLogs on lasna-rpc.rnk.dev
  -> verifies the review is still pending on-chain (pendingActive)
  -> builds context: V3 state, vault position, feed price
  -> OBSERVES the Base Sepolia price for 60s (default)
       A wick only reveals itself by recovering; at event time
       recoveryBps is always 0, so deciding instantly cannot tell
       a wick from a continuing crash.
  -> decides EXECUTE (confirmStopLoss) or HOLD (dismissDecision)
       via Claude LLM (ANTHROPIC_API_KEY set) or the deterministic
       stub (no key) — the engine used is recorded in every log line
  -> sends the tx as the registered agent (project wallet, Lasna)
  -> appends a JSON line to decisions.jsonl
```

Policy (conservative, PLAN.md §4.1/§4.5.6): EXECUTE only when the crash
continuing is confirmed by observed data. When in doubt, HOLD — the HARD
band bypasses the agent entirely, so a deepening crash still executes
on-chain; a wrong EXECUTE realises the loss WickGuard exists to avoid.

## Files

| File | What it is |
|---|---|
| `agent.mjs` | Listener, context builder, observation, execution, poll loop |
| `decision.mjs` | Prompt builder, Claude API call, stub engine, verdict parser |
| `config.mjs` | Addresses, RPCs, gas, timeouts (env-overridable) |
| `run-once.mjs` | CLI: process one review by positionId, or `--latest` |
| `test-agent.mjs` | Unit tests (9): decoding, stub policy, prompt, verdict parsing |
| `test-fork-e2e.mjs` | Fork E2E (17 checks): anvil fork of live Lasna, impersonated system contract crafts real reviews, agent dismisses + confirms |
| `decisions.jsonl` | Decision log (created at runtime; tx hashes, no secrets) |
| `state.json` | Listener checkpoint (created at runtime) |
| `.env.example` | Where the Claude key goes (never commit a real key) |

## Run

```sh
# Long-running listener (stub mode when no key is set)
node agent.mjs            # (agent.mjs exports runLoop; use run-once for manual runs)

# Process a single review (positionId from a DecisionRequested event)
node run-once.mjs 0xbb3f... --mode auto --observe-ms 60000

# Process the most recent review
node run-once.mjs --latest --mode auto
```

Env vars (see `config.mjs` for the full list):

- `ANTHROPIC_API_KEY` — Claude key. Absent = stub mode (logged honestly).
- `DECISION_MODE` — `auto` (default: LLM if key, else stub), `llm`, `stub`.
- `CLAUDE_MODEL` — default `claude-sonnet-4-5`.
- `LASNA_RPC`, `BASE_RPC` — RPC endpoints.
- `OBSERVE_MS` — observation window (default 60000; 0 = decide immediately, tests only).
- `STUB_VERDICT` — force `EXECUTE`/`HOLD` in stub mode (tests only).
- `LOG_PATH`, `STATE_PATH` — override log/state locations (tests use temp files).

## Decision log

Every outcome is one JSON line in `decisions.jsonl`: timestamp,
positionId, outcome (`CONFIRMED`/`DISMISSED`/`SKIP`/`ERROR`), verdict,
reason, engine (`llm`/`stub`/`stub-after-llm-error`), score, observed
recovery/drawdown, event tx, exec tx. No secrets are ever written there.

## Tests

```sh
node --test test-agent.mjs   # 9 unit tests, no chain, no key
node test-fork-e2e.mjs       # 17 checks on an anvil fork of live Lasna
```

The fork test impersonates the system contract (`0x8888...`) to call
`react()` with crafted `PositionOpened` + `PriceUpdated` logs, creating
real pending reviews (scores 695/693, REVIEW band), then runs the agent
for both branches and verifies the on-chain effects (pending cleared,
cooldown set on dismiss; `stopLossRequested` + `DecisionConfirmed` on
confirm). Nothing is broadcast to a real chain.

## Live demo (what is still needed)

A fresh wick scenario is required (the Day-3-LIVE review is moot — its
positions were executed in the crash test). Steps: deposit 100 MOCK ->
price $100 (restore) -> $75 (wick, REVIEW) -> agent observes -> HOLD
(dismiss, position survives) -> price $100 recovery; then a second
scenario for EXECUTE. Funding math (verified 25 Nov ~23:30 WIB):

- V3 holds 0.03904 lREACT; one wick scenario costs ~0.059 lREACT in V3
  (restore react ~0.021 + REVIEW react ~0.038). Shortfall ~0.02.
- Wallet holds 0.0444 lREACT + 0.000124 ETH (~0.0124 lREACT via faucet).
- Topping V3 up ~0.02 lREACT from the wallet leaves ~0.0244 lREACT for
  the agent's own confirm/dismiss tx (~0.018-0.024 each). Feasible as a
  one-shot with internal transfers only — zero margin for a second
  attempt. A small top-up (~0.001 ETH Sepolia ≈ 0.1 lREACT) would buy
  a safety margin; it is NOT required.
- A Claude API key is required for the real-LLM demo. Without it the
  demo runs in stub mode and must be labeled as such.
