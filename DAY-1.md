# HARI 1 — WickGuard Origin (Base Sepolia)

Tanggal: 25 Nov 2026 ~21:44–22:00 WIB
Vonis: **SELESAI** — PriceFeed + 2 token mock + GuardedVault ter-deploy di Base
Sepolia, 18/18 unit test lolos, alur dasar (deposit → valuasi → crash harga)
terverifikasi on-chain.

## Kontrak (wallet proyek 0x0182caaCB8942d09Ed549D92D8e93cF70a2C94a8)

| Kontrak | Chain | Alamat | Deploy tx |
|---|---|---|---|
| MockToken MOCK ("WickGuard Mock Asset", 1 jt) | Base Sepolia | 0x0716F5878964A5082f16cc0fe0a2F9EA2f33e8EF | 0xdb0896470048cb6bb09dab839de4ea2d55d0db1e7a9e1e1e5f09b42d52e64b3a |
| MockToken mUSD ("WickGuard Mock USD", 1 jt) | Base Sepolia | 0x3810F6b1D76176Bc2F6Fd83457923BEB506C7904 | 0x7978dabfa3a588c7d481cc97f05224cc44c941207f819a6fd6bdded4d2c11c1f |
| PriceFeed | Base Sepolia | 0xd82e6c6bD9A509426a469980a50262FE59A00Fd3 | 0xdbe834a866bd97e804ace7c092b6bf07dd286c14592a6e22812d5c5594e40922 |
| GuardedVault (AbstractCallback, value 0,0001 ETH) | Base Sepolia | 0xE756466d366BA24721F7C5F6b2E576e9f91E2Fc3 | 0xe10e983ab8b8aa4f62049835e76402cf033956e76b084d955ec1d8e12876bcc7 |

## Desain (sesuai PLAN.md §4.1)

- **PriceFeed**: harga USD 18 desimal, `PriceUpdated(price, prevPrice, timestamp)`.
  Hanya perubahan ≥0,5% yang emit (perubahan lebih kecil revert
  `PriceChangeTooSmall`) — feed yang cerewet membakar lREACT di Lasna
  (~0,0173 lREACT per react). `updatePrice` hanya owner (wallet proyek).
- **GuardedVault**: `deposit(amountAsset)` → posisi (id =
  keccak256(owner, counter)), `positionValue` = amount × harga feed / 1e18.
  `executeStopLoss(reactive_, positionId)` diguard ganda
  `onlyServiceProvider` + `onlyCallbackSender`; konversi posisi ke mUSD pada
  harga feed saat callback, bayar ke pemilik posisi, emit `StopLossExecuted`.
  Posisi sudah dieksekusi tidak bisa dieksekusi ulang; stable tidak cukup
  → revert `InsufficientStable` (bukan filter diam-diam).
- **Wiring vault (terverifikasi via cast call)**: `_CALLBACK_SENDER` =
  0x01C974bc50999102Afe5BA22b4932c3e361f17C5 (alamat RSC prediksi, lihat bawah),
  `_SERVICE_PROVIDER` = proxy Base Sepolia
  0x476F44b11F5C942c58f4c8E3d0300E5710743585, priceFeed/asset/stable sesuai
  tabel, positionCounter = 1.

## Unit test lokal — 18/18 PASS (`forge test`)

13 test Day-1 baru (`test/Day1.t.sol`): token transfer/approve, first-set
emit, perubahan <0,5% revert, tepat 0,5% lolos, turun harga lolos, harga 0
revert, hanya owner, deposit + valuasi, deposit 0 revert, stop-loss ditolak
non-proxy, ditolak sender salah, jalur sukses (100 MOCK @ $60 → 6.000 mUSD
ke pemilik, posisi nonaktif, eksekusi kedua revert), stable kurang revert.
3 test OmniLoop + 2 test Counter lama tetap hijau. Build bersih kecuali
warning lint kosmetik di skeleton hello-world lama (bukan kode baru).

## Uji alur dasar on-chain (semua status 1)

| Langkah | Tx hash | Blok | Hasil |
|---|---|---|---|
| updatePrice $100 | 0xb3c510cf42cef32bbbfeb71d719fcb6b750721da4dabff477dfd2922ceeb69bd | 63481261 | PriceUpdated(100e18, 0) |
| Transfer 10.000 mUSD → vault | 0x3f004614f0dff23d028d7aa3907d07455bccfe66ce381424268f4824c7369ee8 | 63481271 | Vault mUSD = 10.000e18 |
| Approve 100 MOCK | 0x75c1b6e54bfbcd2bda88216373c2a75387f281327dcddc8ad5bc7483e8e2bec4 | — | ok |
| Deposit 100 MOCK | 0xc98cfcb1d93c107939d6cd3a17310040b62400d0405fa4d2e2b5b124606a1dd5 | 63481305 | PositionOpened, id 0xbb3f8da21a0b51521eb5d6b38382a78604eecbb900557423363d6fcd0bc8200e |
| updatePrice $60 (−40%) | 0x7ed1ce00524e7c946dc1ea00428574394a158b2ef0f45040133cae8f97140021 | 63481414 | PriceUpdated(60e18, 100e18) |

State akhir terverifikasi (cast call): posisi pemilik = wallet proyek,
amount 100e18, active = true; `positionValue` $10.000 → **$6.000** setelah
crash; vault MOCK 100e18, mUSD 10.000e18, ETH 0,0001; wallet ETH
~0,000361 (awal Hari 1 ~0,000494 — total belanja Hari 1 ~0,000133 ETH:
4 deploy + 5 tx, gas 0,02 gwei).

## Yang BELUM teruji live (menunggu Hari 2)

`executeStopLoss` on-chain via callback Reactive asli belum bisa diuji —
HelloReactive tidak memanggil vault ini. Jalur guard + suksesnya sudah
terbukti di unit test lokal (proxy di-prank). Uji live-nya adalah loop E2E
Hari 2 (RSC WickGuard → callback → StopLossExecuted).

## WIRING KRITIS untuk Hari 2 — baca sebelum deploy RSC

Vault ini diikat ke alamat RSC **prediksi**
`0x01C974bc50999102Afe5BA22b4932c3e361f17C5` = CREATE berikutnya dari wallet
proyek di Lasna (nonce Lasna saat ini = 2). Bukti prediksi: `cast
compute-address --nonce 2` menghasilkan alamat itu, DAN deploy HelloCallback
di Base Sepolia (nonce 2 wallet yang sama) mendarat persis di alamat itu —
konfirmasi on-chain bahwa CREATE(wallet, 2) = alamat tersebut.

**Aturan Hari 2:** deploy WickGuardReactive HARUS menjadi tx Lasna
berikutnya dari wallet proyek (nonce 2, `forge create` biasa — BUKAN
CREATE2). Verifikasi alamat hasil deploy == alamat prediksi SEBELUM
`setRecipient`. Bila berbeda (mis. ada tx Lasna lain yang menyelak),
vault ini BRICK (sender tidak cocok) → redeploy vault dengan sender yang
benar (biaya redeploy ~0,00003 ETH, murah).

## Langkah berikut (Hari 2)

WickGuardReactive di Lasna: subscription PriceUpdated + PositionOpened,
state posisi, fitur, band KERAS → callback executeStopLoss; wiring
(deploy RSC → setRecipient ke vault → loop E2E pertama: harga −40% →
stop-loss tereksekusi, simpan semua tx hash). Dana: RSC 0,9827 lREACT +
wallet 0,7938 lREACT + ETH ~0,000361 — cukup, tanpa tambahan.

## Insiden (pemutus arus)

1. `forge create` pertama TIDAK broadcast (default simulasi di versi
   Foundry ini) — perbaikan: tambah flag `--broadcast` di semua deploy.
   Tidak ada dana yang bergerak pada percobaan itu.
