# DAY-3 LIVE — WickGuardReactiveV3 Deploy + Uji Wick & Crash Live

Tanggal: 25 Nov 2026 ~22:30–23:05 WIB
Vonis: **LIVE JALAN — wick → REVIEW dan crash → HARD keduanya terverifikasi on-chain.**
V3 ter-deploy persis di alamat prediksi nonce 5; wiring vault baru terverifikasi;
skor live identik dengan anchor Day-3 (wick 812, recovery 70, crash 955).

## Dana awal (terverifikasi sebelum mulai)

- Wallet proyek 0x0182caaCB8942d09Ed549D92D8e93cF70a2C94a8: **0,005058 ETH Base Sepolia**
  (givi kirim 0,0047 ETH) + **0,1190 lREACT Lasna**.
- Lasna nonce wallet = **5** (latest = pending), base fee Lasna 100 gwei, PriceFeed $60.

## Langkah 1 — Faucet: 0,0048 ETH → 0,48 lREACT

| Item | Nilai |
|---|---|
| Faucet tx | [0xb0c8fe4df274975dbaa6faa4b79dd4a32093cacdb5d3dc17529d1c8f26c4377f](https://sepolia.basescan.org/tx/0xb0c8fe4df274975dbaa6faa4b79dd4a32093cacdb5d3dc17529d1c8f26c4377f) (blok 63494194, status 1) |
| Hasil | lREACT wallet 0,1190 → **0,5990**; sisa ETH 0,000258 (dicadangkan untuk gas Base Sepolia) |

Keputusan jumlah: total butuh ~0,54 lREACT (deploy ~0,39 @110 gwei + value RSC 0,15);
0,0048 ETH memberi margin ~0,06 lREACT. ETH tidak dikirim semua (pelajaran loop live:
value penuh = 0 sisa untuk gas).

## Langkah 2 — Alamat prediksi V3 (nonce 5)

`cast compute-address --nonce 5` → **0x3810F6b1D76176Bc2F6Fd83457923BEB506C7904**.
Sanity check: nonce 2 → 0x01C974bc…17C5 (cocok dengan deploy Day-2).

**Catatan:** alamat prediksi ini NILAINYA SAMA dengan alamat token mUSD di Base Sepolia
(0x3810F6b1…7904) — kebetulan nomor nonce yang sama di dua chain (CREATE = f(sender, nonce),
chain-agnostic). Tidak berbahaya: vault di Base Sepolia memakai nilai alamat itu sebagai
`callbackSender` (alamat RSC di Lasna) dan sebagai `stable` (token mUSD di Base Sepolia) —
dua peran berbeda di dua chain, keduanya terverifikasi benar via cast call.

## Langkah 3 — Vault baru (Base Sepolia)

| Kontrak | Alamat | Deploy tx |
|---|---|---|
| GuardedVault (baru) | 0x3EF0Ac5944d7765f1d3E4Fe6251f1d7A0AaEc079 | [0x5d29666faf0b76bf718011a5183b7d7343a5007af80180fc1fc6e204383d63bc](https://sepolia.basescan.org/tx/0x5d29666faf0b76bf718011a5183b7d7343a5007af80180fc1fc6e204383d63bc) |

Constructor: proxy 0x476F44b1…3585, callbackSender = alamat prediksi V3,
PriceFeed 0xd82e6c6b…Fd3, MOCK 0x0716F587…e8EF, mUSD 0x3810F6b1…7904; value 0,0001 ETH.
Verifikasi via cast call: `_CALLBACK_SENDER` = prediksi V3 ✓, `_SERVICE_PROVIDER` = proxy ✓,
priceFeed/asset/stable ✓, ETH 0,0001 ✓.

Pendanaan vault: 10.000 mUSD
([0x0ccb1d02a40a2d9788af683f982416450b8d8aee7fc49ebd108ae4233890d93a](https://sepolia.basescan.org/tx/0x0ccb1d02a40a2d9788af683f982416450b8d8aee7fc49ebd108ae4233890d93a))
**+ top-up 10.000 mUSD**
([0xefd198477f8c4f38d9df90b691f74d7b7ed585b501e690ff41be72e1553462a0](https://sepolia.basescan.org/tx/0xefd198477f8c4f38d9df90b691f74d7b7ed585b501e690ff41be72e1553462a0))
→ total **20.000 mUSD**. Alasan top-up: uji crash mengeksekusi DUA posisi
(100 MOCK × $60 = 6.000 mUSD tiap posisi = 12.000) > 10.000 awal — tanpa top-up,
`executeStopLoss` kedua akan revert `InsufficientStable`.

## Langkah 4 — Deploy V3 (Lasna, nonce 5)

| Item | Nilai |
|---|---|
| Alamat V3 | **0x3810F6b1D76176Bc2F6Fd83457923BEB506C7904** — PERSIS prediksi ✓ |
| Deploy tx | [0x4eb5251da6e1cbe47abfda3928067877c066268de4b1714a2ae8dd9d8b131561](https://lasna.reactscan.net/tx/0x4eb5251da6e1cbe47abfda3928067877c066268de4b1714a2ae8dd9d8b131561) |
| Parameter | `--gas-price 110 gwei --priority-gas-price 10 gwei --gas-limit 3600000 --value 0.15ether`, constructor args (feed, vault baru, agent = wallet proyek) |
| Biaya deploy | ~0,3522 lREACT (gas; value 0,15 lREACT masuk saldo RSC) |

Nonce diverifikasi = 5 tepat sebelum deploy (guard shell: abort bila bukan 5).

## Langkah 5 — setRecipient + verifikasi wiring

- `setRecipient` → vault baru:
  [0x125147b5e9cdbbf6e2259d48ebf60d909e86704ac710a1be8072222389f2179b](https://lasna.reactscan.net/tx/0x125147b5e9cdbbf6e2259d48ebf60d909e86704ac710a1be8072222389f2179b)
  (blok Lasna 9227316, status 1).
- Verifikasi: `recipient()` = vault baru ✓, `agent()` = wallet proyek ✓,
  `feed()` = PriceFeed ✓, `vault()` = vault baru ✓, saldo V3 = 0,15 lREACT ✓, debt = 0 ✓.

## Uji live wick (−25% → REVIEW)

| Langkah | Tx hash |
|---|---|
| Approve 100 MOCK | [0xfe997ebfad546de230ded82c15593a16fa491d06070ba9c9c76cbdece17a62fe](https://sepolia.basescan.org/tx/0xfe997ebfad546de230ded82c15593a16fa491d06070ba9c9c76cbdece17a62fe) |
| Deposit → posisi `0xbb3f8da2…200e` | [0x60bf3efa9bc2bc1c28638aa1f5c0e49e8c8f44d6e486342bfd28b9779fae9677](https://sepolia.basescan.org/tx/0x60bf3efa9bc2bc1c28638aa1f5c0e49e8c8f44d6e486342bfd28b9779fae9677) (blok 63494988) |
| updatePrice $100 (restore) | [0x6bc21642fa6082219c1e1647a4874eef727d8a6373f2bc8622db66f98624a790](https://sepolia.basescan.org/tx/0x6bc21642fa6082219c1e1647a4874eef727d8a6373f2bc8622db66f98624a790) (blok 63495058) |
| updatePrice $75 (wick) | [0x99c337130c154cb8b7559a6b1e0d679ee9fe40f56887bac9c96a7f7b63583dfc](https://sepolia.basescan.org/tx/0x99c337130c154cb8b7559a6b1e0d679ee9fe40f56887bac9c96a7f7b63583dfc) (blok 63495440) |
| **React wick (DecisionRequested)** | **[0xfb2b35af23326991ca213f4293b814f7476580c7e1b5ebb6d2312db0bba88f87](https://lasna.reactscan.net/tx/0xfb2b35af23326991ca213f4293b814f7476580c7e1b5ebb6d2312db0bba88f87) (blok Lasna 9227475, gas 341.141, status 1)** |
| updatePrice $100 (recovery) | [0x160dd44ef958ea0d1cdc3381ceb23a754066992f6adea1eb23e985c8965a9da8](https://sepolia.basescan.org/tx/0x160dd44ef958ea0d1cdc3381ceb23a754066992f6adea1eb23e985c8965a9da8) (blok 63496045) |

Hasil terverifikasi (state V3 via cast call, stabil):
- Setelah $100: lastPrice $100, highWater $100, **lastScore 89** (ignore), reactCount 2,
  trackedCount 1, stopLossCount 0.
- Setelah $75: **lastScore 812 — PERSIS skor anchor Day-3** (fitur 250/−250/142/0),
  reviewCount 1, `pendingActive(pos)` = true, stopLossCount 0, posisi tetap aktif.
- Setelah $100 (recovery): **lastScore 70 — PERSIS skor anchor recovery**,
  reactCount 4, stopLossCount 0, review tetap pending, posisi selamat.

**Vonis wick: LOLOS.** Wick −25% masuk REVIEW (DecisionRequested ter-emit, skor 812),
tanpa callback, posisi selamat setelah pulih.

### Insiden tengah uji: saldo RSC menipis

Setelah react wick, saldo V3 tinggal 0,06432 lREACT (react REVIEW memakan ~0,038 lREACT —
lebih mahal dari react biasa ~0,021 karena tulis storage PendingDecision + event).
Sisa uji butuh ~0,07 lREACT (recovery + PositionOpened crash + react HARD).
Perbaikan: **top-up V3 +0,05 lREACT** (transfer langsung,
[0x030ebcbe3807b73731641c74dfab9c2ab5f0e08a23007883b808a0a287d2351c](https://lasna.reactscan.net/tx/0x030ebcbe3807b73731641c74dfab9c2ab5f0e08a23007883b808a0a287d2351c),
blok 9227572, status 1) → saldo 0,11432 lREACT. Pelajaran: anggaran react V3 yang
menulis state (REVIEW/HARD) ~0,03–0,04 lREACT, bukan 0,021.

## Uji live crash (−40% → HARD → stop-loss)

| Langkah | Tx hash |
|---|---|
| Approve 100 MOCK | [0x0b00b40ef0ac73596b80a06edddabe8ea911e30ec55ed36f6fe2f4174671d8cb](https://sepolia.basescan.org/tx/0x0b00b40ef0ac73596b80a06edddabe8ea911e30ec55ed36f6fe2f4174671d8cb) |
| Deposit → posisi `0x47eb69e7…b6c7d` | [0x6cf1772af0695da8e82a01e842eaaea882146b1807a34d433102201332390500](https://sepolia.basescan.org/tx/0x6cf1772af0695da8e82a01e842eaaea882146b1807a34d433102201332390500) (blok 63496491) |
| updatePrice $60 (crash) | [0x27c43df3bd7610b1172a6b41274576fd50b0287aeb88bde24bea6aa64f5807ff](https://sepolia.basescan.org/tx/0x27c43df3bd7610b1172a6b41274576fd50b0287aeb88bde24bea6aa64f5807ff) (blok 63496506) |
| **React HARD (2× StopLossRequested)** | **[0x2f53a77fdbdfab5cde69aefd29f9c967d97221cdb966c6d7b78ed0f5baa6763f](https://lasna.reactscan.net/tx/0x2f53a77fdbdfab5cde69aefd29f9c967d97221cdb966c6d7b78ed0f5baa6763f) (blok Lasna 9227673, gas 304.998, status 1)** |
| **Callback stop-loss (posisi wick)** | **[0x1b5e1008110388eb8d491d3808264ce61f0212d8c00511ecedbb6884d228f9b4](https://sepolia.basescan.org/tx/0x1b5e1008110388eb8d491d3808264ce61f0212d8c00511ecedbb6884d228f9b4) (blok 63496513, gas 102.803, status 1)** |
| **Callback stop-loss (posisi crash)** | **[0x9c1fe753c5ffc4ed7d73081fb9123b227ca6afeaa8391ea8b06fb5e56730477a](https://sepolia.basescan.org/tx/0x9c1fe753c5ffc4ed7d73081fb9123b227ca6afeaa8391ea8b06fb5e56730477a) (blok 63496514, gas 102.815, status 1)** |

Hasil terverifikasi:
- **lastScore 955** (≥850 HARD; dekat anchor 957 — fitur vol 194 vs 250 karena jendela
  berisi 4 harga; backstop −35% juga terpenuhi), reactCount 6, stopLossCount **2**,
  debt 0.
- Kedua posisi active = false; wallet mUSD 976.000 → **988.000 (+12.000 = 2 × 6.000)**;
  vault mUSD 20.000 → 8.000; vault MOCK 200 (MOCK tetap di vault — stop-loss hanya
  mengirim mUSD, sesuai desain kontrak).
- Latensi update $60 (blok Base 63496506) → callback (blok 63496513/14): ~7–8 blok
  Base Sepolia (~1,4–1,6 detik).

**Vonis crash: LOLOS.** Crash −40% → HARD → kedua posisi tereksekusi via callback.

## State akhir

- V3 (0x3810F6b1…7904): reactCount 6, stopLossCount 2, reviewCount 1, lastScore 955,
  lastPrice $60, saldo **0,03904 lREACT**, debt 0.
- Wallet proyek: ETH **0,000124** Base Sepolia, lREACT **0,0444** Lasna.
- Vault baru: mUSD 8.000, MOCK 200, ETH 0,0001.
- PriceFeed: $60. RSC Day-2 (0x01C974bc…17C5) tidak tersentuh: saldo 0,4361 lREACT, debt 0.
- Total biaya run ini: faucet 0,0048 ETH → 0,48 lREACT; deploy V3 0,3522 lREACT;
  6 react ≈ 0,161 lREACT (rata-rata ~0,027/react; REVIEW/HARD lebih mahal);
  gas Base Sepolia ~0,00013 ETH.

## Insiden + perbaikan

1. `cast compute-address --nonce 5` = alamat token mUSD — BUKAN kesalahan, tapi
   kebetulan nonce yang sama di dua chain (CREATE chain-agnostic). Diverifikasi
   lewat sanity check nonce 2 → alamat Day-2 yang benar.
2. Vault butuh top-up 10.000 mUSD sebelum uji crash (dua stop-loss = 12.000 > 10.000).
3. Saldo RSC menipis tengah uji wick (react REVIEW ~0,038 lREACT) → top-up +0,05 lREACT
   sebelum lanjut. Pelajaran: anggaran react V3 ~0,03–0,04 untuk jalur tulis-state.
4. `eth_getLogs` di `sepolia.base.org` mengembalikan HTTP 403 (via urllib) — dialihkan
   ke `https://base-sepolia-rpc.publicnode.com` untuk mengambil log callback.

## Berikutnya

Hari 4 (PLAN §4.3): agen AI off-chain — listener `DecisionRequested` dari V3 live
(sudah ada 1 review pending dari uji wick, tapi sudah moot karena posisinya tereksekusi
di crash; review baru akan muncul di uji Hari 4), integrasi LLM Claude API,
confirm/dismiss via `agent` (saat ini wallet proyek). Uji: (a) wick → AI HOLD
(dismiss, posisi selamat); (b) crash berlanjut → AI EXECUTE (confirm → callback).
Butuh: API key Claude (env lokal, jangan masuk repo). V3 live siap dipakai —
saldo 0,039 lREACT cukup ~1–2 react; top-up lagi bila skenario Hari 4 butuh lebih
(wallet masih 0,0444 lREACT + ETH 0,000124 → maks ~0,057 lREACT tambahan via faucet).
