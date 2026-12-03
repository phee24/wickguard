// WickGuard dashboard — HTML renderer (Day 5).
// Reads state.json (produced by collect.mjs) + the agent decision log and
// generates a self-contained index.html: no external assets, no CDN, the
// data is embedded as JSON so the file works opened directly from disk.
// Re-run collect.mjs + render.mjs to refresh.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const STATE_PATH = path.join(here, 'state.json');
const OUT_PATH = path.join(here, 'index.html');

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const short = (h) => (h && h.length > 18 ? `${h.slice(0, 10)}…${h.slice(-4)}` : h || '—');
const fmtUsd = (n) => (n === undefined || n === null ? '—' : `$${Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}`);
const fmtNum = (n, d = 4) => (n === undefined || n === null ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d }));

function bandClass(band) {
  return band === 'HARD' ? 'band-hard' : band === 'REVIEW' ? 'band-review' : 'band-ignore';
}

function priceChart(points) {
  if (!points || points.length < 2) return '<p class="muted">Belum cukup data harga (butuh ≥2 event PriceUpdated).</p>';
  const w = 720, h = 180, pad = 12;
  const xs = points.map((_, i) => i);
  const ys = points.map((p) => p.priceUsd);
  const min = Math.min(...ys), max = Math.max(...ys);
  const span = max - min || 1;
  const px = (i) => pad + (i / (points.length - 1)) * (w - 2 * pad);
  const py = (v) => h - pad - ((v - min) / span) * (h - 2 * pad);
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${px(i).toFixed(1)},${py(p.priceUsd).toFixed(1)}`).join(' ');
  const dots = points.map((p, i) => `<circle cx="${px(i).toFixed(1)}" cy="${py(p.priceUsd).toFixed(1)}" r="4" fill="#f59e0b"><title>$${p.priceUsd} @ block ${p.blockNumber}</title></circle>`).join('');
  const labels = points.map((p, i) => `<text x="${px(i).toFixed(1)}" y="${(py(p.priceUsd) - 8).toFixed(1)}" class="chart-label" text-anchor="middle">$${p.priceUsd}</text>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" class="chart"><path d="${line}" fill="none" stroke="#38bdf8" stroke-width="2"/>${dots}${labels}</svg>
  <p class="muted">Rentang harga $${min}–$${max} · ${points.length} event PriceUpdated terakhir (dari blok ${points[0].blockNumber}).</p>`;
}

export function render(state) {
  const v3 = state.v3 || {};
  const feed = state.feed || {};
  const vault = state.vault || {};
  const wallet = state.wallet || {};
  const decisions = state.decisions || [];
  const positions = state.positions || [];
  const reviews = state.reviews || [];

  const posRows = positions.map((p) => `<tr>
    <td><a href="https://sepolia.basescan.org/address/${esc(p.positionId)}" target="_blank" rel="noopener">${esc(short(p.positionId))}</a></td>
    <td>${fmtNum(p.amountAsset, 0)} MOCK</td>
    <td>${fmtUsd(p.valueUsd)}</td>
    <td>${p.active ? '<span class="ok">aktif</span>' : '<span class="muted">tertutup</span>'}</td>
    <td>${p.pendingActive ? '<span class="warn">review pending</span>' : '—'}</td>
    <td>${p.stopLossRequested ? 'ya' : '—'}</td>
  </tr>`).join('') || '<tr><td colspan="6" class="muted">Belum ada posisi terlacak.</td></tr>';

  const decRows = decisions.slice(-20).reverse().map((d) => `<tr>
    <td>${esc((d.ts || '').replace('T', ' ').slice(0, 19))}</td>
    <td>${esc(short(d.positionId))}</td>
    <td><strong>${esc(d.outcome || '')}</strong></td>
    <td>${esc(d.verdict || '—')}</td>
    <td>${esc(d.engine || '—')}</td>
    <td>${esc(d.score ?? '—')}</td>
    <td class="reason">${esc((d.reason || '').slice(0, 90))}</td>
    <td>${d.execTx ? `<a href="https://lasna.reactscan.net/tx/${esc(d.execTx)}" target="_blank" rel="noopener">${esc(short(d.execTx))}</a>` : '—'}</td>
  </tr>`).join('') || '<tr><td colspan="8" class="muted">Belum ada keputusan agen (decisions.jsonl kosong — agen belum pernah mengeksekusi live).</td></tr>';

  const revRows = reviews.map((r) => `<tr>
    <td>${esc(short(r.positionId))}</td>
    <td><strong>${r.score}</strong></td>
    <td>${r.drawdownBps} bps</td>
    <td>${r.stepChangeBps} bps</td>
    <td>${r.volatilityBps} bps</td>
    <td>${r.blockNumber}</td>
    <td><a href="https://lasna.reactscan.net/tx/${esc(r.txHash)}" target="_blank" rel="noopener">${esc(short(r.txHash))}</a></td>
  </tr>`).join('') || '<tr><td colspan="7" class="muted">Tidak ada DecisionRequested dalam 20.000 blok terakhir.</td></tr>';

  const errors = (state.errors || []).map((e) => `<li><code>${esc(e.where)}</code>: ${esc(e.error)}</li>`).join('');

  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>WickGuard — Dashboard (Lasna + Base Sepolia)</title>
<style>
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #0b1220; color: #e2e8f0; margin: 0; padding: 24px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  h2 { font-size: 16px; margin: 28px 0 10px; color: #7dd3fc; }
  .muted { color: #94a3b8; font-size: 13px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-top: 16px; }
  .card { background: #111c33; border: 1px solid #1e3a5f; border-radius: 10px; padding: 14px; }
  .card .label { font-size: 12px; color: #94a3b8; text-transform: uppercase; letter-spacing: .04em; }
  .card .value { font-size: 26px; font-weight: 700; margin-top: 4px; }
  .card .sub { font-size: 12px; color: #94a3b8; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 7px 8px; border-bottom: 1px solid #1e3a5f; vertical-align: top; }
  th { color: #94a3b8; font-weight: 600; }
  a { color: #7dd3fc; }
  .ok { color: #4ade80; } .warn { color: #facc15; }
  .band-hard { background: #7f1d1d; color: #fecaca; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 700; }
  .band-review { background: #713f12; color: #fde68a; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 700; }
  .band-ignore { background: #1e293b; color: #94a3b8; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 700; }
  .chart { width: 100%; max-width: 760px; background: #0f172a; border: 1px solid #1e3a5f; border-radius: 10px; }
  .chart-label { fill: #cbd5e1; font-size: 11px; }
  .reason { max-width: 280px; }
  code { font-size: 12px; }
  .addr { font-family: ui-monospace, monospace; font-size: 12px; word-break: break-all; }
</style>
</head>
<body>
<h1>WickGuard — AI-Gated Stop-Loss Sentinel</h1>
<p class="muted">Reactive Meets AI · Lasna (reactive) + Base Sepolia (origin/destination) · Data live dari chain, dikumpulkan ${esc(state.collectedAt)} · Blok Lasna ${state.chains?.lasna?.blockNumber ?? '—'} · Blok Base Sepolia ${state.chains?.base?.blockNumber ?? '—'}</p>

<h2>Neural network on-chain (V3)</h2>
<div class="grid">
  <div class="card"><div class="label">Skor risiko terakhir</div><div class="value">${v3.lastScore ?? '—'}</div><div class="sub"><span class="${bandClass(v3.band)}">${esc(v3.band || '—')}</span> · ambang HARD ≥850, REVIEW 550–849</div></div>
  <div class="card"><div class="label">Harga terakhir</div><div class="value">${fmtUsd(v3.lastPriceUsd)}</div><div class="sub">high-water ${fmtUsd(v3.highWaterUsd)}</div></div>
  <div class="card"><div class="label">Drawdown / volatilitas</div><div class="value">${fmtNum(v3.drawdownBps, 0)} <span style="font-size:14px">bps</span></div><div class="sub">volatilitas ${fmtNum(v3.volatilityBps, 0)} bps · recovery ${fmtNum(v3.recoveryBps, 0)} bps</div></div>
  <div class="card"><div class="label">React</div><div class="value">${v3.reactCount ?? '—'}</div><div class="sub">stop-loss ${v3.stopLossCount ?? '—'} · review ${v3.reviewCount ?? '—'} · posisi terlacak ${v3.trackedCount ?? '—'}</div></div>
  <div class="card"><div class="label">Saldo V3</div><div class="value">${fmtNum(v3.balanceLreact)} <span style="font-size:14px">lREACT</span></div><div class="sub">debt ${fmtNum(v3.debtLreact)} lREACT ${v3.debtLreact === 0 ? '· <span class="ok">sehat</span>' : '· <span class="warn">ADA DEBT</span>'}</div></div>
  <div class="card"><div class="label">Harga feed (Base Sepolia)</div><div class="value">${fmtUsd(feed.priceUsd)}</div><div class="sub">sebelumnya ${fmtUsd(feed.prevPriceUsd)} · update ${esc((feed.updatedAtIso || '').replace('T', ' ').slice(0, 19))}</div></div>
</div>

<h2>Jalur harga (PriceUpdated)</h2>
${priceChart(state.pricePath)}

<h2>Posisi di GuardedVault</h2>
<table><thead><tr><th>Position ID</th><th>Jumlah</th><th>Nilai saat ini</th><th>Status</th><th>Review</th><th>Stop-loss diminta</th></tr></thead><tbody>${posRows}</tbody></table>
<p class="muted">Vault: ${fmtNum(vault.musd, 0)} mUSD · ${fmtNum(vault.mock, 0)} MOCK · ${fmtNum(vault.eth, 6)} ETH · ${vault.positionCounter ?? '—'} posisi dibuka total. Wallet proyek: ${fmtNum(wallet.lreact)} lREACT · ${fmtNum(wallet.baseEth, 6)} ETH · ${fmtNum(wallet.mock, 0)} MOCK · ${fmtNum(wallet.musd, 0)} mUSD.</p>

<h2>Review terakhir (DecisionRequested, Lasna)</h2>
<table><thead><tr><th>Position ID</th><th>Skor</th><th>Drawdown</th><th>Step</th><th>Volatilitas</th><th>Blok</th><th>Tx react</th></tr></thead><tbody>${revRows}</tbody></table>

<h2>Log keputusan agen AI</h2>
<table><thead><tr><th>Waktu (UTC)</th><th>Position ID</th><th>Outcome</th><th>Verdict</th><th>Engine</th><th>Skor</th><th>Alasan</th><th>Tx eksekusi</th></tr></thead><tbody>${decRows}</tbody></table>

<h2>Alamat kontrak</h2>
<p class="addr">
V3 (Lasna): <a href="https://lasna.reactscan.net/address/${esc(state.addresses.v3)}" target="_blank" rel="noopener">${esc(state.addresses.v3)}</a><br>
GuardedVault (Base Sepolia): <a href="https://sepolia.basescan.org/address/${esc(state.addresses.vault)}" target="_blank" rel="noopener">${esc(state.addresses.vault)}</a><br>
PriceFeed (Base Sepolia): <a href="https://sepolia.basescan.org/address/${esc(state.addresses.feed)}" target="_blank" rel="noopener">${esc(state.addresses.feed)}</a><br>
MOCK: <a href="https://sepolia.basescan.org/address/${esc(state.addresses.mock)}" target="_blank" rel="noopener">${esc(state.addresses.mock)}</a> · mUSD: <a href="https://sepolia.basescan.org/address/${esc(state.addresses.musd)}" target="_blank" rel="noopener">${esc(state.addresses.musd)}</a><br>
Agen (wallet proyek): <a href="https://lasna.reactscan.net/address/${esc(state.addresses.wallet)}" target="_blank" rel="noopener">${esc(state.addresses.wallet)}</a>
</p>
${errors ? `<h2>Error saat pengumpulan data</h2><ul>${errors}</ul>` : '<p class="muted">Semua pembacaan chain berhasil (0 error).</p>'}
<p class="muted">Dibuat oleh <code>dashboard/render.mjs</code> dari <code>state.json</code> — jalankan ulang <code>node collect.mjs &amp;&amp; node render.mjs</code> untuk memperbarui. Semua angka dibaca live dari chain, bukan hardcode.</p>
</body>
</html>`;
}

import { pathToFileURL } from 'node:url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const state = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
  fs.writeFileSync(OUT_PATH, render(state));
  console.log(`dashboard written to ${OUT_PATH}`);
}
