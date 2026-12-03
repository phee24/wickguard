# SPIKE Hari 0 — WickGuard (Reactive Omni Buildathon)

Tanggal: 25 Nov 2026, ~19:45–20:00 WIB
Vonis: **LANJUT** — stack terbukti jalan; satu-satunya gerbang adalah dana testnet (ETH Sepolia), bukan kegagalan teknis.

## Langkah 1 — RPC Lasna: DIPUTUSKAN

| Kandidat | Hasil | Bukti |
|---|---|---|
| `https://lasna-rpc.rnk.dev/` | **HIDUP — dipakai** | `cast block-number` → `9217963`; `eth_chainId` → `0x512577` (= 5318007); curl `eth_blockNumber` → `0x8ca7a1`, HTTP 200, 1,27 dtk |
| `https://lasna-omni-rpc.rnk.dev/` | **MATI** | curl POST → HTTP 000, balasan kosong; cast → TLS `peer closed connection without sending TLS close_notify` |
| Explorer `https://lasna.reactscan.net/` | **HIDUP** | HTTP 200, 2,05 dtk |
| Explorer `https://lasna-omni.reactscan.net/` | **MATI** | HTTP 000 |
| Base Sepolia `https://sepolia.base.org` | **HIDUP** | `eth_blockNumber` → `0x3c814c5`, HTTP 200 |

Catatan: satu panggilan `cast block-number` pertama ke lasna-rpc tidak mengeluarkan output (timeout 30 dtk, kemungkinan pemanasan proxy); ulangan langsung berhasil (`9217963`). Endpoint + explorer yang dipakai: **lasna-rpc.rnk.dev / lasna.reactscan.net** (sesuai docs terkini, bukan blog Mei).

## Langkah 2 — Library + compile: LOLOS

- Nama paket PERSIS dari link GitHub di halaman docs Reactive Contracts (tautan `AbstractReactive`): **`Reactive-Network/reactive-lib-omni`** — BUKAN `reactive-lib`. Terpasang `tag=v0.1.0 @ 3ade0dcf1d27e67e5783ef807e73a1b9e0c0cce8`.
- **`Reactive-Network/reactive-test-lib`** terpasang (cabang default, tanpa tag).
- Remapping (`wickguard/remappings.txt`): `@reactive/=lib/reactive-lib-omni/`, `reactive-test-lib/=lib/reactive-test-lib/`, `forge-std/=lib/forge-std/src/` (catatan: remapping forge-std awal sempat salah arah ke `lib/forge-std/`, diperbaiki).
- Proyek Foundry: `wickguard/` (`forge init`, solc 0.8.29 sesuai pragma docs `^0.8.29`).
- Skeleton docs dikompilasi: `src/PingOrigin.sol` (origin dummy), `src/HelloReactive.sol` (skeleton docs + `requestCallbackV_1_0` + `setRecipient`/`coverDebt`), `src/HelloCallback.sol` (skeleton docs + state tercatat). **`forge build` LOLOS** (satu warning lint `missing-zero-check` di `myCallback` — itu kode skeleton docs sendiri, kosmetik).

### Temuan penting: reactive-test-lib TIDAK kompatibel dengan model Omni

Test-lib dibangun untuk model LEGACY dan tidak bisa menggerakkan kontrak Omni:
1. Mock system contract di-etch di alamat legacy `0xfffFfF`, sedangkan Omni memakai system contract `0x8888...8888`.
2. Simulator memanggil `react()` dengan prank dari `0xfffFfF` — guard `onlySystem` Omni (msg.sender harus `0x8888...8888`) menolaknya.
3. Simulator mengurai event `Callback` yang sudah deprecated; kontrak Omni memakai `requestCallbackV_1_0` — `MockSystemContract` bahkan tidak mengimplementasikan fungsi itu.
4. (Satu konstanta cocok: `REACTIVE_IGNORE` identik `0xa65f96fc…` di kedua lib.)

Dampak: test-lib tetap terpasang sebagai referensi, tapi loop lokal dibuktikan dengan harness buatan sendiri (lihat langkah 3). Fallback ini sesuai risiko §4.5 butir 2 di PLAN.md.

## Langkah 3 — Hello-world loop

### Lokal (Foundry, harness Omni buatan sendiri): LOLOS 3/3

`test/OmniLoop.t.sol` — mock system contract Omni di-etch di `0x8888...8888`, mock proxy tujuan, alur penuh:
`Ping(42)` → log nyata ditangkap → `react()` dipanggil sebagai system contract → `CallbackRequest` tercatat → proxy menyuntikkan alamat RSC sebagai argumen pertama payload → `myCallback` tereksekusi dengan kedua guard lolos.

```
Ran 3 tests for test/OmniLoop.t.sol:OmniLoopTest
[PASS] testFullLoop() (gas: 443855)
[PASS] testReactRejectsNonSystemCaller() (gas: 40211)
[PASS] testSubscribeRecorded() (gas: 27583)
Suite result: ok. 3 passed; 0 failed; 0 skipped
```

### Live (Lasna + Base Sepolia): TERBLOKIR DANA — bukan gagal logika

Wallet proyek (keypair BARU, bukan wallet givi):
- Alamat: `0x0182caaCB8942d09Ed549D92D8e93cF70a2C94a8`
- Disimpan: `~/workspace/reactive-buildathon/hidden/wickguard-keypair.json` (mode 600, dir `hidden/` mode 700)
- Saldo terverifikasi: **Base Sepolia 0 ETH** (`cast balance` via sepolia.base.org), **Ethereum Sepolia 0 ETH** (`eth_getBalance` via publicnode → `0x0`), **Lasna 0 lREACT** (`cast balance` via lasna-rpc.rnk.dev).
- Kontrak faucet lREACT Base Sepolia `0x2afaFD298b23b62760711756088F75B7409f5967` terverifikasi ADA (bytecode terbaca via `cast code`).

Tanpa ETH testnet, tidak ada deploy yang bisa jalan di chain mana pun (gas Lasna dibayar lREACT, gas Base Sepolia dibayar ETH). Loop live belum dicoba — bukan karena gagal, tapi karena prasyarat dananya nol.

## Langkah 4 — lREACT: BELUM DIJALANKAN

Butuh **0,1 ETH Sepolia → 10 lREACT** via faucet `0x2afaFD298b23b62760711756088F75B7409f5967` (Base Sepolia). ETH-nya tidak ada. Opsi faucet Base Sepolia publik umumnya butuh akun/login (Alchemy, QuickNode, dsb.) — sesuai instruksi, TIDAK diburu tanpa melapor.

**Yang dibutuhkan dari givi:** ~0,1 ETH Base Sepolia (atau Ethereum Sepolia) ke alamat proyek `0x0182caaCB8942d09Ed549D92D8e93cF70a2C94a8` — dari faucet yang bisa ia akses dari perangkatnya, atau transfer dari saldo testnet yang sudah ia miliki. Setelah ETH masuk: 1 tx `cast send <faucet> "request(address)" <alamat> --value 0.1ether` → 10 lREACT → deploy + loop live bisa jalan.

## Vonis akhir: LANJUT

- RPC + explorer ditetapkan, library terpasang dengan nama persis dari docs, skeleton compile, loop logika terbukti 3/3 secara lokal.
- Tidak ada temuan yang menggugurkan proyek. Gerbang berikutnya hanya dana testnet — begitu ETH masuk, langkah live (deploy RSC Lasna → deploy callback Base Sepolia → set recipient → picu Ping → verifikasi reactive tx + callback tx di explorer) bisa dieksekusi langsung dengan kode yang sudah ada.

## Insiden

- Satu panggilan `exec` (cek saldo Eth Sepolia via `https://rpc.sepolia.org`) menggantung 30 dtk dan persetujuan terkaitnya kedaluwarsa; saldo yang sama kemudian terverifikasi lewat RPC lain (publicnode, `0x0`). Tidak ada langkah yang tertunda persetujuannya lagi.
- `forge install` pertama gagal karena proyek di-init `--no-git` (submodule butuh repo git); diperbaiki dengan `git init` lokal, lalu kedua library terpasang.
