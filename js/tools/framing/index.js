// js/tools/framing/index.js — 構圖相機。
//
// 取景用的相機: 把構圖參考線疊在即時畫面上, 選好比例直接拍。
//
// 介面照 Apple 相機的骨架走, 因為它要解的是同一個問題 —— 功能不少, 但畫面
// 不能亂（HIG 的 deference: 內容優先, 介面讓路）:
//
//   · 只有一個主要動作。快門永遠在正中央、永遠一樣大, 不隨模式移動。
//   · 常換的東西放外面, 偶爾換的收起來。參考線是會一直換的, 做成置中的轉盤;
//     比例、翻轉、自訂上傳收進頂部的抽屜, 一下就打開。
//   · 不寫說明。線疊上去就看得到了, 旁邊再放一行字只是擋住畫面。
//   · 選中的狀態用顏色講, 不用文字講。
//
// 相機只有全螢幕: 取景框被切半的相機沒有意義, 而且縮在文章欄裡的話, 參考線
// 根本看不清楚。
//
// 照片不會離開這台裝置, 按下快門就直接下載。

import { el, icon } from "../kit.js";
import { notify } from "../../ui/notifications.js";
import { GUIDES, shapesOf } from "./guides.js";
import { RATIOS, ratioOf, isSupported, openCamera, closeCamera, hasMultipleCameras, capture } from "./camera.js";

export const meta = { title: "構圖相機" };
export const styles = new URL("./framing.css", import.meta.url).href;

const NS = "http://www.w3.org/2000/svg";
const STORE = "onlinetools.framing.v1";
/** 自訂參考線縮到這個長邊再存。線稿縮到這個大小仍然很清楚。 */
const CUSTOM_EDGE = 960;
const CUSTOM_MAX = 6;

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || "{}");
    return {
      custom: Array.isArray(saved.custom) ? saved.custom.slice(0, CUSTOM_MAX) : [],
      ratio: saved.ratio,
      guide: saved.guide,
    };
  } catch {
    return { custom: [] };
  }
}

function save(state) {
  try {
    localStorage.setItem(STORE, JSON.stringify({
      custom: state.custom, ratio: state.ratio, guide: state.guide,
    }));
  } catch {
    // 超過配額就只在這次有效, 不中斷使用
  }
}

/** 把上傳的圖縮小, 存進 localStorage 才不會一張就把配額吃光。 */
async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, CUSTOM_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL("image/png");
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const stamp = () => new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);

export function mount(host) {
  const saved = load();
  const state = {
    ratio: RATIOS.some((r) => r.value === saved.ratio) ? saved.ratio : "3:4",
    guide: saved.guide || "thirds",
    custom: saved.custom || [],
    orient: { flipX: false, flipY: false },
    facing: "environment",
    stream: null,
    open: false,
    tray: false,
    shot: null,
  };
  let disposed = false;

  /* ---------------- 取景 ---------------- */

  const video = el("video", { class: "fr-video", playsinline: "", autoplay: "", muted: "" });
  video.muted = true;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "fr-overlay");
  svg.setAttribute("preserveAspectRatio", "none");
  const customImg = el("img", { class: "fr-custom", alt: "" });
  const flash = el("div", { class: "fr-flash" });
  const stage = el("div", { class: "fr-stage" }, video, customImg, svg, flash);

  /* ---------------- 控制 ---------------- */

  const picker = el("input", {
    type: "file", accept: "image/*", class: "fr-file",
    onchange: () => { if (picker.files?.[0]) addCustom(picker.files[0]); picker.value = ""; },
  });

  const glyph = (name, label, onClick, cls = "") => el("button", {
    type: "button", class: `fr-glyph ${cls}`.trim(), title: label, "aria-label": label, onclick: onClick,
  }, el("span", { class: "fr-glyph-ico", html: icon(name, { size: "19px" }) }));

  const closeButton = glyph("x", "關閉", stop);
  const trayButton = glyph("chevron-left", "更多設定", () => setTray(!state.tray), "fr-chev");
  trayButton.setAttribute("aria-expanded", "false");

  const ratioBar = el("div", { class: "fr-pills", role: "group", "aria-label": "比例" });
  const flipButton = el("button", {
    type: "button", class: "fr-tray-btn", onclick: cycleOrient,
  }, el("span", { class: "fr-glyph-ico", html: icon("flip", { size: "16px" }) }), "翻轉");
  const addButton = el("button", {
    type: "button", class: "fr-tray-btn", onclick: () => picker.click(),
  }, el("span", { class: "fr-tray-plus" }, "+"), "自訂");

  const tray = el("div", { class: "fr-tray", hidden: true },
    ratioBar,
    el("div", { class: "fr-tray-row" }, flipButton, addButton),
  );

  const wheel = el("div", { class: "fr-wheel", role: "tablist", "aria-label": "構圖參考線" });

  const thumb = el("button", {
    type: "button", class: "fr-thumb", "aria-label": "剛拍的照片", hidden: true,
    onclick: () => { if (state.shot) saveBlob(state.shot.blob, state.shot.name); },
  }, el("img", { alt: "" }));

  const shutter = el("button", { type: "button", class: "fr-shutter", "aria-label": "拍照", onclick: shoot });
  const switchButton = glyph("rotate", "切換鏡頭", switchCamera);
  switchButton.hidden = true;

  const root = el("div", { class: "fr-root", hidden: true },
    el("div", { class: "fr-top" }, closeButton, trayButton),
    tray,
    el("div", { class: "fr-view" }, stage),
    el("div", { class: "fr-bottom" },
      wheel,
      el("div", { class: "fr-actions" }, thumb, shutter, switchButton),
    ),
  );

  const launch = el("button", { type: "button", class: "fr-launch", onclick: start }, "開啟相機");
  const problem = el("p", { class: "fr-problem", hidden: true });

  host.appendChild(el("div", { class: "fr-tool" }, picker, launch, problem, root));

  if (!isSupported()) {
    launch.disabled = true;
    problem.hidden = false;
    problem.textContent = location.protocol === "https:" || location.hostname === "localhost"
      ? "這個瀏覽器不支援相機。" : "相機需要 HTTPS。";
  }

  /* ---------------- 參考線 ---------------- */

  function shapeNode(shape, W, H) {
    if (shape.k === "line") {
      const n = document.createElementNS(NS, "line");
      n.setAttribute("x1", shape.x1 * W); n.setAttribute("y1", shape.y1 * H);
      n.setAttribute("x2", shape.x2 * W); n.setAttribute("y2", shape.y2 * H);
      return n;
    }
    if (shape.k === "rect") {
      const n = document.createElementNS(NS, "rect");
      n.setAttribute("x", shape.x * W); n.setAttribute("y", shape.y * H);
      n.setAttribute("width", shape.w * W); n.setAttribute("height", shape.h * H);
      return n;
    }
    if (shape.k === "ellipse") {
      const n = document.createElementNS(NS, "ellipse");
      n.setAttribute("cx", shape.cx * W); n.setAttribute("cy", shape.cy * H);
      n.setAttribute("rx", shape.rx * W); n.setAttribute("ry", shape.ry * H);
      return n;
    }
    const n = document.createElementNS(NS, "polyline");
    n.setAttribute("points", shape.points.map(([x, y]) => `${x * W},${y * H}`).join(" "));
    return n;
  }

  function paintGuides() {
    const ratio = ratioOf(state.ratio);
    const W = 1000;
    const H = Math.round(W / ratio);
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);

    const custom = state.custom.find((c) => c.id === state.guide);
    customImg.hidden = !custom;
    if (custom) customImg.src = custom.src;

    const shapes = custom ? [] : shapesOf(state.guide, ratio, state.orient);
    if (!shapes.length) { svg.replaceChildren(); return; }

    // 畫兩層: 底下一層粗的深色當描邊, 上面一層細的白色。
    // 只畫白線的話, 遇到白牆或天空就完全看不見了。
    const layer = (cls) => {
      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", cls);
      for (const shape of shapes) g.appendChild(shapeNode(shape, W, H));
      return g;
    };
    svg.replaceChildren(layer("fr-halo"), layer("fr-ink"));
  }

  /* ---------------- 轉盤與抽屜 ---------------- */

  function paintPills() {
    ratioBar.replaceChildren(...RATIOS.map((r) => el("button", {
      type: "button",
      class: `fr-pill ${r.value === state.ratio ? "is-on" : ""}`.trim(),
      "aria-pressed": String(r.value === state.ratio),
      onclick: () => { state.ratio = r.value; apply(); save(state); },
    }, r.label)));
  }

  function paintWheel() {
    const items = [
      ...GUIDES,
      ...state.custom.map((c) => ({ id: c.id, label: c.label, group: "custom", custom: true })),
      { id: "none", label: "關閉", group: "off" },
    ];

    const nodes = [];
    let group = null;
    for (const item of items) {
      // 組跟組之間放一條細線。不寫「格線／人物／食物」這種標題 ——
      // 轉盤上多一個字就少一格可以看的選項, 而分界用看的就夠了。
      if (group !== null && item.group !== group) nodes.push(el("span", { class: "fr-wheel-sep" }));
      group = item.group;

      const on = item.id === state.guide;
      const node = el("button", {
        type: "button", role: "tab", "aria-selected": String(on),
        class: `fr-mode ${on ? "is-on" : ""}`.trim(),
        onclick: () => { state.guide = item.id; apply(); save(state); },
      }, item.label);
      if (item.custom) {
        node.appendChild(el("span", {
          class: "fr-mode-x", "aria-hidden": "true",
          onclick: (e) => { e.stopPropagation(); removeCustom(item.id); },
        }, "×"));
      }
      nodes.push(node);
    }
    wheel.replaceChildren(...nodes);
    centreWheel();
  }

  /** 把選中的那一格捲到正中間, 跟 Apple 的模式轉盤一樣。 */
  function centreWheel() {
    const active = wheel.querySelector(".fr-mode.is-on");
    if (!active) return;
    // 直接設 scrollLeft 而不是 scrollIntoView: 後者會連帶把整個頁面捲走。
    wheel.scrollLeft = active.offsetLeft - (wheel.clientWidth - active.offsetWidth) / 2;
  }

  function setTray(on) {
    state.tray = on;
    tray.hidden = !on;
    trayButton.setAttribute("aria-expanded", String(on));
    trayButton.classList.toggle("is-open", on);
  }

  function cycleOrient() {
    const { flipX, flipY } = state.orient;
    state.orient = !flipX && !flipY ? { flipX: true, flipY: false }
      : flipX && !flipY ? { flipX: true, flipY: true }
        : flipX && flipY ? { flipX: false, flipY: true }
          : { flipX: false, flipY: false };
    flipButton.classList.toggle("is-on", state.orient.flipX || state.orient.flipY);
    paintGuides();
  }

  function apply() {
    stage.style.setProperty("--fr-ratio", String(ratioOf(state.ratio)));
    video.classList.toggle("is-mirrored", state.facing === "user");
    paintPills();
    paintWheel();
    paintGuides();
  }

  /* ---------------- 自訂參考線 ---------------- */

  async function addCustom(file) {
    if (!/^image\//.test(file.type)) return;
    try {
      const src = await shrink(file);
      const entry = {
        id: `c${Date.now().toString(36)}`,
        label: file.name.replace(/\.[^.]+$/, "").slice(0, 6) || "自訂",
        src,
      };
      state.custom = [...state.custom, entry].slice(-CUSTOM_MAX);
      state.guide = entry.id;
      apply();
      save(state);
    } catch {
      notify.danger("讀不到這張圖片。");
    }
  }

  function removeCustom(id) {
    state.custom = state.custom.filter((c) => c.id !== id);
    if (state.guide === id) state.guide = "thirds";
    apply();
    save(state);
  }

  /* ---------------- 相機 ---------------- */

  async function start() {
    problem.hidden = true;
    launch.disabled = true;
    try {
      state.stream = await openCamera(state.facing);
      if (disposed) { closeCamera(state.stream); return; }
      video.srcObject = state.stream;
      await video.play().catch(() => {});
      setOpen(true);
      switchButton.hidden = !(await hasMultipleCameras());
      apply();
    } catch (err) {
      problem.hidden = false;
      problem.textContent = err?.name === "NotAllowedError"
        ? "相機權限被拒絕。" : `開不了相機: ${err.message}`;
    } finally {
      launch.disabled = false;
    }
  }

  function stop() {
    setOpen(false);
    closeCamera(state.stream);
    state.stream = null;
    video.srcObject = null;
  }

  async function switchCamera() {
    state.facing = state.facing === "user" ? "environment" : "user";
    closeCamera(state.stream);
    try {
      state.stream = await openCamera(state.facing);
      video.srcObject = state.stream;
      await video.play().catch(() => {});
      apply();
    } catch {
      notify.danger("切不過去。");
    }
  }

  function shoot() {
    if (!state.stream || !video.videoWidth) return;
    const canvas = capture(video, ratioOf(state.ratio), state.facing === "user");
    if (!canvas) return;
    flash.classList.remove("is-on");
    // 重新觸發動畫: 不讀一次 offsetWidth 的話, 連拍第二張不會閃。
    void flash.offsetWidth;
    flash.classList.add("is-on");
    canvas.toBlob((blob) => {
      if (!blob || disposed) return;
      const name = `framing-${stamp()}.jpg`;
      saveBlob(blob, name);
      // 左下角留一張縮圖, 等於「拍到了」的回執。
      const img = thumb.firstElementChild;
      if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src);
      img.src = URL.createObjectURL(blob);
      state.shot = { blob, name };
      thumb.hidden = false;
    }, "image/jpeg", 0.92);
  }

  /* ---------------- 全螢幕 ---------------- */

  function setOpen(on) {
    state.open = on;
    root.hidden = !on;
    document.body.classList.toggle("fr-locked", on);
    if (on) {
      root.requestFullscreen?.().catch(() => { /* iOS 不給 div 全螢幕, 固定定位那層就夠了 */ });
    } else {
      setTray(false);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    }
  }

  const onFullscreenChange = () => {
    // 從系統的全螢幕退出來（Esc、手勢）就等於關掉相機, 不留一個半開的狀態。
    if (!document.fullscreenElement && state.open) stop();
  };
  const onKey = (event) => {
    if (!state.open) return;
    if (event.key === "Escape") stop();
    else if (event.key === " ") { event.preventDefault(); shoot(); }
  };
  const onResize = () => { if (state.open) centreWheel(); };

  document.addEventListener("fullscreenchange", onFullscreenChange);
  document.addEventListener("keydown", onKey);
  window.addEventListener("resize", onResize);

  apply();

  return () => {
    disposed = true;
    closeCamera(state.stream);
    const img = thumb.firstElementChild;
    if (img?.src.startsWith("blob:")) URL.revokeObjectURL(img.src);
    document.removeEventListener("fullscreenchange", onFullscreenChange);
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("resize", onResize);
    document.body.classList.remove("fr-locked");
  };
}
