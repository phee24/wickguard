# HARI 5 — Dashboard + Driver Skenario

Tanggal: 25 Nov 2026 ~23:00–24:00 WIB
Vonis: **SELESAI LOKAL — dashboard live terverifikasi + kedua skenario
driver PASS end-to-end di fork; tidak ada dana live yang bergerak.**

## 1. Dashboard (`dashboard/`)

Tampilan state live sistem, semua angka dibaca dari chain saat collect
(tidak ada hardcode).

| File | Isi |
|---|---|
| `collect.mjs` | Collector state live (raw JSON-RPC + UA header + fallback RPC). Tulis `state.json`. |
| `render.mjs` | `state.json` → `index.html` mandiri (tanpa aset eksternal/CDN). |
| `dashboard.mjs` | CLI teks: `node dashboard.mjs` (live) / `--from-file`. |
| `state.json` | Snapshot terakhir (25 Nov ~23:50 WIB). |
| `index.html` | Halaman dashboard hasil generate. |
| `test-dashboard.mjs` | Tes baca live: 31 cek, **ALL PASS**. |
| `README.md` | Cara pakai + catatan RPC. |

Isi dashboard: skor NN terakhir + band (HARD ≥850 / REVIEW 550–849),
harga + high-water, drawdown/volatilitas/recovery, counter react /
stop-loss / review, saldo + debt V3 (0), jalur harga (grafik
PriceUpdated), posisi vault (jumlah/nilai/aktif/review/stop-loss),
saldo vault + wallet, review `DecisionRequested` terakhir, log
keputusan agen (`decisions.jsonl`), alamat kontrak + tautan explorer.

Verifikasi live (test-dashboard, 25 Nov ~23:50 WIB): V3 reactCount 6,
stopLossCount 2, reviewCount 1, lastScore **955** (HARD), harga $60,
high-water $100, debt 0, saldo 0,0390356 lREACT; feed $60 (prev $100);
vault 8.000 mUSD / 200 MOCK; wallet 988.000 mUSD / 0,0444 lREACT /
999.600 MOCK; 2 posisi (keduanya tertutup, stop-loss diminta); review
wick skor 812; 0 error pengumpulan.

## 2. Driver skenario (`driver/`)

Menjalankan skenario demo end-to-end secara terkontrol
(deposit → gerak harga → react → keputusan agen / callback) dengan
assertion on-chain tiap langkah.

| File | Isi |
|---|---|
| `drive.mjs` | Mesin inti: fork, simulasi relayer, runner langkah, pre-check dana live. |
| `scenarios/wick.mjs` | Wick −25% → REVIEW → agen HOLD → posisi selamat. |
| `scenarios/crash.mjs` | Crash −40% → HARD → callback → posisi tertutup, wallet +6.000 mUSD. |
| `run.mjs` | CLI: `node run.mjs <wick\|crash> [--mode fork\|live] [--agent-mode ...] [--topup ...]`; tulis laporan ke `runs/`. |
| `test-driver.mjs` | Tes fork kedua skenario. **ALL PASS.** |
| `README.md` | Cara pakai + semua quirk fork. |
| `runs/` | Laporan run (JSON). |

### Hasil uji fork (`node test-driver.mjs`, 25 Nov ~23:50 WIB)

- **wick: PASS 15/15 langkah.** Approve → deposit (posisi
  `0x5f5c11…`) → $100 restore (skor 44) → $75 wick (skor **695**,
  band REVIEW) → review pending → agen stub observasi + recovery $100
  → **DISMISSED / HOLD** → posisi aktif, review cleared.
- **crash: PASS 13/13 langkah.** Approve → deposit → $100 restore
  (skor 44) → $60 crash (skor **956**, HARD) → stopLossRequested →
  callback simulasi → posisi inactive → wallet mUSD **+6.000** →
  stopLossCount +1.
- Skor memakai assertion band, bukan nilai persis: jendela harga fork
  sedikit berbeda dari Day-3-LIVE (wick 695 di fork vs 812 live;
  crash 956 vs 955 — nyaris identik).
- CLI terverifikasi: `node run.mjs wick` → PASS 15/15 + laporan
  `runs/wick-fork-2026-11-25T16-53-00-172Z.json`. Fork deterministik:
  run ulang menghasilkan tx hash yang sama.
- **Pre-check dana live terverifikasi (tanpa tx):** `fundsCheck`
  membaca saldo live (V3 0,0390356 < butuh 0,059) dan MEMBATALKAN
  dengan pesan eksak: top-up 0,0200 lREACT dari wallet (0,0444
  tersedia) lalu jalankan lagi dengan `--topup 0.0200`. Tidak ada
  dana live yang bergerak dalam run Hari 5.

### Mode fork vs live

- **Fork (default, aman):** dua anvil fork dari state live (Lasna
  port 8545 + Base Sepolia port 8546). Driver memainkan relayer:
  `react()` hasil rakitan (impersonasi system contract, pola Day-4)
  untuk tiap log origin + simulasi callback (impersonasi callback
  proxy). Keypair proyek tidak pernah dibaca.
- **Live (`--live`):** langkah yang sama di testnet nyata dengan
  relayer sungguhan. Wajib flag eksplisit + pre-check dana; batal bila
  dana kurang. `--topup <lreact>` memindah lREACT wallet → V3 dulu
  (eksplisit, opt-in).

## 3. Insiden + perbaikan (semua tercatat di README masing-masing)

1. **publicnode 403 untuk `cast`** (baru, 25 Nov): endpoint
   `base-sepolia-rpc.publicnode.com` menantang `cast` dengan HTTP 403
   Cloudflare (tanpa User-Agent), sementara `fetch` ber-UA tetap
   jalan dan `sepolia.base.org` + `base-sepolia.drpc.org` tetap
   menjawab cast. Collector memakai fetch + daftar fallback dan
   mencatat endpoint mana yang menjawab.
2. **Anvil fork Lasna: hardfork harus Cancun (default), BUKAN
   shanghai.** System contract `requestCallbackV_1_0` memakai opcode
   pasca-Shanghai — di bawah shanghai, react HARD revert dengan
   `EVM error NotActivated` (terbukti via simulasi eth_call).
3. **Tapi fork Lasna Cancun gagal eth_call sebelum blok pertama:**
   `Excess blob gas not set` (header Lasna tanpa excessBlobGas).
   Perbaikan: driver mine 1 blok kosong dulu setelah fork naik;
   setelah itu `latest` menunjuk blok buatan anvil dan semua read
   jalan (terverifikasi: lastScore 955, reactCount 6).
4. **Fork Base Sepolia: JANGAN pakai `--hardfork shanghai`.** Di
   bawah shanghai, tx diterima pool tapi blok yang di-mine kosong
   selamanya (terbukti: approve pending melewati `anvil_mine`
   eksplisit); tx yang sama langsung mined di bawah Cancun default.
5. **Gas limit fork 300k @ 1 gwei (bukan 500k @ 10 gwei).** Anvil
   memvalidasi max cost terhadap saldo FORKED wallet (0,000124 ETH)
   bahkan untuk akun impersonasi — tx signed ditolak `Insufficient
   funds for gas * price + value` (500k × 10 gwei = 0,005 ETH).
   Akun impersonasi di-fund 10 ETH via `anvil_setBalance`.
6. **Fork URL Base: `sepolia.base.org`.** drpc.org timeout di free
   plan saat anvil fetch genesis state (`Request timeout on the free
   plan`); publicnode 403 untuk klien non-UA.
7. **Jendela price path meluncur cepat:** 10k blok Base Sepolia ≈
   33 menit, jadi event Day-3 keluar jendela dalam sejam. Collector
   kini backfill per chunk 10k blok sampai ≥20 event atau 100k blok
   ke belakang (saat ini 8 event).
8. **Fork readiness 60s → 120s:** init fork kadang lambat saat RPC
   sibuk (sekali flake 25 Nov).

## 4. Yang kurang untuk demo live (tidak berubah dari Day-4)

1. **Skenario wick BARU** — review Day-3-LIVE sudah moot. Driver
   sudah siap menjalankannya live (`node run.mjs wick --mode live`,
   dengan `--topup 0.02` bila perlu).
2. **Dana — tipis tapi cukup satu kali** (terverifikasi 25 Nov
   ~23:50 WIB: V3 0,03904 lREACT, wallet 0,0444 lREACT + ETH
   0,000124). Satu skenario wick butuh ~0,059 lREACT di V3 +
   ~0,036 lREACT di wallet untuk tx agen. Top-up internal 0,02
   lREACT menutup kekurangan; tanpa margin untuk percobaan kedua.
3. **API key Claude** — wajib untuk demo jalur LLM yang sesungguhnya;
   tanpa key, demo jalan mode stub dan wajib dilabeli demikian.

## 5. Berikutnya

Hari 6 (PLAN §4.3): paket submit + video — jalankan ulang kedua
skenario live via driver, kumpulkan tx hash loop penuh (origin →
reactive → callback), verifikasi kontrak Sourcify, rekam video
demo < 3 menit, isi BUIDL. Target submit ≤ 4 Des 2026.
