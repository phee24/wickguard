// Scenario: wick-cheap (Day 6 probe, FORK ONLY unless explicitly live).
// Feed saat ini $60, high-water $100. Deposit di $60 lalu harga $75:
// drawdown dari high-water tetap 25%, step +25% (bounce dari $60).
// Tujuannya menguji apakah gerakan ini masuk band REVIEW (550-849) dan
// apa verdict stub agen (HOLD bila skor <700; EXECUTE bila skor >=700
// tanpa bounce — lihat decision.mjs). Bila fork membuktikan REVIEW +
// HOLD, jalur ini adalah rute live termurah menuju satu dismiss on-chain
// (2 react V3 + 1 tx agen, tanpa restore $100 dan tanpa recovery react).
export default {
  name: 'wick-cheap',
  description:
    'Cheap REVIEW probe: deposit @ $60 -> $75 bounce (drawdown 25% dari HW $100).',
  estimate: { v3Lreact: 0.06, walletLreact: 0.036, baseEth: 0.00005 },
  steps: [
    { do: 'approve', amount: 100 },
    { do: 'deposit', amount: 100 },
    { do: 'price', usd: 75 }, // bounce +25% dari $60
    { do: 'react' },
    { do: 'assert', what: 'lastScore', min: 550, max: 849 }, // REVIEW band
    { do: 'assert', what: 'pendingActive', value: true },
    // Agen observasi harga datar $75 (tanpa recoverDuring); verdict apa
    // adanya dicatat di laporan run (tidak di-assert di sini).
    { do: 'agent', mode: 'stub' },
  ],
};
