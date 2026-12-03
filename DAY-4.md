# HARI 4 — Agen AI Off-Chain (Listener + LLM + Confirm/Dismiss)

Tanggal: 25 Nov 2026 ~23:00–23:35 WIB
Vonis: **SELESAI LOKAL — agen lengkap dan teruji; demo live belum dijalankan.**
Alasan demo live belum dijalankan: (1) API key Claude TIDAK DITEMUKAN di
mana pun (lihat §1) sehingga jalur LLM belum teruji terhadap API sungguhan;
(2) demo live butuh skenario wick BARU + dana yang sangat tipis (lihat §5).
Tugas run ini, sesuai brief: agen + uji lokal tuntas + laporkan apa yang
kurang untuk demo live.

## 1. API key Claude: TIDAK ADA

Pencarian (hanya ada/tidak, nilai tidak pernah dibaca/ditampilkan):
- Env: tidak ada variabel `ANTHROPIC_API_KEY` / `CLAUDE_*`.
- `~/.anthropic`, `~/.config/anthropic`, `~/.claude.json`: tidak ada.
- `~/.claude`: hanya direktori `skills`, tidak ada file kredensial.
- `/etc/environment`: hanya variabel proxy/CA.
- Scan repo `reactive-buildathon/`: tidak ada `ANTHROPIC_API_KEY` / `sk-ant-`.

**Yang dibutuhkan untuk live:** satu API key Claude (Anthropic Messages API),
disimpan sebagai env `ANTHROPIC_API_KEY` atau di `agent/.env` (lihat
`agent/.env.example`). Tanpa key, agen berjalan dalam mode stub — dan itu
dicatat jujur di setiap baris log keputusan (`engine: "stub"`), tidak pernah
disajikan sebagai penilaian LLM.

## 2. Arsitektur agen

Lokasi: `~/workspace/reactive-buildathon/agent/` (Node.js, tanpa dependensi
eksternal — `fetch` bawaan Node 24).

```
Lasna: DecisionRequested(positionId, score, features...)   (V3, band REVIEW)
  -> agent poll eth_getLogs di lasna-rpc.rnk.dev (raw JSON-RPC + UA header;
     `cast logs` mengembalikan kosong — insiden Day-2)
  -> verifikasi review masih pending on-chain (pendingActive) — SKIP bila
     sudah kedaluwarsa / di-dismiss / dimoot-kan eksekusi HARD
  -> verifikasi V3.agent() == wallet proyek
  -> bangun konteks: state V3 (lastPrice/lastScore/highWater), posisi vault
     (owner/amount/active/value), harga feed, saldo stable vault
  -> OBSERVASI harga Base Sepolia selama 60 detik (default)
       Wick hanya terungkap lewat pemulihan; saat event datang recoveryBps
       selalu 0, jadi putusan instan tidak bisa membedakan wick dari crash.
  -> putusan EXECUTE (confirmStopLoss) / HOLD (dismissDecision):
       LLM Claude bila key ada, stub deterministik bila tidak
  -> kirim tx sebagai agent terdaftar (wallet proyek, Lasna;
     gas-price 120 gwei / priority 10 gwei / limit 300k — base fee Lasna 100 gwei)
  -> tulis satu baris JSON ke decisions.jsonl (tanpa secret apa pun)
```

Kebijakan putusan (konservatif, PLAN.md §4.1/§4.5.6): EXECUTE hanya bila
data observasi mengonfirmasi crash berlanjut (drawdown makin dalam ≥500 bps
setelah event, atau nyaris tanpa bounce + skor ≥700 + drawdown ≥2000 bps).
HOLD bila pulih ≥1000 bps dari titik rendah event, atau bila ambigu.
Band HARD melewati agen sepenuhnya, jadi HOLD yang salah hanya menunda —
EXECUTE yang salah merealisasikan kerugian yang justru ingin dihindari.

File:

| File | Isi |
|---|---|
| `agent.mjs` | Listener, konteks, observasi, eksekusi, loop polling |
| `decision.mjs` | Prompt builder, panggilan Claude API, mesin stub, parser verdict |
| `config.mjs` | Alamat, RPC, gas, timeout (semua bisa di-override env) |
| `run-once.mjs` | CLI: proses satu review per positionId, atau `--latest` |
| `test-agent.mjs` | 9 unit test |
| `test-fork-e2e.mjs` | 17 cek E2E di fork anvil dari state live Lasna |
| `README.md` | Cara jalan, cara uji, rencana demo live |
| `.env.example` | Tempat key Claude (jangan commit key asli) |
| `decisions.jsonl`, `state.json` | Dibuat saat runtime (log + checkpoint listener) |

## 3. Hasil uji

### Unit test: 9/9 PASS (`node --test test-agent.mjs`)

- `decodeDecisionRequested` mem-parse event live wick Day-3-LIVE
  (blok 9227475, tx 0xfb2b35af…): skor 812, drawdown 2500, step −2500,
  volatilitas 1428, recovery 0 — sama persis dengan laporan Day-3-LIVE.
- Stub: HOLD untuk wick yang pulih; EXECUTE untuk crash yang makin dalam;
  EXECUTE untuk crash tanpa bounce + skor tinggi; HOLD untuk kasus ambigu
  (default konservatif); override `STUB_VERDICT` memaksa kedua cabang.
- Parser verdict: JSON ketat diterima, output non-JSON / verdict tak dikenal
  / tanpa alasan ditolak.
- Prompt builder memuat skor, fitur, dan jalur harga observasi.
- `decideLLM` tanpa key melempar error yang jelas (`ANTHROPIC_API_KEY is
  not set`) — agen menangkapnya, jatuh ke stub, dan mencatatnya.

### Fork E2E: 17/17 PASS (`node test-fork-e2e.mjs`)

Anvil fork state live Lasna (@ blok 9228639), system contract
(`0x8888…`) di-impersonate untuk memanggil `react()` dengan log
`PositionOpened` + `PriceUpdated` hasil rakitan → review pending NYATA
di fork (skor 695 dan 693, dalam band REVIEW 550–849). Agen dijalankan
melawan fork untuk kedua cabang:

| Cek | Hasil |
|---|---|
| Review terbentuk, skor dalam band REVIEW | 695, 693 ✓ |
| HOLD → `dismissDecision` tereksekusi (tx fork 0x12bbec26…) | outcome DISMISSED, engine stub ✓ |
| Setelah dismiss: `pendingActive` false | ✓ |
| Setelah dismiss: cooldown 1 jam ter-set | ✓ |
| Event `DecisionDismissed` ter-emit di fork | ✓ |
| EXECUTE → `confirmStopLoss` tereksekusi (tx fork 0x784faeb3…) | outcome CONFIRMED, engine stub ✓ |
| Setelah confirm: `stopLossRequested` true | ✓ |
| Setelah confirm: `pendingActive` false | ✓ |
| Event `DecisionConfirmed` + `StopLossRequested` ter-emit | ✓ |
| `decisions.jsonl` berisi 2 entri, tanpa material secret | ✓ |

Tidak ada dana live yang bergerak; tidak ada yang di-broadcast ke chain
nyata. (Tx hash di atas adalah tx fork anvil, bukan tx live.)

### Listener live (read-only)

`node agent.mjs` dimulai dan polling Lasna live tanpa error (tidak ada
review baru — review wick Day-3-LIVE sudah moot, dan guard SKIP agen
menangani persis kasus itu: `pendingActive` posisi wick = false,
terverifikasi via cast).

## 4. Bug yang tertangkap saat pengujian (sudah diperbaiki)

1. **Perbandingan alamat case-sensitive** (`agent.mjs`): `agent()` dari
   `eth_call` mengembalikan huruf kecil, sementara alamat wallet proyek
   disimpan checksummed — guard agent selalu melempar. Perbaikan:
   bandingkan keduanya dalam huruf kecil (juga untuk keypair).
2. **Regex tx hash mengambil blockHash** (`agent.mjs`): output `cast send`
   menaruh `blockHash` sebelum `transactionHash`, sehingga regex
   `0x[0-9a-f]{64}` pertama menangkap block hash dan polling receipt
   gagal 60 detik (padahal tx-nya sudah tereksekusi — efek on-chain
   terverifikasi). Perbaikan: pakai `cast send --json` dan parse field
   `transactionHash`.

## 5. Yang kurang untuk demo live

### (a) Skenario wick BARU

Review pending dari uji wick Day-3-LIVE sudah moot (posisinya tereksekusi
di uji crash). Demo Hari 4 butuh skenario baru dari nol:
deposit 100 MOCK → harga $100 (restore) → $75 (wick, REVIEW) → agen
observasi → HOLD (dismiss, posisi selamat) → harga $100 pulih; lalu
skenario kedua untuk EXECUTE (crash berlanjut → confirm → callback).

### (b) Dana — tipis tapi cukup untuk satu kali (terverifikasi 25 Nov ~23:30 WIB)

| Saldo | Nilai |
|---|---|
| V3 | **0,03904 lREACT** |
| Wallet proyek | **0,0444 lREACT + 0,000124 ETH** Base Sepolia |
| Biaya satu skenario wick | restore react ~0,021 + REVIEW react ~0,038 = **~0,059 lREACT** (V3); tx agen ~0,018–0,024 lREACT (wallet) |
| Kekurangan di V3 | ~0,02 lREACT — ditutup dengan top-up internal dari wallet (seperti top-up +0,05 lREACT di Day-3-LIVE), menyisakan wallet ~0,0244 lREACT untuk tepat ~1 tx agen. Cadangan: ETH 0,000124 → ~0,0124 lREACT via faucet. |

Kesimpulan: demo live BISA jalan dengan transfer internal saja, tanpa dana
baru dari givi — tapi tanpa margin untuk percobaan kedua atau kesalahan.
Top-up kecil (~0,001 ETH Sepolia ≈ 0,1 lREACT) akan memberi margin aman;
tidak wajib.

### (c) API key Claude

Wajib untuk demo jalur LLM yang sesungguhnya. Tanpa key, demo berjalan
dalam mode stub dan wajib dilabeli demikian (bukan "AI memutuskan").
Jalur LLM sudah dibangun lengkap (prompt + parsing + fallback ke stub bila
API gagal) tapi BELUM teruji terhadap API sungguhan — uji live pertama
harus memverifikasi respons API nyata sebelum direkam untuk video demo.

## 6. Berikutnya

Hari 5 (PLAN §4.3): dashboard + driver skenario; Hari 6: paket submit +
video. Prasyarat yang tertunda: key Claude + keputusan dana demo live (§5).
