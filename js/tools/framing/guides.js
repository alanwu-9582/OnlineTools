// js/tools/framing/guides.js — 構圖參考線的幾何。
//
// 每條線都用 0–1 的相對座標描述, 跟畫面實際多大、什麼比例無關, 所以同一份
// 定義在 1:1 與 9:16 下都對得上, 換比例也不必重算。
//
// 只有一個地方需要知道比例: 圓。x 與 y 的縮放倍率不同, 照抄同一個半徑畫出來
// 會是橢圓, 所以圓一律用 dot() 建, 它會把 x 方向的半徑先除掉比例。

export const PHI = (1 + Math.sqrt(5)) / 2;
/** 黃金分割點。0.382 / 0.618 就是三分法的「更準」版本。 */
const G0 = 1 / (PHI + 1);
const G1 = 1 - G0;

const line = (x1, y1, x2, y2) => ({ k: "line", x1, y1, x2, y2 });
const box = (x, y, w, h) => ({ k: "rect", x, y, w, h });
const poly = (points) => ({ k: "poly", points });
/**
 * 正圓。aspect = 寬/高。
 *
 * 半徑會先夾到「畫得下」為止: x 方向的半徑是 r/aspect, 在 9:16 這種窄畫面上會被
 * 放大將近兩倍, 一個 r=0.45 的大圓會直接長到框外面去。
 */
const dot = (cx, cy, r, aspect) => {
  const fit = Math.min(r, Math.min(cx, 1 - cx) * aspect, Math.min(cy, 1 - cy));
  return { k: "ellipse", cx, cy, rx: fit / aspect, ry: fit };
};

const vline = (x) => line(x, 0, x, 1);
const hline = (y) => line(0, y, 1, y);

/* ---------------- 黃金螺旋 ---------------- */

/**
 * 標準的「切正方形」構造: 從一個 φ:1 的矩形反覆切掉一個正方形, 在每個正方形裡
 * 畫一段四分之一圓, 接起來就是螺旋。
 *
 * 方向依序是 左、下、右、上, 每一段的圓心取「轉彎方向那一側」的角 —— 這樣
 * 上一段的終點剛好是下一段的起點, 線才會連續。接不起來就是圓心選錯邊了。
 */
function spiralPath(steps = 11) {
  let r = { x: 0, y: 0, w: PHI, h: 1 };
  const pts = [];

  for (let i = 0; i < steps; i += 1) {
    const d = i % 4;
    const s = d % 2 === 0 ? r.h : r.w;
    if (s <= 1e-6) break;

    let center; let start; let end;
    if (d === 0) {              // 切左邊
      center = [r.x + s, r.y];
      start = [r.x, r.y];
      end = [r.x + s, r.y + s];
      r = { x: r.x + s, y: r.y, w: r.w - s, h: r.h };
    } else if (d === 1) {       // 切下面
      center = [r.x + s, r.y + r.h];
      start = [r.x, r.y + r.h];
      end = [r.x + s, r.y + r.h - s];
      r = { x: r.x, y: r.y, w: r.w, h: r.h - s };
    } else if (d === 2) {       // 切右邊
      center = [r.x + r.w - s, r.y + r.h];
      start = [r.x + r.w, r.y + r.h];
      end = [r.x + r.w - s, r.y];
      r = { x: r.x, y: r.y, w: r.w - s, h: r.h };
    } else {                    // 切上面
      center = [r.x, r.y];
      start = [r.x + s, r.y];
      end = [r.x, r.y + s];
      r = { x: r.x, y: r.y + s, w: r.w, h: r.h - s };
    }

    const a0 = Math.atan2(start[1] - center[1], start[0] - center[0]);
    const a1 = Math.atan2(end[1] - center[1], end[0] - center[0]);
    let sweep = a1 - a0;
    while (sweep > Math.PI) sweep -= Math.PI * 2;
    while (sweep < -Math.PI) sweep += Math.PI * 2;

    // 取樣密度跟著弧的大小走: 第一段的半徑是最後一段的幾百倍, 用同一個段數
    // 的話大弧會看得出是折線, 小弧又在浪費點。
    const segs = Math.max(8, Math.min(72, Math.round(s * 64)));
    for (let t = i === 0 ? 0 : 1; t <= segs; t += 1) {
      const a = a0 + (sweep * t) / segs;
      pts.push([center[0] + s * Math.cos(a), center[1] + s * Math.sin(a)]);
    }
  }

  return {
    points: pts.map(([x, y]) => [x / PHI, y]),
    eye: [(r.x + r.w / 2) / PHI, r.y + r.h / 2],
  };
}

const SPIRAL = spiralPath();

/* ---------------- 參考線 ---------------- */

/**
 * 每一條都是 { id, label, group, shapes(aspect) }。
 * group: grid = 格線, place = 圈出人物／物體要擺哪裡, food = 食物。
 */
export const GUIDES = [
  {
    id: "thirds", label: "三分", group: "grid",
    shapes: () => [vline(1 / 3), vline(2 / 3), hline(1 / 3), hline(2 / 3)],
  },
  {
    id: "thirds-dots", label: "三分點", group: "grid",
    shapes: (a) => [
      vline(1 / 3), vline(2 / 3), hline(1 / 3), hline(2 / 3),
      ...[1 / 3, 2 / 3].flatMap((x) => [1 / 3, 2 / 3].map((y) => dot(x, y, 0.022, a))),
    ],
  },
  {
    id: "golden", label: "黃金", group: "grid",
    shapes: () => [vline(G0), vline(G1), hline(G0), hline(G1)],
  },
  {
    id: "spiral", label: "螺旋", group: "grid",
    shapes: (a) => [poly(SPIRAL.points), dot(SPIRAL.eye[0], SPIRAL.eye[1], 0.035, a)],
  },
  {
    id: "diagonal", label: "對角", group: "grid",
    shapes: () => [line(0, 0, 1, 1), line(1, 0, 0, 1)],
  },
  {
    // 對角線法: 從四個角畫 45 度線, 交點就是放主體的地方。
    id: "diagonal-method", label: "對角法", group: "grid",
    shapes: (a) => {
      const d = 1 / a;   // 45 度線在相對座標裡的斜率補償
      return [
        line(0, 0, Math.min(1, d), Math.min(1, a)),
        line(1, 0, 1 - Math.min(1, d), Math.min(1, a)),
        line(0, 1, Math.min(1, d), 1 - Math.min(1, a)),
        line(1, 1, 1 - Math.min(1, d), 1 - Math.min(1, a)),
      ];
    },
  },
  {
    // 一條對角線, 另外兩個角各拉一條垂線過去。
    id: "triangle", label: "三角", group: "grid",
    shapes: (a) => {
      const foot = (px, py) => {
        // (px,py) 到對角線 y=x（在像素空間是 y/1 = x/a）的垂足
        const dx = 1; const dy = a;
        const t = (px * dx + py * a * dy) / (dx * dx + dy * dy);
        return [t * dx, (t * dy) / a];
      };
      const f1 = foot(1, 0);
      const f2 = foot(0, 1);
      return [line(0, 0, 1, 1), line(1, 0, f1[0], f1[1]), line(0, 1, f2[0], f2[1])];
    },
  },
  {
    id: "center", label: "中心", group: "grid",
    shapes: (a) => [
      line(0.5, 0.42, 0.5, 0.58), line(0.42, 0.5, 0.58, 0.5),
      dot(0.5, 0.5, 0.05, a),
    ],
  },
  {
    id: "quarters", label: "四分", group: "grid",
    shapes: () => [vline(0.5), hline(0.5), vline(0.25), vline(0.75), hline(0.25), hline(0.75)],
  },
  {
    id: "horizon", label: "水平", group: "grid",
    shapes: () => [hline(1 / 3), hline(0.5), hline(2 / 3)],
  },
  {
    id: "safe", label: "安全框", group: "grid",
    shapes: () => [box(0.05, 0.05, 0.9, 0.9), box(0.1, 0.1, 0.8, 0.8)],
  },

  /* ---- 直接圈出東西要擺哪裡 ---- */
  {
    id: "portrait-third", label: "人像三分", group: "place",
    shapes: (a) => [
      hline(1 / 3), vline(1 / 3),
      dot(1 / 3, 0.28, 0.1, a),                 // 頭
      box(1 / 3 - 0.17, 0.42, 0.34, 0.58),      // 身體
    ],
  },
  {
    id: "portrait-center", label: "人像置中", group: "place",
    shapes: (a) => [
      dot(0.5, 0.3, 0.11, a),
      box(0.5 - 0.19, 0.45, 0.38, 0.55),
      hline(1 / 3),
    ],
  },
  {
    id: "half-body", label: "半身", group: "place",
    shapes: (a) => [
      dot(0.5, 0.26, 0.12, a),
      box(0.22, 0.44, 0.56, 0.56),
      hline(0.22),                              // 眼睛線
    ],
  },
  {
    id: "full-body", label: "全身", group: "place",
    shapes: (a) => [
      dot(0.5, 0.12, 0.055, a),
      box(0.37, 0.07, 0.26, 0.86),
      hline(0.93),                              // 腳不要切到
    ],
  },
  {
    id: "two-people", label: "雙人", group: "place",
    shapes: (a) => [
      dot(1 / 3, 0.38, 0.1, a), dot(2 / 3, 0.38, 0.1, a),
      vline(1 / 3), vline(2 / 3),
    ],
  },
  {
    id: "product", label: "物件", group: "place",
    shapes: (a) => [
      box(0.25, 0.25, 0.5, 0.5),
      dot(0.5, 0.5, 0.17, a),
    ],
  },
  {
    id: "scene", label: "風景主體", group: "place",
    shapes: (a) => [
      hline(2 / 3),
      dot(1 / 3, 0.52, 0.09, a),
      vline(1 / 3),
    ],
  },
  /* ---- 食物 ---- */
  {
    // 俯拍單盤: 盤子置中, 四周留白。
    id: "food-flat", label: "平拍", group: "food",
    shapes: (a) => [box(0.08, 0.08, 0.84, 0.84), dot(0.5, 0.5, 0.3, a)],
  },
  {
    // 45 度角: 桌面與背景的交界壓在上三分之一, 主盤略低於中線。
    id: "food-45", label: "45 度", group: "food",
    shapes: (a) => [hline(1 / 3), dot(0.5, 0.6, 0.25, a), hline(0.92)],
  },
  {
    // 三分留白: 盤子放右下交叉點, 左上整片留給桌面或餐具。
    id: "food-third", label: "食物三分", group: "food",
    shapes: (a) => [vline(1 / 3), vline(2 / 3), hline(1 / 3), hline(2 / 3), dot(2 / 3, 2 / 3, 0.24, a)],
  },
  {
    // 特寫: 食物幾乎填滿, 另外標一個小點放配菜或切面。
    id: "food-close", label: "特寫", group: "food",
    shapes: (a) => [dot(0.5, 0.5, 0.45, a), dot(1 / 3, 1 / 3, 0.05, a)],
  },
  {
    // 多盤: 一大兩小, 再加一個被邊緣切掉的盤子 —— 桌拍常見的排法。
    id: "food-spread", label: "多盤", group: "food",
    shapes: (a) => [
      dot(0.4, 0.46, 0.21, a), dot(0.74, 0.24, 0.12, a),
      dot(0.73, 0.72, 0.14, a), dot(0.1, 0.84, 0.11, a),
    ],
  },
];

export const GUIDE_IDS = GUIDES.map((g) => g.id);

/**
 * 算出一條參考線在某個畫面比例下的所有圖形。
 * @param {string} id
 * @param {number} aspect 寬 / 高
 * @param {{flipX?: boolean, flipY?: boolean}} orient
 */
export function shapesOf(id, aspect, { flipX = false, flipY = false } = {}) {
  const guide = GUIDES.find((g) => g.id === id);
  if (!guide) return [];
  const shapes = guide.shapes(aspect || 1);
  if (!flipX && !flipY) return shapes;

  const fx = (x) => (flipX ? 1 - x : x);
  const fy = (y) => (flipY ? 1 - y : y);
  return shapes.map((s) => {
    if (s.k === "line") return { ...s, x1: fx(s.x1), y1: fy(s.y1), x2: fx(s.x2), y2: fy(s.y2) };
    if (s.k === "rect") return { ...s, x: flipX ? 1 - s.x - s.w : s.x, y: flipY ? 1 - s.y - s.h : s.y };
    if (s.k === "ellipse") return { ...s, cx: fx(s.cx), cy: fy(s.cy) };
    if (s.k === "poly") return { ...s, points: s.points.map(([x, y]) => [fx(x), fy(y)]) };
    return s;
  });
}
