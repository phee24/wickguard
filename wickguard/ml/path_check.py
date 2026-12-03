# Path-level safety check for the trained WickGuard NN (Day 3).
# Per-event holdout metrics understate safety: a crash path is "caught" if ANY
# of its events reaches REVIEW (>=550) or HARD (>=850) before the bottom.
# This script regenerates fresh paths (different seed than training) and
# reports, per path, the max score reached and whether the path was a crash
# (eventual min <= 65% of high-water) or a recovery.
import json
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from train import FeedState, gen_path, nn_inputs, forward_quantized  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(HERE, "weights.json")) as f:
    q = json.load(f)


def path_max_score(prices):
    st = FeedState()
    best = 0
    for i, price in enumerate(prices):
        prev = prices[i - 1] if i > 0 else 0
        if i > 0:
            if abs(price - prev) * 10000 < prev * 50:
                continue
        feats = st.event(price, prev)
        s = forward_quantized(nn_inputs(*feats), q)
        best = max(best, s)
    return best


def main():
    rng = random.Random(777)  # fresh seed, unseen by training
    rows = []
    for _ in range(1200):
        prices = gen_path(rng)
        hw = max(prices)
        eventual_min = min(prices)
        crash = eventual_min * 100 <= 65 * hw
        recovered = max(prices[1:]) * 100 >= 97 * hw if len(prices) > 1 else False
        rows.append((path_max_score(prices), crash, recovered))
    n_crash = sum(1 for _, c, _ in rows if c)
    n_rec = sum(1 for _, c, r in rows if (not c) and r)
    caught = sum(1 for s, c, _ in rows if c and s >= 550)
    hard = sum(1 for s, c, _ in rows if c and s >= 850)
    false_hard = sum(1 for s, c, r in rows if (not c) and r and s >= 850)
    missed = sum(1 for s, c, _ in rows if c and s < 550)
    print(f"paths: {len(rows)}  crash paths: {n_crash}  recovered paths: {n_rec}")
    print(f"crash paths caught (>=550 at some event): {caught}/{n_crash}")
    print(f"crash paths reaching HARD (>=850):          {hard}/{n_crash}")
    print(f"crash paths NEVER reaching 550 (missed):    {missed}/{n_crash}")
    print(f"recovered paths falsely reaching HARD:      {false_hard}/{n_rec}")


if __name__ == "__main__":
    main()
