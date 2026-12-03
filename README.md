# WickGuard — AI-Gated Stop-Loss Sentinel

**Reactive Omni Buildathon (DoraHacks) — Track: Reactive Meets AI.**
A stop-loss guardian that tells a *wick* from a *crash*: a small neural
network on-chain scores every price move, and an off-chain AI agent
decides the grey cases — before any stop-loss executes cross-chain.

Status (26 Nov 2026, Day 6): **live on testnet, both loops proven
on-chain.** Wick → REVIEW (score 812) and crash → HARD (score 955,
2 stop-losses executed) are verified in real Lasna + Base Sepolia
transactions. The AI agent is complete and verified end-to-end in a
local fork (17/17 checks); its first **live** decision is still pending
— the remaining testnet funds fall ~0.025 lREACT short of a full live
wick run (see [Live agent decision — pending](#live-agent-decision--pending)).
The demo video therefore labels the agent part as fork-verified and
runs the agent in **stub mode** (deterministic policy, not an LLM call:
no Claude API key is available in this environment).

## The problem

A naive stop-loss sells the moment a price crosses a threshold. When
the price drops 25% for a few seconds and then recovers — a wick — the
position is sold at the very bottom. WickGuard reacts per event (no
polling, no keeper), scores the move in context (how deep, how fast,
how volatile, did it recover), and only executes when it is really a
crash.

## How it works

```
Base Sepolia (origin + destination)              Reactive Lasna (testnet)
┌──────────────────────────────┐  PriceUpdated  ┌──────────────────────────┐
│ PriceFeed (mock oracle/DEX)  │ ─── event ───▶ │ WickGuardReactiveV3    │
│ GuardedVault (callback):     │ ◀── callback ─ │  NN on-chain (MLP 4->6  │
│  positions + stop-loss       │  executeStopLoss│  ->1), bands:           │
└──────────────────────────────┘                 │   HARD >=850 -> callback │
                                                 │   REVIEW 550-849 -> agent│
                                                 └──────────┬───────────────┘
                                                            │ DecisionRequested
                                                            ▼
                                              ┌──────────────────────────┐
                                              │ AI agent (off-chain)     │
                                              │ listens -> observes 60s  │
                                              │ -> confirm / dismiss     │
                                              └──────────────────────────┘
```

- **HARD band (score ≥ 850, or drawdown ≥ 35% while still falling):**
  the reactive contract requests the stop-loss callback immediately —
  safety never waits for an LLM.
- **REVIEW band (550–849):** the contract stores a pending decision and
  emits `DecisionRequested`. The agent observes the price for 60 seconds
  (a wick only reveals itself by recovering), then calls
  `confirmStopLoss` (EXECUTE) or `dismissDecision` (HOLD).
- **Below 550:** fall-through, no action, no revert (a reverting
  `react()` is still billed in full, so irrelevant logs stay cheap).

The neural network is a fixed-point MLP (4 inputs → 6 ReLU → 1
sigmoid-approx), trained off-chain in `wickguard/ml/train.py` on
synthetic wick-vs-crash paths; weights live in
`wickguard/src/NNWeights.sol`. Anchors (Python score = on-chain score):
crash −40% → 957, wick −25% → 812, dip −10% → 448, recovery → 70.

## Deployed contracts (all Sourcify `exact_match`)

| Contract | Chain | Address | Deploy tx |
|---|---|---|---|
| WickGuardReactiveV3 | Lasna (5318007) | `0x3810F6b1D76176Bc2F6Fd83457923BEB506C7904` | [0x4eb5251d…31561](https://lasna.reactscan.net/tx/0x4eb5251da6e1cbe47abfda3928067877c066268de4b1714a2ae8dd9d8b131561) |
| GuardedVault | Base Sepolia (84532) | `0x3EF0Ac5944d7765f1d3E4Fe6251f1d7A0AaEc079` | [0x5d29666f…63bc](https://sepolia.basescan.org/tx/0x5d29666faf0b76bf718011a5183b7d7343a5007af80180fc1fc6e204383d63bc) |
| PriceFeed | Base Sepolia | `0xd82e6c6bD9A509426a469980a50262FE59A00Fd3` | Day 1 (see `DAY-1.md`) |
| MockToken MOCK | Base Sepolia | `0x0716F5878964A5082f16cc0fe0a2F9EA2f33e8EF` | Day 1 |
| MockToken mUSD | Base Sepolia | `0x3810F6b1D76176Bc2F6Fd83457923BEB506C7904` | Day 1 |

Note: the mUSD token address and the V3 address are numerically
identical — the same CREATE nonce from the same deployer on two chains.
Different chains, different roles; both verified independently.
Verification status can be re-checked at any time with
`forge verify-contract --verifier sourcify` (see `SUBMIT.md`).

Project wallet (testnet only): `0x0182caaCB8942d09Ed549D92D8e93cF70a2C94a8`.
Live state at Day 6: V3 `reactCount 6, stopLossCount 2, reviewCount 1,
lastScore 955, debt 0`; vault `8,000 mUSD / 200 MOCK`; wallet `988,000 mUSD`.

## Live evidence — full loops (Day-3-LIVE, 25 Nov 2026)

### Wick: $100 → $75 → $100 (position survives)

| Step | Tx |
|---|---|
| Deposit 100 MOCK (position `0xbb3f8da2…200e`) | [0x60bf3efa…9677](https://sepolia.basescan.org/tx/0x60bf3efa9bc2bc1c28638aa1f5c0e49e8c8f44d6e486342bfd28b9779fae9677) |
| Price $100 (restore) | [0x6bc21642…a790](https://sepolia.basescan.org/tx/0x6bc21642fa6082219c1e1647a4874eef727d8a6373f2bc8622db66f98624a790) |
| Price $75 (wick −25%) | [0x99c33713…83dfc](https://sepolia.basescan.org/tx/0x99c337130c154cb8b7559a6b1e0d679ee9fe40f56887bac9c96a7f7b63583dfc) |
| **React: DecisionRequested, score 812 (REVIEW)** | [0xfb2b35af…88f87](https://lasna.reactscan.net/tx/0xfb2b35af23326991ca213f4293b814f7476580c7e1b5ebb6d2312db0bba88f87) (Lasna block 9227475) |
| Price $100 (recovery, score 70) | [0x160dd44e…a9da8](https://sepolia.basescan.org/tx/0x160dd44ef958ea0d1cdc3381ceb23a754066992f6adea1eb23e985c8965a9da8) |

No callback, no stop-loss, position active afterwards.

### Crash: $100 → $60 (both positions executed)

| Step | Tx |
|---|---|
| Deposit 100 MOCK (position `0x47eb69e7…b6c7d`) | [0x6cf1772a…0500](https://sepolia.basescan.org/tx/0x6cf1772af0695da8e82a01e842eaaea882146b1807a34d433102201332390500) |
| Price $60 (crash −40%) | [0x27c43df3…07ff](https://sepolia.basescan.org/tx/0x27c43df3bd7610b1172a6b41274576fd50b0287aeb88bde24bea6aa64f5807ff) |
| **React: score 955 (HARD), 2× StopLossRequested** | [0x2f53a77f…6763f](https://lasna.reactscan.net/tx/0x2f53a77fdbdfab5cde69aefd29f9c967d97221cdb966c6d7b78ed0f5baa6763f) (Lasna block 9227673) |
| **Callback: stop-loss (wick position)** | [0x1b5e1008…f9b4](https://sepolia.basescan.org/tx/0x1b5e1008110388eb8d491d3808264ce61f0212d8c00511ecedbb6884d228f9b4) (Base block 63496513) |
| **Callback: stop-loss (crash position)** | [0x9c1fe753…477a](https://sepolia.basescan.org/tx/0x9c1fe753c5ffc4ed7d73081fb9123b227ca6afeaa8391ea8b06fb5e56730477a) (Base block 63496514) |

Wallet mUSD 976,000 → **988,000 (+12,000 = 2 × 6,000)**; both positions
inactive; price-update → callback latency ~1.4–1.6 s.

## The AI agent

`agent/` (Node.js, zero external dependencies) listens for
`DecisionRequested` on Lasna, verifies the review is still pending and
that it is the registered agent, observes the Base Sepolia price for 60
seconds, then decides via Claude (`ANTHROPIC_API_KEY`, `DECISION_MODE=llm`)
or the deterministic stub (`DECISION_MODE=stub`). Every decision is
appended to `decisions.jsonl` with the engine recorded honestly
(`llm` / `stub` / `stub-after-llm-error`) — a stub decision is never
presented as an LLM judgement.

- Unit tests: `node --test test-agent.mjs` — **9/9 PASS**.
- Fork E2E (anvil fork of live Lasna state): `node test-fork-e2e.mjs` —
  **17/17 PASS**, both branches executed on-fork: HOLD → `dismissDecision`
  (fork tx `0x12bbec26…`, cooldown 1h set, `DecisionDismissed` emitted);
  EXECUTE → `confirmStopLoss` (fork tx `0x784faeb3…`, `stopLossRequested`
  true, `DecisionConfirmed` + `StopLossRequested` emitted).
- Policy (conservative): EXECUTE only when observed data confirms the
  crash is continuing; HOLD on recovery ≥ 1000 bps or when ambiguous.

### Live agent decision — pending

A live agent decision (dismiss/confirm on Lasna) has not happened yet:
the review from the Day-3 wick test was mooted when its position was
executed in the crash test, and a fresh live wick run is short on funds.
Measured costs (Day-3-LIVE): one live wick scenario needs ~0.11 lREACT
in V3 (4 reacts) + ~0.01 lREACT for the agent tx; available internal
funds total ~0.095 lREACT (V3 0.039 + wallet 0.044 + ~0.012 via the
faucet from the remaining 0.000124 ETH). **Shortfall ≈ 0.025 lREACT
(≈ 0.00025 ETH Sepolia via the faucet).** The stranded 1.4188 lREACT in
the superseded Day-2/spike reactive contracts cannot be recovered —
the reactive library exposes no withdraw. No live run was attempted
with insufficient funds: a mid-run failure would burn the remaining
balance and leave a position stranded. Fork probes also ruled out a
cheaper route: a −20% dip scores only 519 (below REVIEW) and a +25%
bounce from $60 scores 346 (ignore).

## Dashboard + scenario driver

- `dashboard/`: live state collector (`collect.mjs`, raw JSON-RPC with
  User-Agent header + RPC fallback) + self-contained `index.html` +
  text CLI (`dashboard.mjs`). `node test-dashboard.mjs` — 31 checks.
- `driver/`: repeatable end-to-end scenarios (`wick`, `crash`) in fork
  mode (default, safe) or live mode (`--mode live`, with a funds
  pre-check that aborts before any transaction when funds are short).
  Fork results: wick **15/15 PASS** (score 695 REVIEW → HOLD),
  crash **13/13 PASS** (score 956 HARD → +6,000 mUSD).

## Reproduce

```sh
# Contracts: unit tests (36/36 Day-3) + build
cd wickguard && forge test

# Agent: unit + fork E2E (needs anvil + cast from Foundry)
cd ../agent && node --test test-agent.mjs && node test-fork-e2e.mjs

# Dashboard (live reads only)
cd ../dashboard && node collect.mjs && node render.mjs   # -> index.html

# Scenarios in fork (no live funds move)
cd ../driver && node test-driver.mjs
node run.mjs wick        # fork wick
node run.mjs crash       # fork crash

# Live (needs funded project wallet; see driver README + SUBMIT.md)
node run.mjs wick --mode live --topup 0.02
```

Environment: Foundry (`forge`/`cast`/`anvil`), Node.js 22+, Python 3
(for `wickguard/ml/train.py`). No API keys are needed for any of the
above; the Claude key is only used by the agent in `llm` mode
(`agent/.env`, see `agent/.env.example` — never commit a real key).

## Honest notes

- **PriceFeed is a mock.** It mimics an oracle/DEX price interface so
  the demo is reproducible; the subscription (chain id + contract +
  topic0) is identical for a real DEX pool's `Swap` event — only the
  address and topic change. Positions use mock tokens (MOCK/mUSD).
- **No Claude API key** was available during the build, so the LLM path
  is built and unit-tested but has never run against the real API; all
  demo decisions use the stub, labelled as such.
- **Superseded contracts:** Day-2 `WickGuardReactive`
  (`0x01C974bc…17C5`, 0.4361 lREACT) and the spike hello-world contracts
  are not part of the submission; their lREACT is stranded (no withdraw).
- **License:** contracts carry SPDX `UNLICENSED` as deployed and
  Sourcify-verified; the surrounding code and docs in this repo are MIT
  (see `LICENSE`).

## Layout

```
wickguard/     Foundry project: contracts, tests, ML training (ml/)
agent/         Off-chain AI agent (listener + LLM/stub + confirm/dismiss)
dashboard/     Live state dashboard (collector + static page + CLI)
driver/        Repeatable wick/crash scenario runner (fork + live)
video/         Demo video source (Manim) + narration script
PLAN.md        Full plan, rules, and sources (DoraHacks + Reactive docs)
DAY-*.md       Build log, one file per day
SUBMIT.md      Submission checklist: addresses, hashes, video, BUIDL steps
```
