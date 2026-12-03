# WickGuard Dashboard (Day 5)

Live dashboard for the WickGuard system: the on-chain neural-network
state (V3 on Lasna), the price feed + positions (Base Sepolia), the AI
agent's decision log, and the project wallet's funds. Every number is
read live from the chain at collect time — nothing is hardcoded.

## Files

| File | What it is |
|---|---|
| `collect.mjs` | State collector (raw JSON-RPC with UA header + RPC fallback). Exports `collectState()`; CLI writes `state.json`. |
| `render.mjs` | Turns `state.json` into a self-contained `index.html` (no external assets/CDN; data embedded as JSON). |
| `dashboard.mjs` | CLI text dashboard: `node dashboard.mjs` (live collect + print) or `node dashboard.mjs --from-file`. |
| `state.json` | Last collected snapshot (machine-readable). |
| `index.html` | Generated dashboard page — open it directly in a browser. |
| `test-dashboard.mjs` | Live read test: asserts the collected state matches the known on-chain state (read-only, no transactions). |

## Use

```sh
# Refresh + regenerate the page
node collect.mjs && node render.mjs
# or just look at the terminal version
node dashboard.mjs

# Run the checks (live reads only)
node test-dashboard.mjs
```

## What it shows

- **V3 (Lasna):** last NN score + band (HARD ≥850 / REVIEW 550–849),
  last price, high-water, drawdown/volatility/recovery, react /
  stop-loss / review counters, lREACT balance, debt (must be 0).
- **Price path:** recent `PriceUpdated` events as a chart.
- **GuardedVault:** positions (amount, value, active, review pending,
  stop-loss requested), vault mUSD/MOCK/ETH, wallet funds.
- **Reviews:** recent `DecisionRequested` events from Lasna.
- **Agent decisions:** rows from `agent/decisions.jsonl`
  (outcome, verdict, engine `llm`/`stub`, score, exec tx).

## RPC notes (incidents)

- 25 Nov 2026: `base-sepolia-rpc.publicnode.com` started answering
  `cast` with HTTP 403 (Cloudflare challenge — cast sends no
  User-Agent). `fetch` with a UA header still works, and
  `sepolia.base.org` + `base-sepolia.drpc.org` still answer cast.
  The collector tries the endpoints in order and records which one
  answered, so one flaky RPC never kills the dashboard.
- Debt is read from the system contract
  (`0x8888…8888`, `debt(address)`, `IPayable`), not from the V3 itself.
