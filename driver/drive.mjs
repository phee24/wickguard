// WickGuard scenario driver (Day 5).
// Drives end-to-end demo scenarios (deposit -> price moves -> react ->
// agent decision / callback) against either:
//   - fork mode (DEFAULT, safe): two anvil forks (Lasna + Base Sepolia)
//     seeded from live state; the driver itself plays the relayer by
//     crafting react() calls (impersonated system contract, Day-4 pattern)
//     and simulating callbacks (impersonated callback proxy). No live
//     funds move, nothing is broadcast to a real chain.
//   - live mode (--live): the same steps against the real testnets with
//     the real relayer. Requires an explicit flag AND a funds pre-check
//     (V3 lREACT + wallet lREACT/ETH vs the scenario estimate); aborts
//     with exact numbers when funds are insufficient. An explicit
//     --topup <lreact> may move lREACT from the wallet to V3 first.
//
// The driver NEVER touches the main givi wallet; only the project wallet
// (hidden/wickguard-keypair.json, mode 600) and only on testnets.
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADDRESSES, RPCS, TOPICS } from '../dashboard/collect.mjs';

const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const AGENT_DIR = path.join(here, '..', 'agent');
const CAST = path.join(os.homedir(), '.foundry', 'bin', 'cast');
const ANVIL = path.join(os.homedir(), '.foundry', 'bin', 'anvil');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const E18 = (n) => (BigInt(n) * 10n ** 18n).toString();
const toHex = (n) => '0x' + BigInt(n).toString(16);
const pad32 = (hex) => hex.replace(/^0x/, '').padStart(64, '0');
const u256 = (hex) => BigInt(hex);
const usd = (wei) => Number(wei) / 1e18;

const UA = { 'User-Agent': 'WickGuardDriver/1.0', 'Content-Type': 'application/json' };

const SEL = {
  approve: '0x095ea7b3',
  deposit: '0xb6b55f25',
  updatePrice: '0x3e3c5e0e',
  getPrice: '0x98d5fdca',
  getPosition: '0x1928b3cb',
  positionValue: '0xc86bd6ab',
  pendingActive: '0x893a2365',
  stopLossRequested: '0xbccc665f',
  balanceOf: '0x70a08231',
  lastPrice: '0x053f14da',
  lastScore: '0x88257614',
  reactCount: '0x4b6dd86f',
  stopLossCount: '0x96191fbb',
  reviewCount: '0xeff5924f',
  executeStopLoss: '0x0e2d5401',
};

async function rpcOnce(url, method, params) {
  const res = await fetch(url, {
    method: 'POST',
    headers: UA,
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  const j = await res.json();
  if (j.error) throw new Error(`RPC ${method}: ${JSON.stringify(j.error)}`);
  return j.result;
}

/** RPC with fallback across the known endpoints for a live chain. */
async function rpcLive(chain, method, params) {
  let lastErr = null;
  for (const url of RPCS[chain]) {
    try {
      return await rpcOnce(url, method, params);
    } catch (e) {
      lastErr = e;
    }
  }
  throw new Error(`${chain} ${method} failed on all endpoints: ${lastErr?.message}`);
}

function decodeUints(hex, n) {
  const body = hex.replace(/^0x/, '');
  const out = [];
  for (let i = 0; i < n; i++) out.push(BigInt('0x' + body.slice(i * 64, (i + 1) * 64)));
  return out;
}

async function cast(...args) {
  try {
    const { stdout } = await execFileAsync(CAST, args, { timeout: 120000 });
    return stdout.trim();
  } catch (e) {
    // Surface the underlying stderr/stdout — execFile's bare message hides it.
    const detail = [e.stderr, e.stdout].filter(Boolean).join('\n').slice(0, 600);
    throw new Error(`cast ${args.slice(0, 4).join(' ')} failed: ${detail || e.message}`);
  }
}

async function castCall(rpcUrl, to, data) {
  return cast('call', to, data, '--rpc-url', rpcUrl);
}

export class Driver {
  constructor(opts = {}) {
    this.mode = opts.mode || 'fork'; // fork | live
    this.agentMode = opts.agentMode || 'stub'; // stub | llm | auto
    this.observeMs = opts.observeMs ?? 8000; // fork default; live overrides to 60000
    this.topupLreact = opts.topupLreact || 0;
    this.reactTimeoutSec = opts.reactTimeoutSec || 150;
    this.lasnaRpc = opts.lasnaRpc || null;
    this.baseRpc = opts.baseRpc || null;
    this.steps = []; // { step, ok, detail, tx? }
    this.ctx = { positionId: null, pendingLogs: [], agentResult: null };
    this.anvilProcs = [];
    this.tmpDir = null;
  }

  log(step, ok, detail, tx) {
    this.steps.push({ step, ok: !!ok, detail, tx: tx || null });
    console.log(`${ok ? '  ✓' : '  ✗'} ${step}${detail ? ` — ${detail}` : ''}${tx ? ` [${tx.slice(0, 18)}…]` : ''}`);
    if (!ok) throw new Error(`step failed: ${step} — ${detail}`);
  }

  // ---------- chain reads (work on live or fork URLs) ----------

  async ethCall(rpcUrl, to, data) {
    return rpcOnce(rpcUrl, 'eth_call', [{ to, data }, 'latest']);
  }

  async blockNumber(rpcUrl) {
    return Number(BigInt(await rpcOnce(rpcUrl, 'eth_blockNumber', [])));
  }

  async receipt(rpcUrl, txHash, timeoutSec = 120) {
    for (let i = 0; i < timeoutSec; i++) {
      const r = await rpcOnce(rpcUrl, 'eth_getTransactionReceipt', [txHash]).catch(() => null);
      if (r && r.blockNumber) return r;
      await sleep(1000);
    }
    throw new Error(`no receipt for ${txHash} after ${timeoutSec}s`);
  }

  async v3State() {
    const [lastPrice, lastScore, reactCount, stopLossCount, reviewCount] = await Promise.all([
      this.ethCall(this.lasnaRpc, ADDRESSES.v3, SEL.lastPrice).then((h) => usd(u256(h))),
      this.ethCall(this.lasnaRpc, ADDRESSES.v3, SEL.lastScore).then((h) => Number(u256(h))),
      this.ethCall(this.lasnaRpc, ADDRESSES.v3, SEL.reactCount).then((h) => Number(u256(h))),
      this.ethCall(this.lasnaRpc, ADDRESSES.v3, SEL.stopLossCount).then((h) => Number(u256(h))),
      this.ethCall(this.lasnaRpc, ADDRESSES.v3, SEL.reviewCount).then((h) => Number(u256(h))),
    ]);
    return { lastPrice, lastScore, reactCount, stopLossCount, reviewCount };
  }

  async positionState(positionId) {
    const [pos, value, pending, slReq] = await Promise.all([
      this.ethCall(this.baseRpc, ADDRESSES.vault, SEL.getPosition + pad32(positionId)).then((h) => {
        const [ownerW, amount, activeW, openedAt] = decodeUints(h, 4);
        return { owner: '0x' + ownerW.toString(16).padStart(40, '0'), amountAsset: usd(amount), active: activeW === 1n, openedAt: Number(openedAt) };
      }),
      this.ethCall(this.baseRpc, ADDRESSES.vault, SEL.positionValue + pad32(positionId)).then((h) => usd(u256(h))),
      this.ethCall(this.lasnaRpc, ADDRESSES.v3, SEL.pendingActive + pad32(positionId)).then((h) => u256(h) === 1n),
      this.ethCall(this.lasnaRpc, ADDRESSES.v3, SEL.stopLossRequested + pad32(positionId)).then((h) => u256(h) === 1n),
    ]);
    return { ...pos, valueUsd: value, pendingActive: pending, stopLossRequested: slReq };
  }

  async walletMusd() {
    const h = await this.ethCall(this.baseRpc, ADDRESSES.musd, SEL.balanceOf + pad32(ADDRESSES.wallet));
    return usd(u256(h));
  }

  // ---------- fork setup ----------

  async startForks() {
    const lasnaLatest = Number(BigInt(await rpcLive('lasna', 'eth_blockNumber', [])));
    const baseLatest = Number(BigInt(await rpcLive('base', 'eth_blockNumber', [])));
    this.forkBlockLasna = lasnaLatest - 3;
    this.forkBlockBase = baseLatest - 3;
    const lasnaPort = 8545;
    const basePort = 8546;
    this.lasnaRpc = `http://127.0.0.1:${lasnaPort}`;
    this.baseRpc = `http://127.0.0.1:${basePort}`;
    console.log(`forking Lasna @ ${this.forkBlockLasna} (latest ${lasnaLatest}), Base Sepolia @ ${this.forkBlockBase} (latest ${baseLatest})`);
    // Hardfork per chain (verified 25 Nov 2026 — the two chains need
    // OPPOSITE settings, do not unify them):
    // - Lasna: DEFAULT hardfork (Cancun). The system contract's
    //   requestCallbackV_1_0 uses a post-Shanghai opcode — under
    //   --hardfork shanghai a HARD react reverts with "EVM error
    //   NotActivated" (verified via eth_call simulation). BUT a fresh
    //   Cancun fork fails every eth_call with "Excess blob gas not set"
    //   (Lasna block headers carry no excessBlobGas) until anvil mines
    //   its own first block — so startForks() mines one empty block
    //   below before any read.
    // - Base Sepolia: DEFAULT hardfork (Cancun) as well — but with
    //   --hardfork shanghai the fork accepts txs into the pool and mines
    //   empty blocks around them forever (verified: approve stayed pending
    //   across explicit anvil_mine; same tx mines instantly under Cancun).
    const spawnAnvil = (url, block, port) =>
      spawn(ANVIL, ['--fork-url', url, '--fork-block-number', String(block), '--port', String(port), '--silent'], { stdio: 'ignore' });
    this.anvilProcs.push(spawnAnvil(RPCS.lasna[0], this.forkBlockLasna, lasnaPort));
    this.anvilProcs.push(spawnAnvil(RPCS.base[1], this.forkBlockBase, basePort)); // sepolia.base.org: answers cast/anvil (publicnode 403s non-UA clients)
    for (const url of [this.lasnaRpc, this.baseRpc]) {
      let up = false;
      // 120s: fork init fetches state from the live RPC and can be slow
      // when the RPC is busy (a 60s cap flaked once, 25 Nov 2026).
      for (let i = 0; i < 120; i++) {
        try {
          await rpcOnce(url, 'eth_blockNumber', []);
          up = true;
          break;
        } catch {
          await sleep(1000);
        }
      }
      if (!up) throw new Error(`anvil fork did not come up: ${url}`);
    }
    // Fund the impersonated accounts (anvil may check balances).
    await rpcOnce(this.lasnaRpc, 'anvil_impersonateAccount', [ADDRESSES.system]);
    await rpcOnce(this.lasnaRpc, 'anvil_setBalance', [ADDRESSES.system, '0x8ac7230489e80000']);
    await rpcOnce(this.baseRpc, 'anvil_impersonateAccount', [ADDRESSES.wallet]);
    await rpcOnce(this.baseRpc, 'anvil_setBalance', [ADDRESSES.wallet, '0x8ac7230489e80000']);
    await rpcOnce(this.baseRpc, 'anvil_impersonateAccount', [ADDRESSES.callbackProxy]);
    await rpcOnce(this.baseRpc, 'anvil_setBalance', [ADDRESSES.callbackProxy, '0x8ac7230489e80000']);
    // Mine one empty block on the Lasna fork FIRST: until anvil builds its
    // own block, 'latest' is the forked Lasna header (no excessBlobGas) and
    // every eth_call fails (see comment above). After this, reads work.
    await rpcOnce(this.lasnaRpc, 'anvil_mine', ['0x1']);
    console.log('forks up; system/wallet/proxy impersonated + funded; Lasna primed with 1 mined block');
  }

  async stopForks() {
    for (const p of this.anvilProcs) {
      try {
        p.kill('SIGTERM');
      } catch { /* already dead */ }
    }
    this.anvilProcs = [];
  }

  // ---------- sends ----------

  readKeypair() {
    const p = path.join(here, '..', 'hidden', 'wickguard-keypair.json');
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    const entry = j.data[0];
    if (entry.address.toLowerCase() !== ADDRESSES.wallet.toLowerCase()) {
      throw new Error(`keypair address mismatch: ${entry.address}`);
    }
    return entry.private_key; // never logged
  }

  /** Send a Base Sepolia tx. Fork: impersonated wallet. Live: signed keypair. */
  async sendBase(to, sig, args, { gasPrice = '1000000000' } = {}) {
    // Fork gas limit 300k (approve ~47k, deposit ~150k, updatePrice ~50k):
    // a 500k limit at 10 gwei costs 0.005 ETH max, above the wallet's live
    // 0.000124 ETH — and anvil validates max cost against the FORKED
    // balance even for impersonated accounts (verified 25 Nov 2026:
    // signed tx rejected "Insufficient funds for gas * price + value").
    // Impersonated accounts are funded to 10 ETH via anvil_setBalance, so
    // 300k x 1 gwei = 0.0003 ETH is safe on both sides.
    const callArgs = ['send', to, sig, ...args, '--rpc-url', this.baseRpc, '--gas-limit', '300000'];
    if (this.mode === 'fork') {
      callArgs.push('--unlocked', '--from', ADDRESSES.wallet, '--gas-price', gasPrice);
    } else {
      callArgs.push('--private-key', this.readKeypair());
    }
    const out = await cast(...callArgs);
    const m = out.match(/"transactionHash"\s*:\s*"(0x[0-9a-fA-F]{64})"/) || out.match(/(0x[0-9a-fA-F]{64})/);
    if (!m) throw new Error(`cast send gave no tx hash: ${out.slice(0, 300)}`);
    const txHash = m[1];
    const r = await this.receipt(this.baseRpc, txHash);
    if (Number(BigInt(r.status)) !== 1) throw new Error(`tx ${txHash} reverted (status 0)`);
    return { txHash, receipt: r };
  }

  // ---------- relayer simulation (fork mode only) ----------

  /** Craft a react() call on the Lasna fork for one Base Sepolia log. */
  async craftReact(log) {
    const isPrice = log.topics[0].toLowerCase() === TOPICS.priceUpdated.toLowerCase();
    const isPos = log.topics[0].toLowerCase() === TOPICS.positionOpened.toLowerCase();
    if (!isPrice && !isPos) return null;
    const topic0 = BigInt(log.topics[0]);
    const topic1 = log.topics[1] ? BigInt(log.topics[1]) : 0n;
    const topic2 = log.topics[2] ? BigInt(log.topics[2]) : 0n;
    const opCode = isPrice ? 1 : 3;
    const blockNumber = Number(BigInt(log.blockNumber));
    const tuple = `(84532,${log.address},${topic0},${topic1},${topic2},0,${log.data},${blockNumber},${opCode},0,0,0)`;
    const out = await cast(
      'send', ADDRESSES.v3,
      'react((uint256,address,uint256,uint256,uint256,uint256,bytes,uint256,uint256,uint256,uint256,uint256))',
      tuple,
      '--rpc-url', this.lasnaRpc,
      '--unlocked', '--from', ADDRESSES.system,
      '--gas-limit', '1000000',
      '--gas-price', '120000000000',
    );
    const m = out.match(/"transactionHash"\s*:\s*"(0x[0-9a-fA-F]{64})"/) || out.match(/(0x[0-9a-fA-F]{64})/);
    if (!m) throw new Error(`react craft gave no tx hash: ${out.slice(0, 300)}`);
    const r = await this.receipt(this.lasnaRpc, m[1]);
    if (Number(BigInt(r.status)) !== 1) throw new Error(`crafted react ${m[1]} reverted`);
    return m[1];
  }

  /** Simulate the Reactive relayer delivering a callback on the Base fork. */
  async simulateCallback(positionId) {
    const out = await cast(
      'send', ADDRESSES.vault,
      'executeStopLoss(address,bytes32)',
      ADDRESSES.v3, positionId,
      '--rpc-url', this.baseRpc,
      '--unlocked', '--from', ADDRESSES.callbackProxy,
      '--gas-limit', '300000',
      '--gas-price', '1000000000', // 1 gwei; max cost 0.0003 ETH (see sendBase note)
    );
    const m = out.match(/"transactionHash"\s*:\s*"(0x[0-9a-fA-F]{64})"/) || out.match(/(0x[0-9a-fA-F]{64})/);
    if (!m) throw new Error(`callback sim gave no tx hash: ${out.slice(0, 300)}`);
    const r = await this.receipt(this.baseRpc, m[1]);
    if (Number(BigInt(r.status)) !== 1) throw new Error(`simulated callback ${m[1]} reverted`);
    return m[1];
  }

  // ---------- live-mode funds pre-check ----------

  async fundsCheck(scenario) {
    const est = scenario.estimate || {};
    const v3Bal = usd(u256(await rpcLive('lasna', 'eth_getBalance', [ADDRESSES.v3, 'latest'])));
    const walletLreact = usd(u256(await rpcLive('lasna', 'eth_getBalance', [ADDRESSES.wallet, 'latest'])));
    const walletEth = usd(u256(await rpcLive('base', 'eth_getBalance', [ADDRESSES.wallet, 'latest'])));
    const needV3 = est.v3Lreact || 0;
    const needWallet = est.walletLreact || 0;
    const needEth = est.baseEth || 0.00005;
    console.log(`funds live: V3 ${v3Bal} lREACT (butuh ~${needV3}) · wallet ${walletLreact} lREACT (butuh ~${needWallet}) · wallet ETH ${walletEth} (butuh ~${needEth})`);
    if (this.topupLreact > 0) {
      if (walletLreact < this.topupLreact + needWallet) {
        throw new Error(`top-up ${this.topupLreact} lREACT tidak cukup: wallet hanya ${walletLreact} lREACT (cadangan agen ${needWallet})`);
      }
      console.log(`top-up V3 +${this.topupLreact} lREACT dari wallet...`);
      const out = await cast('send', ADDRESSES.v3, '--value', `${this.topupLreact}ether`, '--rpc-url', RPCS.lasna[0], '--private-key', this.readKeypair(), '--gas-price', '120000000000', '--priority-gas-price', '10000000000');
      const m = out.match(/"transactionHash"\s*:\s*"(0x[0-9a-fA-F]{64})"/) || out.match(/(0x[0-9a-fA-F]{64})/);
      if (!m) throw new Error(`top-up gave no tx hash: ${out.slice(0, 200)}`);
      await this.receipt(RPCS.lasna[0], m[1]);
      console.log(`  top-up tx ${m[1]}`);
      return { v3Bal: v3Bal + this.topupLreact, walletLreact: walletLreact - this.topupLreact, walletEth, toppedUp: this.topupLreact, topupTx: m[1] };
    }
    if (v3Bal < needV3) {
      throw new Error(`DANA TIDAK CUKUP (live dibatalkan): V3 ${v3Bal} lREACT < butuh ~${needV3} lREACT — top-up ${(needV3 - v3Bal).toFixed(4)} lREACT dari wallet (${walletLreact} tersedia) lalu jalankan lagi dengan --topup ${(needV3 - v3Bal).toFixed(4)}, atau kirim dana dulu`);
    }
    if (walletLreact < needWallet) {
      throw new Error(`DANA TIDAK CUKUP (live dibatalkan): wallet ${walletLreact} lREACT < butuh ~${needWallet} lREACT untuk tx agen`);
    }
    if (walletEth < needEth) {
      throw new Error(`DANA TIDAK CUKUP (live dibatalkan): wallet ETH ${walletEth} < butuh ~${needEth} untuk gas Base Sepolia`);
    }
    return { v3Bal, walletLreact, walletEth, toppedUp: 0 };
  }

  // ---------- steps ----------

  async runStep(step) {
    const s = step.do;
    if (s === 'approve') {
      const { txHash } = await this.sendBase(ADDRESSES.mock, 'approve(address,uint256)', [ADDRESSES.vault, E18(step.amount)]);
      this.log(`approve ${step.amount} MOCK -> vault`, true, '', txHash);
    } else if (s === 'deposit') {
      const before = await this.walletMusd();
      this.ctx.startWalletMusd ??= before;
      const { txHash, receipt } = await this.sendBase(ADDRESSES.vault, 'deposit(uint256)', [E18(step.amount)]);
      const log = receipt.logs.find((l) => l.topics[0]?.toLowerCase() === TOPICS.positionOpened.toLowerCase());
      if (!log) throw new Error('deposit receipt has no PositionOpened log');
      this.ctx.positionId = log.topics[1];
      this.ctx.pendingLogs.push(log);
      this.log(`deposit ${step.amount} MOCK`, true, `positionId ${this.ctx.positionId.slice(0, 14)}…`, txHash);
    } else if (s === 'price') {
      const before = await this.v3State().catch(() => null);
      const { txHash, receipt } = await this.sendBase(ADDRESSES.feed, 'updatePrice(uint256)', [E18(step.usd)]);
      const logs = receipt.logs.filter((l) => l.topics[0]?.toLowerCase() === TOPICS.priceUpdated.toLowerCase());
      this.ctx.pendingLogs.push(...logs);
      this.ctx.reactCountBefore = before?.reactCount;
      this.log(`price -> $${step.usd}`, true, `${logs.length} PriceUpdated log(s)`, txHash);
    } else if (s === 'react') {
      if (this.mode === 'fork') {
        const txs = [];
        for (const log of this.ctx.pendingLogs) {
          const tx = await this.craftReact(log);
          if (tx) txs.push(tx);
        }
        this.ctx.pendingLogs = [];
        const st = await this.v3State();
        this.log('react (crafted, fork)', true, `score ${st.lastScore} · reactCount ${st.reactCount}`, txs[txs.length - 1]);
      } else {
        const before = this.ctx.reactCountBefore ?? (await this.v3State()).reactCount;
        let st = null;
        for (let i = 0; i < this.reactTimeoutSec; i += 5) {
          await sleep(5000);
          st = await this.v3State();
          if (st.reactCount > before) break;
        }
        if (!st || st.reactCount <= before) throw new Error(`relayer tidak memicu react dalam ${this.reactTimeoutSec}s`);
        this.log('react (live relayer)', true, `score ${st.lastScore} · reactCount ${st.reactCount}`);
      }
    } else if (s === 'agent') {
      const positionId = this.ctx.positionId;
      if (!positionId) throw new Error('agent step needs a positionId (run deposit first)');
      const env = {
        ...process.env,
        LASNA_RPC: this.lasnaRpc,
        BASE_RPC: this.baseRpc,
        DECISION_MODE: step.mode || this.agentMode,
        OBSERVE_MS: String(step.observeMs ?? this.observeMs),
      };
      if (this.mode === 'fork') {
        this.tmpDir ??= fs.mkdtempSync(path.join(os.tmpdir(), 'wickguard-driver-'));
        env.LOG_PATH = path.join(this.tmpDir, 'decisions.jsonl');
        env.STATE_PATH = path.join(this.tmpDir, 'state.json');
      }
      const args = [path.join(AGENT_DIR, 'run-once.mjs'), positionId, '--mode', step.mode || this.agentMode, '--observe-ms', String(step.observeMs ?? this.observeMs)];
      const child = spawn('node', args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '', err = '';
      child.stdout.on('data', (d) => { out += d; });
      child.stderr.on('data', (d) => { err += d; });
      const done = new Promise((resolve, reject) => {
        child.on('error', reject);
        child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`agent exit ${code}: ${(out + err).slice(-400)}`))));
      });
      if (step.recoverDuring) {
        await sleep(step.recoverDuring.delayMs ?? 3000);
        // Move the price back up while the agent observes (the wick reveals
        // itself by recovering). In fork mode also craft its react.
        await this.runStep({ do: 'price', usd: step.recoverDuring.usd });
        await this.runStep({ do: 'react' });
      }
      await done;
      const start = out.indexOf('{');
      const end = out.lastIndexOf('}');
      const result = start >= 0 && end > start ? JSON.parse(out.slice(start, end + 1)) : {};
      this.ctx.agentResult = result;
      this.log(`agent (${step.mode || this.agentMode}, observe ${step.observeMs ?? this.observeMs}ms)`, true, `${result.outcome || '?'} ${result.verdict || ''} engine=${result.engine || ''}`, result.execTx);
    } else if (s === 'callback') {
      const positionId = this.ctx.positionId;
      if (this.mode === 'fork') {
        const tx = await this.simulateCallback(positionId);
        this.log('callback (simulated, fork)', true, 'executeStopLoss via proxy', tx);
      } else {
        let st = null;
        for (let i = 0; i < this.reactTimeoutSec; i += 5) {
          await sleep(5000);
          st = await this.positionState(positionId);
          if (!st.active) break;
        }
        if (!st || st.active) throw new Error(`callback tidak menutup posisi dalam ${this.reactTimeoutSec}s`);
        this.log('callback (live relayer)', true, 'posisi tertutup');
      }
    } else if (s === 'assert') {
      await this.runAssert(step);
    } else if (s === 'wait') {
      await sleep((step.seconds || 5) * 1000);
      this.log(`wait ${step.seconds || 5}s`, true, '');
    } else {
      throw new Error(`unknown step: ${s}`);
    }
  }

  async runAssert(step) {
    const pid = this.ctx.positionId;
    const fail = (detail) => this.log(`assert ${step.what}`, false, detail);
    if (step.what === 'lastScore') {
      const st = await this.v3State();
      const ok = (step.min === undefined || st.lastScore >= step.min) && (step.max === undefined || st.lastScore <= step.max);
      if (!ok) return fail(`lastScore ${st.lastScore} di luar [${step.min ?? '-'}, ${step.max ?? '-'}]`);
      return this.log(`assert lastScore ${st.lastScore} in [${step.min ?? '-'}, ${step.max ?? '-'}]`, true, '');
    }
    if (step.what === 'positionActive' || step.what === 'pendingActive' || step.what === 'stopLossRequested') {
      if (!pid) throw new Error('assert needs a positionId');
      const st = await this.positionState(pid);
      const key = step.what === 'positionActive' ? 'active' : step.what;
      if (st[key] !== step.value) return fail(`${step.what} = ${st[key]}, expected ${step.value}`);
      return this.log(`assert ${step.what} = ${step.value}`, true, '');
    }
    if (step.what === 'walletMusdDelta') {
      const now = await this.walletMusd();
      const delta = now - (this.ctx.startWalletMusd ?? now);
      if (delta < (step.min || 0)) return fail(`wallet mUSD delta ${delta} < ${step.min}`);
      return this.log(`assert wallet mUSD +${delta}`, true, '');
    }
    if (step.what === 'v3StopLossCountDelta') {
      const st = await this.v3State();
      const delta = st.stopLossCount - (this.ctx.startStopLossCount ?? st.stopLossCount);
      if (delta < (step.min || 0)) return fail(`stopLossCount delta ${delta} < ${step.min}`);
      return this.log(`assert stopLossCount +${delta}`, true, '');
    }
    if (step.what === 'agentOutcome') {
      const got = this.ctx.agentResult?.outcome;
      if (got !== step.value) return fail(`agent outcome ${got}, expected ${step.value}`);
      return this.log(`assert agent outcome ${step.value}`, true, '');
    }
    throw new Error(`unknown assert: ${step.what}`);
  }

  // ---------- main ----------

  async run(scenario) {
    console.log(`\n=== Scenario: ${scenario.name} (${this.mode}) ===`);
    console.log(scenario.description);
    this.ctx.startV3 = null;
    try {
      if (this.mode === 'fork') {
        await this.startForks();
      } else {
        this.lasnaRpc = this.lasnaRpc || RPCS.lasna[0];
        this.baseRpc = this.baseRpc || RPCS.base[1]; // sepolia.base.org (cast-friendly)
        if (this.observeMs === 8000) this.observeMs = 60000; // live: full observation window
        const funds = await this.fundsCheck(scenario);
        this.ctx.funds = funds;
      }
      const st0 = await this.v3State();
      this.ctx.startStopLossCount = st0.stopLossCount;
      this.ctx.startWalletMusd = await this.walletMusd();
      for (const step of scenario.steps) {
        await this.runStep(step);
      }
      console.log(`\nSCENARIO ${scenario.name}: PASS (${this.steps.filter((s) => s.ok).length}/${this.steps.length} steps)`);
      return { scenario: scenario.name, mode: this.mode, passed: true, steps: this.steps, positionId: this.ctx.positionId, funds: this.ctx.funds || null };
    } catch (e) {
      console.log(`\nSCENARIO ${scenario.name}: FAIL — ${e.message}`);
      return { scenario: scenario.name, mode: this.mode, passed: false, error: e.message, steps: this.steps, positionId: this.ctx.positionId };
    } finally {
      await this.stopForks();
    }
  }
}

/** Load a scenario by name from scenarios/. */
export async function loadScenario(name) {
  const mod = await import(`./scenarios/${name}.mjs`);
  return mod.default;
}

/** Run one scenario end-to-end (used by run.mjs and test-driver.mjs). */
export async function runScenario(name, opts = {}) {
  const scenario = typeof name === 'string' ? await loadScenario(name) : name;
  const driver = new Driver(opts);
  return driver.run(scenario);
}
