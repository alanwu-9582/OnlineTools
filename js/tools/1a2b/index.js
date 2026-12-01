// js/tools/1a2b/index.js — 1A2B 猜數字助手。
//
// 列出所有可能的答案, 每輸入一筆「猜了什麼、幾 A 幾 B」就刪掉不吻合的,
// 剩下的畫成「哪個數字在哪一位」的熱度表, 並算出資訊量最大的下一手。
// 點一筆舊紀錄 = 回到猜完那一筆時的畫面, 同時可以改它; 後面的紀錄不會被刪。

import {
  panel, row, field, textInput, numberInput, select, button, segmented, status, note, subhead, el,
} from "../kit.js";
import { allCodes, filterCodes, suggest, positionCounts, markOf, digitGroups } from "./solver.js";

export const meta = { title: "1A2B 猜數字助手" };
export const styles = new URL("./1a2b.css", import.meta.url).href;

const MARK = { yes: "○", maybe: "△", no: "×" };
const MARK_TEXT = { yes: "一定在", maybe: "可能", no: "不會" };

export function mount(host) {
  let n = 4;
  let codes = allCodes(n);
  let history = [];
  let view = null;      // 正在看／改第幾筆; null = 最新
  let mode = "ratio";   // ratio 比例 / mark 記號

  const lenSel = select({
    value: "4",
    options: [3, 4, 5, 6].map((v) => ({ value: String(v), label: `${v} 位` })),
    onChange: () => {
      n = Number(lenSel.value);
      codes = allCodes(n);
      history = [];
      setView(null);
    },
  });
  const guessIn = textInput({ placeholder: "例如 0123", mono: true });
  guessIn.inputMode = "numeric";
  guessIn.maxLength = n;
  const aIn = numberInput({ value: "0", step: "1", min: "0" });
  const bIn = numberInput({ value: "0", step: "1", min: "0" });
  const msg = status();
  const addBtn = button("加入", { variant: "primary", onClick: submit });
  const latestBtn = button("回到最新", { onClick: () => setView(null) });
  const modeSeg = segmented(
    [{ value: "ratio", label: "比例" }, { value: "mark", label: "記號" }],
    { value: mode, onChange: (v) => { mode = v; render(); } },
  );

  function setView(i) {
    view = i;
    const h = i == null ? null : history[i];
    guessIn.value = h ? h.guess : "";
    aIn.value = h ? h.a : "0";
    bIn.value = h ? h.b : "0";
    msg.set("");
    render();
  }

  function submit() {
    const guess = guessIn.value.trim();
    const a = Number(aIn.value), b = Number(bIn.value);
    if (!new RegExp(`^\\d{${n}}$`).test(guess)) return msg.set(`請輸入 ${n} 個數字。`, "error");
    if (new Set(guess).size !== n) return msg.set("數字不能重複。", "error");
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a + b > n) {
      return msg.set(`A + B 要介於 0 到 ${n}。`, "error");
    }
    msg.set("");
    if (view != null) {
      history[view] = { guess, a, b };
      render();
      return;
    }
    history.push({ guess, a, b });
    guessIn.value = "";
    aIn.value = "0";
    bIn.value = "0";
    guessIn.focus();
    render();
  }
  for (const input of [guessIn, aIn, bIn]) {
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
  }

  const historyBox = el("div", { class: "ab-history" });
  const summary = el("div", { class: "ab-summary" });
  const heat = el("div", { class: "ab-heat-wrap" });
  const groupsBox = el("div", { class: "ab-groups" });
  const suggestBox = el("div", { class: "ab-suggest" });
  const listBox = el("div", { class: "ab-list" });

  const useGuess = (g) => { guessIn.value = g; aIn.focus(); aIn.select(); };

  function render() {
    const shown = view == null ? history : history.slice(0, view + 1);
    const cands = filterCodes(codes, shown);
    guessIn.maxLength = n;
    addBtn.lastChild.textContent = view == null ? "加入" : `更新第 ${view + 1} 筆`;
    latestBtn.hidden = view == null;

    historyBox.replaceChildren(...history.map((h, i) => el("div", {
      class: `ab-hrow${i === view ? " is-current" : ""}${view != null && i > view ? " is-later" : ""}`,
    },
      el("button", {
        type: "button", class: "ab-hpick", "aria-pressed": String(i === view),
        title: "看這一筆當時的分析, 並修改它",
        onclick: () => setView(i === view ? null : i),
      },
        el("span", { class: "ab-hnum" }, `${i + 1}`),
        el("span", { class: "ab-code" }, h.guess),
        el("span", { class: "ab-ab" }, `${h.a}A${h.b}B`),
      ),
      el("button", {
        type: "button", class: "ab-x", "aria-label": `刪除第 ${i + 1} 筆`,
        onclick: () => {
          history.splice(i, 1);
          setView(view == null || view === i ? null : view > i ? view - 1 : view);
        },
      }, "×"),
    )));
    if (!history.length) historyBox.replaceChildren(el("p", { class: "ab-empty" }, "還沒有紀錄。先隨便猜一組, 把結果填進來。"));

    summary.replaceChildren(
      view == null ? "" : el("span", { class: "ab-viewing" }, `第 ${view + 1} 筆猜完時 · `),
      el("strong", {}, cands.length.toLocaleString()),
      ` / ${codes.length.toLocaleString()} 種可能`,
    );
    summary.classList.toggle("is-bad", cands.length === 0);

    renderHeat(cands);
    renderGroups(cands, shown);
    renderSuggest(cands, shown);

    listBox.replaceChildren();
    if (cands.length && cands.length <= 60) {
      listBox.append(subhead(cands.length === 1 ? "答案" : "剩下的可能"),
        el("div", { class: "ab-chips" }, cands.map((c) =>
          el("button", { type: "button", class: "ab-chip", onclick: () => useGuess(c) }, c))));
    }
  }

  function renderHeat(cands) {
    const count = positionCounts(cands, n);
    const total = cands.length || 1;
    const head = el("tr", {}, el("th", {}, ""),
      ...Array.from({ length: n }, (_, p) => el("th", {}, `第${p + 1}位`)),
      el("th", { class: "ab-any" }, "有出現"));
    const rows = count.map((line, d) => el("tr", {}, el("th", {}, String(d)),
      ...line.map((x, p) => {
        const where = p === n ? "在答案裡" : `在第 ${p + 1} 位`;
        const any = p === n ? "ab-any " : "";
        if (mode === "mark") {
          const m = cands.length ? markOf(x, cands.length) : "no";
          return el("td", { class: `${any}is-mark is-${m}`, title: `${d} ${where}: ${MARK_TEXT[m]}` }, MARK[m]);
        }
        const r = cands.length ? x / total : 0;
        const pct = Math.round(r * 100);
        return el("td", {
          class: `${any}${r === 0 ? "is-out" : r === 1 ? "is-sure" : ""}`,
          style: `--r:${r.toFixed(3)}`,
          title: `${d} ${where}: ${x} 種 (${pct}%)`,
        }, r === 0 ? "×" : `${pct}%`);
      })));
    heat.replaceChildren(
      el("table", { class: "ab-heat" }, el("thead", {}, head), el("tbody", {}, rows)),
      mode === "mark" ? el("p", { class: "ab-legend" }, "○ 一定在　△ 可能　× 不會") : "",
    );
  }

  function renderGroups(cands, shown) {
    groupsBox.replaceChildren();
    if (mode !== "mark") return;
    const groups = digitGroups(cands, shown);
    if (groups.length) {
      groupsBox.append(...groups.map((g) => el("div", { class: "ab-group" },
        el("span", { class: "ab-code" }, g.digits.join(" ")),
        ` 裡有 ${g.k} 個`)));
    }
  }

  function renderSuggest(cands, shown) {
    suggestBox.replaceChildren();
    if (!cands.length) {
      suggestBox.append(el("p", { class: "ab-warn" }, "沒有任何組合符合全部紀錄, 應該有一筆打錯了。點那一筆改掉, 或刪掉再看看。"));
      return;
    }
    if (!shown.length) {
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
      button("重來", { onClick: () => { history = []; setView(null); } }),
    ),
    subhead("輸入紀錄"),
    row(
      field("猜的數字", guessIn),
      field("A（位置對）", aIn),
      field("B（數字對位置錯）", bIn),
      addBtn,
      latestBtn,
    ),
    msg,
    historyBox,
    subhead("建議下一手"),
    suggestBox,
    subhead("剩餘可能"),
    row(summary, modeSeg),
    heat,
    groupsBox,
    listBox,
    note("點一筆紀錄可以看當時的分析並修改它, 後面的紀錄會保留。記號模式不算比例, 方便抄在紙上。"),
  ));

  render();
  return null;
}
