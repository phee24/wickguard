// WickGuard dashboard — live read test (Day 5).
// Collects the real live state (read-only, no transactions) and asserts it
// matches the known on-chain state from DAY-3-LIVE, then renders the HTML
// dashboard and checks its contents.
//
// Values asserted are the state as of 25 Nov 2026 ~23:00 WIB. If a live
// demo runs afterwards, counters/scores move — update the expectations
// then; the structural checks (fields present, no errors) stay valid.
//
// Run: node test-dashboard.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectState } from './collect.mjs';
import { render } from './render.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let failures = 0;
function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`);
  if (!cond) failures++;
}

const s = await collectState();
check('collect has 0 errors', s.errors.length === 0, JSON.stringify(s.errors));
check('lasna block is recent (>= 9229000)', (s.chains.lasna?.blockNumber || 0) >= 9229000, String(s.chains.lasna?.blockNumber));
check('base block is recent (>= 63500000)', (s.chains.base?.blockNumber || 0) >= 63500000, String(s.chains.base?.blockNumber));
check('V3 reactCount >= 6', s.v3.reactCount >= 6, String(s.v3.reactCount));
check('V3 stopLossCount >= 2', s.v3.stopLossCount >= 2, String(s.v3.stopLossCount));
check('V3 reviewCount >= 1', s.v3.reviewCount >= 1, String(s.v3.reviewCount));
check('V3 lastScore == 955 (crash anchor)', s.v3.lastScore === 955, String(s.v3.lastScore));
check('V3 lastPrice == $60', s.v3.lastPriceUsd === 60, String(s.v3.lastPriceUsd));
check('V3 highWater == $100', s.v3.highWaterUsd === 100, String(s.v3.highWaterUsd));
check('V3 band == HARD', s.v3.band === 'HARD', s.v3.band);
check('V3 debt == 0', s.v3.debtLreact === 0, String(s.v3.debtLreact));
check('V3 balance ~0.039 lREACT', Math.abs(s.v3.balanceLreact - 0.0390356) < 0.001, String(s.v3.balanceLreact));
check('V3 recipient == vault', s.v3.recipient === '0x3ef0ac5944d7765f1d3e4fe6251f1d7a0aaec079', s.v3.recipient);
check('feed price == $60', s.feed.priceUsd === 60, String(s.feed.priceUsd));
check('feed prevPrice == $100', s.feed.prevPriceUsd === 100, String(s.feed.prevPriceUsd));
check('vault mUSD == 8000', s.vault.musd === 8000, String(s.vault.musd));
check('vault MOCK == 200', s.vault.mock === 200, String(s.vault.mock));
check('wallet mUSD == 988000', s.wallet.musd === 988000, String(s.wallet.musd));
check('wallet lREACT ~0.0444', Math.abs(s.wallet.lreact - 0.0444474) < 0.001, String(s.wallet.lreact));
check('2 tracked positions', s.positions.length === 2, String(s.positions.length));
check('both positions inactive (executed)', s.positions.every((p) => p.active === false));
check('both positions stopLossRequested', s.positions.every((p) => p.stopLossRequested === true));
check('price path has >= 4 events', s.pricePath.length >= 4, String(s.pricePath.length));
check('price path contains the Day-3 sequence 100->75->100->60', (() => {
  const seq = s.pricePath.map((p) => p.priceUsd);
  for (let i = 0; i + 3 < seq.length; i++) {
    if (seq[i] === 100 && seq[i + 1] === 75 && seq[i + 2] === 100 && seq[i + 3] === 60) return true;
  }
  return false;
})(), JSON.stringify(s.pricePath.map((p) => p.priceUsd)));
check('price path ends $60', s.pricePath.at(-1)?.priceUsd === 60);
check('1 DecisionRequested review (wick, score 812)', s.reviews.length === 1 && s.reviews[0].score === 812, JSON.stringify(s.reviews.map((r) => r.score)));
check('decisions log is an array', Array.isArray(s.decisions));

// Render + content checks.
const html = render(s);
const outPath = path.join(here, 'index.html');
fs.writeFileSync(outPath, html);
check('index.html written', fs.existsSync(outPath));
check('HTML contains V3 score 955', html.includes('955'));
check('HTML contains feed price $60', html.includes('$60'));
check('HTML contains vault 8,000 mUSD', html.includes('8,000'));
check('HTML contains no external asset URLs', !/https?:\/\/(cdn|unpkg|cdnjs|fonts\.googleapis)/.test(html));
check('HTML links the V3 Reactscan address', html.includes('lasna.reactscan.net/address/0x3810F6b1D76176Bc2F6Fd83457923BEB506C7904'));

console.log(failures === 0 ? '\nDASHBOARD TEST: ALL PASS' : `\nDASHBOARD TEST: ${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
