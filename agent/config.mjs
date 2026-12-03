// WickGuard AI agent — shared config (Day 4).
// All values are testnet-only. No secrets live in this file: the Claude key
// comes from env (ANTHROPIC_API_KEY) and the project keypair from the
// mode-600 file in hidden/ (read at runtime, never logged).
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(here, '..');
export const AGENT_DIR = here;

export const CONFIG = {
  // Chains
  lasnaRpc: process.env.LASNA_RPC || 'https://lasna-rpc.rnk.dev/',
  // sepolia.base.org returned HTTP 403 on eth_getLogs for some clients
  // (DAY-3-LIVE incident 4); publicnode works for logs and calls.
  baseRpc: process.env.BASE_RPC || 'https://base-sepolia-rpc.publicnode.com',
  lasnaChainId: 5318007,
  baseChainId: 84532,

  // Contracts (live, verified Day 1-3)
  v3: (process.env.V3_ADDRESS || '0x3810F6b1D76176Bc2F6Fd83457923BEB506C7904').toLowerCase(),
  vault: (process.env.VAULT_ADDRESS || '0x3EF0Ac5944d7765f1d3E4Fe6251f1d7A0AaEc079').toLowerCase(),
  feed: (process.env.FEED_ADDRESS || '0xd82e6c6bD9A509426a469980a50262FE59A00Fd3').toLowerCase(),

  // Agent wallet (project wallet; also the V3 `agent` on-chain)
  keypairPath:
    process.env.WICKGUARD_KEYPAIR ||
    path.join(PROJECT_ROOT, 'hidden', 'wickguard-keypair.json'),

  // Listener
  pollMs: Number(process.env.POLL_MS || 5000),
  confirmBlocks: 2, // only act on logs at least this deep
  statePath: process.env.STATE_PATH || path.join(AGENT_DIR, 'state.json'),
  logPath: process.env.LOG_PATH || path.join(AGENT_DIR, 'decisions.jsonl'),

  // Observation window after a DecisionRequested: watch the Base Sepolia
  // price before deciding. A wick only reveals itself by recovering; at
  // event time recoveryBps is always 0, so deciding instantly cannot tell
  // wick from crash. Default 60s; 0 = decide immediately (tests only).
  observeMs: Number(process.env.OBSERVE_MS || 60000),
  observePollMs: Number(process.env.OBSERVE_POLL_MS || 5000),

  // Execution (Lasna base fee is 100 gwei — Day 3 incident)
  gasPriceGwei: Number(process.env.GAS_PRICE_GWEI || 120),
  priorityGasPriceGwei: Number(process.env.PRIORITY_GAS_PRICE_GWEI || 10),
  gasLimit: Number(process.env.TX_GAS_LIMIT || 300000), // confirm/dismiss use ~150-200k; 300k keeps max cost (300k x 120 gwei = 0.036 lREACT) inside the wallet balance

  // Decision engine
  decisionMode: process.env.DECISION_MODE || 'auto', // auto | llm | stub
  claudeModel: process.env.CLAUDE_MODEL || 'claude-sonnet-4-5',
  claudeApiUrl: 'https://api.anthropic.com/v1/messages',
  claudeMaxTokens: 300,
  // Test-only override for the stub engine: force EXECUTE or HOLD.
  stubVerdict: process.env.STUB_VERDICT || null,

  castBin:
    process.env.CAST_BIN ||
    path.join(process.env.HOME || '~', '.foundry', 'bin', 'cast'),
};

export const DECISION_REQUESTED_TOPIC0 =
  '0x498f0352d01ffdba78cdf1cf0f65f1514180fb02959d169042b4860d80cd8cb9'; // keccak256("DecisionRequested(bytes32,uint256,uint256,int256,uint256,uint256)")
