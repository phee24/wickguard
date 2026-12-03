# PLAN — Reactive Omni Buildathon (DoraHacks)

Status: SPIKE HARI 0 SELESAI 25 Nov 2026 (vonis LANJUT, laporan SPIKE-HARI-0.md) — registrasi DoraHacks SELESAI 25 Nov ~20:55 WIB (Reactive Meets AI, solo); **LOOP LIVE HELLO-WORLD LOLOS 25 Nov ~21:40 WIB (laporan LIVE-LOOP-1.md): Ping(42) → react() Lasna → callback Base Sepolia, semua sukses; biaya 1 react ≈ 0,0173 lREACT; saldo RSC 0,98 lREACT + wallet 0,79 lREACT + ETH ~0,0005 — cukup untuk lanjut Hari 1.** **HARI 1 SELESAI 25 Nov ~22:00 WIB (laporan DAY-1.md): PriceFeed + MockToken MOCK/mUSD + GuardedVault ter-deploy di Base Sepolia, 18/18 unit test lolos, alur deposit → valuasi $10.000 → crash $60 → $6.000 terverifikasi on-chain. WIRING KRITIS Hari 2: vault terikat ke alamat RSC prediksi 0x01C974bc50999102Afe5BA22b4932c3e361f17C5 — deploy WickGuardReactive HARUS jadi tx Lasna berikutnya dari wallet proyek (nonce 2, forge create biasa), verifikasi alamatnya sebelum setRecipient.** **HARI 2 SELESAI 25 Nov ~22:35 WIB (laporan DAY-2.md): WickGuardReactive ter-deploy di Lasna PERSIS di alamat prediksi 0x01C974bc50999102Afe5BA22b4932c3e361f17C5 (tx 0x7ada05ae…e14c9), wiring ke vault terverifikasi, 27/27 unit test lolos, LOOP E2E LIVE JALAN — harga −40% ($100→$60) → react Lasna 0x2d47eec5…712c → callback 0x796c38f6…8d02 → StopLossExecuted, 100 MOCK jadi 6.000 mUSD. Dana: RSC 0,4361 lREACT + wallet 0,1213 lREACT + ETH ~0,000358 — cukup untuk Hari 3–4.** **HARI 3 SELESAI LOKAL 25 Nov ~22:50 WIB (laporan DAY-3.md): MLP 4→6→1 dilatih off-chain (anchor 957/812/448/70, path-level crash tertangkap 370/370), WickGuardReactiveV3 + band TINJAU + confirm/dismiss onlyAgent, 36/36 unit test lolos, skor on-chain identik Python. LIVE TERBLOKIR DANA: deploy V3 3.475.863 gas ≈ 0,35 lREACT @100 gwei, total butuh ~0,44 lREACT, wallet hanya 0,1190 (maks 0,155) — kurang ~0,29 lREACT; 1,4188 lREACT terdampar di RSC lama tanpa withdraw. Insiden: tx 10 gwei macet (base fee Lasna 100 gwei), diganti 120/10 gwei (tx 0x5cd4bc95…), nonce Lasna kini 5.** **HARI 4 SELESAI LOKAL 25 Nov ~23:35 WIB (laporan DAY-4.md): agen AI off-chain lengkap (listener DecisionRequested + observasi harga 60 dtk + LLM Claude/stub + confirm/dismiss), 9/9 unit test + 17/17 fork E2E PASS; API key Claude TIDAK DITEMUKAN di mana pun (jalur LLM dibangun tapi belum teruji live — stub teruji); demo live butuh skenario wick baru + dana tipis (V3 0,039 lREACT, wallet 0,0444) — bisa jalan satu kali dengan top-up internal, tanpa dana baru.** **HARI 5 SELESAI LOKAL 25 Nov ~23:55 WIB (laporan DAY-5.md): dashboard live (collect + render + CLI, test 31 cek ALL PASS — V3 skor 955 HARD, debt 0, vault 8.000 mUSD) + driver skenario (fork E2E wick 15/15 PASS skor 695 REVIEW → agen HOLD, crash 13/13 PASS skor 956 HARD → wallet +6.000 mUSD; CLI run.mjs terverifikasi + pre-check dana live terverifikasi membatalkan sebelum tx — V3 0,039 < 0,059 butuh top-up 0,02 lREACT); tidak ada dana live yang bergerak.** **HARI 6 SELESAI 26 Nov ~01:30 WIB (laporan DAY-6.md + SUBMIT.md): paket submit siap — Sourcify 5/5 exact_match (V3 Lasna + 4 kontrak Base Sepolia); video demo Manim 720p 93,9 dtk (1080p juga dirender); repo monorepo disiapkan (README + LICENSE + .gitignore) TAPI commit TERTAHAN gerbang risiko eksekusi (submodule fresh-clone; lib-omni HEAD = pin v0.1.0 tervalidasi, test-lib pin tak tercatat) + push butuh gh auth — butuh approval eksplisit + tangan givi (upload YouTube unlisted + isi BUIDL). Live wick TIDAK dijalankan: dana internal kurang ~0,025 lREACT (estimasi driver undercount — butuh 4 react ~0,11 + dismiss ~0,009 vs tersedia ~0,0955); probe fork menutup rute murah (dip −20% skor 519, bounce +25% skor 346); tidak ada dana live yang bergerak.**
Keputusan givi: IKUT, hadiah dalam token REACT diterima apa adanya.
Deadline submit: **5 Des 2026 20:00 UTC = 6 Des 2026 03:00 WIB**. Target internal: submit maksimal 4 Des agar ada buffer.
Disusun: 24 Nov 2026. Semua klaim aturan/hadiah di bawah berasal dari halaman primer yang dibaca langsung (DoraHacks + blog resmi Reactive + docs resmi Reactive), bukan agregator.

---

## 1. Aturan yang mengikat (kutipan + sumber)

Sumber utama:
- Halaman resmi: https://dorahacks.io/hackathon/reactive-omni-buildathon/detail
- Blog resmi Reactive (pengumuman buildathon, memuat brief per track): https://blog.reactive.network/reactive-omni-buildathon-thirty-days-to-find-out-what-one-second-buys/

### 1.1 Periode & hadiah

- Halaman DoraHacks: *"From November 5th to December 5th, we're running a month-long buildathon to put Reactive Omni through its paces, with $5,500 in prizes, paid in REACT, across three tracks."* Jendela event tertera: `2026-11-04T12:00:00.000Z` s.d. `2026-12-05T20:00:00.000Z`.
- *"Prizes are denominated in USD and paid in REACT."* — angka hadiah dalam USD, pembayaran dalam token REACT (nilai riil mengikuti harga REACT saat dibayar; risiko ini sudah diterima givi).
- Rincian per track (identik di halaman DoraHacks dan blog resmi):
  - **Every Second Counts:** $2,000 juara 1, $250 runner-up.
  - **Set It and Forget It:** $2,000 juara 1, $250 runner-up.
  - **Reactive Meets AI:** $1,000 juara 1 saja (tanpa runner-up).

### 1.2 Tiga track (brief resmi dari blog Reactive)

- **Every Second Counts** — DeFi sensitif waktu: *"built on Unichain Sepolia, Base Sepolia, or both, with Reactive's Lasna testnet in the middle."* Contoh ide resmi: arbitrage antar pool, *"stop-loss and take-profit orders for DEX positions"*, vault rebalancing, withdrawal queue.
- **Set It and Forget It** — otomasi personal: *"personal automations anyone can build, on any chain Reactive supports"*; brief DoraHacks: *"personal automations anyone can build, no contract experience needed"*. Contoh ide resmi: portfolio tracker, alert harga posisi LP, aturan rebalancing kustom.
- **Reactive Meets AI** — *"neural networks working alongside reactive contracts"* (DoraHacks). Blog resmi: *"This track is deliberately open. Bring a neural network into the loop... A model could decide what a reactive contract does next, interpret the events it picks up, or be triggered by them."* Satu aturan keras: *"There's one rule: the AI has to be part of the running system, not just the tool you used to write the code. Projects where AI only helped you build belong in Set It and Forget It."*

### 1.3 Jaringan per track (penentu deploy)

Blog resmi: *"Every Second Counts runs on Lasna testnet. The other two tracks can use Reactive mainnet or Lasna."*

Konsekuensi praktis: untuk track AI dan Set It and Forget It kita tetap pakai **Lasna testnet** — gratis (lREACT dari faucet), tanpa perlu membeli REACT mainnet asli. Untuk Every Second Counts, chain asal/tujuan wajib testnet (Unichain Sepolia dan/atau Base Sepolia) dengan Lasna di tengah.

### 1.4 Kriteria judging (halaman DoraHacks)

*"Every entry is scored from 1 to 5 on four equally weighted criteria"* oleh tim Reactive:

- **Execution:** *"Does it run? We want to see the reactive transactions and the callbacks they trigger on-chain. Entries without them aren't scored further."* ← gerbang keras: tanpa loop event→callback yang terbukti on-chain, entri tidak dinilai sama sekali.
- **Integration:** *"Does the reactive contract do real work, or is it bolted on?"*
- **Usefulness:** *"Does it solve a problem real users have?"*
- **Craft:** *"Readable code, a working demo, and documentation someone else could follow."*

### 1.5 Syarat submission (halaman DoraHacks, bagian "Submission")

*"Submit your build on this page with:"*
- *"A link to your public repository"*
- *"Deployed contract addresses"*
- *"A few transaction hashes showing the full loop, from origin event to callback"*
- *"A demo video under three minutes"*

### 1.6 Ground rules (halaman DoraHacks)

- *"Repositories need to be public and open-source by the time you submit."*
- *"Everything should be built during the event. Prior work can come in as a dependency, but not as the submission itself."* ← kode harus dibangun dalam periode event (5 Nov–5 Des); pekerjaan lama hanya boleh sebagai dependency.
- *"Base Sepolia now produces blocks every 200ms, so use timestamps rather than block counts for any timers, cooldowns, or deadlines there."*

### 1.7 Satu proyek di banyak track? — TIDAK DIATUR EKSPLISIT (ketidakpastian, ditandai)

Tidak ada kalimat di halaman DoraHacks maupun blog resmi yang membolehkan atau melarang satu proyek masuk lebih dari satu track. Blog resmi hanya berkata: *"Register on DoraHacks and pick a track."* Mekanik BUIDL DoraHacks pada umumnya: satu BUIDL memilih satu track.

Perlakuan dalam rencana ini:
- **Asumsi kerja: satu BUIDL = satu track.** Konsep dirancang agar fit terkuat di satu track utama.
- Mengajukan proyek yang sama sebagai dua BUIDL terpisah di dua track = risiko dianggap duplikat; **jangan dilakukan tanpa konfirmasi penyelenggara**.
- Tindakan verifikasi (fase berikutnya, sebelum submit): tanyakan ke penyelenggara via kanal resmi Reactive (Discord/Telegram) apakah dual-track entry diperbolehkan. Bila dijawab boleh, BUIDL kedua di Set It and Forget It disiapkan dari sistem yang sama (lihat §3).

---

## 2. Ringkasan teknis Reactive Network (dari docs resmi)

Sumber:
- Getting Started: https://dev.reactive.network/
- Reactive Contracts: https://dev.reactive.network/reactive-contracts
- Callback Contracts: https://dev.reactive.network/callback-contracts
- Origins & Destinations: https://dev.reactive.network/origins-and-destinations
- Networks & faucet: https://dev.reactive.network/reactive-mainnet
- Economy: https://dev.reactive.network/economy
- Pengumuman Omni Lasna: https://blog.reactive.network/reactives-next-chapter-starts-testnet-launch-team-news/

PERINGATAN SUMBER: situs docs memuat juga halaman `/legacy/*` yang mendeskripsikan model LAMA (ReactVM, modifier `vmOnly`, system contract `0x0000...fffFfF`). Untuk buildathon ini yang berlaku adalah model **Omni** di halaman-halaman non-legacy di atas. Jangan mencampur keduanya.

### 2.1 Model Omni (yang berlaku sekarang)

- *"A reactive contract is an ordinary Solidity contract with one extra ability: it can subscribe to events on any chain Reactive Network monitors. When a matching log appears, the system contract calls `react()`, where the contract can update its state, request a callback on another chain, or change its own subscriptions."*
- Tidak ada lagi ReactVM/dual deployment: *"Reactive Network no longer runs RVMs, so every transaction executes in a single network and contracts no longer carry dual state."* Konsensus CometBFT, blok ~1 detik, finality instan. Tooling standar EVM: Foundry/`cast`/Hardhat/Remix jalan apa adanya.
- **System contract** (mainnet & Lasna sama): `0x8888888888888888888888888888888888888888`.
- Pola kontrak (dari docs, Solidity `^0.8.29`, library resmi `forge install Reactive-Network/reactive-lib`):
  - Reactive contract mewarisi `AbstractReactive`; subscribe di constructor: `SYSTEM.subscribe(chainId, contract, topic0, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE)` — kriteria: chain id, alamat kontrak asal, topic0–3; wildcard = `REACTIVE_IGNORE` (chain id wildcard = 0, kontrak wildcard = address(0)); minimal satu kriteria harus spesifik; matching equality-only, satu set kriteria per panggilan `subscribe()`.
  - Handler: `function react(LogRecord memory log_) external onlySystem` — `LogRecord` memuat chainId, contractAddress, topic0–3, data, blockNumber, txHash, logIndex, opCode (jumlah topic asli — cek sebelum decode `data`).
  - Callback lintas chain: `SYSTEM.requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0({chainId, recipient, gasLimit, payload}))`. **Aturan payload paling penting:** *"Reactive Network replaces the first 160 bits of the payload with the address of the reactive contract that requested the callback"* — argumen pertama payload WAJIB `address` dan diisi `address(0)` sebagai placeholder.
  - Kontrak tujuan mewarisi `AbstractCallback` (constructor: callback proxy chain tujuan + alamat reactive contract sebagai sender sah — keduanya immutable). Method callback diguard ganda: `onlyServiceProvider` (caller = proxy) + `onlyCallbackSender(reactive_)` (alamat sisipan = reactive contract kita). *"Use both, always."*
  - Urutan deploy wajib: (1) deploy reactive contract → (2) deploy callback contract dengan alamat reactive → (3) set recipient di reactive contract via setter onlyOwner → (4) danai keduanya. Salah alamat sender di callback contract = tidak bisa diperbaiki, harus redeploy.
  - Subscription bisa diubah saat runtime (subscribe/unsubscribe dari dalam `react()` sekalipun). Ada juga event Cron dari system contract legacy (interval blok) untuk eksekusi terjadwal tanpa polling — opsi, tidak dipakai dalam konsep ini.
  - Verifikasi kontrak: Sourcify via `forge verify-contract --verifier sourcify`.

### 2.2 Ekonomi (siapa membayar apa — menentukan desain)

Dari https://dev.reactive.network/economy:

- Tiga angka per kontrak: **balance** (di kontrak), **reserves** (kredit prabayar di system contract/proxy), **debt**. *"Any Debt Blocks Execution"* — debt > 0 menghentikan pengiriman reactive tx maupun callback sampai lunas.
- Reactive contract membayar gas `react()` dalam **REACT/lREACT**; biaya = `p_base × C × (gas_used + K)` (di Reactive: koefisien awal 1000, surcharge 100.000 gas). Batas gas reactive tx: **900.000**.
- **Callback dibayar oleh kontrak PENERIMA di chain tujuan, dalam token native chain itu** (Base Sepolia = ETH testnet), bukan oleh reactive contract: *"Callbacks are billed to the recipient on the destination chain, in that chain's native currency, not to the reactive contract that requested them."* Gas limit callback minimum **100.000**; proxy memotong overhead dari gas yang diminta, jadi set limit longgar (contoh docs: 1.000.000).
- Eksekusi gagal tetap ditagih penuh: react() yang revert tertangkap, dicatat sebagai `ReactiveContractReverted`, dan tetap dibayar → **jangan pernah memakai revert sebagai filter**; log yang tidak relevan harus fall-through murah.
- Pendanaan: `depositTo(address)` ke system contract/proxy (mengisi reserves, melunasi debt dulu), atau transfer langsung ke kontrak + `coverDebt()`. Status kontrak (active/inactive) terlihat di Reactscan.

### 2.3 Jaringan & alamat penting

| Jaringan | Chain ID | RPC | Explorer | Peran |
|---|---|---|---|---|
| Reactive Lasna (testnet) | 5318007 | https://lasna-rpc.rnk.dev/ | https://lasna.reactscan.net/ | Tempat reactive contract (semua track) |
| Reactive Mainnet | 1597 | https://mainnet-rpc.rnk.dev/ | https://reactscan.net/ | Alternatif track AI/SIAFI — TIDAK dipakai (berbayar REACT asli) |
| Base Sepolia | 84532 | via Chainlist | https://sepolia.basescan.org | Origin + destination konsep ini |
| Unichain Sepolia | 1301 | via Chainlist | https://sepolia.uniscan.xyz | Alternatif khusus track Every Second Counts |
| Ethereum Sepolia | 11155111 | via Chainlist | — | Sumber ETH untuk faucet lREACT |

Callback proxy per chain testnet (dari Origins & Destinations): Base Sepolia `0x476F44b11F5C942c58f4c8E3d0300E5710743585`; Unichain Sepolia `0x775c9B990ADe401060B78D0e98684eEf8d2466C1`; Ethereum Sepolia `0xAa14d9Cd0f788Ca23d11805986C1d8bd035D23b4`. Chain asal dan tujuan tidak boleh campur mainnet/testnet.

Catatan endpoint: blog peluncuran Omni (Mei 2026) menyebut RPC `https://lasna-omni-rpc.rnk.dev` dan explorer `lasna-omni.reactscan.net`, sedangkan docs terkini (dibaca 24 Nov 2026) mencantumkan `lasna-rpc.rnk.dev` / `lasna.reactscan.net`. → **Verifikasi endpoint hidup di langkah spike hari pertama** (cek `cast block-number` di kedua RPC); pakai yang menjawab dan konsisten dengan docs terkini.

### 2.4 Faucet lREACT

Dari https://dev.reactive.network/reactive-mainnet: kirim Sepolia ETH ke kontrak faucet — Ethereum Sepolia `0x9b9BB25f1A81078C544C829c5EB7822d747Cf434` atau Base Sepolia `0x2afaFD298b23b62760711756088F75B7409f5967`. *"Exchange rate: 1 ETH → 100 lREACT"*, maksimum 5 ETH per transaksi. Bisa juga via terminal: `cast send <faucet> "request(address)" <alamat kita> --value 0.1ether`. 0,1 ETH testnet → 10 lREACT, jauh di atas kebutuhan demo.

### 2.5 Toolchain & testing

- Foundry (forge/cast) — pola yang sama dengan proyek givi sebelumnya (HSK). Library: `forge install Reactive-Network/reactive-lib` (impor `@reactive/src/...`). **Ketidakpastian kecil:** satu proyek Omni pihak ketiga yang live di Lasna (github.com/edycutjong/heirloom) memakai paket bernama `reactive-lib-omni`; pastikan nama paket + remapping persis dari link GitHub di halaman Reactive Contracts saat spike — jangan menebak.
- Ada **Reactive Test Lib** (`forge install Reactive-Network/reactive-test-lib`) untuk mensimulasikan seluruh loop (event → react() → callback) di dalam `forge test` secara lokal — sangat berguna untuk iterasi tanpa membakar lREACT.
- Contoh resmi: halaman Reactive Contracts docs berisi skeleton lengkap yang compile & deploy; halaman "Reactive Demos" di docs menautkan repo demo resmi.


---

## 3. Rekomendasi track

| Track | Hadiah (REACT) | Tempat berbayar | Fit konsep kita | Perkiraan medan | Catatan |
|---|---|---|---|---|---|
| Reactive Meets AI | $1.000 | 1 (juara saja) | **Sempurna** — AI adalah inti sistem, bukan tempelan | Sempit (butuh RSC + ML sekaligus) | Brief "deliberately open"; aturan AI-in-the-loop persis mendeskripsikan desain kita |
| Set It and Forget It | $2.000 + $250 | 2 | Kuat — stop-loss guardian adalah otomasi personal | Lebar, berorientasi pemula ("no contract experience needed") | Sistem yang jalan penuh + demo rapi bisa menonjol di medan pemula |
| Every Second Counts | $2.000 + $250 | 2 | Konseptual cocok (stop-loss disebut resmi sebagai ide) | Terberat — track flagship DeFi, tim pro | Menuntut cerita DEX nyata + latensi; origin mock kita melemahkan narasi "real DEX" di sini |

**Rekomendasi: track utama = Reactive Meets AI.**

Alasan:
1. Diferensiasi kita persis yang diminta brief AI: model yang *memutuskan* langkah reactive contract berikutnya dan *dipicu oleh* event-nya — dua lapis AI (§4) yang berjalan dalam sistem live, bukan AI sebagai alat coding. Di track lain AI hanya bonus; di track ini AI adalah kriteria pembeda.
2. Risiko bangun paling terkendali: kita bebas memilih origin (kontrak kita sendiri di Base Sepolia) sehingga payload event sepenuhnya dalam kendali — tidak tergantung likuiditas/keadaan pool DEX testnet orang lain, tidak ada balapan latensi yang harus dimenangkan.
3. Hadiah memang lebih kecil ($1.000 vs $2.250 total) dan hanya satu tempat berbayar — diterima secara sadar: peluang relatif per entri dinilai lebih baik di medan sempit dengan fit sempurna daripada di flagship DeFi. Ini penilaian peluang, bukan fakta — ukuran medan peserta tidak diterbitkan penyelenggara (ditandai sebagai ketidakpastian).
4. Bila verifikasi §1.7 membuahkan izin dual-track: ajukan BUIDL kedua yang sama ke **Set It and Forget It** (sistem yang sama dibingkai sebagai otomasi personal penjaga posisi). Jangan ke Every Second Counts kecuali ada waktu meng-upgrade origin ke pool DEX testnet sungguhan.

Jaringan: Lasna testnet untuk reactive contract di semua skenario (track AI/SIAFI membolehkan mainnet atau Lasna — Lasna dipilih karena gratis dan cukup).

---

## 4. Konsep proyek: **WickGuard — AI-Gated Stop-Loss Sentinel**

Satu kalimat: penjaga posisi DEX yang membedakan *wick* sesaat dari *crash* sungguhan — neural network kecil on-chain memberi skor risiko pada setiap pergerakan harga, dan agen AI off-chain memutuskan kasus abu-abu, sebelum stop-loss dieksekusi lintas chain secara otomatis.

Masalah nyata (Usefulness): stop-loss naif berbasis satu ambang harga mudah kena wick — harga jatuh 20% sedetik lalu pulih, posisi terlanjur terjual di titik terburuk. Keeper/bot polling juga menambah titik gagal. WickGuard bereaksi per event (bukan polling), menilai konteks (kedalaman jatuh, kecepatan, pemulihan, volatilitas jendela pendek), dan hanya mengeksekusi bila memang crash.

### 4.1 Arsitektur

```
Base Sepolia (origin + destination)                Reactive Lasna (testnet)              Off-chain
┌──────────────────────────────┐   PriceUpdated    ┌───────────────────────────┐  DecisionRequested  ┌──────────────────┐
│ PriceFeed (mock oracle/DEX)  │ ──── event ─────▶ │ WickGuardReactive (RSC)   │ ──── event ───────▶ │ AI Agent         │
│  emit PriceUpdated(...)      │                   │  AbstractReactive         │                     │ - dengar event   │
│ GuardedVault (AbstractCall- │ ◀──── callback ── │  fitur + NN on-chain      │ ◀── confirm/dismiss │ - panggil LLM    │
│  back): posisi + stop-loss   │  executeStopLoss  │  band HARD → callback lgs │   (tx agen)         │ - log keputusan  │
└──────────────────────────────┘                   └───────────────────────────┘                     └──────────────────┘
```

Komponen:

1. **PriceFeed (Base Sepolia)** — kontrak origin milik kita: menyimpan harga mock-asset dan memancarkan `PriceUpdated(uint256 price, uint256 prevPrice, uint256 timestamp)` setiap perubahan harga. Driver skenario (script) menggerakkan harga mengikuti pola yang disiapkan (wick vs crash). Alasan memakai feed sendiri: payload event sepenuhnya terkendali (react() hanya menerima log, tidak bisa membaca state chain asal), demo dapat direproduksi persis, dan tidak tergantung pool testnet pihak ketiga. Konsekuensi jujur untuk narasi: di README dijelaskan feed ini meniru antarmuka oracle/DEX dan subscription yang sama bekerja untuk event `Swap` pool sungguhan (topic0 + alamat pool saja yang diganti).
2. **GuardedVault (Base Sepolia, `AbstractCallback`)** — memegang "posisi" pengguna (deposit token mock, nilai mengikuti PriceFeed). Method `executeStopLoss(address reactive_, bytes32 positionId)` diguard `onlyServiceProvider` + `onlyCallbackSender`; saat terpanggil, posisi dikonversi ke token mock-stable pada harga saat itu dan event `StopLossExecuted` dipancarkan. Didanai ETH Base Sepolia untuk membayar callback.
3. **WickGuardReactive (Lasna, `AbstractReactive`)** — subscribe `PriceUpdated` dari PriceFeed (chainId 84532, alamat feed, topic0). Di `react()`:
   - Perbarui state per posisi: harga terakhir, jendela harga terakhir N=16 (ring buffer), high-water mark.
   - Hitung fitur: drawdown dari high-water (%), perubahan 1-langkah (%), volatilitas jendela (simpangan rata-rata), kedalaman wick + pemulihan dalam jendela.
   - **Neural network on-chain**: MLP kecil fixed-point (mis. 4 input → 6 hidden (ReLU) → 1 output sigmoid-approx), bobot konstanta hasil pelatihan off-chain atas data harga sintetis (pola wick vs crash) — kode pelatihan + dataset ikut di repo agar Craft/judging bisa memeriksa. Output: skor risiko 0–1000.
   - **Band KERAS** (skor ≥ 850, mis. drawdown > 35% dan tetap jatuh): langsung `requestCallbackV_1_0` ke GuardedVault — tanpa menunggu AI (keselamatan tidak boleh menunggu LLM).
   - **Band TINJAU** (550 ≤ skor < 850): simpan `pendingDecision`, pancarkan `DecisionRequested(positionId, fitur..., skor)` — keputusan diserahkan ke agen AI.
   - Di bawah band: fall-through tanpa aksi (dan tanpa revert — lihat §2.2).
   - `confirmStopLoss(positionId)` / `dismissDecision(positionId)` — hanya boleh dipanggil alamat agen AI terdaftar (onlyAgent). Confirm → request callback yang sama; dismiss → catat cooldown berbasis **timestamp** (sesuai ground rule Base Sepolia) agar posisi yang sama tidak ditinjau berulang-ulang.
   - Didanai lREACT (depositTo + balance) agar tidak masuk debt.
4. **AI Agent (off-chain, Node atau Python)** — berlangganan event Lasna (`DecisionRequested`) lewat RPC Reactscan/RPC node. Saat event datang (agen *dibangunkan oleh event on-chain*, bukan mem-poll harga): susun konteks terstruktur (jalur harga terakhir, fitur, skor NN, ukuran posisi), panggil **LLM API (Claude)** dengan prompt keputusan tetap → verdict `EXECUTE` / `HOLD` + alasan singkat. EXECUTE → kirim tx `confirmStopLoss`; HOLD → `dismissDecision`. Setiap keputusan ditulis ke log JSON (timestamp, konteks, verdict, alasan, tx hash) yang ditampilkan di dashboard dan diserahkan sebagai artefak demo. Inilah pemenuhan harfiah brief AI: model *"decide what a reactive contract does next"* dan *"be triggered by"* event-eventnya.
5. **Dashboard demo (halaman statis)** — membaca event kedua chain: grafik harga, status posisi, gauge skor NN, dan log keputusan AI (termasuk alasan LLM). Cukup satu halaman; fungsinya membuktikan Craft dan memudahkan juri mengikuti video.

### 4.2 Kenapa cocok dengan model reactive (Integration)

- Jalur pemicu murni event-driven: tidak ada cron, tidak ada bot polling harga, tidak ada keeper. Tanpa Reactive, loop ini tidak ada — kontrak di Lasna yang "mendengar" Base Sepolia dan memerintah balik adalah mesinnya, bukan tempelan.
- Dua keputusan otomatis berbeda jalur (on-chain NN untuk yang ekstrem, AI untuk yang ambigu) menunjukkan reactive contract melakukan kerja nyata: state, fitur, inferensi, dan orkestrasi callback semuanya on-chain dan dapat diverifikasi dari tx hash — persis yang diminta kriteria Execution ("the full loop, from origin event to callback").
- Latensi loop ~1 detik blok Lasna + finality instan membuat narasi "bereaksi sebelum wick berikutnya" masuk akal.

### 4.3 Langkah bangun berurutan (±7 hari kerja; kalender tersedia 25 Nov–5 Des)

- **Hari 0 — Spike verifikasi (setengah hari, gerbang lanjut/tidak):**
  1. Uji kedua kandidat RPC Lasna (`lasna-rpc.rnk.dev` vs `lasna-omni-rpc.rnk.dev`) dengan `cast block-number`; tetapkan endpoint + explorer yang hidup.
  2. `forge install` library reactive (nama paket persis dari link GitHub docs — `reactive-lib` vs `reactive-lib-omni`) + `reactive-test-lib`; compile skeleton docs.
  3. Hello-world loop: RSC contoh docs di Lasna subscribe event kontrak dummy di Base Sepolia → callback tercatat (`getCallbacks`). Bila loop dasar ini gagal, berhenti dan nilai ulang sebelum investasi lebih jauh.
  4. Ambil lREACT: kirim 0,1 ETH Sepolia (Base Sepolia lebih praktis — satu chain untuk faucet + origin) ke faucet `0x2afaFD298b23b62760711756088F75B7409f5967` → 10 lREACT.
- **Hari 1 — Origin (Base Sepolia):** PriceFeed + token mock + GuardedVault (AbstractCallback) + unit test Foundry; deploy testnet, danai vault.
- **Hari 2 — RSC inti:** WickGuardReactive: subscription, state posisi, fitur, band KERAS → callback. Uji loop penuh lokal dengan reactive-test-lib, lalu deploy Lasna + wiring (deploy RSC → deploy vault sudah menunggu alamat RSC; set recipient) dan loop E2E manual pertama: gerakkan harga −40% → stop-loss tereksekusi; simpan semua tx hash.
- **Hari 3 — NN on-chain:** latih MLP kecil off-chain (Python, data sintetis wick vs crash), ekspor bobot sebagai konstanta Solidity, integrasikan skor + band TINJAU + event DecisionRequested + fungsi confirm/dismiss onlyAgent. Uji: wick −25% pulih → masuk TINJAU, bukan eksekusi langsung.
- **Hari 4 — Agen AI:** listener event Lasna, integrasi LLM API, prompt keputusan + skema verdict, tx confirm/dismiss, log JSON. Uji dua skenario penuh: (a) wick → AI HOLD (posisi selamat, alasan tercatat); (b) crash berlanjut → AI EXECUTE (stop-loss jalan via callback).
- **Hari 5 — Dashboard + driver skenario:** halaman statis (harga, posisi, skor, log AI), script driver harga yang dapat diulang untuk rekaman video; README lengkap (arsitektur, alamat, cara menjalankan ulang loop, hash contoh).
- **Hari 6 — Buffer & paket submit:** jalankan ulang kedua skenario di testnet final, kumpulkan tx hash loop penuh (origin event → reactive tx → CallbackRequest → callback tx di Base Sepolia), verifikasi kontrak via Sourcify, rekam video demo < 3 menit (naskah: masalah wick → skenario wick selamat → skenario crash tereksekusi → tunjukkan hash di explorer), isi BUIDL.
- **Hari 7 (cadangan) — Submit** paling lambat 4 Des; jangan menyentuh deadline 5 Des 20:00 UTC.

### 4.4 Kebutuhan

- **Wallet proyek khusus testnet** (keypair baru, disimpan mode 600 di folder proyek, pola sama seperti proyek sebelumnya) — dipakai di Lasna + Base Sepolia + Ethereum Sepolia. BUKAN wallet utama givi.
- **ETH testnet:** Base Sepolia (faucet publik; juga bahan faucet lREACT) dan/atau Ethereum Sepolia — untuk gas origin/destination + ditukar jadi lREACT.
- **lREACT** ±10 dari faucet resmi (§2.4) untuk mendanai RSC (react() dibayar per event → driver skenario jangan memancarkan event berlebihan; pancaran per perubahan harga saja).
- **API key LLM (Claude)** dengan budget kecil — agen AI hanya memanggil LLM pada event DecisionRequested (jarang), biaya demo dapat diabaikan; key disimpan di env lokal, tidak masuk repo.
- **Akun GitHub phee24** (repo publik saat submit) + **akun DoraHacks givi (@ichigo)** untuk registrasi + BUIDL — registrasi adalah langkah fase berikutnya (belum dilakukan di fase riset ini).
- **Foundry** (sudah tersedia di lingkungan kerja givi) + Node/Python untuk agen & pelatihan NN.

### 4.5 Risiko & ketidakpastian (ditandai jelas)

1. **Multi-track belum jelas** (§1.7) — rencana tidak bergantung padanya; verifikasi ke penyelenggara sebelum submit bila ingin BUIDL kedua.
2. **Nama paket library Omni** (`reactive-lib` vs `reactive-lib-omni`) dan perilaku reactive-test-lib terhadap model Omni — diputuskan di spike Hari 0; bila test-lib belum kompatibel Omni, fallback: uji unit biasa + loop E2E langsung di testnet (lebih lambat, tetap bisa).
3. **Endpoint Lasna ganda** (docs terkini vs blog Mei) — diuji di Hari 0.
4. **Biaya per event:** setiap `PriceUpdated` yang cocok memicu `react()` berbayar lREACT, termasuk yang fall-through; feed yang terlalu cerewet menguras dana dan bisa membuat kontrak masuk debt → mati senyap. Mitigasi: feed hanya emit pada perubahan ≥0,5% atau langkah skenario; pantau `debt()`/`reserves()`; siapkan `coverDebt()`.
5. **Latensi & keandalan relayer testnet** saat jendela judging tidak diketahui — mitigasi: rekam hash loop penuh lebih awal (Hari 2 dan 6), bukan di hari deadline; hash lama tetap sah sebagai bukti.
6. **LLM dalam loop menambah detik** dan bisa salah menilai — diterima oleh desain (band KERAS melewati AI sepenuhnya); prompt keputusan dibuat konservatif (EXECUTE hanya bila crash berlanjut terkonfirmasi data).
7. **Hadiah REACT:** nilai tukar & likuiditas saat payout di luar kendali kita; penyelenggara tidak menerbitkan bukti payout edisi sebelumnya di halaman yang dibaca (ini buildathon Omni pertama). Sudah diterima givi.
8. **Aturan "built during the event":** jangan memakai ulang kode proyek lama sebagai submission; library resmi + dependency umum boleh. Seluruh kode WickGuard ditulis baru dalam periode ini.
9. **Form BUIDL** bisa memuat field di luar daftar halaman detail (mis. pilihan track di dalam form, tautan sosial) — diperiksa saat registrasi, fase berikutnya.

---

## 5. Checklist submit (mengikuti syarat halaman ini + pola hackathon DoraHacks givi sebelumnya)

- [ ] Repo GitHub **publik** + open-source, README lengkap: masalah, arsitektur (diagram), alamat kontrak, cara reproduksi loop, daftar tx hash contoh, keputusan desain AI (prompt + contoh log keputusan).
- [ ] Kontrak terverifikasi (Sourcify) bila memungkinkan: RSC di Lasna, PriceFeed + GuardedVault di Base Sepolia.
- [ ] **Deployed contract addresses** ketiga kontrak + alamat agen AI (address) dicantumkan di BUIDL dan README.
- [ ] **Transaction hashes full loop** untuk dua skenario: (a) wick → DecisionRequested → dismiss (HOLD); (b) crash → callback → `StopLossExecuted`. Masing-masing: tx event origin (Base Sepolia) + reactive tx (Lasna) + tx callback (Base Sepolia).
- [ ] RSC berstatus **active** di Reactscan saat submit (debt = 0, reserves cukup) — cek terakhir sebelum submit.
- [ ] Video demo **< 3 menit**, unlisted YouTube (pola sebelumnya): masalah → demo wick selamat → demo crash tereksekusi → alamat + hash di explorer.
- [ ] BUIDL DoraHacks terisi: deskripsi singkat (jujur: feed mock meniru antarmuka oracle/DEX; AI = NN on-chain + agen LLM), track = **Reactive Meets AI**, tautan repo + video + alamat + hash.
- [ ] Info kontak DoraHacks dari data yang givi berikan sebelumnya (Telegram @permenkinno utama, Discord fgjj cadangan, WhatsApp tersedia) — sama seperti BUIDL sebelumnya.
- [ ] Submit maksimal **4 Des 2026** (deadline keras 5 Des 20:00 UTC = 6 Des 03:00 WIB).
- [ ] (Kondisional) BUIDL kedua Set It and Forget It — HANYA bila penyelenggara mengonfirmasi dual-track diperbolehkan (§1.7).

---

## 6. Daftar sumber primer (semua dibaca 24 Nov 2026)

1. https://dorahacks.io/hackathon/reactive-omni-buildathon/detail — aturan, hadiah, judging, submission, ground rules.
2. https://blog.reactive.network/reactive-omni-buildathon-thirty-days-to-find-out-what-one-second-buys/ — brief per track, jaringan per track, aturan AI-in-the-loop, "pick a track".
3. https://dev.reactive.network/ — Getting Started; perubahan Legacy → Omni (system contract 0x8888…, tanpa RVM, requestCallbackV_1_0).
4. https://dev.reactive.network/reactive-contracts — pola RSC, subscription, LogRecord, callback, urutan deploy, verifikasi Sourcify.
5. https://dev.reactive.network/callback-contracts — AbstractCallback, guard ganda, pembayaran callback oleh penerima.
6. https://dev.reactive.network/origins-and-destinations — chain asal/tujuan + alamat callback proxy testnet/mainnet.
7. https://dev.reactive.network/reactive-mainnet — parameter Lasna/mainnet + faucet lREACT.
8. https://dev.reactive.network/economy — balance/reserves/debt, formula fee, batas gas, pendanaan.
9. https://blog.reactive.network/reactives-next-chapter-starts-testnet-launch-team-news/ — peluncuran Omni Lasna (endpoint lasna-omni — lihat catatan §2.3).
