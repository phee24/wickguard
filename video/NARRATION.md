# WickGuard demo — narration script (voiceover)

Video: `video/wickguard-demo.py` (Manim), ~94 seconds, 720p/1080p.
The video itself carries burned-in captions; this file is the spoken
voiceover to record over it (or to read as the video description).
All numbers are the real Day-3-LIVE values. Where the video shows the
agent, the narration must keep the same honesty: stub mode, fork-verified.

## 0:00–0:08 — Title
"WickGuard — an AI-gated stop-loss sentinel, built for the Reactive
Meets AI track of the Reactive Omni Buildathon. Live on the Lasna and
Base Sepolia testnets."

## 0:08–0:22 — Problem
"A normal stop-loss sells the moment a price crosses a line. But prices
often drop twenty-five percent for a few seconds and then recover — a
wick. A fixed threshold sells at the very bottom. WickGuard scores
every move with a small neural network on-chain, and an AI agent decides
the grey cases — before anything is sold."

## 0:22–0:40 — Architecture
"Here is the loop. The PriceFeed on Base Sepolia emits every price move.
The WickGuard contract on Lasna hears it, scores it, and acts. A hard
score — 850 or above — requests a stop-loss callback straight away. A
review score — 550 to 849 — wakes the AI agent, which observes the price
for sixty seconds and then confirms or dismisses the stop-loss. No
polling, no keeper: the system is driven entirely by events."

## 0:40–1:10 — Live wick
"Live test one — a wick. The price goes from one hundred dollars to
seventy-five, then back to one hundred. The network scores the drop 812
— review band. The contract emits DecisionRequested and waits. No
callback, no sale. After the recovery the score is 70, and the position
is still alive. That is the whole point: the wick did not cost us the
position."

## 1:10–1:40 — Live crash
"Live test two — a real crash. One hundred dollars to sixty. The network
scores it 955 — hard band. The contract requests two stop-loss callbacks,
one per open position, and both execute on Base Sepolia about a second
and a half later. The wallet gains twelve thousand mock dollars, and
both positions are closed. Same system, opposite outcome — decided by
the score, not by a fixed line."

## 1:40–2:08 — Agent
"The agent is what makes the grey cases safe. It listens for review
events, watches the price for a full minute, and only then decides:
hold if the price recovered, execute if the crash kept going. Both
branches are verified end-to-end in a local fork of the live chain —
seventeen out of seventeen checks. One honest note: this demo runs the
agent in stub mode, a deterministic mirror of the same policy. There is
no Claude API key in this environment, so no frame of this video claims
a language model made the call — and the first live agent decision is
still pending, because the remaining testnet funds fall short by about
0.025 lREACT."

## 2:08–2:26 — Evidence
"Everything is on-chain and verified. The reactive contract, the vault,
and the price feed are all exact matches on Sourcify. The full loop —
price event, reactive transaction, callback — is linked in the
submission for both the wick and the crash."

## 2:26–2:34 — Outro
"WickGuard. Built during the event, testnet only, open source.
Reactive Meets AI."
