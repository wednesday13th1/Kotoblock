// Tune the game here. Weights need not add up to 100.
export const CONFIG = Object.freeze({
  columns: 10,
  rows: 18,
  fallMilliseconds: 1200,
  minimumFallMilliseconds: 400,
  linesPerLevel: 10,
  speedMultiplier: .9,
  dasMilliseconds: 150,
  arrMilliseconds: 40,
  softFallMilliseconds: 55,
  lockDelayMilliseconds: 1000,
  maxLockResets: 15,
  lengthWeights: [5, 10, 15, 20, 20, 15, 10, 5],
  colors: { I: '#414C60', L: '#947467', O: '#344C40', T: '#827586', X: '#713D49' },
  blockColors: ['#713D49', '#344C40', '#85836A', '#414C60', '#947467', '#827586', '#AD9B78', '#526B6D', '#252525'],
  highScoreKey: 'kotoblock.high-score.v1',
});

export function chooseLength(random = Math.random) {
  const weights = CONFIG.lengthWeights;
  if (weights.length !== 8 || weights.some(w => !Number.isFinite(w) || w < 0)) {
    throw new Error('文字数の重みは、0以上の数値を8個指定してください。');
  }
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (!total) throw new Error('文字数の重みを1個以上有効にしてください。');
  let pick = random() * total;
  for (let i = 0; i < weights.length; i++) {
    pick -= weights[i];
    if (pick < 0) return i + 1;
  }
  return 8;
}
