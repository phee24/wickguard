# WickGuard on-chain NN — offline training (Day 3)
#
# Trains a tiny MLP (4 inputs -> 6 hidden ReLU -> 1 sigmoid output) on
# synthetic price paths (wick vs crash regimes), quantizes the weights to
# fixed-point integers (scale 1000) and verifies the QUANTIZED model with
# the EXACT piecewise-linear sigmoid the Solidity contract uses.
#
# Feature computation below mirrors WickGuardReactive.sol integer-for-integer
# (prices in wei, 18 decimals; bps math with the same division order), so a
# feature vector computed here is identical to the one the contract computes
# for the same price path.
#
# Bands (PLAN.md §4.1): score >= 850 -> HARD (direct stop-loss),
# 550 <= score < 850 -> REVIEW (DecisionRequested, off-chain AI decides),
# score < 550 -> ignore.
#
# Usage: python3 ml/train.py
# Outputs: ml/weights.json, ml/NNWeights.sol (Solidity constants, generated)

import json
import math
import os
import random

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ETHER = 10 ** 18

# ---------------------------------------------------------------- features
# Mirror of WickGuardReactive._onPriceUpdated + volatilityBps + recoveryBps.


class FeedState:
    def __init__(self):
        self.high_water = 0
        self.last_price = 0
        self.window = []  # last <=16 prices, order irrelevant (mean/MAD/min)
        self.window_count = 0

    def event(self, price, prev_price):
        """Process one PriceUpdated event; returns (dd, step, vol, rec) in bps."""
        if prev_price > self.high_water:
            self.high_water = prev_price
        if price > self.high_water:
            self.high_water = price
        self.last_price = price
        self.window.append(price)
        if len(self.window) > 16:
            self.window.pop(0)
        self.window_count += 1
        n = min(self.window_count, 16)
        w = self.window[-n:]
        if self.high_water == 0 or price >= self.high_water:
            dd = 0
        else:
            dd = (self.high_water - price) * 10000 // self.high_water
        if prev_price == 0:
            step = 0
        else:
            step = (price * 10000) // prev_price - 10000
        mean = sum(w) // n
        if mean == 0:
            vol = 0
        else:
            dev = sum(abs(p - mean) for p in w)
            vol = dev * 10000 // n // mean
        wmin = min(w)
        if wmin == 0 or price <= wmin:
            rec = 0
        else:
            rec = (price - wmin) * 10000 // wmin
        return dd, step, vol, rec


def nn_inputs(dd, step, vol, rec):
    """Scale bps features to the NN input range (x0,x2,x3 in [0,1000], x1 in [-1000,1000])."""
    x0 = min(dd // 10, 1000)
    x1 = max(-1000, min(step // 10, 1000))
    x2 = min(vol // 10, 1000)
    x3 = min(rec // 10, 1000)
    return (x0, x1, x2, x3)


# ------------------------------------------------------- synthetic price paths
# Prices in wei. Every path starts at $100. Moves are in percent (signed).


def _step_price(price, pct):
    return max(1, int(price * (100 + pct) // 100))


def gen_path(rng):
    regime = rng.choice(
        ["crash_multi", "crash_1step", "wick", "dip", "sideways", "rally", "bleed", "crash_after_wick"]
    )
    prices = [100 * ETHER]
    if regime == "crash_multi":
        for _ in range(rng.randint(3, 6)):
            prices.append(_step_price(prices[-1], -rng.randint(4, 15)))
    elif regime == "crash_1step":
        prices.append(_step_price(prices[-1], -rng.randint(30, 45)))
        if rng.random() < 0.7:
            for _ in range(rng.randint(1, 2)):
                prices.append(_step_price(prices[-1], -rng.randint(5, 15)))
    elif regime == "wick":
        prices.append(_step_price(prices[-1], -rng.randint(15, 30)))
        if rng.random() < 0.65:
            # recovers: the wick
            for _ in range(rng.randint(1, 3)):
                prices.append(_step_price(prices[-1], rng.randint(15, 45)))
                if prices[-1] >= 97 * ETHER:
                    break
        else:
            # keeps falling: was a crash after all
            for _ in range(rng.randint(1, 3)):
                prices.append(_step_price(prices[-1], -rng.randint(10, 25)))
    elif regime == "dip":
        prices.append(_step_price(prices[-1], -rng.randint(2, 10)))
        for _ in range(rng.randint(1, 2)):
            prices.append(_step_price(prices[-1], rng.randint(0, 8)))
    elif regime == "sideways":
        for _ in range(rng.randint(5, 8)):
            prices.append(_step_price(prices[-1], rng.randint(-3, 3)))
    elif regime == "rally":
        for _ in range(rng.randint(3, 5)):
            prices.append(_step_price(prices[-1], rng.randint(2, 8)))
    elif regime == "bleed":
        for _ in range(rng.randint(8, 12)):
            prices.append(_step_price(prices[-1], -rng.randint(1, 3)))
        if rng.random() < 0.5:
            prices.append(_step_price(prices[-1], rng.randint(20, 30)))
    elif regime == "crash_after_wick":
        prices.append(_step_price(prices[-1], -rng.randint(15, 22)))
        prices.append(_step_price(prices[-1], rng.randint(8, 15)))
        prices.append(_step_price(prices[-1], -rng.randint(20, 30)))
        prices.append(_step_price(prices[-1], -rng.randint(5, 15)))
    return prices


def path_events(prices):
    """Yield (features, label) per emitted PriceUpdated event.
    Label = eventual outcome vs the high-water at that event:
    1.0 crash (future min <= 65% of HW), 0.0 recover (future max >= 97% of HW),
    0.5 ambiguous in between. The PriceFeed only emits moves >= 0.5%."""
    st = FeedState()
    out = []
    for i, price in enumerate(prices):
        prev = prices[i - 1] if i > 0 else 0
        if i > 0:
            diff = abs(price - prev)
            if diff * 10000 < prev * 50:  # < 0.5% -> feed does not emit
                continue
        dd, step, vol, rec = st.event(price, prev)
        hw = st.high_water
        future = prices[i + 1:]
        if future:
            fmin = min(future)
            fmax = max(future)
        else:
            fmin = fmax = price
        if fmin * 100 <= 65 * hw:
            label = 1.0
        elif fmax * 100 >= 97 * hw:
            label = 0.0
        else:
            label = 0.5
        out.append((nn_inputs(dd, step, vol, rec), label))
    return out


# Anchor scenarios (exact price sequences; features computed by the same
# state machine the contract runs). Labels pin the decision bands.
ANCHORS = [
    ("crash_40_single_step", [100 * ETHER, 60 * ETHER], 1.0),   # must be >= 850 (HARD)
    ("wick_25_single_step", [100 * ETHER, 75 * ETHER], 0.70),   # must be 550..849 (REVIEW)
    ("dip_10", [100 * ETHER, 90 * ETHER], 0.10),                # must be < 550 (ignore)
    ("recovery_after_wick", [100 * ETHER, 75 * ETHER, 100 * ETHER], 0.05),  # < 550
]


def anchor_samples():
    out = []
    for name, prices, label in ANCHORS:
        st = FeedState()
        feats = None
        for i, price in enumerate(prices):
            prev = prices[i - 1] if i > 0 else 0
            feats = st.event(price, prev)
        out.append((name, nn_inputs(*feats), label))
    return out


# ------------------------------------------------- sigmoid (Solidity-identical)
# Piecewise-linear interpolation of the true sigmoid, fixed-point scale 1000.
# The Solidity _sigmoid uses exactly these breakpoints.
SIG_Z = [-6000, -4000, -3000, -2500, -2000, -1500, -1000, -500, 0,
         500, 1000, 1500, 2000, 2500, 3000, 4000, 6000]
SIG_S = [2, 18, 47, 76, 119, 182, 269, 378, 500,
         622, 731, 818, 881, 924, 953, 982, 998]


def sigmoid_piecewise(z):
    """z: logit in fixed-point scale 1000 (int). Returns score 0..1000 (int)."""
    if z <= SIG_Z[0]:
        return SIG_S[0]
    if z >= SIG_Z[-1]:
        return SIG_S[-1]
    for i in range(len(SIG_Z) - 1):
        if z < SIG_Z[i + 1]:
            z0, z1 = SIG_Z[i], SIG_Z[i + 1]
            s0, s1 = SIG_S[i], SIG_S[i + 1]
            return s0 + (s1 - s0) * (z - z0) // (z1 - z0)
    return SIG_S[-1]


def sigmoid_true(x):
    return 1.0 / (1.0 + math.exp(-x))


# ------------------------------------------------------------------- training

def train_mlp(X, y, seed=42, epochs=3000, lr=0.08):
    rng = np.random.default_rng(seed)
    n_in, n_hid = 4, 6
    W1 = rng.normal(0, 0.6, size=(n_in, n_hid))
    b1 = np.zeros(n_hid)
    W2 = rng.normal(0, 0.6, size=(n_hid, 1))
    b2 = np.zeros(1)
    Xf = X.astype(np.float64) / 1000.0
    yf = y.astype(np.float64).reshape(-1, 1)
    n = len(Xf)
    for ep in range(epochs):
        h_pre = Xf @ W1 + b1
        h = np.maximum(0, h_pre)
        z = h @ W2 + b2
        p = 1.0 / (1.0 + np.exp(-z))
        # BCE loss, full batch
        eps = 1e-12
        pc = np.clip(p, eps, 1 - eps)
        loss = -np.mean(yf * np.log(pc) + (1 - yf) * np.log(1 - pc))
        dz = (p - yf) / n
        dW2 = h.T @ dz
        db2 = dz.sum(axis=0)
        dh = dz @ W2.T
        dh[h_pre <= 0] = 0
        dW1 = Xf.T @ dh
        db1 = dh.sum(axis=0)
        W2 -= lr * dW2
        b2 -= lr * db2
        W1 -= lr * dW1
        b1 -= lr * db1
        if ep % 500 == 0 and ep > 0:
            lr *= 0.8
    return W1, b1, W2, b2, loss


def quantize(W1, b1, W2, b2):
    q = lambda a: [int(round(float(v) * 1000)) for v in np.asarray(a).ravel()]
    return {
        "W1": q(W1),  # row-major: W1[i*6+j], i in 0..3, j in 0..5
        "B1": q(b1),
        "W2": q(W2),
        "B2": q(b2),
    }


def _trunc_div(a, b):
    """Integer division truncating toward zero (Solidity semantics).
    Python // floors; for negative sums the two differ by 1."""
    return a // b if a >= 0 else -((-a) // b)


def forward_quantized(x, q):
    """Forward pass of the quantized model with the Solidity sigmoid.
    x: (x0,x1,x2,x3) ints scale 1000. Returns score 0..1000 (int).
    Division here is trunc-toward-zero, exactly like Solidity."""
    W1, B1, W2, B2 = q["W1"], q["B1"], q["W2"], q["B2"]
    h = []
    for j in range(6):
        s = 0
        for i in range(4):
            s += x[i] * W1[i * 6 + j]
        acc = _trunc_div(s, 1000) + B1[j]
        h.append(acc if acc > 0 else 0)
    s2 = 0
    for j in range(6):
        s2 += h[j] * W2[j]
    z = _trunc_div(s2, 1000) + B2[0]
    return sigmoid_piecewise(z)


def main():
    rng = random.Random(1234)
    samples = []
    for _ in range(2600):
        samples.extend(path_events(gen_path(rng)))
    anchors = anchor_samples()
    # Oversample anchors so the bands are pinned (25 copies each).
    for _name, feats, label in anchors:
        for _ in range(25):
            samples.append((feats, label))
    rng.shuffle(samples)
    X = np.array([s[0] for s in samples], dtype=np.int64)
    y = np.array([s[1] for s in samples], dtype=np.float64)
    n_hold = len(X) // 6
    Xtr, ytr = X[:-n_hold], y[:-n_hold]
    Xho, yho = X[-n_hold:], y[-n_hold:]
    print(f"samples: {len(X)} train {len(Xtr)} holdout {len(Xho)}")

    for seed in [42, 7, 123, 2024, 99]:
        W1, b1, W2, b2, loss = train_mlp(Xtr, ytr, seed=seed)
        q = quantize(W1, b1, W2, b2)
        print(f"\nseed {seed}: final BCE loss {loss:.4f}")
        ok = True
        for name, feats, label in anchors:
            score = forward_quantized(feats, q)
            if name == "crash_40_single_step":
                good = score >= 850
            elif name == "wick_25_single_step":
                good = 550 <= score < 850
            else:
                good = score < 550
            print(f"  anchor {name:24s} feats={feats} label={label} -> score {score} {'OK' if good else 'FAIL'}")
            ok = ok and good
        if ok:
            break
        print("  -> anchors failed, retrying with next seed")
    else:
        raise SystemExit("no seed passed all anchors")

    # Holdout band confusion (quantized model).
    bands = {"true_crash_ge850": 0, "true_crash_n": 0,
             "true_ok_lt550": 0, "true_ok_n": 0,
             "true_mid_review": 0, "true_mid_n": 0,
             "missed_crash_lt550": 0, "false_hard_ge850": 0}
    for xi, yi in zip(Xho, yho):
        s = forward_quantized(tuple(int(v) for v in xi), q)
        if yi >= 0.99:
            bands["true_crash_n"] += 1
            bands["true_crash_ge850"] += 1 if s >= 850 else 0
            bands["missed_crash_lt550"] += 1 if s < 550 else 0
        elif yi <= 0.01:
            bands["true_ok_n"] += 1
            bands["true_ok_lt550"] += 1 if s < 550 else 0
            bands["false_hard_ge850"] += 1 if s >= 850 else 0
        else:
            bands["true_mid_n"] += 1
            bands["true_mid_review"] += 1 if 550 <= s < 850 else 0
    print("\nholdout (quantized):")
    print(f"  true crash (label 1.0): {bands['true_crash_ge850']}/{bands['true_crash_n']} scored >= 850"
          f" | MISSED (<550): {bands['missed_crash_lt550']}")
    print(f"  true ok    (label 0.0): {bands['true_ok_lt550']}/{bands['true_ok_n']} scored < 550"
          f" | FALSE HARD (>=850): {bands['false_hard_ge850']}")
    print(f"  ambiguous  (label 0.5): {bands['true_mid_review']}/{bands['true_mid_n']} scored 550..849")

    # Extra scenario spot-checks (quantized model, exact feature vectors).
    checks = [
        ("crash multi-step 100->85->72->60", [100 * ETHER, 85 * ETHER, 72 * ETHER, 60 * ETHER]),
        ("slow bleed 100->97->94->91->88->85->82->79->76->73->70", [p * ETHER for p in [100, 97, 94, 91, 88, 85, 82, 79, 76, 73, 70]]),
        ("sideways noise", [p * ETHER for p in [100, 102, 99, 101, 98, 100]]),
        ("rally 100->105->110", [100 * ETHER, 105 * ETHER, 110 * ETHER]),
    ]
    print("\nscenario spot-checks (score at final event):")
    for name, prices in checks:
        st = FeedState()
        feats = None
        for i, price in enumerate(prices):
            prev = prices[i - 1] if i > 0 else 0
            feats = st.event(price, prev)
        s = forward_quantized(nn_inputs(*feats), q)
        band = "HARD" if s >= 850 else ("REVIEW" if s >= 550 else "ignore")
        print(f"  {name:52s} feats={nn_inputs(*feats)} -> {s} {band}")

    with open(os.path.join(HERE, "weights.json"), "w") as f:
        json.dump({"W1": q["W1"], "B1": q["B1"], "W2": q["W2"], "B2": q["B2"],
                   "anchors": {n: forward_quantized(fe, q) for n, fe, _ in anchors}}, f, indent=2)

    def sol_int_array_fn(name, vals, ret):
        body = ", ".join(str(v) for v in vals)
        # First element carries an explicit int256 cast so the compiler can
        # deduce the common array-element type (mixed +/- literals otherwise fail).
        body = f"int256({vals[0]}), " + ", ".join(str(v) for v in vals[1:])
        return (f"    function {name}() internal pure returns ({ret}) {{\n"
                f"        return [{body}];\n"
                f"    }}\n")

    sol = ("// SPDX-License-Identifier: UNLICENSED\n"
           "pragma solidity ^0.8.29;\n\n"
           "/// @notice Trained weights for the WickGuard on-chain MLP (Day 3).\n"
           "/// Generated by ml/train.py from synthetic wick-vs-crash price paths.\n"
           "/// Fixed-point scale 1000. W1 is row-major: W1[i*6+j], i in 0..3 inputs,\n"
           "/// j in 0..5 hidden units. Inputs: (drawdown, step, volatility, recovery).\n"
           "/// (Solidity forbids constant arrays, so weights are pure getters.)\n"
           "library NNWeights {\n"
           + sol_int_array_fn("W1", q["W1"], "int256[24] memory")
           + sol_int_array_fn("B1", q["B1"], "int256[6] memory")
           + sol_int_array_fn("W2", q["W2"], "int256[6] memory")
           + f"    function B2() internal pure returns (int256) {{ return {q['B2'][0]}; }}\n"
           + "}\n")
    with open(os.path.join(HERE, "..", "src", "NNWeights.sol"), "w") as f:
        f.write(sol)
    print("\nwrote ml/weights.json and src/NNWeights.sol")


if __name__ == "__main__":
    main()
