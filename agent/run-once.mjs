// CLI: process one DecisionRequested review once.
// Usage:
//   node run-once.mjs <positionId> [--mode auto|llm|stub] [--observe-ms N] [--lookback N]
//   node run-once.mjs --latest [--mode ...]   (process the most recent review)
// Env: LASNA_RPC, BASE_RPC, ANTHROPIC_API_KEY, DECISION_MODE, STUB_VERDICT, OBSERVE_MS.
import { runOnce, getDecisionLogs, latestBlock, decodeDecisionRequested, processLog } from './agent.mjs';

const args = process.argv.slice(2);
const opts = {};
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--mode') opts.mode = args[++i];
  else if (args[i] === '--observe-ms') opts.observeMs = Number(args[++i]);
  else if (args[i] === '--lookback') opts.lookbackBlocks = Number(args[++i]);
  else if (args[i] === '--latest') opts.latest = true;
  else if (!args[i].startsWith('--')) opts.positionId = args[i];
}

try {
  let result;
  if (opts.latest) {
    const latest = await latestBlock(process.env.LASNA_RPC || 'https://lasna-rpc.rnk.dev/');
    const logs = await getDecisionLogs(Math.max(0, latest - (opts.lookbackBlocks || 20000)), latest);
    if (logs.length === 0) {
      console.log('no DecisionRequested logs in range');
      process.exit(0);
    }
    const log = logs[logs.length - 1];
    console.log('latest review:', decodeDecisionRequested(log));
    result = await processLog(log, opts);
  } else {
    if (!opts.positionId) throw new Error('usage: node run-once.mjs <positionId> [--mode auto|llm|stub] [--observe-ms N]');
    result = await runOnce(opts.positionId, opts);
  }
  console.log(JSON.stringify(result, null, 2));
} catch (e) {
  console.error('ERROR:', e.message);
  process.exit(1);
}
