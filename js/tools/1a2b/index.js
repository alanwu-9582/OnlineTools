// js/tools/1a2b/index.js — 1A2B 猜數字助手。
//
// 列出所有可能的答案, 每輸入一筆「猜了什麼、幾 A 幾 B」就刪掉不吻合的,
// 剩下的畫成「哪個數字在哪一位」的熱度表, 並算出資訊量最大的下一手。

import {
  panel, row, field, textInput, numberInput, select, button, status, note, subhead, el,
} from "../kit.js";
import { allCodes, filterCodes, suggest } from "./solver.js";

export const meta = { title: "1A2B 猜數字助手" };
export const styles = new URL("./1a2b.css", import.meta.url).href;

export function mount(host) {
  let n = 4;
  let codes = allCodes(n);
  let history = [];

  const lenSel = select({
    value: "4",
    options: [3, 4, 5, 6].map((v) => ({ value: String(v), label: `${v} 位` })),
    onChange: () => {
      n = Number(lenSel.value);
      codes = allCodes(n);
      history = [];
      guessIn.maxLength = n;
      render();
    },
  });
  const guessIn = textInput({ placeholder: "例如 0123", mono: true });
  guessIn.inputMode = "numeric";
  guessIn.maxLength = n;
  const aIn = numberInput({ value: "0", step: "1", min: "0" });
  const bIn = numberInput({ value: "0", step: "1", min: "0" });
  const msg = status();

  function add() {
    const guess = guessIn.value.trim();
    const a = Number(aIn.value), b = Number(bIn.value);
    if (!new RegExp(`^\\d{${n}}$`).test(guess)) return msg.set(`請輸入 ${n} 個數字。`, "error");
    if (new Set(guess).size !== n) return msg.set("數字不能重複。", "error");
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a + b > n) {
      return msg.set(`A + B 要介於 0 到 ${n}。`, "error");
    }
    msg.set("");
    history.push({ guess, a, b });
    guessIn.value = "";
    aIn.value = "0";
    bIn.value = "0";
    guessIn.focus();
    render();
  }
  for (const input of [guessIn, aIn, bIn]) {
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
  }

  const historyBox = el("div", { class: "ab-history" });
  const summary = el("div", { class: "ab-summary" });
  const heat = el("div", { class: "ab-heat-wrap" });
  const suggestBox = el("div", { class: "ab-suggest" });
  const listBox = el("div", { class: "ab-list" });

  const useGuess = (g) => { guessIn.value = g; aIn.focus(); aIn.select(); };

  function render() {
    const cands = filterCodes(codes, history);

    historyBox.replaceChildren(...history.map((h, i) => el("div", { class: "ab-hrow" },
      el("span", { class: "ab-hnum" }, `${i + 1}`),
      el("span", { class: "ab-code" }, h.guess),
      el("span", { class: "ab-ab" }, `${h.a}A${h.b}B`),
      el("button", {
        type: "button", class: "ab-x", "aria-label": `刪除第 ${i + 1} 筆`,
        onclick: () => { history.splice(i, 1); render(); },
      }, "×"),
    )));
    if (!history.length) historyBox.replaceChildren(el("p", { class: "ab-empty" }, "還沒有紀錄。先隨便猜一組, 把結果填進來。"));

    summary.replaceChildren(
      el("strong", {}, cands.length.toLocaleString()),
      ` / ${codes.length.toLocaleString()} 種可能`,
    );
    summary.classList.toggle("is-bad", cands.length === 0);

    renderHeat(cands);
    renderSuggest(cands);

    listBox.replaceChildren();
    if (cands.length && cands.length <= 60) {
      listBox.append(subhead(cands.length === 1 ? "答案" : "剩下的可能"),
        el("div", { class: "ab-chips" }, cands.map((c) =>
          el("button", { type: "button", class: "ab-chip", onclick: () => useGuess(c) }, c))));
    }
  }

  function renderHeat(cands) {
    // count[d][p]: 數字 d 在第 p 位的候選數；最後一欄是 d 出現在任何位置。
    const count = Array.from({ length: 10 }, () => new Array(n + 1).fill(0));
    for (const c of cands) {
      for (let p = 0; p < n; p++) { count[c[p]][p]++; count[c[p]][n]++; }
    }
    const total = cands.length || 1;
    const head = el("tr", {}, el("th", {}, ""),
      ...Array.from({ length: n }, (_, p) => el("th", {}, `第${p + 1}位`)),
      el("th", { class: "ab-any" }, "有出現"));
    const rows = count.map((line, d) => el("tr", {}, el("th", {}, String(d)),
      ...line.map((x, p) => {
        const r = cands.length ? x / total : 0;
        const pct = Math.round(r * 100);
        return el("td", {
          class: `${p === n ? "ab-any " : ""}${r === 0 ? "is-out" : r === 1 ? "is-sure" : ""}`,
          style: `--r:${r.toFixed(3)}`,
          title: `${d} ${p === n ? "在答案裡" : `在第 ${p + 1} 位`}: ${x} 種 (${pct}%)`,
        }, r === 0 ? "×" : `${pct}%`);
      })));
    heat.replaceChildren(el("table", { class: "ab-heat" }, el("thead", {}, head), el("tbody", {}, rows)));
  }

  function renderSuggest(cands) {
    suggestBox.replaceChildren();
    if (!cands.length) {
      suggestBox.append(el("p", { class: "ab-warn" }, "沒有任何組合符合全部紀錄, 應該有一筆打錯了。刪掉可疑的那筆再看看。"));
      return;
    }
    if (!history.length) {
      suggestBox.append(el("p", { class: "ab-empty" }, `第一手沒有差別, 猜 ${"0123456789".slice(0, n)} 就好。`));
      return;
    }
    const best = suggest(cands, codes);
    if (!best) {
      suggestBox.append(el("p", { class: "ab-empty" }, "可能性還太多, 再多猜一兩次就會出現建議。"));
      return;
    }
    suggestBox.append(...best.map((s, i) => el("button", {
      type: "button", class: `ab-pick${i === 0 ? " is-top" : ""}`, onclick: () => useGuess(s.guess),
    },
      el("span", { class: "ab-code" }, s.guess),
      el("span", { class: "ab-pick-meta" },
        s.possible ? "可能就是答案" : "不是答案, 用來排除",
        el("br"),
        `猜完平均剩 ${s.expected.toFixed(1)} 種`),
    )));
  }

  host.appendChild(panel(
    row(
      field("位數", lenSel),
      button("重來", { onClick: () => { history = []; msg.set(""); render(); } }),
    ),
    subhead("輸入紀錄"),
    row(
      field("猜的數字", guessIn),
      field("A（位置對）", aIn),
      field("B（數字對位置錯）", bIn),
      button("加入", { variant: "primary", onClick: add }),
    ),
    msg,
    historyBox,
    subhead("建議下一手"),
    suggestBox,
    subhead("剩餘可能"),
    summary,
    heat,
    listBox,
    note("建議挑的是「不管對方回幾 A 幾 B, 剩下的可能都最少」的那組, 不一定是答案本身。點一下就會填進輸入框。"),
  ));

  render();
  return null;
}
