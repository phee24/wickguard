// Scenario: crash (Day 5).
// $60 (feed saat ini) -> deposit 100 MOCK -> $100 (restore) -> $60 (crash,
// -40% dari high-water $100) -> NN masuk band HARD (atau backstop -35%) ->
// stop-loss diminta untuk posisi -> callback executeStopLoss -> posisi
// tertutup, wallet +6.000 mUSD.
//
// Assertion skor memakai ambang HARD (>= 850); anchor Day-3-LIVE 955.
export default {
  name: 'crash',
  description:
    'Crash -40% ($100 -> $60): NN skor HARD, stop-loss tereksekusi via callback, wallet +6.000 mUSD.',
  estimate: { v3Lreact: 0.061, walletLreact: 0, baseEth: 0.00005 },
  steps: [
    { do: 'approve', amount: 100 },
    { do: 'deposit', amount: 100 },
    { do: 'price', usd: 100 }, // restore dari $60
    { do: 'react' },
    { do: 'assert', what: 'lastScore', max: 549 }, // restore = ignore-band
    { do: 'price', usd: 60 }, // crash -40%
    { do: 'react' },
    { do: 'assert', what: 'lastScore', min: 850 }, // HARD band (anchor: 955)
    { do: 'assert', what: 'stopLossRequested', value: true },
    { do: 'callback' },
    { do: 'assert', what: 'positionActive', value: false },
    { do: 'assert', what: 'walletMusdDelta', min: 6000 },
    { do: 'assert', what: 'v3StopLossCountDelta', min: 1 },
  ],
};
