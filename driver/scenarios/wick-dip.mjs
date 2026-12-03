// Scenario: wick-dip (Day 6 probe, FORK ONLY unless explicitly live).
// Feed saat ini $60, high-water $100. Deposit di $60, restore $100, lalu
// dip -20% ke $80. Tujuannya: cari dip yang skornya masuk REVIEW RENDAH
// (550-699) — pada skor itu stub agen HOLD bila ambigu tanpa perlu
// recovery (lihat decision.mjs: noBounce butuh skor >=700). Bila fork
// membuktikan skor 550-699 + HOLD, varian ini adalah rute live termurah
// menuju satu dismiss on-chain (3 react V3 + 1 tx dismiss, tanpa
// recovery react). TIDAK ada assert skor di sini — skor dibaca dari
// laporan run, apa adanya.
export default {
  name: 'wick-dip',
  description:
    'Dip probe: deposit @ $60 -> $100 restore -> $80 dip (-20%). Skor + verdict stub dicatat apa adanya.',
  estimate: { v3Lreact: 0.086, walletLreact: 0.01, baseEth: 0.00005 },
  steps: [
    { do: 'approve', amount: 100 },
    { do: 'deposit', amount: 100 },
    { do: 'price', usd: 100 }, // restore dari $60
    { do: 'react' },
    { do: 'price', usd: 80 }, // dip -20%
    { do: 'react' },
    { do: 'assert', what: 'pendingActive', value: true },
    // Agen observasi harga datar $80 (tanpa recoverDuring); verdict apa
    // adanya dicatat di laporan run (tidak di-assert di sini).
    { do: 'agent', mode: 'stub' },
  ],
};
