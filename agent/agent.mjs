// WickGuard AI agent — listener + decision + execution (Day 4).
// Node.js, zero external deps (fetch is built in).
//
// Flow: poll Lasna for DecisionRequested logs -> verify the review is still
// pending on-chain -> build context (V3 state, vault position, feed price)
// -> OBSERVE the Base Sepolia price for a window (a wick only reveals
// itself by recovering; at event time recoveryBps is always 0) -> decide
// via Claude LLM (if ANTHROPIC_API_KEY is set) or the deterministic stub
// -> confirmStopLoss / dismissDecision as the registered agent -> append
// the decision (with tx hash) to decisions.jsonl.
//
// Secrets: the Claude key comes only from env; the project keypair is read
// from the mode-600 file and never logged. Nothing secret is ever written
// to decisions.jsonl, state.json, stdout, or the repo.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import { CONFIG, DECISION_REQUESTED_TOPIC0 } from './config.mjs';
import { decideLLM, decideStub, buildPrompt } from './decision.mjs';

const execFileAsync = promisify(execFile);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = { 'User-Agent': 'WickGuardAgent/1.0', 'Content-Type': 'application/json' };

// Function selectors (keccak256, verified with cast).
const SEL = {
  price: '0xa035b1fe',
  getPrice: '0x98d5fdca',
  lastPrice: '0x053f14da',
  lastScore: '0x88257614',
  highWater: '0xb09e8797',
  agent: '0xf5ff5c76',
  pendingActive: '0x893a2365',
  getPosition: '0x1928b3cb',
  positionValue: '0xc86bd6ab',
  balanceOf: '0x70a08231',
  reviewCooldownUntil: '0x3e6f58ab',
  stopLossRequested: '0xbccc665f',
};

const MUSD = '0x3810F6b1D76176Bc2F6Fd83457923BEB506C7904'; // mock stable (Day 1)
const PROJECT_WALLET = '0x0182caaCB8942d09Ed549D92D8e93cF70a2C94a8';

// ---------- JSON-RPC helpers ----------

export async function rpc(url, method, params) {
  const res = await fetch(url, {
    method: 'POST',
    headers: UA,
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`RPC ${url} HTTP ${res.status}`);
  const j = await res.json();
  if (j.error) throw new Error(`RPC ${method} error: ${JSON.stringify(j.error)}`);
  return j.result;
}

const toHex = (n) => '0x' + BigInt(n).toString(16);
const u256 = (hex) => BigInt(hex);
const pad32 = (hex) => hex.replace(/^0x/, '').padStart(64, '0');
const usd = (wei) => Number(wei) / 1e18; // 18-decimal USD price / value

async function ethCall(url, to, data, block = 'latest') {
  return rpc(url, 'eth_call', [{ to, data }, block]);
}

function decodeUints(hex, n) {
  const out = [];
  const body = hex.replace(/^0x/, '');
  for (let i = 0; i < n; i++) out.push(BigInt('0x' + body.slice(i * 64, (i + 1) * 64)));
  return out;
}

// ---------- Event decoding ----------

/** Decode a DecisionRequested log into plain fields. */
export function decodeDecisionRequested(log) {
  const data = log.data.replace(/^0x/, '');
  const w = (i) => '0x' + data.slice(i * 64, (i + 1) * 64);
  const signed = (hex) => {
    const v = BigInt(hex);
    return v > 2n ** 255n - 1n ? v - 2n ** 256n : v;
  };
  return {
    positionId: log.topics[1],
    score: Number(u256(w(0))),
    drawdownBps: Number(u256(w(1))),
    stepChangeBps: Number(signed(w(2))),
    volatilityBps: Number(u256(w(3))),
    recoveryBps: Number(u256(w(4))),
    blockNumber: Number(BigInt(log.blockNumber)),
    txHash: log.transactionHash,
    logIndex: Number(BigInt(log.logIndex)),
  };
}

export async function getDecisionLogs(fromBlock, toBlock) {
  return rpc(CONFIG.lasnaRpc, 'eth_getLogs', [
    {
      fromBlock: toHex(fromBlock),
      toBlock: toHex(toBlock),
      address: CONFIG.v3,
      topics: [DECISION_REQUESTED_TOPIC0],
    },
  ]);
}

export async function latestBlock(url) {
  return Number(BigInt(await rpc(url, 'eth_blockNumber', [])));
}

// ---------- On-chain reads (raw eth_call, no subprocess) ----------

export async function readV3State() {
  const [lastPrice, lastScore, highWater, agent] = await Promise.all([
    ethCall(CONFIG.lasnaRpc, CONFIG.v3, SEL.lastPrice).then((h) => u256(h)),
    ethCall(CONFIG.lasnaRpc, CONFIG.v3, SEL.lastScore).then((h) => u256(h)),
    ethCall(CONFIG.lasnaRpc, CONFIG.v3, SEL.highWater).then((h) => u256(h)),
    ethCall(CONFIG.lasnaRpc, CONFIG.v3, SEL.agent).then(
      (h) => '0x' + h.slice(-40),
    ),
  ]);
  return { lastPrice, lastScore: Number(lastScore), highWater, agent: agent.toLowerCase() };
}

export async function pendingActive(positionId) {
  const h = await ethCall(
    CONFIG.lasnaRpc,
    CONFIG.v3,
    SEL.pendingActive + pad32(positionId),
  );
  return u256(h) === 1n;
}

export async function readFeedPrice() {
  const h = await ethCall(CONFIG.baseRpc, CONFIG.feed, SEL.getPrice);
  const [price, prevPrice, updatedAt] = decodeUints(h, 3);
  return { price, prevPrice, updatedAt: Number(updatedAt) };
}

export async function readPosition(positionId) {
  const h = await ethCall(
    CONFIG.baseRpc,
    CONFIG.vault,
    SEL.getPosition + pad32(positionId),
  );
  const [ownerW, amount, activeW, openedAt] = decodeUints(h, 4);
  return {
    owner: '0x' + ownerW.toString(16).padStart(40, '0'),
    amountAsset: amount,
    active: activeW === 1n,
    openedAt: Number(openedAt),
  };
}

export async function readPositionValue(positionId) {
  const h = await ethCall(
    CONFIG.baseRpc,
    CONFIG.vault,
    SEL.positionValue + pad32(positionId),
  );
  return u256(h);
}

export async function readVaultStable() {
  const h = await ethCall(
    CONFIG.baseRpc,
    MUSD,
    SEL.balanceOf + pad32(CONFIG.vault),
  );
  return u256(h);
}

// ---------- Observation ----------

/**
 * Watch the feed price for `ms` milliseconds. Returns the path plus the
 * derived recovery (from the event low) and drawdown (from high-water).
 * A wick reveals itself by bouncing; a crash by falling further.
 */
export async function observePrice({ eventLowUsd, highWaterUsd, ms, pollMs }) {
  const path = [];
  const start = Date.now();
  let low = eventLowUsd;
  while (Date.now() - start < ms) {
    try {
      const { price } = await readFeedPrice();
      const p = usd(price);
      path.push({ t: new Date().toISOString(), priceUsd: p });
      if (p < low) low = p;
    } catch (e) {
      path.push({ t: new Date().toISOString(), error: String(e).slice(0, 120) });
    }
    if (Date.now() - start < ms) await sleep(pollMs);
  }
  const current = path.filter((p) => p.priceUsd !== undefined).at(-1);
  const currentPriceUsd = current ? current.priceUsd : eventLowUsd;
  const observedRecoveryBps =
    low > 0 ? Math.round(((currentPriceUsd - low) / low) * 10000) : 0;
  const observedDrawdownBps =
    highWaterUsd > 0
      ? Math.round(((highWaterUsd - currentPriceUsd) / highWaterUsd) * 10000)
      : 0;
  return { path, currentPriceUsd, observedRecoveryBps, observedDrawdownBps, lowUsd: low };
}

// ---------- Execution (cast send, project wallet) ----------

function readKeypair() {
  const j = JSON.parse(fs.readFileSync(CONFIG.keypairPath, 'utf8'));
  const entry = j.data[0];
  if (entry.address.toLowerCase() !== PROJECT_WALLET.toLowerCase()) {
    throw new Error(`keypair address mismatch: ${entry.address}`);
  }
  return entry.private_key; // never logged
}

export async function executeDecision(positionId, verdict) {
  const fn = verdict === 'EXECUTE' ? 'confirmStopLoss' : 'dismissDecision';
  const pk = readKeypair();
  const args = [
    'send',
    CONFIG.v3,
    `${fn}(bytes32)`,
    positionId,
    '--rpc-url',
    CONFIG.lasnaRpc,
    '--private-key',
    pk,
    '--gas-price',
    String(CONFIG.gasPriceGwei * 1e9),
    '--priority-gas-price',
    String(CONFIG.priorityGasPriceGwei * 1e9),
    '--gas-limit',
    String(CONFIG.gasLimit),
    '--json',
  ];
  const { stdout } = await execFileAsync(CONFIG.castBin, args, { timeout: 120000 });
  // --json output carries the receipt as JSON; parse transactionHash from it.
  // (Do NOT regex the first 0x{64} in plain output — that is blockHash.)
  let txHash = null;
  for (const line of stdout.split('\n')) {
    const t = line.trim();
    if (!t.startsWith('{')) continue;
    try {
      const j = JSON.parse(t);
      if (j.transactionHash) {
        txHash = j.transactionHash;
        break;
      }
    } catch {
      // not a JSON line; ignore
    }
  }
  if (!txHash) {
    const m = stdout.match(/"transactionHash"\s*:\s*"(0x[0-9a-fA-F]{64})"/);
    if (m) txHash = m[1];
  }
  if (!txHash) throw new Error(`cast send gave no tx hash: ${stdout.slice(0, 300)}`);
  // Wait for the receipt (up to ~60s).
  for (let i = 0; i < 30; i++) {
    await sleep(2000);
    const r = await rpc(CONFIG.lasnaRpc, 'eth_getTransactionReceipt', [txHash]).catch(
      () => null,
    );
    if (r && r.blockNumber) {
      return { txHash, status: Number(BigInt(r.status)), blockNumber: Number(BigInt(r.blockNumber)) };
    }
  }
  throw new Error(`no receipt for ${txHash} after 60s`);
}

// ---------- Decision logging ----------

export function logDecision(entry) {
  const line = JSON.stringify({ ts: new Date().toISOString(), ...entry });
  fs.appendFileSync(CONFIG.logPath, line + '\n');
}

// ---------- Full pipeline for one DecisionRequested log ----------

export async function processLog(log, opts = {}) {
  const ev = decodeDecisionRequested(log);
  const mode = opts.mode || CONFIG.decisionMode;
  const observeMs = opts.observeMs ?? CONFIG.observeMs;

  // Guard 1: the review must still be pending on-chain (it may have
  // expired, been dismissed, or been mooted by a HARD execution).
  if (!(await pendingActive(ev.positionId))) {
    const entry = {
      positionId: ev.positionId,
      outcome: 'SKIP',
      reason: 'review no longer pending on-chain (expired/dismissed/mootted by HARD)',
      eventTx: ev.txHash,
      eventBlock: ev.blockNumber,
    };
    logDecision(entry);
    return entry;
  }

  // Guard 2: we must be the registered agent.
  const v3 = await readV3State();
  if (v3.agent !== PROJECT_WALLET.toLowerCase()) {
    throw new Error(`V3 agent is ${v3.agent}, not the project wallet`);
  }

  // Context.
  const feed = await readFeedPrice();
  const position = await readPosition(ev.positionId).catch(() => ({
    owner: '0x0000000000000000000000000000000000000000',
    amountAsset: 0n,
    active: false,
    openedAt: 0,
  }));
  const valueUsd = position.active
    ? usd(await readPositionValue(ev.positionId).catch(() => 0n))
    : 0;
  const vaultStable = await readVaultStable().catch(() => 0n);

  const ctx = {
    positionId: ev.positionId,
    score: ev.score,
    drawdownBps: ev.drawdownBps,
    stepChangeBps: ev.stepChangeBps,
    volatilityBps: ev.volatilityBps,
    recoveryBpsAtEvent: ev.recoveryBps,
    // Event price is not in the log; derive it from high-water and drawdown.
    eventPriceUsd: usd((v3.highWater * BigInt(10000 - ev.drawdownBps)) / 10000n),
    highWaterUsd: usd(v3.highWater),
    position: {
      owner: position.owner,
      amountAsset: position.amountAsset.toString(),
      active: position.active,
      valueUsd,
    },
    vaultStableBalance: vaultStable.toString(),
  };

  // Observe the price before deciding (wick vs crash is undecidable at
  // event time: recoveryBps is always 0 in the event itself).
  const obs = await observePrice({
    eventLowUsd: ctx.eventPriceUsd,
    highWaterUsd: ctx.highWaterUsd,
    ms: observeMs,
    pollMs: CONFIG.observePollMs,
  });
  ctx.pricePath = obs.path;
  ctx.currentPriceUsd = obs.currentPriceUsd;
  ctx.observedRecoveryBps = obs.observedRecoveryBps;
  ctx.observedDrawdownBps = obs.observedDrawdownBps;

  // Decide.
  let decision;
  let engine = 'stub';
  if (mode === 'llm' || mode === 'auto') {
    const key = process.env.ANTHROPIC_API_KEY;
    if (key) {
      try {
        decision = await decideLLM(ctx, {
          apiKey: key,
          model: CONFIG.claudeModel,
          apiUrl: CONFIG.claudeApiUrl,
          maxTokens: CONFIG.claudeMaxTokens,
        });
        engine = 'llm';
      } catch (e) {
        // LLM failure must not kill the loop: fall back to the stub and
        // record the failure honestly.
        decision = decideStub(ctx, CONFIG.stubVerdict);
        decision.llmError = String(e).slice(0, 200);
        engine = 'stub-after-llm-error';
      }
    } else if (mode === 'llm') {
      throw new Error('DECISION_MODE=llm but ANTHROPIC_API_KEY is not set');
    } else {
      decision = decideStub(ctx, CONFIG.stubVerdict);
      decision.llmError = 'ANTHROPIC_API_KEY not set — stub used';
      engine = 'stub';
    }
  } else {
    decision = decideStub(ctx, CONFIG.stubVerdict);
  }

  // Guard 3: re-check pending right before sending (a HARD react may have
  // mooted the review during the observation window).
  if (!(await pendingActive(ev.positionId))) {
    const entry = {
      positionId: ev.positionId,
      outcome: 'SKIP',
      reason: 'review mooted during observation window',
      verdict: decision.verdict,
      engine,
      eventTx: ev.txHash,
    };
    logDecision(entry);
    return entry;
  }

  const exec = await executeDecision(ev.positionId, decision.verdict);
  if (exec.status !== 1) {
    throw new Error(`execution tx ${exec.txHash} reverted (status 0)`);
  }
  const entry = {
    positionId: ev.positionId,
    outcome: decision.verdict === 'EXECUTE' ? 'CONFIRMED' : 'DISMISSED',
    verdict: decision.verdict,
    reason: decision.reason,
    engine,
    score: ev.score,
    observedRecoveryBps: ctx.observedRecoveryBps,
    observedDrawdownBps: ctx.observedDrawdownBps,
    eventTx: ev.txHash,
    execTx: exec.txHash,
    execBlock: exec.blockNumber,
  };
  logDecision(entry);
  return entry;
}

// ---------- Persistent poll loop ----------

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG.statePath, 'utf8'));
  } catch {
    return { lastBlock: null, processed: [] };
  }
}

function saveState(s) {
  fs.writeFileSync(CONFIG.statePath, JSON.stringify(s, null, 2));
}

export async function runLoop(opts = {}) {
  const state = loadState();
  let from = state.lastBlock ?? (await latestBlock(CONFIG.lasnaRpc)) - 100;
  console.log(`[agent] listening for DecisionRequested on ${CONFIG.v3} from block ${from}`);
  for (;;) {
    try {
      const latest = await latestBlock(CONFIG.lasnaRpc);
      const to = latest - CONFIG.confirmBlocks;
      if (to > from) {
        const logs = await getDecisionLogs(from + 1, to);
        for (const log of logs) {
          const key = `${log.blockNumber}:${log.logIndex}`;
          if (state.processed.includes(key)) continue;
          state.processed.push(key);
          saveState(state);
          console.log(`[agent] DecisionRequested ${log.topics[1]} @ block ${log.blockNumber}`);
          try {
            const r = await processLog(log, opts);
            console.log(`[agent] -> ${r.outcome} ${r.verdict || ''} ${r.execTx || r.reason || ''}`);
          } catch (e) {
            console.error(`[agent] ERROR processing ${log.topics[1]}: ${e.message}`);
            logDecision({ positionId: log.topics[1], outcome: 'ERROR', reason: String(e).slice(0, 300) });
          }
        }
        from = to;
        state.lastBlock = to;
        saveState(state);
      }
    } catch (e) {
      console.error(`[agent] poll error: ${e.message}`);
    }
    await sleep(CONFIG.pollMs);
  }
}

// Entry point: `node agent.mjs` starts the listener loop.
import { pathToFileURL } from 'node:url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runLoop().catch((e) => {
    console.error('[agent] fatal:', e.message);
    process.exit(1);
  });
}
export async function runOnce(positionId, opts = {}) {
  const latest = await latestBlock(CONFIG.lasnaRpc);
  const lookback = Number(opts.lookbackBlocks || 20000);
  const logs = await getDecisionLogs(Math.max(0, latest - lookback), latest);
  const mine = logs.filter((l) => l.topics[1].toLowerCase() === positionId.toLowerCase());
  if (mine.length === 0) {
    throw new Error(`no DecisionRequested found for ${positionId} in last ${lookback} blocks`);
  }
  const log = mine[mine.length - 1];
  return processLog(log, opts);
}
