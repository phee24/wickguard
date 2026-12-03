// WickGuard scenario driver — CLI (Day 5).
// Usage:
//   node run.mjs wick                      # fork mode (default, safe)
//   node run.mjs crash                     # fork mode
//   node run.mjs wick --mode live          # LIVE testnets (funds pre-check, aborts if short)
//   node run.mjs wick --mode live --topup 0.02   # top up V3 first (explicit, from wallet)
//   node run.mjs wick --agent-mode llm     # use the real Claude path (needs ANTHROPIC_API_KEY)
//   node run.mjs wick --observe-ms 60000  # observation window for the agent step
//
// Fork mode never touches live funds and never needs the project keypair.
// Live mode only ever uses the project wallet on testnets.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runScenario } from './drive.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

const args = process.argv.slice(2);
const name = args.find((a) => !a.startsWith('--'));
if (!name) {
  console.error('usage: node run.mjs <wick|crash> [--mode fork|live] [--agent-mode stub|llm|auto] [--observe-ms N] [--topup <lreact>]');
  process.exit(2);
}
const opt = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : null;
};
const opts = {
  mode: opt('--mode') || 'fork',
  agentMode: opt('--agent-mode') || 'stub',
  observeMs: opt('--observe-ms') ? Number(opt('--observe-ms')) : undefined,
  topupLreact: opt('--topup') ? Number(opt('--topup')) : 0,
};
if (!['fork', 'live'].includes(opts.mode)) {
  console.error(`unknown mode: ${opts.mode}`);
  process.exit(2);
}
if (opts.mode === 'live') {
  console.log('!!! LIVE MODE: transaksi nyata di testnet (Lasna + Base Sepolia), dana proyek dipakai.');
  console.log('    Funds pre-check berjalan dulu; dibatalkan bila dana tidak cukup.');
}

const result = await runScenario(name, opts);
const runsDir = path.join(here, 'runs');
fs.mkdirSync(runsDir, { recursive: true });
const outPath = path.join(runsDir, `${name}-${opts.mode}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.writeFileSync(outPath, JSON.stringify({ ...result, at: new Date().toISOString() }, null, 2));
console.log(`\nrun report: ${outPath}`);
console.log(JSON.stringify({ scenario: result.scenario, mode: result.mode, passed: result.passed, positionId: result.positionId || null }, null, 2));
process.exit(result.passed ? 0 : 1);
