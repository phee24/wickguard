// Unit tests for the WickGuard AI agent (no chain writes, no key needed).
// Run: node --test test-agent.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { decideStub, decideLLM, parseVerdict, buildPrompt } from './decision.mjs';
import { decodeDecisionRequested } from './agent.mjs';

// --- DecisionRequested decoding: the real live event (Day-3-LIVE) ---
// Lasna block 9227475, tx 0xfb2b35af23326991ca213f4293b814f7476580c7e1b5ebb6d2312db0bba88f87
const REAL_LOG = {
  address: '0x3810f6b1d76176bc2f6fd83457923beb506c7904',
  topics: [
    '0x498f0352d01ffdba78cdf1cf0f65f1514180fb02959d169042b4860d80cd8cb9',
    '0xbb3f8da21a0b51521eb5d6b38382a78604eecbb900557423363d6fcd0bc8200e',
  ],
  data:
    '0x000000000000000000000000000000000000000000000000000000000000032c' +
    '00000000000000000000000000000000000000000000000000000000000009c4' +
    'fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff63c' +
    '0000000000000000000000000000000000000000000000000000000000000594' +
    '0000000000000000000000000000000000000000000000000000000000000000',
  blockNumber: '0x8cccd3',
  transactionHash: '0xfb2b35af23326991ca213f4293b814f7476580c7e1b5ebb6d2312db0bba88f87',
  logIndex: '0x3',
};

test('decodeDecisionRequested parses the real live wick event', () => {
  const ev = decodeDecisionRequested(REAL_LOG);
  assert.equal(ev.positionId, '0xbb3f8da21a0b51521eb5d6b38382a78604eecbb900557423363d6fcd0bc8200e');
  assert.equal(ev.score, 812);
  assert.equal(ev.drawdownBps, 2500);
  assert.equal(ev.stepChangeBps, -2500);
  assert.equal(ev.volatilityBps, 1428);
  assert.equal(ev.recoveryBps, 0);
  assert.equal(ev.blockNumber, 9227475);
});

test('stub HOLDs a recovered wick', () => {
  const d = decideStub({
    score: 812, drawdownBps: 2500, stepChangeBps: -2500,
    observedRecoveryBps: 3333, observedDrawdownBps: 0,
  });
  assert.equal(d.verdict, 'HOLD');
  assert.equal(d.engine, 'stub');
});

test('stub EXECUTEs a continuing crash (drawdown deepened)', () => {
  const d = decideStub({
    score: 955, drawdownBps: 4000, stepChangeBps: -4000,
    observedRecoveryBps: 0, observedDrawdownBps: 4500,
  });
  assert.equal(d.verdict, 'EXECUTE');
});

test('stub EXECUTEs a crash with no bounce and high score', () => {
  const d = decideStub({
    score: 800, drawdownBps: 3000, stepChangeBps: -100,
    observedRecoveryBps: 100, observedDrawdownBps: 3000,
  });
  assert.equal(d.verdict, 'EXECUTE');
});

test('stub HOLDs an ambiguous case (conservative default)', () => {
  const d = decideStub({
    score: 600, drawdownBps: 2000, stepChangeBps: -500,
    observedRecoveryBps: 600, observedDrawdownBps: 2000,
  });
  assert.equal(d.verdict, 'HOLD');
});

test('stub verdict override forces branches (test-only)', () => {
  assert.equal(decideStub({ score: 812, observedRecoveryBps: 3333 }, 'EXECUTE').verdict, 'EXECUTE');
  assert.equal(decideStub({ score: 955, observedRecoveryBps: 0 }, 'HOLD').verdict, 'HOLD');
});

test('parseVerdict accepts strict JSON and rejects garbage', () => {
  const ok = parseVerdict('{"verdict": "HOLD", "reason": "price bounced back"}');
  assert.equal(ok.verdict, 'HOLD');
  assert.throws(() => parseVerdict('EXECUTE'), /no JSON object/);
  assert.throws(() => parseVerdict('{"verdict": "MAYBE", "reason": "x"}'), /unknown verdict/);
  assert.throws(() => parseVerdict('{"verdict": "HOLD"}'), /no reason/);
});

test('buildPrompt includes score, features and price path', () => {
  const { system, user } = buildPrompt({
    positionId: '0xabc',
    score: 812, drawdownBps: 2500, stepChangeBps: -2500,
    volatilityBps: 1428, recoveryBpsAtEvent: 0,
    eventPriceUsd: 75, highWaterUsd: 100,
    pricePath: [{ t: 't0', priceUsd: 75 }, { t: 't1', priceUsd: 100 }],
    currentPriceUsd: 100, observedRecoveryBps: 3333, observedDrawdownBps: 0,
    position: { owner: '0x1', amountAsset: '100', active: true, valueUsd: 10000 },
    vaultStableBalance: '8000',
  });
  assert.match(system, /EXECUTE only if/);
  const parsed = JSON.parse(user);
  assert.equal(parsed.onChainScore, 812);
  assert.equal(parsed.observedRecoveryBps, 3333);
  assert.match(parsed.observedPricePathUsd, /75 -> 100/);
});

test('decideLLM throws a clear error without a key', async () => {
  await assert.rejects(
    () => decideLLM({ score: 812 }, { apiKey: null, model: 'x', apiUrl: 'https://example.invalid', maxTokens: 10 }),
    /ANTHROPIC_API_KEY is not set/,
  );
});
