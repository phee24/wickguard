# LIVE LOOP 1 — WickGuard hello-world (Lasna ↔ Base Sepolia)

Tanggal: 25 Nov 2026 ~21:31–21:40 WIB
Vonis: **LOOP LIVE JALAN** — Ping(42) Base Sepolia → react() Lasna → callback myCallback(42) Base Sepolia, semua status sukses, terverifikasi on-chain.

## Dana
- Awal: wallet proyek 0,02 ETH Base Sepolia, 0 lREACT.
- Faucet: 0,019 ETH → **1,9 lREACT** (rate 100:1 persis, tanpa cap). Sisa ETH 0,001 untuk gas.

## Alamat kontrak (wallet proyek 0x0182caaCB8942d09Ed549D92D8e93cF70a2C94a8)
| Kontrak | Chain | Alamat |
|---|---|---|
| PingOrigin | Base Sepolia | 0xd38C34e93b9C17F0C00873C13cdB1CcC77eC7fCd |
| HelloReactive (RSC) | Lasna | 0x7A8f1daf486610B6F8F461ec6a0117Fb0DF1b07a |
| HelloCallback | Base Sepolia | 0x01C974bc50999102Afe5BA22b4932c3e361f17C5 |

## Transaction hashes (full loop)
| Langkah | Tx hash | Explorer |
|---|---|---|
| Faucet request(address) 0,019 ETH | 0x1d2cd1532b5d5c11f2a93f236d024aa4b0a8385f4b8d19b40feded668354bf83 (blok 63476723, status 1) | https://sepolia.basescan.org/tx/0x1d2cd1532b5d5c11f2a93f236d024aa4b0a8385f4b8d19b40feded668354bf83 |
| Deploy PingOrigin | 0x492d1400ad7111720124f5f203e937ec17d42ab3403de801e04a9e951bc18596 | https://sepolia.basescan.org/tx/0x492d1400ad7111720124f5f203e937ec17d42ab3403de801e04a9e951bc18596 |
| Deploy HelloReactive (value 1 lREACT) | 0x49cc30e3a8fe0cefbe3b04b9aaed52ec8d4f6ecc49feda5a0a0abd2119aabf41 | https://lasna.reactscan.net/tx/0x49cc30e3a8fe0cefbe3b04b9aaed52ec8d4f6ecc49feda5a0a0abd2119aabf41 |
| Deploy HelloCallback (value 0,0005 ETH) | 0x5fa01e5d1aab2cadcfee2fad77158b7b0a571f173958902ce53e2f8adbf30e48 | https://sepolia.basescan.org/tx/0x5fa01e5d1aab2cadcfee2fad77158b7b0a571f173958902ce53e2f8adbf30e48 |
| setRecipient → HelloCallback | 0x5bfa4bfd52cce915feda0fe15fa1fecb43d968bcce0dff79e7bd6a7dafb05986 (blok 9224218, status 1) | https://lasna.reactscan.net/tx/0x5bfa4bfd52cce915feda0fe15fa1fecb43d968bcce0dff79e7bd6a7dafb05986 |
| Ping(42) origin | 0xc44c9739a6c273591010cea7d3ff26928b2aee0b0accb315b06504c4c934f347 (blok 63477997, status 1) | https://sepolia.basescan.org/tx/0xc44c9739a6c273591010cea7d3ff26928b2aee0b0accb315b06504c4c934f347 |
| **Reactive tx (react() Lasna)** | **0x41eb40d0e3999b2e7e2ac476aa22617e92e11b5f1c6e4e3d268fc6839d9c8395 (blok 9224238, gas 133.363, status 1)** | https://lasna.reactscan.net/tx/0x41eb40d0e3999b2e7e2ac476aa22617e92e11b5f1c6e4e3d268fc6839d9c8395 |
| **Callback tx (myCallback Base Sepolia)** | **0xda0ca967f861f9700ac6f83630ae7e6ab92e151162fd9dc5256e34d5e1105e2b (blok 63478001, gas 138.370, status 1)** | https://sepolia.basescan.org/tx/0xda0ca967f861f9700ac6f83630ae7e6ab92e151162fd9dc5256e34d5e1105e2b |

## State akhir terverifikasi (5× cek, stabil)
- RSC: lastValue 42, reactCount 1, **debt 0**, balance 0,9827 lREACT.
- Callback: lastValue 42, callCount 1, balance ~0,000499 ETH.
- Wallet: 0,7938 lREACT + ~0,000494 ETH Base Sepolia.
- Latensi loop: react + callback tercatat < 1 menit setelah Ping.

## Biaya terukur
- 1× react() ≈ **0,0173 lREACT** (saldo RSC 1,0 → 0,9827). Sisa RSC cukup untuk ~56 react lagi; wallet pegang 0,79 lREACT untuk top-up.
- 1× callback ≈ 0,000001 ETH dari saldo kontrak callback.

## Diagnosis insiden (pemutus arus)
1. Faucet `request(address)` gagal estimasi gas 2× — akar masalah: saldo wallet PERSIS 0,02 ETH dan value yang dikirim 0,02 ETH penuh, sisa 0 untuk gas. Perbaikan: kirim 0,019 ETH (sisa 0,001 ETH untuk gas semua tx Base Sepolia). Mekanisme faucet terverifikasi dulu dari 2 sumber: docs resmi (fresh crawl 25 Nov) + selector `request(address)` = 0x27c78c42 ada di bytecode kontrak.
2. `forge create` gagal 2× "Constructor argument count mismatch: expected 3 but got 5" — akar masalah: flag `--constructor-args` greedy, menelan `--value 1ether` sebagai 2 argumen tambahan. Perbaikan: `--value` diletakkan SEBELUM `--constructor-args`.
3. `cast logs` Base Sepolia dibatasi 200 blok per query — pakai rentang sempit di sekitar blok target.
4. Reactscan API (/api dan /api/v2) mengembalikan HTML, bukan JSON — hash setRecipient ditemukan lewat scan `eth_getBlockByNumber` full-tx di 40 blok setelah blok deploy RSC.

## Langkah berikut (Hari 1)
PriceFeed + GuardedVault di Base Sepolia, lalu RSC WickGuard inti. Dana cukup: RSC 0,98 lREACT + wallet 0,79 lREACT + ETH ~0,0005.
