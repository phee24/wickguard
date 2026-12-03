// WickGuard AI agent — decision engine (Day 4).
// Two engines share one policy:
//   * LLM (Claude Messages API) — the live path. Used when DECISION_MODE is
//     llm/auto AND ANTHROPIC_API_KEY is present in env.
//   * Stub — deterministic, rule-based mirror of the same policy. Used for
//     local tests and whenever no key is available. NEVER presented as an
//     LLM judgement: every decision log records which engine produced it.
//
// Policy (PLAN.md §4.1, §4.5.6 — conservative): EXECUTE only when the crash
// continuing is confirmed by observed data. When in doubt, HOLD: the HARD
// band bypasses the agent entirely, so a borderline crash still executes
// on-chain if it deepens; a wrong EXECUTE realises the loss WickGuard
// exists to avoid, a wrong HOLD only delays.

export const SYSTEM_PROMPT = `You are the WickGuard risk analyst. A reactive contract on Lasna testnet flagged a position for review (score 550-849: ambiguous, neither a clear crash nor a clear dip). Decide whether to EXECUTE the stop-loss now or HOLD the position.

Rules:
- EXECUTE only if the observed data confirms the crash is continuing: price fell further after the review event, recovery from the event low is weak (<5%), and the drawdown is still deep.
- HOLD if the price recovered meaningfully from the event low (>=10% bounce), or is recovering toward the high-water mark, or the move looks like a transient wick (sharp drop followed by a bounce).
- When the evidence is genuinely ambiguous, HOLD. A hard crash is handled by the on-chain HARD band without you; your job is to avoid selling into a wick.
- Answer with exactly one JSON object, no other text: {"verdict": "EXECUTE" | "HOLD", "reason": "<one sentence, max 200 chars>"}`;

/**
 * Build the LLM prompt payload from a decision context.
 * Context shape (see agent.mjs buildContext):
 * { positionId, score, drawdownBps, stepChangeBps, volatilityBps,
 *   recoveryBpsAtEvent, eventPrice, eventLow, highWater, pricePath: [{t, price}],
 *   observedRecoveryBps, observedDrawdownBps, currentPrice,
 *   position: { owner, amountAsset, active, valueUsd }, vault: { stableBalance } }
 */
export function buildPrompt(ctx) {
  const path = (ctx.pricePath || [])
    .map((p) => `${p.priceUsd}`)
    .join(' -> ');
  const user = JSON.stringify(
    {
      positionId: ctx.positionId,
      onChainScore: ctx.score,
      featuresAtEvent: {
        drawdownBps: ctx.drawdownBps,
        stepChangeBps: ctx.stepChangeBps,
        volatilityBps: ctx.volatilityBps,
        recoveryBps: ctx.recoveryBpsAtEvent,
      },
      eventPriceUsd: ctx.eventPriceUsd,
      highWaterUsd: ctx.highWaterUsd,
      observedPricePathUsd: path,
      currentPriceUsd: ctx.currentPriceUsd,
      observedRecoveryBps: ctx.observedRecoveryBps,
      observedDrawdownBps: ctx.observedDrawdownBps,
      position: ctx.position,
      vaultStableBalance: ctx.vaultStableBalance,
    },
    null,
    2,
  );
  return { system: SYSTEM_PROMPT, user };
}

/** Strict verdict parser: only {"verdict":"EXECUTE"|"HOLD","reason":"..."} passes. */
export function parseVerdict(text) {
  if (typeof text !== 'string') throw new Error('verdict is not text');
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error(`no JSON object in LLM output: ${text.slice(0, 120)}`);
  let obj;
  try {
    obj = JSON.parse(m[0]);
  } catch (e) {
    throw new Error(`LLM output is not valid JSON: ${text.slice(0, 120)}`);
  }
  if (obj.verdict !== 'EXECUTE' && obj.verdict !== 'HOLD') {
    throw new Error(`unknown verdict: ${JSON.stringify(obj.verdict)}`);
  }
  if (typeof obj.reason !== 'string' || obj.reason.length === 0) {
    throw new Error('verdict has no reason string');
  }
  return { verdict: obj.verdict, reason: obj.reason.slice(0, 200) };
}

/**
 * Call Claude (Anthropic Messages API). Key comes ONLY from env
 * (ANTHROPIC_API_KEY); the value is never logged or returned.
 * Throws on missing key, non-200, or unparsable verdict.
 */
export async function decideLLM(ctx, { apiKey, model, apiUrl, maxTokens }) {
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set in env');
  const { system, user } = buildPrompt(ctx);
  const res = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: user }],
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Claude API HTTP ${res.status}: ${body.slice(0, 200)}`);
  }
  const data = await res.json();
  const text = (data.content || [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n');
  const { verdict, reason } = parseVerdict(text);
  return { verdict, reason, engine: 'llm', model };
}

/**
 * Deterministic stub mirror of the same policy. Pure function of the
 * observed context — no network, no key. `stubVerdict` forces a branch
 * (tests only).
 */
export function decideStub(ctx, stubVerdict = null) {
  if (stubVerdict === 'EXECUTE' || stubVerdict === 'HOLD') {
    return {
      verdict: stubVerdict,
      reason: `forced by STUB_VERDICT=${stubVerdict} (test override)`,
      engine: 'stub',
    };
  }
  const rec = ctx.observedRecoveryBps ?? 0;
  const dd = ctx.observedDrawdownBps ?? ctx.drawdownBps ?? 0;
  const ddEvent = ctx.drawdownBps ?? 0;
  const score = ctx.score ?? 0;

  // Crash confirmed: drawdown deepened after the event, or stayed deep with
  // almost no bounce and a high score.
  const deepened = dd >= ddEvent + 500;
  const noBounce = rec < 500 && score >= 700 && dd >= 2000;
  if (deepened || noBounce) {
    return {
      verdict: 'EXECUTE',
      reason: deepened
        ? `drawdown deepened ${ddEvent} -> ${dd} bps after review`
        : `no bounce (recovery ${rec} bps) with score ${score} and drawdown ${dd} bps`,
      engine: 'stub',
    };
  }
  // Wick recovered: meaningful bounce from the event low.
  if (rec >= 1000) {
    return {
      verdict: 'HOLD',
      reason: `price recovered ${rec} bps from event low (wick)`,
      engine: 'stub',
    };
  }
  // Ambiguous -> HOLD (conservative default; HARD band still protects).
  return {
    verdict: 'HOLD',
    reason: `ambiguous: recovery ${rec} bps, drawdown ${dd} bps — holding per conservative policy`,
    engine: 'stub',
  };
}
