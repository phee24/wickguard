# HARI 3 — NN On-Chain + Band TINJAU (WickGuardReactiveV3)

Tanggal: 25 Nov 2026 ~22:05–22:50 WIB
Vonis: **SELESAI LOKAL — LIVE TERBLOKIR DANA.** MLP kecil dilatih off-chain,
bobot jadi konstanta on-chain, band TINJAU + `confirmStopLoss`/`dismissDecision`
(onlyAgent) terimplementasi, **36/36 unit test lolos** (9 baru Day-3), skor
on-chain identik dengan Python (957 / 812 / 448 / 70). Deploy live V3 TIDAK
terjangkau: creation gas 3.475.863 ≈ 0,35 lREACT @100 gwei, sementara wallet
hanya 0,1190 lREACT (maksimal 0,155 dengan konversi seluruh ETH). Detail
kebutuhan dana + urutan deploy saat dana ada ada di bawah (§5).

## 1. Model: MLP 4 → 6 ReLU → 1 sigmoid (fixed-point, skala 1000)

Pelatihan: `wickguard/ml/train.py` (numpy, seed deterministik). Data sintetis
±14.278 event dari 2.600 path harga (rezim crash multi-step, crash 1 langkah,
wick, dip, sideways, rally, slow bleed, crash-after-wick) + 4 skenario anchor
di-oversample 25×. Fitur dihitung dengan aritmetika integer yang identik
dengan Solidity (harga wei, urutan pembagian sama, trunc-toward-zero), jadi
vektor fitur Python = vektor fitur on-chain untuk path harga yang sama.

Input (bps dibagi 10, clamp ±1000): drawdown dari high-water, perubahan
1-langkah (bertanda), volatilitas jendela (MAD), recovery dari low jendela.
Bobot: `wickguard/src/NNWeights.sol` (library, pure getters — Solidity
0.8.29 melarang constant array). Sigmoid on-chain = piecewise-linear dengan
17 breakpoint (error interpolasi maks ~3 poin skor). Bobot + hasil verifikasi:
`wickguard/ml/weights.json`. Cara retrain/verifikasi: `wickguard/ml/README.md`.

### Skor anchor (terverifikasi identik Python ↔ Solidity)

| Skenario | Fitur (x0,x1,x2,x3) | Skor | Band |
|---|---|---|---|
| Crash −40% satu langkah ($100→$60) | (400,−400,250,0) | **957** | HARD (≥850) |
| Wick −25% satu langkah ($100→$75) | (250,−250,142,0) | **812** | REVIEW (550–849) |
| Dip −10% ($100→$90) | (100,−100,52,0) | **448** | ignore (<550) |
| Recovery pasca-wick ($75→$100) | (0,333,121,333) | **70** | ignore (<550) |

Spot-check lain (model terkuantisasi): crash multi-step $100→85→72→60 = 913
HARD; slow bleed ke −30% = 761 REVIEW; sideways noise = 220 ignore; rally
= 157 ignore.

### Keamanan path-level (ml/path_check.py, 1.200 path segar, seed 777)

- Crash path yang mencapai ≥550 di salah satu event: **370/370 (100%)**
- Crash path yang mencapai HARD: 366/370 (99%)
- Crash path yang TIDAK PERNAH mencapai 550: **0/370**
- Recovered path yang keliru mencapai HARD: 13/660 (~2% — drop satu langkah
  yang sangat dalam, secara inheren ambigu; backstop aturan Day-2 juga
  mengeksekusi yang seperti itu)

Catatan jujur: metrik per-event holdout terlihat lebih buruk (218/631 event
berlabel crash skor <550) karena event AWAL sebuah crash multi-step belum
membawa sinyal crash — yang penting adalah level path (di atas), dan crash
yang mencapai drawdown −35% sambil tetap jatuh selalu dieksekusi oleh
backstop aturan Day-2, terlepas dari skor NN.

## 2. Kontrak baru: WickGuardReactiveV3 (src/WickGuardReactiveV3.sol)

Salinan WickGuardReactive Day-2 + tambahan Day-3 (file lama tidak disentuh):

- `riskScore(dd, step, vol, rec)` pure → skor 0–1000; `recoveryBps()` view;
  `lastScore` state (dapat dibaca via cast call).
- Band KERAS: skor ≥ 850 **ATAU** backstop Day-2 (drawdown ≥ 35% DAN step < 0)
  → callback `executeStopLoss` seperti biasa. Backstop dipertahankan sebagai
  defense-in-depth: crash −40% satu langkah mencapai 957 dari NN saja, tapi
  aturan −35% menjamin eksekusi walau NN ragu.
- Band TINJAU (550 ≤ skor < 850): per posisi yang belum dieksekusi, belum
  punya review aktif, dan tidak sedang cooldown → simpan `PendingDecision`
  (skor + 4 fitur + requestedAt) dan emit
  `DecisionRequested(positionId, score, drawdownBps, stepChangeBps,
  volatilityBps, recoveryBps)`.
- `confirmStopLoss(positionId)` / `dismissDecision(positionId)` — hanya
  `agent` (constructor arg ke-3; `setAgent` onlyOwner untuk rotasi).
  Confirm → callback stop-loss + `DecisionConfirmed`; dismiss → posisi tetap
  buka + cooldown 1 jam (`reviewCooldownUntil`, berbasis timestamp) +
  `DecisionDismissed`.
- Pending kedaluwarsa setelah 1 jam (`REVIEW_TTL`): confirm/dismiss pada
  review kedaluwarsa revert; event berikutnya boleh membuat review baru.
  HARD yang mengeksekusi posisi menghapus pending-nya (moot).
- `reviewCount`, `pendingActive(positionId)` view untuk observabilitas.

## 3. Unit test lokal — 36/36 PASS (`forge test`)

9 tes baru (`test/Day3.t.sol`): anchor skor NN (cocok persis dengan Python),
wick −25% → REVIEW (DecisionRequested ter-emit, stopLossCount 0, tidak ada
callback, posisi tetap aktif), wick pulih → skor 70 + posisi selamat +
review lama tetap pending, confirm → callback → 7.500 mUSD @ $75, dismiss →
cooldown memblokir review ulang, review kedaluwarsa setelah TTL (confirm
revert, wick baru membuat review ke-2), non-agent ditolak confirm/dismiss
(owner bisa rotasi agent), HARD −40% tetap jalan → 6.000 mUSD, dip −10%
diabaikan. 27 tes lama (Day-1, Day-2, OmniLoop, Counter) tetap hijau.

Gas terukur (forge --gas-report): deploy V3 3.475.863 gas (runtime 14.002
byte, vs Day-2 1.678.458 gas / 7.267 byte); `react()` 100k–356k gas
(rata-rata ~190k; REVIEW ~205k); `riskScore` ~44k gas.

## 4. Live: TIDAK ADA tx baru (terblokir dana) — insiden gas-price

Percobaan uji gas-price murah di Lasna menemukan fakta penentu:

1. Tx self-transfer 10 gwei (nonce Lasna 4) TIDAK PERNAH di-mine (>2 menit):
   akar masalah — base fee Lasna = **100 gwei** (terbaca di pending block,
   `baseFeePerGas 0x174876e800`), jadi tx EIP-1559 dengan maxFee < base fee
   tidak mungkin masuk blok. Nonce wallet macet (pending nonce 5, latest 4).
2. Replacement 25 gwei lalu 100 gwei (hanya `--gas-price`) DITOLAK
   "replacement transaction underpriced": akar masalah — cast tidak menaikkan
   priority fee (tetap 1 wei seperti tx asal); replacement butuh bump priority
   fee juga.
3. Perbaikan: replacement nonce 4 dengan `--gas-price 120 gwei` +
   `--priority-gas-price 10 gwei` → **mined, status 1**,
   tx 0x5cd4bc951b5925971e4900a3dfa6c06cf42e177ea5f2567e8935dfc94301741c,
   biaya ~0,0023 lREACT. Nonce Lasna wallet kini **5** (latest = pending).

Pelajaran (pemutus arus): di Lasna jangan pernah kirim di bawah base fee
100 gwei, dan replacement wajib menaikkan max fee DAN priority fee.

## 5. Kebutuhan dana deploy live V3 (terverifikasi, belum terpenuhi)

| Pos | Perkiraan | Dasar |
|---|---|---|
| Deploy V3 (creation 3.475.863 gas) | ~0,35 lREACT @100 gwei (0,38 @110 gwei efektif) | forge --gas-report |
| Saldo RSC untuk react uji live (wick: PositionOpened + 2× PriceUpdated; crash: PositionOpened + 1× PriceUpdated) | ~0,09 lREACT | react V3 ~205k gas ≈ 0,023 lREACT/event |
| Redeploy vault di Base Sepolia (sender = RSC V3 baru) | ~0,00005 ETH | deploy Day-1 ~0,00003 ETH |
| **Total dibutuhkan** | **~0,44 lREACT + ~0,00005 ETH** | |
| Wallet proyek sekarang | 0,1190 lREACT + 0,000358 ETH | cast balance, 25 Nov 22:xx |
| Maksimal bila SELURUH ETH dikonversi (100:1) | 0,1190 + 0,0358 = **0,155 lREACT** | |
| **Kekurangan** | **~0,29 lREACT (≈ 0,003 ETH Sepolia)** | |

Terkunci tanpa jalan keluar: saldo RSC lama 0,4361 lREACT + RSC spike
HelloReactive 0,9827 lREACT = **1,4188 lREACT terdampar** — tidak ada fungsi
withdraw di AbstractReactive/IPayable/HelloReactive (diperiksa di lib).
Satu-satunya jalan: ~0,003–0,004 ETH Sepolia tambahan → faucet → ~0,3–0,4
lREACT. **Tidak diminta ke givi dalam run ini** (brief Hari-3 menyatakan
dana cukup dan melarang minta tambahan; angka di atas adalah temuan untuk
diputuskan parent/givi).

## 6. Urutan deploy saat dana ada (wiring, untuk eksekutor berikutnya)

1. Wallet Lasna nonce saat ini = **5** (bukan 4 — tx replacement di §4).
   Alamat RSC V3 prediksi = `cast compute-address --nonce 5` dari wallet
   proyek 0x0182caaCB8942d09Ed549D92D8e93cF70a2C94a8.
2. Deploy GuardedVault BARU di Base Sepolia dengan `_CALLBACK_SENDER` =
   alamat prediksi itu (argumen constructor), danai 10.000 mUSD.
3. Deploy WickGuardReactiveV3 di Lasna sebagai tx nonce 5 BERIKUTNYA
   (`forge create` biasa, BUKAN CREATE2; `--gas-price 100000000000`
   + `--priority-gas-price` bila perlu; `--gas-limit` eksplisit ~3,6 jt;
   value secukupnya, mis. 0,09 lREACT). Verifikasi alamat == prediksi
   SEBELUM setRecipient; bila berbeda, vault baru BRICK → redeploy vault.
4. `setRecipient` → vault baru; `setAgent` = alamat agen Day-4 (sementara
   wallet proyek).
5. Uji live wick: buka posisi (deposit 100 MOCK) → updatePrice $100 (agar
   RSC melihat level $100) → updatePrice $75 → verifikasi `DecisionRequested`
   di Lasna + TIDAK ada callback + posisi tetap aktif → updatePrice $100 →
   posisi selamat. Uji live crash: posisi baru → updatePrice $60 → HARD →
   `StopLossExecuted` 6.000 mUSD. Simpan semua hash.
6. Perhatian: PriceFeed saat ini di $60 (akhir Day-2). Sebelum uji wick,
   kembalikan ke $100 dulu (satu updatePrice; RSC melihatnya sebagai event
   pemulihan, skor rendah, tidak ada aksi).

## 7. File yang dibuat/diubah

- `wickguard/ml/train.py` (baru) + `wickguard/ml/weights.json` (baru, hasil
  latih) + `wickguard/ml/path_check.py` (baru) + `wickguard/ml/README.md` (baru)
- `wickguard/src/NNWeights.sol` (baru, hasil generate train.py)
- `wickguard/src/WickGuardReactiveV3.sol` (baru)
- `wickguard/test/Day3.t.sol` (baru, 9 tes)
- Laporan ini: `reactive-buildathon/DAY-3.md`
- Tidak ada kontrak baru ter-deploy live; tidak ada perubahan pada kontrak
  live yang sudah berjalan (RSC Day-2 0x01C974bc…17C5 tetap aktif dengan
  saldo 0,4361 lREACT, debt 0).
