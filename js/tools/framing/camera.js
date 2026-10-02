// js/tools/framing/camera.js — 鏡頭的開關與拍照。
//
// getUserMedia 只在 HTTPS 或 localhost 底下能用, 而且一定要等使用者按下按鈕
// 才呼叫 —— 一進頁面就要權限, 大部分人會直接拒絕, 而拒絕過的網站之後再問
// 瀏覽器也不會再跳了。

export const RATIOS = [
  { value: "3:4", label: "3:4", ratio: 3 / 4 },
  { value: "4:5", label: "4:5", ratio: 4 / 5 },
  { value: "1:1", label: "1:1", ratio: 1 },
  { value: "9:16", label: "9:16", ratio: 9 / 16 },
  { value: "2:3", label: "2:3", ratio: 2 / 3 },
  { value: "4:3", label: "4:3", ratio: 4 / 3 },
  { value: "16:9", label: "16:9", ratio: 16 / 9 },
];

export const ratioOf = (value) => (RATIOS.find((r) => r.value === value) || RATIOS[0]).ratio;

export const isSupported = () => Boolean(navigator.mediaDevices?.getUserMedia);

/**
 * 畫面上看到的那一塊, 換算回影像原始的像素座標。
 *
 * 預覽是 object-fit: cover, 也就是「填滿、超出的裁掉」。拍下來的必須跟看到的
 * 完全一樣, 所以不能直接存整張影像, 要存這個置中裁切後的矩形。
 *
 * @param {number} vw 影像原始寬
 * @param {number} vh 影像原始高
 * @param {number} ratio 要的比例（寬/高）
 */
export function cropRect(vw, vh, ratio) {
  if (!vw || !vh || !ratio) return { x: 0, y: 0, w: 0, h: 0 };
  let w = vw;
  let h = vw / ratio;
  if (h > vh) { h = vh; w = vh * ratio; }
  return { x: (vw - w) / 2, y: (vh - h) / 2, w, h };
}

/**
 * 開鏡頭。先要高解析度, 要不到就讓瀏覽器自己決定 —— 有些裝置給了
 * ideal 以外的限制就直接整個失敗。
 */
export async function openCamera(facing = "environment") {
  if (!isSupported()) throw new Error("這個瀏覽器不支援相機");
  const wanted = {
    audio: false,
    video: {
      facingMode: { ideal: facing },
      width: { ideal: 2560 },
      height: { ideal: 2560 },
    },
  };
  try {
    return await navigator.mediaDevices.getUserMedia(wanted);
  } catch (err) {
    if (err?.name === "NotAllowedError" || err?.name === "SecurityError") throw err;
    return navigator.mediaDevices.getUserMedia({ audio: false, video: true });
  }
}

export function closeCamera(stream) {
  for (const track of stream?.getTracks?.() || []) track.stop();
}

/** 這台裝置有沒有第二顆鏡頭可以切。 */
export async function hasMultipleCameras() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === "videoinput").length > 1;
  } catch {
    return false;
  }
}

/**
 * 拍一張。
 * @param {HTMLVideoElement} video
 * @param {number} ratio
 * @param {boolean} mirror 前鏡頭的預覽是鏡像的, 存檔也要跟著鏡像才會所見即所得
 */
export function capture(video, ratio, mirror = false) {
  const crop = cropRect(video.videoWidth, video.videoHeight, ratio);
  if (!crop.w || !crop.h) return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(crop.w);
  canvas.height = Math.round(crop.h);
  const ctx = canvas.getContext("2d");
  if (mirror) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, crop.x, crop.y, crop.w, crop.h, 0, 0, canvas.width, canvas.height);
  return canvas;
}
