// WickGuard driver — fork test (Day 5).
// Runs both scenarios (wick + crash) in fork mode (two anvil forks seeded
// from live state) and asserts the on-chain outcomes. No live funds move;
// nothing is broadcast to a real chain; the project keypair is never read.
//
// Run: node test-driver.mjs
import { runScenario } from './drive.mjs';

let failures = 0;
function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`);
  if (!cond) failures++;
}

const wick = await runScenario('wick', { mode: 'fork', agentMode: 'stub', observeMs: 8000 });
check('wick scenario passes end-to-end (fork)', wick.passed, wick.error || '');
check('wick produced a positionId', !!wick.positionId, wick.positionId || '');
check('wick ran all steps ok', wick.steps.length > 0 && wick.steps.every((s) => s.ok), `${wick.steps.filter((s) => s.ok).length}/${wick.steps.length}`);

const crash = await runScenario('crash', { mode: 'fork', agentMode: 'stub' });
check('crash scenario passes end-to-end (fork)', crash.passed, crash.error || '');
check('crash produced a positionId', !!crash.positionId, crash.positionId || '');
check('crash ran all steps ok', crash.steps.length > 0 && crash.steps.every((s) => s.ok), `${crash.steps.filter((s) => s.ok).length}/${crash.steps.length}`);

console.log(failures === 0 ? '\nDRIVER FORK TEST: ALL PASS' : `\nDRIVER FORK TEST: ${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
