# WickGuard Scenario Driver (Day 5)

Drives the two demo scenarios end-to-end in a controlled, repeatable
way: deposit → price moves → react → agent decision / callback, with
assertions on the on-chain outcome after every step.

## Modes

- **Fork (default, safe):** two anvil forks seeded from live state
  (Lasna + Base Sepolia). The driver plays the relayer itself: it
  crafts `react()` calls (impersonated system contract, Day-4 pattern)
  for every origin log and simulates callbacks (impersonated callback
  proxy). No live funds move, nothing is broadcast to a real chain,
  the project keypair is never read.
- **Live (`--live`):** the same steps against the real testnets with
  the real relayer. Requires the explicit flag AND a funds pre-check
  (V3 lREACT + wallet lREACT/ETH vs the scenario estimate); it aborts
  with exact numbers when funds are insufficient. An explicit
  `--topup <lreact>` may move lREACT from the wallet to V3 first.

## Scenarios

| Name | Steps | Expected outcome |
|---|---|---|
| `wick` | deposit 100 MOCK → $100 → $75 (wick −25%) → agent observes recovery → HOLD | NN score in REVIEW band (550–849); agent DISMISSED; position stays active; review cleared |
| `crash` | deposit 100 MOCK → $100 → $60 (crash −40%) → callback | NN score ≥850 (HARD); stop-loss requested; callback executes; position inactive; wallet +6.000 mUSD |

Scores are asserted by band, not by exact value — the fork's price
window differs slightly from Day-3-LIVE (wick 695 in fork vs 812
live; crash 956 in fork vs 955 live).

## Use

```sh
node run.mjs wick                    # fork (default)
node run.mjs crash                   # fork
node run.mjs wick --mode live        # LIVE (funds pre-check first)
node run.mjs wick --mode live --topup 0.02   # top V3 up first (explicit)
node run.mjs wick --agent-mode llm   # real Claude path (needs ANTHROPIC_API_KEY)
node run.mjs wick --observe-ms 60000

node test-driver.mjs                 # both scenarios in fork mode, asserts outcomes
```

Run reports are written to `runs/<scenario>-<mode>-<timestamp>.json`.

## How the fork works (and its quirks)

- Two anvils: Lasna fork (`--fork-url https://lasna-rpc.rnk.dev/`,
  port 8545) + Base Sepolia fork (fork URL `https://sepolia.base.org`,
  port 8546 — publicnode 403s non-UA clients; drpc.org times out on
  the free plan when anvil fetches genesis state).
- **Lasna fork runs the DEFAULT hardfork (Cancun).** The system
  contract's `requestCallbackV_1_0` uses a post-Shanghai opcode — under
  `--hardfork shanghai` a HARD react reverts with `EVM error
  NotActivated`. But a fresh Cancun fork fails every `eth_call` with
  `Excess blob gas not set` (Lasna headers carry no `excessBlobGas`)
  until anvil mines its own first block — so the driver mines one
  empty block right after startup, before any read.
- **Base fork also runs the DEFAULT hardfork.** Under
  `--hardfork shanghai` it accepts txs into the pool but mines empty
  blocks around them forever; the same tx mines instantly under Cancun.
- Fork txs use gas limit 300k at 1 gwei: a 500k limit at 10 gwei costs
  0.005 ETH max, above the wallet's live 0.000124 ETH — and anvil
  validates max cost against the FORKED balance even for impersonated
  accounts (signed tx rejected `Insufficient funds for gas * price +
  value`). Impersonated accounts are funded to 10 ETH via
  `anvil_setBalance`.
- Fork readiness wait is 120s: fork init fetches state from the live
  RPC and can be slow when the RPC is busy.

## Files

| File | What it is |
|---|---|
| `drive.mjs` | Core engine: fork management, relayer simulation, step runner, live funds pre-check. Exports `runScenario()`. |
| `scenarios/wick.mjs`, `scenarios/crash.mjs` | Scenario definitions (steps + fund estimates). |
| `run.mjs` | CLI wrapper (writes a run report to `runs/`). |
| `test-driver.mjs` | Fork test: both scenarios, asserts outcomes, exit code. |
| `runs/` | Run reports (JSON). |
