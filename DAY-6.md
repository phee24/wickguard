# HARI 6 — Paket Submit + Video

Tanggal: 25–26 Nov 2026 (~00:00–01:30 WIB)
Vonis: **PAKET SUBMIT SIAP — kecuali 3 langkah yang butuh tangan/approval
(§6). Tidak ada dana live yang bergerak di run ini (keputusan sengaja —
lihat §1).**

## 1. Skenario live: TIDAK dijalankan (keputusan berbasis angka, bukan asumsi)

### 1.1 Temuan: estimasi dana driver undercount

Estimasi driver (`wick`: V3 0,059 + wallet 0,036) hanya menghitung 2 react
(restore + REVIEW). Nyatanya satu skenario wick live butuh **4 react V3**
(deposit `PositionOpened` + restore + REVIEW + recovery — V3 subscribe
kedua event, terverifikasi di `WickGuardReactiveV3.sol:117-122`) plus 1 tx
agen. Biaya per react terukur dari Day-3-LIVE (6 react = 0,161 lREACT):
deposit ~0,02, restore ~0,025, REVIEW ~0,038, recovery ~0,025.
Gas tx agen terukur eksak via `forge test -vvvv` (Day-3 test):
`dismissDecision` **81.138 gas**, `confirmStopLoss` **270.097 gas**.

### 1.2 Hitung dana (terverifikasi live 26 Nov ~00:10 WIB)

| Saldo | Nilai |
|---|---|
| V3 | 0,03904 lREACT |
| Wallet proyek | 0,04445 lREACT + 0,000124 ETH Base Sepolia |
| Faucet (maks, sisakan gas Base) | ~0,012 lREACT (gas Base saat ini 0,006 gwei — tx skenario ~0,000002 ETH) |
| **Total internal** | **~0,0955 lREACT** |
| Wick penuh (4 react + dismiss) | ~0,111 + ~0,009 = **~0,120** → **kurang ~0,025** |
| Wick minimal tanpa recovery (3 react + confirm) | ~0,086 + ~0,032 = **~0,118** → **kurang ~0,022** |
| Varian dip dangkal (3 react + dismiss) | ~0,086 + ~0,009 = **~0,095** → margin +0,0007 (bukan margin nyata) |

### 1.3 Probe fork (gratis) menutup rute murah

- **wick-cheap** (`$60 → $75` bounce): skor **346** (ignore) — model
  menilai harga naik sebagai aman. Mati.
- **wick-dip** (`$100 → $80`, −20%): skor **519** (di bawah REVIEW 550,
  tidak ada review sama sekali). Mati. (Perbandingan: −25% live = 812,
  fork = 695 — skor fork vs live bisa selisih ~100, jadi varian ini pun
  tidak bisa diandalkan.)
- Varian dip dangkal dengan skor 550–699 (satu-satunya yang membuat
  dismiss tanpa recovery react) tidak terbukti ada dan marginnya
  +0,0007 lREACT — gagal tengah jalan akan membakar ~0,086 lREACT dan
  meninggalkan posisi tanpa review. **Tidak dijalankan.**

### 1.4 Konsekuensi

- **Tidak ada tx live baru di Hari 6.** Bukti loop penuh tetap yang
  Day-3-LIVE (wick REVIEW + crash HARD + 2 callback — lengkap dan
  terverifikasi). Satu-satunya bukti yang belum ada di live adalah
  keputusan agen (dismiss/confirm); keputusan agen terbukti di fork
  (Day-4 17/17 + driver wick 15/15, tx fork `0xa7bcbeb7…` dismiss).
- **1,4188 lREACT terdampar** di RSC lama tetap tidak bisa dipulihkan:
  tidak ada `withdraw` di reactive-lib (grep `lib/` — hanya match
  `forge-std` IERC4626 yang tidak relevan). Driver `fundsCheck` juga
  mengandung bug terkait: cabang `--topup` tidak memverifikasi total V3
  setelah top-up (hanya cek wallet ≥ topup + cadangan) — dengan top-up
  0,02 pun skenario wick akan gagal di react REVIEW. Dicatat di sini,
  tidak diperbaiki di run ini (di luar scope; perbaikan = hitung 4 react
  di `estimate` + verifikasi total V3 pasca-top-up).
- Dana crash saja (`~0,079` V3) sebenarnya cukup — tapi crash sudah
  terbukti lengkap di Day-3-LIVE; menjalankannya lagi hanya membakar
  dana untuk bukti redundan. Tidak dijalankan.

## 2. Verifikasi Sourcify — 5/5 `exact_match`

Sourcify mendukung Lasna (5318007) dan Base Sepolia (84532)
(terverifikasi via `sourcify.dev/server/chains`). Semua kontrak
diverifikasi dengan `forge verify-contract --verifier sourcify`
(compiler 0.8.29, sesuai `foundry.toml`):

| Kontrak | Chain | Hasil | verifiedAt (UTC) |
|---|---|---|---|
| PriceFeed `0xd82e6c6b…Fd3` | 84532 | `exact_match` | 2026-11-25T17:03:14Z |
| GuardedVault `0x3EF0Ac59…c079` | 84532 | `exact_match` | 2026-11-25T17:04:00Z |
| MOCK `0x0716F587…e8EF` | 84532 | `exact_match` | 2026-11-25T17:04:15Z |
| mUSD `0x3810F6b1…7904` | 84532 | `exact_match` | 2026-11-25T17:04:18Z |
| WickGuardReactiveV3 `0x3810F6b1…7904` | 5318007 | `exact_match` | 2026-11-25T17:04:03Z |

Perintah persis + constructor args ada di `SUBMIT.md §2` (dan dapat
diulang kapan saja — verifikasi tidak mengubah chain).

## 3. Video demo — jadi (Manim)

- Sumber: `video/wickguard-demo.py` + `video/NARRATION.md` (naskah
  voiceover per segmen, jujur soal stub/fork).
- **720p: `media/videos/wickguard-demo/720p30/WickGuardDemo.mp4` —
  1280×720, 30 fps, 93,9 detik, 2,55 MB** (di bawah batas 3 menit).
  Render ~110 detik, 50 animasi, tanpa error.
- 1080p: `media/videos/wickguard-demo/1080p60/WickGuardDemo.mp4` —
  1920×1080, 60 fps, 93,9 detik, 4,48 MB (render selesai Day 6;
  salinan kanonis `video/wickguard-demo-1080p.mp4`). Pakai ini untuk upload.
- Isi: masalah → arsitektur → wick live (skor 812 REVIEW, posisi
  selamat) → crash live (skor 955 HARD, +12.000 mUSD) → agen (dilabeli
  fork-verified + STUB mode + keputusan live pending shortfall) →
  bukti on-chain (alamat + hash + Sourcify) → outro.
- Tidak ada TTS di VM ini (tidak ada espeak/piper); narasi berupa
  caption di video + naskah di `NARRATION.md` untuk voiceover manual.
- **Upload YouTube (unlisted) butuh tangan givi** — tidak ada login
  YouTube di environment ini.

## 4. Paket repo — disiapkan; commit TERTAHAN gerbang risiko

- Root repo baru: `~/workspace/reactive-buildathon/` (branch `main`),
  `git init` selesai. README root lengkap (arsitektur, alamat, bukti
  live, cara reproduksi, catatan jujur), `LICENSE` (MIT + catatan SPDX
  `UNLICENSED` kontrak), `.gitignore` (mengecualikan `hidden/` keypair,
  build output, runtime state, mp4).
- `wickguard/README.md` (template Foundry) diganti pointer ke README root.
- Re-root: `wickguard/` (dulu repo sendiri, 0 commit — tidak ada histori
  yang hilang) kini subdirektori; submodules di-clone ulang di root.
- **Commit BELUM dibuat** — saat re-clone submodule, pemeriksaan risiko
  eksekusi sistem menahan pemrosesan lebih lanjut atas kode pihak ketiga
  tersebut. Fakta untuk keputusan:
  - `reactive-lib-omni`: HEAD clone baru = `3ade0dcf…`, **identik** dengan
    pin tervalidasi `v0.1.0 @ 3ade0dcf` di `wickguard/foundry.lock`
    (kode yang sama dengan yang dipakai Days 0–5 untuk build/test/deploy).
  - `reactive-test-lib`: HEAD clone baru `2ff9b2a6…` (main); pin aslinya
    tidak tercatat di `foundry.lock` (test-only, tidak pernah di-deploy).
  - Tidak ada build/test/commit yang dijalankan terhadap clone baru itu.
- Yang dibutuhkan: persetujuan eksplisit yang menyebut langkah ini
  (commit repo hasil re-root termasuk pointer submodule), lalu push —
  `gh` saat ini **tidak login** (`gh auth login` dulu), perintah lengkap
  di `SUBMIT.md §5`. Setelah push, verifikasi repo build bersih dari
  fresh clone (`cd wickguard && forge test`) sebelum isi BUIDL.

## 5. Dashboard — snapshot segar

`node collect.mjs && node render.mjs` 26 Nov ~00:05 WIB (read-only):
V3 skor 955 HARD, harga $60, high-water $100, debt 0, saldo 0,039
lREACT; vault 8.000 mUSD / 200 MOCK; wallet 988.000 mUSD; log keputusan
agen 0 entri (konfirmasi: belum ada keputusan agen live).

## 6. Yang butuh tangan / approval (di luar run ini)

1. **Approval commit repo** (langkah yang menyebut: commit re-root +
   pointer submodule — lihat §4) — lalu push (`gh auth login` + perintah
   di `SUBMIT.md §5`).
2. **Upload video ke YouTube (unlisted)** dari akun givi; tempel link ke
   BUIDL.
3. **Isi + submit BUIDL** di sesi DoraHacks givi (draf deskripsi +
   semua tautan di `SUBMIT.md §6`).
4. (Opsional, TIDAK diminta) Top-up ~0,0003 ETH Sepolia → ~0,03 lREACT
   untuk menutup shortfall keputusan agen live; atau submission jalan
   apa adanya (loop live + agen fork-verified).

## 7. File yang dibuat/diubah di run ini

- `SUBMIT.md` (baru) — checklist submit lengkap.
- `README.md` (baru, root) + `LICENSE` (baru) + `.gitignore` (baru).
- `wickguard/README.md` (diganti pointer).
- `video/wickguard-demo.py` (baru) + `video/NARRATION.md` (baru) +
  `media/videos/wickguard-demo/720p30/WickGuardDemo.mp4` (render).
- `driver/scenarios/wick-cheap.mjs`, `driver/scenarios/wick-dip.mjs`
  (baru — probe fork; keduanya FAIL sesuai harapan sebagai probe:
  skor 346 / 519).
- `driver/runs/wick-cheap-fork-*.json`, `wick-dip-fork-*.json` (laporan probe).
- `dashboard/state.json`, `dashboard/index.html` (snapshot segar).
- `.git/` baru di root + `.gitmodules` baru (submodule terdaftar, belum
  commit).

## 8. Berikutnya

Hari 7 (cadangan): submit BUIDL ≤ 4 Des setelah §6 poin 1–3 selesai.
Bila dana top-up (poin 4) diputuskan: jalankan skenario wick live via
driver dengan estimasi yang sudah dikoreksi (§1), lalu perbarui
`SUBMIT.md` + video dengan tx keputusan agen live.
