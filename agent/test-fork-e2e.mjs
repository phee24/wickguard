// Fork E2E test for the WickGuard AI agent (Day 4).
// Forks live Lasna state with anvil, impersonates the system contract to
// craft react() calls that create REAL pending reviews, then runs the agent
// against the fork for both branches (HOLD -> dismiss, EXECUTE -> confirm)
// and verifies the on-chain effects. No live funds move; nothing is
// broadcast to a real chain.
//
// Run: node test-fork-e2e.mjs
// Requires: anvil + cast in ~/.foundry/bin, network access for the fork.
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const execFileAsync = promisify(execFile);
const CAST = path.join(os.homedir(), '.foundry', 'bin', 'cast');
const ANVIL = path.join(os.homedir(), '.foundry', 'bin', 'anvil');
const FORK_URL = 'https://lasna-rpc.rnk.dev/';
const FORK_PORT = 8545;
const FORK_RPC = `http://127.0.0.1:${FORK_PORT}`;
const BASE_RPC = 'https://base-sepolia-rpc.publicnode.com';
const V3 = '0x3810F6b1D76176Bc2F6Fd83457923BEB506C7904';
const FEED = '0xd82e6c6bD9A509426a469980a50262FE59A00Fd3';
const VAULT = '0x3EF0Ac5944d7765f1d3E4Fe6251f1d7A0AaEc079';
const SYSTEM = '0x8888888888888888888888888888888888888888';
const WALLET = '0x0182caaCB8942d09Ed549D92D8e93cF70a2C94a8';
const HERE = new URL('.', import.meta.url).pathname;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`);
  if (!cond) failures++;
}

async function rpc(url, method, params) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'WickGuardForkTest/1.0' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const j = await res.json();
  if (j.error) throw new Error(`${method}: ${JSON.stringify(j.error)}`);
  return j.result;
}
const toHex = (n) => '0x' + BigInt(n).toString(16);
async function cast(...args) {
  const { stdout } = await execFileAsync(CAST, args, { timeout: 120000 });
  return stdout.trim();
}
async function castCallFork(to, data) {
  const out = await cast('call', to, data, '--rpc-url', FORK_RPC);
  return out;
}
const topic = async (sig) => (await cast('keccak', sig)).trim();
const E18 = (n) => (BigInt(n) * 10n ** 18n).toString();

let anvilProc = null;
async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wickguard-day4-'));
  const logPath = path.join(tmp, 'decisions.jsonl');
  const statePath = path.join(tmp, 'state.json');

  // 1. Fork Lasna at a recent block.
  const latest = Number(BigInt(await rpc(FORK_URL, 'eth_blockNumber', [])));
  const forkBlock = latest - 3;
  console.log(`forking Lasna @ ${forkBlock} (latest ${latest})`);
  anvilProc = spawn(
    ANVIL,
    ['--fork-url', FORK_URL, '--fork-block-number', String(forkBlock), '--port', String(FORK_PORT), '--silent'],
    { stdio: 'ignore', env: { ...process.env } },
  );
  try {
    for (let i = 0; i < 60; i++) {
      try {
        await rpc(FORK_RPC, 'eth_blockNumber', []);
        break;
      } catch {
        await sleep(1000);
      }
      if (i === 59) throw new Error('anvil fork did not come up');
    }
    console.log('anvil fork up');

    // 2. Impersonate the system contract + fund it (in case anvil checks balance).
    await rpc(FORK_RPC, 'anvil_impersonateAccount', [SYSTEM]);
    await rpc(FORK_RPC, 'anvil_setBalance', [SYSTEM, '0x8ac7230489e80000']); // 10 ETH

    const topicPrice = await topic('PriceUpdated(uint256,uint256,uint256)');
    const topicPos = await topic('PositionOpened(bytes32,address,uint256,uint256)');
    const topicDecision = await topic('DecisionRequested(bytes32,uint256,uint256,int256,uint256,uint256)');
    const topicDismissed = await topic('DecisionDismissed(bytes32,uint256)');
    const topicConfirmed = await topic('DecisionConfirmed(bytes32,uint256)');
    const topicStopReq = await topic('StopLossRequested(bytes32,uint256,int256)');
    const ts = Math.floor(Date.now() / 1000);

    async function reactCall({ contract, topic0, topic1 = 0, topic2 = 0, data, opCode }) {
      const tuple =
        `(84532,${contract},${topic0},${topic1},${topic2},0,${data},${forkBlock},${opCode},0,0,0)`;
      await execFileAsync(
        CAST,
        [
          'send', V3,
          'react((uint256,address,uint256,uint256,uint256,uint256,bytes,uint256,uint256,uint256,uint256,uint256))',
          tuple,
          '--rpc-url', FORK_RPC,
          '--unlocked', '--from', SYSTEM,
          '--gas-limit', '1000000',
          '--gas-price', '120000000000',
        ],
        { timeout: 120000 },
      );
    }
    const priceData = async (price, prev) =>
      (await cast('abi-encode', 'f(uint256,uint256,uint256)', E18(price), E18(prev), String(ts))).trim();
    const posData = async (amount, price) =>
      (await cast('abi-encode', 'f(uint256,uint256)', E18(amount), E18(price))).trim();

    async function makeReview(positionId) {
      await reactCall({
        contract: VAULT, topic0: topicPos, topic1: positionId, topic2: WALLET,
        data: await posData(100, 100), opCode: 3,
      });
      await reactCall({
        contract: FEED, topic0: topicPrice,
        data: await priceData(100, 60), opCode: 1, // restore $100
      });
      await reactCall({
        contract: FEED, topic0: topicPrice,
        data: await priceData(75, 100), opCode: 1, // wick -25%
      });
      const logs = await rpc(FORK_RPC, 'eth_getLogs', [
        { fromBlock: toHex(forkBlock), toBlock: 'latest', address: V3, topics: [topicDecision] },
      ]);
      const mine = logs.filter((l) => l.topics[1].toLowerCase() === positionId.toLowerCase());
      if (mine.length === 0) throw new Error(`no DecisionRequested for ${positionId}`);
      const data = mine[0].data.replace(/^0x/, '');
      const score = Number(BigInt('0x' + data.slice(0, 64)));
      console.log(`  review created for ${positionId.slice(0, 12)}... score=${score}`);
      check('review score is in REVIEW band (550-849)', score >= 550 && score < 850, `(score=${score})`);
      return mine[0];
    }

    async function runAgent(positionId, stubVerdict) {
      const env = {
        ...process.env,
        LASNA_RPC: FORK_RPC,
        BASE_RPC,
        DECISION_MODE: 'stub',
        STUB_VERDICT: stubVerdict,
        OBSERVE_MS: '0',
        LOG_PATH: logPath,
        STATE_PATH: statePath,
      };
      const { stdout, stderr } = await execFileAsync(
        'node',
        [path.join(HERE, 'run-once.mjs'), positionId, '--mode', 'stub', '--observe-ms', '0'],
        { env, timeout: 120000 },
      ).catch((e) => ({ stdout: e.stdout || '', stderr: e.stderr || String(e) }));
      console.log('  agent out:', (stdout + stderr).trim().split('\n').slice(-4).join(' | '));
      const start = stdout.indexOf('{');
      const end = stdout.lastIndexOf('}');
      return start >= 0 && end > start ? JSON.parse(stdout.slice(start, end + 1)) : {};
    }
    const hasLog = async (topic0, positionId) => {
      const logs = await rpc(FORK_RPC, 'eth_getLogs', [
        { fromBlock: toHex(forkBlock), toBlock: 'latest', address: V3, topics: [topic0] },
      ]);
      return logs.some((l) => (l.topics[1] || '').toLowerCase() === positionId.toLowerCase());
    };

    // 3. Branch A: HOLD -> dismissDecision.
    const P1 = '0x1111111111111111111111111111111111111111111111111111111111111111';
    await makeReview(P1);
    const r1 = await runAgent(P1, 'HOLD');
    check('HOLD run outcome is DISMISSED', r1.outcome === 'DISMISSED', JSON.stringify(r1));
    check('HOLD run used stub engine', r1.engine === 'stub', r1.engine);
    check('HOLD run produced an exec tx', !!r1.execTx, r1.execTx || '');
    const pend1 = await castCallFork(V3, '0x893a2365' + P1.slice(2));
    check('after dismiss: pendingActive is false', BigInt(pend1) === 0n);
    const cd1 = await castCallFork(V3, '0x3e6f58ab' + P1.slice(2));
    check('after dismiss: 1h cooldown is set', BigInt(cd1) > 0n);
    check('DecisionDismissed event emitted on fork', await hasLog(topicDismissed, P1));

    // 4. Branch B: EXECUTE -> confirmStopLoss.
    const P2 = '0x2222222222222222222222222222222222222222222222222222222222222222';
    await makeReview(P2);
    const r2 = await runAgent(P2, 'EXECUTE');
    check('EXECUTE run outcome is CONFIRMED', r2.outcome === 'CONFIRMED', JSON.stringify(r2));
    check('EXECUTE run produced an exec tx', !!r2.execTx, r2.execTx || '');
    const sl2 = await castCallFork(V3, '0xbccc665f' + P2.slice(2));
    check('after confirm: stopLossRequested is true', BigInt(sl2) === 1n);
    const pend2 = await castCallFork(V3, '0x893a2365' + P2.slice(2));
    check('after confirm: pendingActive is false', BigInt(pend2) === 0n);
    check('DecisionConfirmed event emitted on fork', await hasLog(topicConfirmed, P2));
    check('StopLossRequested event emitted on fork', await hasLog(topicStopReq, P2));

    // 5. Decision log was written (2 entries, no secrets).
    if (!fs.existsSync(logPath)) {
      check('decisions.jsonl exists', false, 'agent never wrote the log');
    } else {
      const lines = fs.readFileSync(logPath, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    check('decisions.jsonl has 2 entries', lines.length === 2, `got ${lines.length}`);
    const stripped = lines
      .map((l) => {
        const c = { ...l };
        delete c.execTx;
        delete c.eventTx;
        delete c.positionId;
        return JSON.stringify(c);
      })
      .join(' ');
    check(
      'log contains no 64-hex secrets outside tx/position fields',
      !/0x[0-9a-fA-F]{64}/.test(stripped) && !stripped.includes('private_key'),
    );
    console.log('  log entries:', lines.map((l) => `${l.outcome}/${l.engine}`).join(', '));
    }
  } finally {
    if (anvilProc) anvilProc.kill('SIGTERM');
  }

  console.log(failures === 0 ? '\nFORK E2E: ALL PASS' : `\nFORK E2E: ${failures} FAILURES`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('FORK E2E ERROR:', e.message);
  if (anvilProc) anvilProc.kill('SIGTERM');
  process.exit(1);
});
