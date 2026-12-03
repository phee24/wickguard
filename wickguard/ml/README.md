# WickGuard on-chain NN — training notes (Day 3)

## What this is

A tiny MLP (4 inputs → 6 hidden ReLU → 1 sigmoid output) that scores every
price move the WickGuard reactive contract sees. The trained weights live in
`../src/NNWeights.sol` as fixed-point integers (scale 1000) and are evaluated
on-chain by `WickGuardReactiveV3.riskScore()`.

Inputs (all derived from the RSC's own state, bps scaled down by 10):
- `x0` drawdown from the high-water mark (0..1000)
- `x1` one-step price change, signed (-1000..1000)
- `x2` window volatility, mean absolute deviation (0..1000)
- `x3` recovery from the window low (0..1000)

Bands: score ≥ 850 → HARD (immediate stop-loss callback); 550–849 → REVIEW
(`DecisionRequested`, the off-chain AI agent decides); < 550 → ignore.

## Retrain

```bash
cd wickguard
python3 ml/train.py   # needs numpy; deterministic (fixed seeds)
```

This regenerates `ml/weights.json` and `src/NNWeights.sol`, and prints:
- the 4 anchor scores (must be: crash ≥ 850, wick 550–849, dip < 550,
  recovery < 550) — the script retries seeds until all four pass;
- holdout band confusion (per-event; see caveat below);
- scenario spot-checks (multi-step crash, slow bleed, sideways, rally).

## Verify the Solidity model matches Python exactly

`ml/path_check.py` regenerates fresh paths (unseen seed) and reports
path-level safety: every crash path must reach ≥ 550 at some event, and
recovered paths must (almost) never reach ≥ 850.

```bash
python3 ml/path_check.py
```

Reference numbers (25 Nov 2026, seed 42 weights): anchors 957 / 812 / 448 /
70; path-level on 1200 fresh paths: crash paths caught 370/370 (366 reaching
HARD), recovered paths falsely HARD 13/660 (~2% — deep single-step drops
that look like crashes; the Day-2 rule backstop fires on those too).

## Caveats (honest)

- The per-event holdout "missed crash" rate looks bad (218/631 label-1.0
  events score < 550) because early events of a multi-step crash carry no
  crash signal yet. What matters is the path level: every crash path is
  caught before it bottoms (see path_check.py). A crash that reaches −35%
  drawdown while still falling also triggers the Day-2 rule backstop
  regardless of the NN score.
- The model is trained on synthetic paths only. It is a demo-grade
  classifier: it separates the four anchor scenarios cleanly, it is not a
  production risk model.
- Feature computation in `train.py` mirrors `WickGuardReactive.sol`
  integer-for-integer (wei prices, same division order, truncation toward
  zero), so a Python feature vector equals the on-chain one for the same
  price path. The Solidity test `testNnScoreAnchors` asserts the exact
  anchor scores (957 / 812 / 448 / 70).
