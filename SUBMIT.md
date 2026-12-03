# SUBMIT — WickGuard (Reactive Meets AI)

Submission checklist for the DoraHacks BUIDL. Target: submit by **4 Dec 2026**
(deadline 5 Dec 2026 20:00 UTC = 6 Dec 03:00 WIB). Registration is already
done (solo, track Reactive Meets AI, account @ichigo).

## Status

| Item | State |
|---|---|
| Public repo | PREPARED, not yet pushed — see §5 (commit + push need approval + `gh` login) |
| Contracts verified (Sourcify) | ✅ all 5 `exact_match` (see §2) |
| Full-loop tx hashes (wick + crash) | ✅ live, Day-3-LIVE (see §3) |
| Demo video < 3 min | ✅ 720p rendered (93.9 s); 1080p rendered + uploaded 30 Nov (https://www.youtube.com/watch?v=fIry57xkUp8) |
| BUIDL entry | ⏳ not submitted — needs givi's DoraHacks session (§6) |
| Live agent decision | ⏳ pending — funds shortfall ~0.025 lREACT (documented, NOT requested) |

## 1. Contracts

| Contract | Chain | Address |
|---|---|---|
| WickGuardReactiveV3 | Lasna (5318007) | `0x3810F6b1D76176Bc2F6Fd83457923BEB506C7904` |
| GuardedVault | Base Sepolia (84532) | `0x3EF0Ac5944d7765f1d3E4Fe6251f1d7A0AaEc079` |
| PriceFeed | Base Sepolia | `0xd82e6c6bD9A509426a469980a50262FE59A00Fd3` |
| MockToken MOCK | Base Sepolia | `0x0716F5878964A5082f16cc0fe0a2F9EA2f33e8EF` |
| MockToken mUSD | Base Sepolia | `0x3810F6b1D76176Bc2F6Fd83457923BEB506C7904` |

Project wallet (testnet only): `0x0182caaCB8942d09Ed549D92D8e93cF70a2C94a8`.
Agent address (V3 `agent()`): same as project wallet.

## 2. Sourcify verification (all `exact_match`, 25 Nov 2026)

Re-check any time (Sourcify v2 API):
`curl https://sourcify.dev/server/v2/contract/<chainId>/<address>`

- PriceFeed (84532): `exact_match`, verified 2026-11-25T17:03:14Z
- GuardedVault (84532): `exact_match`, verified 2026-11-25T17:04:00Z
- MOCK (84532): `exact_match`, verified 2026-11-25T17:04:15Z
- mUSD (84532): `exact_match`, verified 2026-11-25T17:04:18Z
- WickGuardReactiveV3 (5318007): `exact_match`, verified 2026-11-25T17:04:03Z

Re-verify from source (requires the repo): see `README.md` / `DAY-6.md §3`
for the exact `forge verify-contract` commands with constructor args.

## 3. Full-loop transaction hashes

### Wick — $100 → $75 → $100 (position survives)

| Step | Tx hash | Explorer |
|---|---|---|
| Deposit 100 MOCK (`0xbb3f8da2…200e`) | `0x60bf3efa9bc2bc1c28638aa1f5c0e49e8c8f44d6e486342bfd28b9779fae9677` | [Basescan](https://sepolia.basescan.org/tx/0x60bf3efa9bc2bc1c28638aa1f5c0e49e8c8f44d6e486342bfd28b9779fae9677) |
| Price $100 (restore) | `0x6bc21642fa6082219c1e1647a4874eef727d8a6373f2bc8622db66f98624a790` | [Basescan](https://sepolia.basescan.org/tx/0x6bc21642fa6082219c1e1647a4874eef727d8a6373f2bc8622db66f98624a790) |
| Price $75 (wick −25%) | `0x99c337130c154cb8b7559a6b1e0d679ee9fe40f56887bac9c96a7f7b63583dfc` | [Basescan](https://sepolia.basescan.org/tx/0x99c337130c154cb8b7559a6b1e0d679ee9fe40f56887bac9c96a7f7b63583dfc) |
| **React: DecisionRequested, score 812 (REVIEW)** | `0xfb2b35af23326991ca213f4293b814f7476580c7e1b5ebb6d2312db0bba88f87` | [Reactscan](https://lasna.reactscan.net/tx/0xfb2b35af23326991ca213f4293b814f7476580c7e1b5ebb6d2312db0bba88f87) (block 9227475) |
| Price $100 (recovery, score 70) | `0x160dd44ef958ea0d1cdc3381ceb23a754066992f6adea1eb23e985c8965a9da8` | [Basescan](https://sepolia.basescan.org/tx/0x160dd44ef958ea0d1cdc3381ceb23a754066992f6adea1eb23e985c8965a9da8) |

### Crash — $100 → $60 (both positions executed)

| Step | Tx hash | Explorer |
|---|---|---|
| Deposit 100 MOCK (`0x47eb69e7…b6c7d`) | `0x6cf1772af0695da8e82a01e842eaaea882146b1807a34d433102201332390500` | [Basescan](https://sepolia.basescan.org/tx/0x6cf1772af0695da8e82a01e842eaaea882146b1807a34d433102201332390500) |
| Price $60 (crash −40%) | `0x27c43df3bd7610b1172a6b41274576fd50b0287aeb88bde24bea6aa64f5807ff` | [Basescan](https://sepolia.basescan.org/tx/0x27c43df3bd7610b1172a6b41274576fd50b0287aeb88bde24bea6aa64f5807ff) |
| **React: score 955 (HARD), 2× StopLossRequested** | `0x2f53a77fdbdfab5cde69aefd29f9c967d97221cdb966c6d7b78ed0f5baa6763f` | [Reactscan](https://lasna.reactscan.net/tx/0x2f53a77fdbdfab5cde69aefd29f9c967d97221cdb966c6d7b78ed0f5baa6763f) (block 9227673) |
| **Callback: stop-loss (wick position)** | `0x1b5e1008110388eb8d491d3808264ce61f0212d8c00511ecedbb6884d228f9b4` | [Basescan](https://sepolia.basescan.org/tx/0x1b5e1008110388eb8d491d3808264ce61f0212d8c00511ecedbb6884d228f9b4) (block 63496513) |
| **Callback: stop-loss (crash position)** | `0x9c1fe753c5ffc4ed7d73081fb9123b227ca6afeaa8391ea8b06fb5e56730477a` | [Basescan](https://sepolia.basescan.org/tx/0x9c1fe753c5ffc4ed7d73081fb9123b227ca6afeaa8391ea8b06fb5e56730477a) (block 63496514) |

Wallet mUSD 976,000 → **988,000 (+12,000)**; V3 state: `reactCount 6,
stopLossCount 2, reviewCount 1, lastScore 955, debt 0`.

### Deployment

| Step | Tx hash |
|---|---|
| V3 deploy (Lasna nonce 5, exact predicted address) | `0x4eb5251da6e1cbe47abfda3928067877c066268de4b1714a2ae8dd9d8b131561` |
| `setRecipient` → new vault | `0x125147b5e9cdbbf6e2259d48ebf60d909e86704ac710a1be8072222389f2179b` |
| Vault deploy (Base Sepolia) | `0x5d29666faf0b76bf718011a5183b7d7343a5007af80180fc1fc6e204383d63bc` |
| Faucet 0.0048 ETH → 0.48 lREACT | `0xb0c8fe4df274975dbaa6faa4b79dd4a32093cacdb5d3dc17529d1c8f26c4377f` |

### Agent decision (LIVE — 26 Nov 2026, DAY-7.md)

- **Wick live #2 (driver `wick --mode live`, 15/15 PASS):** deposit 100 MOCK
  (`0xa9ad5274…9cdac1`, Base block 63834213) → position
  `0x5f5c111c…b9cf9e`; price $75 → react skor **695** (REVIEW, reactCount 9);
  recovery $100 → skor 50; agen (stub, observasi 60 dtk) **DISMISSED / HOLD**,
  tx `0x8539351d5ca941f3abb294defb00d235f103263a2767010aaf22f267c290573a`
  (**Lasna** block 9290002, status 1 — `dismissDecision` dikirim ke V3 di
  Lasna, bukan ke vault di Base); posisi selamat, pendingActive false.
  Dana: faucet 0,001 ETH → 0,1 lREACT
  (`0x999d92c5…004e62`) + top-up V3 +0,09 lREACT (dana kiriman givi 0,04 ETH
  Base Sepolia). Run report:
  `driver/runs/wick-live-2026-11-26T10-27-21-246Z.json`.

### Agent decision (fork — honestly labelled, NOT live)

- Fork E2E (Day 4, anvil fork of live Lasna): HOLD → `dismissDecision`
  (fork tx `0x12bbec26…`); EXECUTE → `confirmStopLoss` (fork tx
  `0x784faeb3…`). 17/17 checks PASS.
- Driver fork wick (Day 5): agent DISMISSED/HOLD, engine `stub`,
  fork tx `0xa7bcbeb7fa7cf3ed035713b7bbf7afd024558d50332e20e345518b6afcda55af`
  (full hash in `driver/runs/wick-fork-2026-11-25T16-53-00-172Z.json`).

## 4. Video

- Source: `video/wickguard-demo.py` (Manim) + `video/NARRATION.md`.
- Rendered 720p: `media/videos/wickguard-demo/720p30/WickGuardDemo.mp4`
  (1280×720, 30 fps, **93.9 s**, 2.55 MB) — under the 3-minute limit.
- 1080p: `media/videos/wickguard-demo/1080p60/WickGuardDemo.mp4`
  (1920×1080, 60 fps, 93.9 s, 4.48 MB; canonical copy
  `video/wickguard-demo-1080p.mp4`) — use this for upload.
- The video labels the agent part as fork-verified + stub mode and states
  the live agent decision is pending.
- **Upload SELESAI 26 Nov 2026 17:13 WIB (unlisted, channel "anak ragil"): https://www.youtube.com/watch?v=8E-cwgjKHQ4** — judul + deskripsi sesuai draf, copyright check bersih, processing selesai, 0 views. Jendela browser sudah ditutup.
- **Upload ULANG 1080p SELESAI 30 Nov 2026 16:05 WIB (unlisted, channel "anak ragil"): https://www.youtube.com/watch?v=fIry57xkUp8** (1:34, terverifikasi memutar) — file video/wickguard-demo-1080p.mp4, pakai link ini untuk BUIDL.

## 5. Repository — READ FIRST (commit + push pending approval)

The repo is prepared at `~/workspace/reactive-buildathon/` (git root,
`main` branch): full README, LICENSE (MIT, with a note on the contracts'
`UNLICENSED` SPDX), `.gitignore` (excludes `hidden/` keypair, build
outputs, runtime state, video mp4s), and the whole system
(`wickguard/`, `agent/`, `dashboard/`, `driver/`, `video/`, `PLAN.md`,
`DAY-*.md`).

**The initial commit was NOT made.** During the re-root, re-cloning the
two Reactive library submodules tripped an execution-risk check, and the
rule is to stop and ask before processing third-party code further.
Facts for the decision:
- `reactive-lib-omni`: the fresh clone's HEAD is `3ade0dcf…`, byte-identical
  to the vetted pin `v0.1.0 @ 3ade0dcf` in `wickguard/foundry.lock`
  (the same code Days 0–5 built, tested, and deployed from).
- `reactive-test-lib`: fresh clone HEAD `2ff9b2a6…` (main); its original
  pin is not recorded in `foundry.lock` (it is test-only, never deployed).
- No build, test, or commit was run against the fresh clones.

To finish (needs an explicit go-ahead naming this step):
```sh
cd ~/workspace/reactive-buildathon
git add -A
git commit -m "WickGuard: AI-gated stop-loss sentinel (Reactive Meets AI)"
# needs GitHub login first: gh auth login  (gh is currently not logged in)
gh repo create wickguard --public --source=. --push
# alternative: git remote add origin git@github.com:phee24/wickguard.git
#              git push -u origin main
```
After the push, verify the repo builds clean from a fresh clone
(`cd wickguard && forge test`) before submitting the BUIDL.

## 6. BUIDL steps (givi's DoraHacks session)

1. Open the Reactive Omni Buildathon page → your BUIDL (registration
   already done, solo, track **Reactive Meets AI**).
2. Description (draft — keep it honest):
   > WickGuard is an AI-gated stop-loss sentinel: a small neural network
   > runs on-chain inside a Reactive contract on Lasna, scoring every
   > price move from a Base Sepolia feed; hard crashes execute a
   > cross-chain stop-loss callback immediately, while ambiguous moves
   > (550–849) wake an off-chain AI agent that observes the price for
   > 60 seconds and then confirms or dismisses the stop-loss. Both loops
   > are proven live on testnet (wick → REVIEW, score 812, position
   > survives; crash → HARD, score 955, two stop-losses executed).
   > The price feed is a mock that mimics an oracle/DEX interface, and
   > the agent demo runs in stub mode (no Claude key in this environment).
3. Links: repo URL (after §5) + video URL (after §4 upload).
4. Contract addresses: §1. Transaction hashes: §3.
5. Submit. Target ≤ 4 Dec 2026.

## 7. Live agent decision — pending (funds shortfall, exact numbers)

A fresh live wick run is short on funds. Measured costs (Day-3-LIVE):
one live wick scenario needs **~0.11 lREACT in V3** (4 reacts:
deposit + restore + REVIEW + recovery) + **~0.009 lREACT** for the agent
`dismissDecision` tx (81,138 gas, measured by forge). Available internal
funds total **~0.095 lREACT** (V3 0.03904 + wallet 0.04445 + ~0.012 via
the faucet from the remaining 0.000124 ETH). **Shortfall ≈ 0.025 lREACT
(≈ 0.00025 ETH Sepolia via the faucet).**

Cheaper routes were probed in fork (free) and ruled out: a −20% dip
scores only 519 (below REVIEW, no decision at all) and a +25% bounce
from $60 scores 346 (ignore). The stranded 1.4188 lREACT in the
superseded Day-2/spike contracts cannot be recovered (the reactive
library exposes no withdraw). No live run was attempted with
insufficient funds — a mid-run failure would burn the remaining balance
and strand a position. **No new funds are being requested here**; this
is documented so the team can decide (e.g. a 0.0003 ETH Sepolia top-up
would close the gap, or the submission can stand on the live loops +
fork-verified agent as it is).
