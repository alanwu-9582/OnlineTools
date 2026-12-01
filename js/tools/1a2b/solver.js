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

/**
 * count[d][p] = 候選裡數字 d 在第 p 位的有幾種；count[d][n] = d 出現在任何位置的有幾種。
 * 比例模式除以候選數；記號模式只看是 0（不會）、全部（一定在）還是中間（可能）。
 */
export function positionCounts(cands, n) {
  const count = Array.from({ length: 10 }, () => new Array(n + 1).fill(0));
  for (const c of cands) {
    for (let p = 0; p < n; p++) { count[c[p]][p]++; count[c[p]][n]++; }
  }
  return count;
}

/** 把 count 換成記號: "yes" 一定在、"maybe" 可能、"no" 不會。 */
export function markOf(x, total) {
  return x === 0 ? "no" : x === total ? "yes" : "maybe";
}

/**
 * 還沒確定的數字裡, 哪幾個一組「剛好有 k 個在答案裡」。
 * 組的來源: 每次猜的數字、從沒猜過的數字; 先扣掉已經確定有／沒有的數字,
 * 只留下所有候選都同意 k 是多少、而且 k 不是 0 也不是全部（那樣就已經確定了）的組。
 */
export function digitGroups(cands, history) {
  if (!cands.length) return [];
  const unknown = (d) => cands.some((c) => c.includes(d)) && !cands.every((c) => c.includes(d));
  const all = "0123456789".split("");
  const guessed = new Set(history.flatMap((h) => [...h.guess]));
  const sources = [...history.map((h) => [...h.guess]), all.filter((d) => !guessed.has(d))];
  const seen = new Set();
  const out = [];
  for (const src of sources) {
    const digits = src.filter(unknown).sort();
    const key = digits.join("");
    if (digits.length < 2 || seen.has(key)) continue;
    seen.add(key);
    const k = digits.filter((d) => cands[0].includes(d)).length;
    if (k === 0 || k === digits.length) continue;
    if (cands.every((c) => digits.filter((d) => c.includes(d)).length === k)) out.push({ digits, k });
  }
  return out;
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
