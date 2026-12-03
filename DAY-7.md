# HARI 7 — Skenario wick LIVE + keputusan agen live (26 Nov 2026 sore)

Tanggal: 26 Nov 2026 (~17:14–17:27 WIB).
Vonis: **KEPUTUSAN AGEN LIVE TERBUKTI — skenario wick PASS 15/15 di testnet
nyata.** Satu-satunya bukti yang hilang di SUBMIT.md §7 kini ada.

## 1. Dana: kiriman givi + konversi faucet

- Givi kirim **0,04 ETH Base Sepolia** ke wallet proyek
  `0x0182caaCB8942d09Ed549D92D8e93cF70a2C94a8` (saldo 0,000124 → 0,040124 ETH,
  terverifikasi live).
- Konversi faucet lREACT `0x2afaFD29…5967` (Base Sepolia, rate 1 ETH → 100
  lREACT): kirim **0,001 ETH → 0,1 lREACT**, tx
  `0x999d92c53a739b18abce648f5c46deaa3cdb51db5f9b19ef0b7b587893004e62`
  (status 1, block 63832161; gas estimate 25.938 dulu, baru broadcast).
  Wallet lREACT (Lasna) 0,04445 → 0,14445. Sisa ETH 0,0391 (cadangan gas
  aman — pelajaran LIVE-LOOP-1: jangan kirim seluruh saldo).

## 2. Run 1: GAGAL di top-up — polling receipt, bukan tx-nya

- `node run.mjs wick --mode live --topup 0.09` → FAIL: `no receipt for
  0xd0f8988e93ad52fa5fd360da631ced6611f31a8334320ca6aa0f5440b887b988 after 120s`.
- Diagnosis (PEMUTUS ARUS): tx top-up **sebenarnya masuk** — V3 0,0390356 →
  0,1290356 lREACT (tepat +0,09), wallet berkurang 0,09 + gas ~0,0023.
  `eth_getTransactionReceipt`/`eth_getTransactionByHash` di
  `lasna-rpc.rnk.dev` mengembalikan null untuk tx yang sudah mengubah state.
  Yang gagal = polling receipt driver (120×1 detik), bukan transaksinya.
- Skenario belum mulai sama sekali (`steps: []`) — tidak ada posisi/dana
  nyangkut. Aturan pencegahan (berlaku seterusnya): **bila receipt timeout
  di Lasna, verifikasi saldo/state on-chain dulu sebelum mengulang; jangan
  pernah kirim top-up kedua tanpa cek saldo V3.**

## 3. Retry: PASS 15/15 (live)

- `node run.mjs wick --mode live --topup 0` (top-up sudah mendarat; V3
  0,129 ≥ kebutuhan riil ~0,111). Laporan:
  `driver/runs/wick-live-2026-11-26T10-27-21-246Z.json`.
- approve 100 MOCK `0x9d906c64…ddc53` · deposit 100 MOCK
  `0xa9ad5274…9cdac1` (Base, block 63834213, status 1) → positionId
  `0x5f5c111ceccb7907fb46ccf6c916a9cc0525a272a7d8845b59ab95c213b9cf9e`.
- Price $100 → react skor **44** (reactCount 8, ignore) ·
  price $75 → react skor **695** (REVIEW 550–849, reactCount 9, pendingActive
  true) · price $100 recovery → react skor **50** (reactCount 10).
- Agen (stub, observasi 60 detik) → **DISMISSED / HOLD**,
  tx `0x8539351d5ca941f3abb294defb00d235f103263a2767010aaf22f267c290573a`
  (Lasna, block 9290002, status 1, gas 67.151).
- Assert akhir: positionActive = true, pendingActive = false.
  State akhir terverifikasi independen: reactCount 10, reviewCount 2,
  lastScore 50, V3 0,0274 lREACT, wallet 0,0447 lREACT.

## 4. Pelajaran verifikasi: tx keputusan agen itu tx LASNA, bukan Base

- `dismissDecision`/`confirmStopLoss` dikirim agen ke **kontrak V3 di Lasna**
  (`agent/agent.mjs: executeDecision` → `CONFIG.v3` + `CONFIG.lasnaRpc`),
  BUKAN ke vault di Base Sepolia. Verifikasi awal sempat salah cari di Base
  (kedua RPC mengembalikan null) — bukti on-chain yang benar: nonce Lasna
  wallet 9 → 10, receipt Lasna status 1, pendingActive(position) = false.
- Biaya riil run ini: 4 react ~0,1016 lREACT (V3 0,129 → 0,0274) +
  gas dismiss ~0,0074 lREACT + gas Base ~0,0000075 ETH. Estimasi driver
  (V3 0,059) tetap undercount vs kebutuhan riil ~0,111 — top-up 0,09 yang
  dipakai sudah memperhitungkan angka riil DAY-6 §1.1, bukan estimasi driver.

## 5. Status submit

- Bukti loop penuh live kini lengkap: wick REVIEW + crash HARD + 2 stop-loss
  (Day-3) + **keputusan agen live DISMISSED** (hari ini, stub mode — tanpa
  API key Claude; jalur LLM tetap belum teruji API sungguhan).
- Sisa untuk submit: kata commit repo + `gh auth login` dari givi, lalu isi +
  submit BUIDL ≤4 Des. Video sudah di YouTube (unlisted, anak ragil):
  https://www.youtube.com/watch?v=8E-cwgjKHQ4
