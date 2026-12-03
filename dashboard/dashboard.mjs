// WickGuard dashboard — CLI text (Day 5).
// Usage: node dashboard.mjs            (collect live + print)
//        node dashboard.mjs --from-file (print from state.json, no RPC)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectState, ADDRESSES } from './collect.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const usd = (n) => (n === undefined || n === null ? '—' : `$${Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}`);
const num = (n, d = 4) => (n === undefined || n === null ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d }));
const short = (h) => (h && h.length > 18 ? `${h.slice(0, 10)}…${h.slice(-4)}` : h || '—');
const bar = (n = 64) => '─'.repeat(n);

function print(state) {
  const v3 = state.v3 || {};
  const feed = state.feed || {};
  const vault = state.vault || {};
  const wallet = state.wallet || {};
  console.log(`\nWickGuard — live dashboard  (${state.collectedAt})`);
  console.log(`Lasna #${state.chains?.lasna?.blockNumber ?? '—'} (${state.chains?.lasna?.rpc ?? '?'})  ·  Base Sepolia #${state.chains?.base?.blockNumber ?? '—'} (${state.chains?.base?.rpc ?? '?'})`);
  console.log(bar());
  console.log(`V3 ${short(ADDRESSES.v3)}   debt ${num(v3.debtLreact)} lREACT   saldo ${num(v3.balanceLreact)} lREACT`);
  console.log(`  skor terakhir ${v3.lastScore ?? '—'} (${v3.band ?? '—'})   harga ${usd(v3.lastPriceUsd)}   high-water ${usd(v3.highWaterUsd)}`);
  console.log(`  drawdown ${num(v3.drawdownBps, 0)} bps   volatilitas ${num(v3.volatilityBps, 0)} bps   recovery ${num(v3.recoveryBps, 0)} bps`);
  console.log(`  react ${v3.reactCount ?? '—'}   stop-loss ${v3.stopLossCount ?? '—'}   review ${v3.reviewCount ?? '—'}   posisi terlacak ${v3.trackedCount ?? '—'}   jendela ${v3.windowCount ?? '—'}/16`);
  console.log(`Feed ${short(ADDRESSES.feed)}: ${usd(feed.priceUsd)} (sebelumnya ${usd(feed.prevPriceUsd)}, ${feed.updatedAtIso || '—'})`);
  console.log(bar());
  console.log(`Vault ${short(ADDRESSES.vault)}: ${num(vault.musd, 0)} mUSD · ${num(vault.mock, 0)} MOCK · ${num(vault.eth, 6)} ETH · ${vault.positionCounter ?? '—'} posisi`);
  for (const p of state.positions || []) {
    console.log(`  ${short(p.positionId)}  ${num(p.amountAsset, 0)} MOCK  nilai ${usd(p.valueUsd)}  ${p.active ? 'AKTIF' : 'tertutup'}${p.pendingActive ? '  [review PENDING]' : ''}${p.stopLossRequested ? '  [stop-loss diminta]' : ''}`);
  }
  console.log(`Wallet proyek: ${num(wallet.lreact)} lREACT · ${num(wallet.baseEth, 6)} ETH · ${num(wallet.mock, 0)} MOCK · ${num(wallet.musd, 0)} mUSD`);
  console.log(bar());
  const path = state.pricePath || [];
  console.log(`Jalur harga (${path.length} event PriceUpdated terakhir):`);
  for (const p of path) console.log(`  #${p.blockNumber}  $${p.priceUsd}  (dari $${p.prevPriceUsd})`);
  console.log(bar());
  const decs = state.decisions || [];
  console.log(`Log keputusan agen AI (${decs.length} entri):`);
  if (!decs.length) console.log('  (kosong — agen belum pernah mengeksekusi live)');
  for (const d of decs.slice(-10)) {
    console.log(`  ${d.ts || ''}  ${short(d.positionId)}  ${d.outcome}  ${d.verdict || ''}  engine=${d.engine || ''}  skor=${d.score ?? ''}  ${d.execTx ? short(d.execTx) : ''}`);
  }
  if ((state.errors || []).length) {
    console.log(bar());
    console.log('ERROR pengumpulan data:');
    for (const e of state.errors) console.log(`  ${e.where}: ${e.error}`);
  }
  console.log('');
}

import { pathToFileURL } from 'node:url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--from-file')) {
    print(JSON.parse(fs.readFileSync(path.join(here, 'state.json'), 'utf8')));
  } else {
    collectState().then(print).catch((e) => {
      console.error('collect failed:', e.message);
      process.exit(1);
    });
  }
}
