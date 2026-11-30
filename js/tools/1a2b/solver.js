// js/tools/1a2b/solver.js — 1A2B 的純邏輯: 列舉、比對、篩選、挑下一手。

/** 所有 n 位、數字不重複的組合（0 可以在第一位）。 */
export function allCodes(n) {
  const out = [];
  const walk = (prefix, used) => {
    if (prefix.length === n) { out.push(prefix); return; }
    for (let d = 0; d < 10; d++) {
      if (!(used & (1 << d))) walk(prefix + d, used | (1 << d));
    }
  };
  walk("", 0);
  return out;
}

/** 把 secret 當答案、guess 當猜測, 回傳 [A, B]。 */
export function score(secret, guess) {
  let a = 0, common = 0;
  for (let i = 0; i < guess.length; i++) {
    if (secret[i] === guess[i]) a++;
    if (secret.includes(guess[i])) common++;
  }
  return [a, common - a];
}

/** 留下跟每一筆紀錄都吻合的組合。 */
export function filterCodes(codes, history) {
  return codes.filter((c) => history.every((h) => {
    const [a, b] = score(c, h.guess);
    return a === h.a && b === h.b;
  }));
}

// 每次比對 = 組合數 × 候選數, 超過這個量就不算, 免得卡住畫面。
const BUDGET = 2.6e7;

/**
 * 挑資訊量最大的猜測: 把候選依「會得到幾 A 幾 B」分組, 分得越平均越好（熵最大）。
 * 同分時優先挑本身就可能是答案的。回傳前 k 名, 或 null（候選太多還不值得算）。
 */
export function suggest(candidates, pool, k = 3) {
  if (candidates.length <= 2) return candidates.map((g) => ({ guess: g, expected: candidates.length === 1 ? 0 : 0.5, possible: true }));
  if (pool.length * candidates.length > BUDGET) pool = candidates;
  if (pool.length * candidates.length > BUDGET) return null;

  const n = candidates[0].length;
  const isCand = new Set(candidates);
  const total = candidates.length;
  const scored = [];
  const buckets = new Int32Array((n + 1) * (n + 1));
  for (const g of pool) {
    buckets.fill(0);
    for (const c of candidates) {
      const [a, b] = score(c, g);
      buckets[a * (n + 1) + b]++;
    }
    let entropy = 0, sq = 0;
    for (const x of buckets) {
      if (!x) continue;
      entropy -= (x / total) * Math.log2(x / total);
      sq += x * x;
    }
    // 期望剩下幾個: 猜中的那一組（nA0B）算 0 個。
    const hit = isCand.has(g) ? 1 : 0;
    scored.push({ guess: g, entropy, expected: (sq - hit) / total, possible: !!hit });
  }
  scored.sort((x, y) => y.entropy - x.entropy || y.possible - x.possible);
  return scored.slice(0, k);
}
