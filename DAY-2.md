# HARI 2 — WickGuardReactive di Lasna + Loop E2E Pertama

Tanggal: 25 Nov 2026 ~22:05–22:35 WIB
Vonis: **SELESAI — LOOP E2E LIVE JALAN**: harga −40% ($100 → $60) → WickGuardReactive
Lasna memicu band KERAS → callback → `StopLossExecuted` di GuardedVault, 100 MOCK
dikonversi jadi 6.000 mUSD ke pemilik posisi. Semua status sukses, terverifikasi on-chain.

## Kontrak baru (wallet proyek 0x0182caaCB8942d09Ed549D92D8e93cF70a2C94a8)

| Kontrak | Chain | Alamat | Deploy tx |
|---|---|---|---|
| WickGuardReactive (value 0,5 lREACT) | Lasna | 0x01C974bc50999102Afe5BA22b4932c3e361f17C5 | 0x7ada05ae486ca40f78ed63b3a90ee5711ea61c6818ad8e6b7c2e6851c61e14c9 |

Alamat deploy **persis sama** dengan prediksi CREATE(wallet, nonce 2) — wiring vault
tidak brick. `setRecipient` → vault: 0x5a5b153b0032092075fe201fb225510ec11f6c8a58b811a018d0dd5477db3af4
(blok Lasna 9225296, gas 46.260).

## Desain (sesuai PLAN.md §4.1, scope Hari 2)

- **Subscription**: `PriceUpdated` dari PriceFeed + `PositionOpened` dari GuardedVault,
  keduanya di Base Sepolia (84532). Dua subscription tercatat di system contract
  (terlihat di log deploy: 2 log subscribe dari 0x8888...8888).
- **State**: harga terakhir, high-water mark, ring buffer 16 harga terakhir,
  posisi yang dilacak (hanya yang `PositionOpened`-nya terlihat RSC setelah deploy).
- **Fitur per PriceUpdated**: drawdown dari high-water (bps), perubahan 1-langkah
  (bps, bertanda), volatilitas jendela (mean absolute deviation, bps).
- **Band KERAS**: drawdown ≥ 35% DAN masih jatuh (step < 0) → `requestCallbackV_1_0`
  `executeStopLoss(address(0), positionId)` ke vault, gas limit 1.000.000. Posisi
  yang sudah diminta tidak diminta ulang (guard `stopLossRequested`).
- **Tidak pernah revert** pada log tak relevan (fall-through); `react()` hanya
  revert bila pemanggil bukan system contract.
- Band TINJAU + skor NN on-chain + `DecisionRequested` + confirm/dismiss adalah
  Hari 3; fitur yang dihitung hari ini sudah sama dengan yang akan dikonsumsi NN.

## Unit test lokal — 27/27 PASS (`forge test`)

9 tes baru (`test/WickGuard.t.sol`, harness Omni buatan sendiri dari `OmniLoop.t.sol`):
subscriptions tercatat (2), posisi terlacak + anti-duplikat, loop penuh band KERAS
(deposit → crash −40% → callback → 6.000 mUSD, posisi nonaktif), tanpa callback
pada turun 10%, wick −25%, dan pemulihan +66%, tanpa permintaan ganda, tolak
pemanggil non-system, log asing fall-through. 13 tes Day-1 + 3 OmniLoop + 2 Counter
tetap hijau. Prediksi alamat RSC di tes memakai `vm.computeCreateAddress`
(meniru prediksi CREATE live).

## Wiring terverifikasi (cast call)

- `RSC.recipient()` = 0xE756466d366BA24721F7C5F6b2E576e9f91E2Fc3 (vault) ✓
- `vault._CALLBACK_SENDER()` = 0x01C974bc50999102Afe5BA22b4932c3e361f17C5 (RSC) ✓
- `vault._SERVICE_PROVIDER()` = 0x476F44b11F5C942c58f4c8E3d0300E5710743585 (proxy Base Sepolia) ✓

## Loop E2E live — semua status 1

Posisi uji baru dibuka SETELAH RSC deploy (posisi lama 0xbb3f... tidak terlihat RSC
karena `PositionOpened`-nya terjadi sebelum RSC ada — sengaja, dan tetap aktif).

| Langkah | Tx hash | Blok | Hasil |
|---|---|---|---|
| Approve 100 MOCK → vault | 0x27edbb8e4a09cc5d039176a85ffa3857e5d8b93140e196b7f2602f1d7dbfdbae | 63481353 | ok |
| Deposit 100 MOCK → posisi baru | 0x28d746ba9de40010380a67c6728b1cd4a746365e4cac3aefe9f8908f77220a47 | 63481364 | PositionOpened, id 0x47eb69e72b4631c4092288e382cab5a445e9800a541c6a31ac86d9e87c9b6c7d |
| updatePrice $100 (pulih dari $60) | 0x52897a794bca63ef49ca881ccdc5115d67206e44375b32b36855be690e590020 | 63483966 | PriceUpdated(100e18, 60e18) |
| updatePrice $60 (−40%) | 0xe8a2c4340979d97c4f937c60257fbc45c4996585e185ed07bc8c1a6479975022 | 63483975 | PriceUpdated(60e18, 100e18) |
| React #1 — PositionOpened | 0xb6ccc2a4c7120500a4c521fbef7d979dac22fa8cae98dad86c0c75d453bed9bd | Lasna 9225339 | PositionTracked |
| React #2 — PriceUpdated $100 | 0x7b44ccd9a516d6d441b1ed392b750b7651c450e721c2da33fa157da7906212c1 | Lasna 9225347 | PriceObserved, drawdown 0 |
| **React #3 — PriceUpdated $60 (HARD)** | **0x2d47eec5ea98f9321012383b35c331f3f2d98dd4afb992956983788b5f24712c** | **Lasna 9225349, gas 187.818** | **PriceObserved (drawdown 4000 bps, step −4000 bps) + StopLossRequested** |
| **Callback — executeStopLoss** | **0x796c38f68c38121a9e005daf32006562a973ee1b993b9ffcad011c9a6dab8d02** | **Base 63483981, gas 102.815** | **StopLossExecuted: 100 MOCK → 6.000 mUSD ke wallet** |

Latensi: update $60 (blok 63483975) → callback (blok 63483981) = 6 blok Base Sepolia
(~1,2 detik) + react Lasna di antaranya. Topic0 keempat event terverifikasi via
`cast keccak` (PositionTracked 0x7955028b…, PriceObserved 0xdfc1d82f…,
StopLossRequested 0xa4a5d3b6…, StopLossExecuted 0xcd949531…).

## State akhir terverifikasi (cast call)

- RSC: reactCount 3, stopLossCount 1, lastPrice $60, highWater $100, drawdownBps
  4000, trackedCount 1, isTracked(posisi baru) true, stopLossRequested true,
  **debt 0** (via system contract), balance **0,4361 lREACT**.
- Vault: posisi baru active = **false**; posisi lama 0xbb3f... tetap active = true
  (tidak tersentuh RSC, sesuai desain); MOCK vault 200; mUSD vault 4.000;
  ETH vault ~0,0000992.
- Wallet: mUSD 990.000 → **996.000 (+6.000)**; MOCK 999.800; ETH ~0,000358;
  lREACT wallet **0,1213**.
- Dana cukup untuk Hari 3–4 tanpa tambahan: RSC 0,4361 lREACT (~20 react lagi
  @ ~0,0213/react) + wallet 0,1213 lREACT untuk top-up + ETH ~0,000358.

## Biaya terukur

- Deploy WickGuardReactive: gas 1.678.458 @ 100 gwei ≈ 0,1678 lREACT + value 0,5.
- 1× react() WickGuard ≈ **0,0213 lREACT** (3 react = 0,0639; lebih mahal dari
  hello-world 0,0173 karena logika fitur + loop posisi).
- 1× callback executeStopLoss ≈ 0,0000008 ETH dari saldo vault.

## Diagnosis insiden (pemutus arus)

1. `forge create` gagal "Constructor argument count mismatch: expected 2 but got 3"
   — akar masalah: `--broadcast` diletakkan SETELAH `--constructor-args` sehingga
   ditelan sebagai argumen ke-3 (varian dari insiden Day-1 dengan `--value`).
   Perbaikan: `--constructor-args` SELALU paling akhir; semua flag lain sebelumnya.
   Tidak ada dana bergerak (gagal sebelum broadcast, nonce tetap 2).
2. `eth_estimateGas` gagal "contract creation code storage out of gas" — BUKAN
   ukuran kontrak (runtime 7.267 byte ≈ 1,45 jt gas storage) dan BUKAN limit blok
   (gasLimit Lasna 1.000.000.000, deploy HelloReactive 1.016.058 gas): estimator
   node Lasna yang gagal. Perbaikan: `--gas-limit` eksplisit (2.100.000) —
   estimasi dilewati.
3. `eth_sendRawTransaction` gagal "insufficient funds for gas * price + value"
   — akar masalah: harga gas default forge ~175 gwei × limit 3 jt + value 0,5 =
   1,025 lREACT > saldo 0,7938. Perbaikan: `--gas-price 100000000000` (= 100 gwei,
   harga `eth_gasPrice` node) + limit 2,1 jt + value 0,5 = 0,71 lREACT < saldo.
   Deploy lalu sukses (gas terpakai 1.678.458).
4. `cast logs` mengembalikan KOSONG di kedua chain padahal event ada (raw
   `eth_getLogs` via curl mengembalikan event yang benar) — jangan pakai
   `cast logs` untuk verifikasi di endpoint ini; pakai `eth_getLogs` mentah
   (python/curl) + `cast keccak` untuk topic0. Catatan Day-1 soal "cast logs
   dibatasi 200 blok" ternyata bukan batasnya — alatnya yang tidak mengembalikan
   apa-apa. (Juga: `eth_getLogs` Lasna menolak toBlock di atas latest — pakai
   latest aktual; dan proxy Base Sepolia menolak User-Agent default python —
   pakai header `curl/8.5.0`.)
5. Bug logika tertangkap SEBELUM deploy (review desain, bukan insiden on-chain):
   high-water hanya dari harga baru akan membuat crash pertama setelah deploy
   tidak pernah memicu (highWater = harga jatuh itu sendiri). Perbaikan:
   `highWater = max(highWater, prevPrice, price)`.
6. Bug tes: vault meng-emit `PositionOpened` SEBELUM `transferFrom`, jadi log
   PositionOpened adalah `logs[0]`, bukan `logs[1]` — 6 tes gagal sebelum
   diperbaiki; bukan bug kontrak.

## Langkah berikut (Hari 3)

NN on-chain (latih MLP kecil off-chain, bobot jadi konstanta) + band TINJAU
(550–849 → `DecisionRequested`) + `confirmStopLoss`/`dismissDecision`
(onlyAgent). Uji lokal: wick −25% pulih → TINJAU, bukan eksekusi langsung.
Lalu Hari 4: agen AI off-chain (listener event Lasna + LLM).
