// WickGuard dashboard — live state collector (Day 5).
// Read-only: raw JSON-RPC via fetch (with a User-Agent header) + RPC
// fallback lists. No secrets, no transactions, nothing is broadcast.
//
// Why fetch + fallback: 25 Nov 2026 the publicnode Base Sepolia endpoint
// started answering `cast` with HTTP 403 (Cloudflare challenge — cast sends
// no User-Agent), while fetch with a UA still works; sepolia.base.org still
// answers cast. The collector tries each endpoint in order and records
// which one answered, so a single flaky RPC never kills the dashboard.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DASHBOARD_DIR = here;
export const PROJECT_ROOT = path.resolve(here, '..');
export const AGENT_DIR = path.join(PROJECT_ROOT, 'agent');

export const ADDRESSES = {
  v3: '0x3810F6b1D76176Bc2F6Fd83457923BEB506C7904',
  vault: '0x3EF0Ac5944d7765f1d3E4Fe6251f1d7A0AaEc079',
  feed: '0xd82e6c6bD9A509426a469980a50262FE59A00Fd3',
  mock: '0x0716F5878964A5082f16cc0fe0a2F9EA2f33e8EF',
  musd: '0x3810F6b1D76176Bc2F6Fd83457923BEB506C7904',
  wallet: '0x0182caaCB8942d09Ed549D92D8e93cF70a2C94a8',
  system: '0x8888888888888888888888888888888888888888',
  callbackProxy: '0x476F44b11F5C942c58f4c8E3d0300E5710743585',
};

export const RPCS = {
  lasna: ['https://lasna-rpc.rnk.dev/'],
  base: [
    'https://base-sepolia-rpc.publicnode.com',
    'https://sepolia.base.org',
    'https://base-sepolia.drpc.org',
  ],
};

export const TOPICS = {
  priceUpdated: '0x15819dd2fd9f6418b142e798d08a18d0bf06ea368f4480b7b0d3f75bd966bc48',
  positionOpened: '0xaac69e1ce8831d52c512763af8b0f3a88161e166b9b53c86e30211c11d356c84',
  stopLossExecuted: '0xcd94953128d3edef43719e0f4cf6b7854db5a00feac7fe4f7cba2c50ea9c183a',
  decisionRequested: '0x498f0352d01ffdba78cdf1cf0f65f1514180fb02959d169042b4860d80cd8cb9',
  decisionConfirmed: '0x20555f00652f1617bfe51d10b967d69d7c6d6176d615ee4e0b7cedd76e5b5342',
  decisionDismissed: '0x33ef4f208cc9ec98bfb809a0abd7bb8fef7eeae5ade92498ca3ff4a110b938c7',
  stopLossRequested: '0xa4a5d3b610348a6adb93fabdded6cfafb810814f530a6a3883e6556f718c0581',
};

// 4-byte selectors (verified with `cast sig`, 25 Nov 2026).
const SEL = {
  reactCount: '0x4b6dd86f',
  stopLossCount: '0x96191fbb',
  reviewCount: '0xeff5924f',
  windowCount: '0x2d07ae11',
  trackedCount: '0xb85a35a1',
  trackedPositions: '0x33d735d8',
  recipient: '0x66d003ac',
  feed: '0x37a7b7d8',
  vault: '0xfbfa77cf',
  owner: '0x8da5cb5b',
  positionCounter: '0x63d5ab8d',
  debt: '0x9b6c56ec',
  price: '0xa035b1fe',
  getPrice: '0x98d5fdca',
  getPosition: '0x1928b3cb',
  positionValue: '0xc86bd6ab',
  pendingActive: '0x893a2365',
  stopLossRequested: '0xbccc665f',
  reviewCooldownUntil: '0x3e6f58ab',
  balanceOf: '0x70a08231',
  lastPrice: '0x053f14da',
  lastScore: '0x88257614',
  highWater: '0xb09e8797',
  agent: '0xf5ff5c76',
  volatilityBps: '0xfd24130b',
  drawdownBps: '0xc80ba0b7',
  recoveryBps: '0x1f48f03b',
};

const UA = { 'User-Agent': 'WickGuardDashboard/1.0', 'Content-Type': 'application/json' };
const toHex = (n) => '0x' + BigInt(n).toString(16);
const pad32 = (hex) => hex.replace(/^0x/, '').padStart(64, '0');
const u256 = (hex) => BigInt(hex);
const usd = (wei) => Number(wei) / 1e18;

async function rpcOnce(url, method, params) {
  const res = await fetch(url, {
    method: 'POST',
    headers: UA,
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = await res.json();
  if (j.error) throw new Error(`RPC error: ${JSON.stringify(j.error)}`);
  return j.result;
}

/** Try each RPC URL for a chain in order; return { result, url }. */
export async function rpc(chain, method, params) {
  const urls = RPCS[chain];
  let lastErr = null;
  for (const url of urls) {
    try {
      const result = await rpcOnce(url, method, params);
      return { result, url };
    } catch (e) {
      lastErr = e;
    }
  }
  throw new Error(`${chain} ${method} failed on all endpoints: ${lastErr?.message}`);
}

async function ethCall(chain, to, data, block = 'latest') {
  const { result } = await rpc(chain, 'eth_call', [{ to, data }, block]);
  return result;
}

function decodeUints(hex, n) {
  const body = hex.replace(/^0x/, '');
  const out = [];
  for (let i = 0; i < n; i++) out.push(BigInt('0x' + body.slice(i * 64, (i + 1) * 64)));
  return out;
}

function decodeAddr(hex) {
  return '0x' + hex.slice(-40).toLowerCase();
}

/** Read the agent decision log (decisions.jsonl) if it exists. */
export function readDecisions() {
  const p = path.join(AGENT_DIR, 'decisions.jsonl');
  try {
    const raw = fs.readFileSync(p, 'utf8').trim();
    if (!raw) return [];
    return raw.split('\n').map((l) => JSON.parse(l));
  } catch {
    return [];
  }
}

/**
 * Collect the full live state. Every read is individually guarded: one
 * failing call is recorded in `errors` instead of aborting the collect.
 * Nothing here is hardcoded — every number comes from the chain.
 */
export async function collectState() {
  const state = {
    collectedAt: new Date().toISOString(),
    addresses: ADDRESSES,
    chains: {},
    v3: {},
    feed: {},
    vault: {},
    wallet: {},
    positions: [],
    pricePath: [],
    reviews: [],
    decisions: readDecisions(),
    errors: [],
  };
  const note = (where, e) => state.errors.push({ where, error: String(e).slice(0, 200) });

  // --- Chain heads -------------------------------------------------------
  for (const chain of ['lasna', 'base']) {
    try {
      const { result, url } = await rpc(chain, 'eth_blockNumber', []);
      state.chains[chain] = { blockNumber: Number(BigInt(result)), rpc: url };
    } catch (e) {
      note(`${chain}.eth_blockNumber`, e);
    }
  }

  // --- V3 (Lasna) --------------------------------------------------------
  try {
    const [reactCount, stopLossCount, reviewCount, lastScore, lastPrice, highWater, windowCount, trackedCount, recipient, agent, feed, vault, owner, balance, debt] =
      await Promise.all([
        ethCall('lasna', ADDRESSES.v3, SEL.reactCount).then(u256),
        ethCall('lasna', ADDRESSES.v3, SEL.stopLossCount).then(u256),
        ethCall('lasna', ADDRESSES.v3, SEL.reviewCount).then(u256),
        ethCall('lasna', ADDRESSES.v3, SEL.lastScore).then(u256),
        ethCall('lasna', ADDRESSES.v3, SEL.lastPrice).then(u256),
        ethCall('lasna', ADDRESSES.v3, SEL.highWater).then(u256),
        ethCall('lasna', ADDRESSES.v3, SEL.windowCount).then(u256),
        ethCall('lasna', ADDRESSES.v3, SEL.trackedCount).then(u256),
        ethCall('lasna', ADDRESSES.v3, SEL.recipient).then(decodeAddr),
        ethCall('lasna', ADDRESSES.v3, SEL.agent).then(decodeAddr),
        ethCall('lasna', ADDRESSES.v3, SEL.feed).then(decodeAddr),
        ethCall('lasna', ADDRESSES.v3, SEL.vault).then(decodeAddr),
        ethCall('lasna', ADDRESSES.v3, SEL.owner).then(decodeAddr),
        rpc('lasna', 'eth_getBalance', [ADDRESSES.v3, 'latest']).then((r) => u256(r.result)),
        ethCall('lasna', ADDRESSES.system, SEL.debt + pad32(ADDRESSES.v3)).then(u256),
      ]);
    const [vol, dd, rec] = await Promise.all([
      ethCall('lasna', ADDRESSES.v3, SEL.volatilityBps).then(u256).catch(() => 0n),
      ethCall('lasna', ADDRESSES.v3, SEL.drawdownBps).then(u256).catch(() => 0n),
      ethCall('lasna', ADDRESSES.v3, SEL.recoveryBps).then(u256).catch(() => 0n),
    ]);
    state.v3 = {
      reactCount: Number(reactCount),
      stopLossCount: Number(stopLossCount),
      reviewCount: Number(reviewCount),
      lastScore: Number(lastScore),
      lastPriceUsd: usd(lastPrice),
      highWaterUsd: usd(highWater),
      windowCount: Number(windowCount),
      trackedCount: Number(trackedCount),
      recipient,
      agent,
      feed,
      vault,
      owner,
      balanceLreact: usd(balance),
      debtLreact: usd(debt),
      volatilityBps: Number(vol),
      drawdownBps: Number(dd),
      recoveryBps: Number(rec),
      band:
        lastScore >= 850n ? 'HARD' : lastScore >= 550n ? 'REVIEW' : lastScore > 0n ? 'ignore' : 'none',
    };
    // Tracked positions.
    for (let i = 0; i < Number(trackedCount); i++) {
      try {
        const id = await ethCall('lasna', ADDRESSES.v3, SEL.trackedPositions + pad32(toHex(i)));
        const posId = '0x' + id.replace(/^0x/, '').padStart(64, '0');
        const [pos, value, pending, slReq, cooldown] = await Promise.all([
          ethCall('base', ADDRESSES.vault, SEL.getPosition + pad32(posId)).then((h) => {
            const [ownerW, amount, activeW, openedAt] = decodeUints(h, 4);
            return {
              owner: '0x' + ownerW.toString(16).padStart(40, '0'),
              amountAsset: usd(amount),
              active: activeW === 1n,
              openedAt: Number(openedAt),
            };
          }),
          ethCall('base', ADDRESSES.vault, SEL.positionValue + pad32(posId)).then((h) => usd(u256(h))),
          ethCall('lasna', ADDRESSES.v3, SEL.pendingActive + pad32(posId)).then((h) => u256(h) === 1n),
          ethCall('lasna', ADDRESSES.v3, SEL.stopLossRequested + pad32(posId)).then((h) => u256(h) === 1n),
          ethCall('lasna', ADDRESSES.v3, SEL.reviewCooldownUntil + pad32(posId)).then((h) => Number(u256(h))),
        ]);
        state.positions.push({ positionId: posId, ...pos, valueUsd: value, pendingActive: pending, stopLossRequested: slReq, reviewCooldownUntil: cooldown });
      } catch (e) {
        note(`position[${i}]`, e);
      }
    }
  } catch (e) {
    note('v3', e);
  }

  // --- Feed (Base Sepolia) -----------------------------------------------
  try {
    const h = await ethCall('base', ADDRESSES.feed, SEL.getPrice);
    const [price, prevPrice, updatedAt] = decodeUints(h, 3);
    state.feed = {
      priceUsd: usd(price),
      prevPriceUsd: usd(prevPrice),
      updatedAt: Number(updatedAt),
      updatedAtIso: new Date(Number(updatedAt) * 1000).toISOString(),
    };
  } catch (e) {
    note('feed.getPrice', e);
  }

  // --- Vault + wallet balances (Base Sepolia) ----------------------------
  try {
    const [posCounter, vMusd, vMock, vEth, wEth, wMock, wMusd] = await Promise.all([
      ethCall('base', ADDRESSES.vault, SEL.positionCounter).then((h) => Number(u256(h))),
      ethCall('base', ADDRESSES.musd, SEL.balanceOf + pad32(ADDRESSES.vault)).then((h) => usd(u256(h))),
      ethCall('base', ADDRESSES.mock, SEL.balanceOf + pad32(ADDRESSES.vault)).then((h) => usd(u256(h))),
      rpc('base', 'eth_getBalance', [ADDRESSES.vault, 'latest']).then((r) => usd(u256(r.result))),
      rpc('base', 'eth_getBalance', [ADDRESSES.wallet, 'latest']).then((r) => usd(u256(r.result))),
      ethCall('base', ADDRESSES.mock, SEL.balanceOf + pad32(ADDRESSES.wallet)).then((h) => usd(u256(h))),
      ethCall('base', ADDRESSES.musd, SEL.balanceOf + pad32(ADDRESSES.wallet)).then((h) => usd(u256(h))),
    ]);
    state.vault = { positionCounter: posCounter, musd: vMusd, mock: vMock, eth: vEth };
    state.wallet.baseEth = wEth;
    state.wallet.mock = wMock;
    state.wallet.musd = wMusd;
  } catch (e) {
    note('vault/wallet', e);
  }

  // --- Wallet lREACT (Lasna) ----------------------------------------------
  try {
    const { result } = await rpc('lasna', 'eth_getBalance', [ADDRESSES.wallet, 'latest']);
    state.wallet.lreact = usd(u256(result));
  } catch (e) {
    note('wallet.lreact', e);
  }

  // --- Price path: recent PriceUpdated logs (Base Sepolia) ----------------
  // Walk back in 10k-block chunks until we have >= 20 events or hit
  // 100k blocks back. One wide range would trip public RPC log limits,
  // and a single 10k window slides past old events fast (Base Sepolia
  // blocks are ~200ms: 10k blocks is only ~33 minutes).
  try {
    const head = state.chains.base?.blockNumber;
    if (head) {
      const all = [];
      let to = head;
      for (let chunk = 0; chunk < 10 && all.length < 20 && to > 0; chunk++) {
        const from = Math.max(0, to - 10000);
        const { result: logs } = await rpc('base', 'eth_getLogs', [
          { fromBlock: toHex(from), toBlock: toHex(to), address: ADDRESSES.feed, topics: [TOPICS.priceUpdated] },
        ]);
        all.unshift(...logs);
        to = from - 1;
      }
      state.pricePath = all.slice(-30).map((l) => {
        const [price, prevPrice, ts] = decodeUints(l.data, 3);
        return {
          blockNumber: Number(BigInt(l.blockNumber)),
          txHash: l.transactionHash,
          priceUsd: usd(price),
          prevPriceUsd: usd(prevPrice),
          timestamp: Number(ts),
        };
      });
      state.pricePathFromBlock = all.length ? Number(BigInt(all[0].blockNumber)) : head;
    }
  } catch (e) {
    note('pricePath', e);
  }

  // --- Reviews: recent DecisionRequested logs (Lasna) ---------------------
  try {
    const head = state.chains.lasna?.blockNumber;
    if (head) {
      const from = Math.max(0, head - 20000);
      const { result: logs } = await rpc('lasna', 'eth_getLogs', [
        { fromBlock: toHex(from), toBlock: toHex(head), address: ADDRESSES.v3, topics: [TOPICS.decisionRequested] },
      ]);
      state.reviews = logs.map((l) => {
        const data = l.data.replace(/^0x/, '');
        const w = (i) => '0x' + data.slice(i * 64, (i + 1) * 64);
        const signed = (hex) => {
          const v = BigInt(hex);
          return v > 2n ** 255n - 1n ? Number(v - 2n ** 256n) : Number(v);
        };
        return {
          positionId: l.topics[1],
          score: Number(u256(w(0))),
          drawdownBps: Number(u256(w(1))),
          stepChangeBps: signed(w(2)),
          volatilityBps: Number(u256(w(3))),
          recoveryBps: Number(u256(w(4))),
          blockNumber: Number(BigInt(l.blockNumber)),
          txHash: l.transactionHash,
        };
      });
    }
  } catch (e) {
    note('reviews', e);
  }

  return state;
}

// CLI: `node collect.mjs [out.json]` — writes the snapshot.
import { pathToFileURL } from 'node:url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = process.argv[2] || path.join(DASHBOARD_DIR, 'state.json');
  collectState()
    .then((s) => {
      fs.writeFileSync(out, JSON.stringify(s, null, 2));
      console.log(`state written to ${out} (${s.errors.length} errors)`);
      if (s.errors.length) console.log('errors:', JSON.stringify(s.errors, null, 2));
    })
    .catch((e) => {
      console.error('collect failed:', e.message);
      process.exit(1);
    });
}
