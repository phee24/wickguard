// Scenario: wick (Day 5).
// $60 (feed saat ini) -> deposit 100 MOCK -> $100 (restore) -> $75 (wick,
// -25% dari high-water $100) -> NN masuk band REVIEW -> agen AI mengamati
// harga, melihat pemulihan ke $100 selama observasi, dan HOLD (dismiss) ->
// posisi selamat, nilai kembali $10.000.
//
// Ekspektasi skor mengikuti anchor Day-3 (wick 812, recovery 70) tapi
// assertion memakai band (550-849), bukan nilai persis — jendela harga di
// fork/live bisa sedikit berbeda dari Day-3-LIVE.
export default {
  name: 'wick',
  description:
    'Wick -25% ($100 -> $75): NN skor REVIEW, agen AI observasi pemulihan dan HOLD (dismiss); posisi selamat.',
  estimate: { v3Lreact: 0.059, walletLreact: 0.036, baseEth: 0.00005 },
  steps: [
    { do: 'approve', amount: 100 },
    { do: 'deposit', amount: 100 },
    { do: 'price', usd: 100 }, // restore dari $60
    { do: 'react' },
    { do: 'assert', what: 'lastScore', max: 549 }, // restore = ignore-band (anchor Day-3: 89)
    { do: 'price', usd: 75 }, // wick -25%
    { do: 'react' },
    { do: 'assert', what: 'lastScore', min: 550, max: 849 }, // REVIEW band (anchor: 812)
    { do: 'assert', what: 'pendingActive', value: true },
    // Agen mengamati 8 detik (fork) / 60 detik (live); di tengah observasi
    // harga dipulihkan ke $100 supaya stub/LLM melihat recovery dan HOLD.
    { do: 'agent', mode: 'stub', recoverDuring: { usd: 100, delayMs: 3000 } },
    { do: 'assert', what: 'agentOutcome', value: 'DISMISSED' },
    { do: 'assert', what: 'positionActive', value: true },
    { do: 'assert', what: 'pendingActive', value: false },
  ],
};
