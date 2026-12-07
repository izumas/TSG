import type { BrowserQRCodeReader } from "@zxing/browser";
import jsQR from "jsqr";
import { parseDF870QrText } from "./parseDF870Qr";
import {
  applyFadedFilter,
  FADED_FILTER_LABEL,
  normalizeLocalContrast,
  type FadedFilterKind,
  type GrayImage,
} from "./df870FadedFilters";

// DF870の古い測定票（感熱紙の印字がかすれて薄くなったQRコード）向けの追加の読み取り。
// - 今までの読み取り（QrScanButton.tsx の通常解析・四隅の補正、df870PhotoPreprocess.ts）が
//   すべて失敗したときにだけ呼ぶ。今までの処理は一切変更しない
// - 読み取れた内容は、DF870の測定結果の形（parseDF870QrText で項目に分けられるもの）のときだけ
//   成功として返す。それ以外の内容は読み取れなかったものとして扱い、入力欄には反映しない
// - 計算部分は df870FadedFilters.ts（PCでの試験からも同じものを使う）

export type FadedDecodeResult = {
  successText: string | null;
  successMethod: "ZXing" | "jsQR" | null;
  successLabel: string | null;
  // 試した画像の説明（不具合の調査用の表示に使う）
  tried: string[];
};

// 写真のときに試す大きさ（長い辺のピクセル数）。iPadの写真（約1200万画素）をそのまま
// 扱うとメモリが足りなくなるおそれがあるため、細かさを保てる範囲で縮めてから補正する
const PHOTO_LONG_SIDES = [2000, 1400];
// 写真のときに試す補正の順番
const PHOTO_FILTERS: FadedFilterKind[] = [
  "binary100",
  "normalized",
  "binary115",
  "binary128",
  "thickened",
  "binary140",
];
// カメラのときは映像が止まらないよう、1回に1種類ずつ順番に試す（"upscale" は白黒(100)を2倍に拡大）
const CAMERA_STEPS: (FadedFilterKind | "upscale")[] = [
  "binary100",
  "normalized",
  "upscale",
  "binary128",
  "thickened",
  "binary115",
];
const CAMERA_MAX_UPSCALED_SIDE = 2400;

export function isDF870Text(text: string): boolean {
  return parseDF870QrText(text.trim()) !== null;
}

function canvasToGray(canvas: HTMLCanvasElement): GrayImage | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const { width, height } = canvas;
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const data = new Float32Array(width * height);
  for (let i = 0, p = 0; p < data.length; i += 4, p++) {
    data[p] = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
  }
  return { data, width, height };
}

// 補正した画像を canvas にする。scale が2以上なら、マスの境目を潰さないよう点をそのまま拡大する
function grayToCanvas(image: GrayImage, scale = 1): HTMLCanvasElement | null {
  const canvas = document.createElement("canvas");
  canvas.width = image.width * scale;
  canvas.height = image.height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const out = ctx.createImageData(canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y++) {
    const sy = Math.floor(y / scale);
    for (let x = 0; x < canvas.width; x++) {
      const v = Math.round(image.data[sy * image.width + Math.floor(x / scale)]);
      const p = (y * canvas.width + x) * 4;
      out.data[p] = v;
      out.data[p + 1] = v;
      out.data[p + 2] = v;
      out.data[p + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return canvas;
}

// 使い終わった画像の作業領域をすぐに片付ける（iPadのメモリ不足を防ぐ）
function releaseCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

// 1枚の画像を ZXing → jsQR の順に読み、DF870の形の内容だけを返す
function decodeCanvas(
  canvas: HTMLCanvasElement,
  codeReader: BrowserQRCodeReader
): { text: string; method: "ZXing" | "jsQR" } | null {
  try {
    const text = codeReader.decodeFromCanvas(canvas).getText();
    if (isDF870Text(text)) return { text: text.trim(), method: "ZXing" };
  } catch (err) {
    // ほとんどの画像では「見つからない」で失敗するのが想定内のため、調査用に debug にだけ残す
    console.debug("[かすれ補正 ZXing失敗（想定内）]", err);
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const code = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: "attemptBoth",
  });
  if (code?.data && isDF870Text(code.data)) return { text: code.data.trim(), method: "jsQR" };
  return null;
}

// 写真（元の大きさの canvas）から、かすれ補正をかけて読み取る
export function attemptFadedPhotoDecode(
  source: HTMLCanvasElement,
  codeReader: BrowserQRCodeReader
): FadedDecodeResult {
  const tried: string[] = [];
  const longest = Math.max(source.width, source.height);
  const done = new Set<number>();

  for (const side of PHOTO_LONG_SIDES) {
    const target = Math.min(side, longest);
    if (done.has(target)) continue;
    done.add(target);

    const scale = target / longest;
    const scaled = document.createElement("canvas");
    scaled.width = Math.max(1, Math.round(source.width * scale));
    scaled.height = Math.max(1, Math.round(source.height * scale));
    const ctx = scaled.getContext("2d");
    if (!ctx) continue;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, scaled.width, scaled.height);
    const gray = canvasToGray(scaled);
    releaseCanvas(scaled);
    if (!gray) continue;

    const normalized = normalizeLocalContrast(gray);
    for (const kind of PHOTO_FILTERS) {
      const canvas = grayToCanvas(applyFadedFilter(normalized, kind));
      if (!canvas) continue;
      const label = `${FADED_FILTER_LABEL[kind]}(${gray.width}×${gray.height})`;
      tried.push(label);
      const hit = decodeCanvas(canvas, codeReader);
      releaseCanvas(canvas);
      if (hit) {
        return { successText: hit.text, successMethod: hit.method, successLabel: label, tried };
      }
    }
  }
  return { successText: null, successMethod: null, successLabel: null, tried };
}

// カメラの映像の中央部分に、かすれ補正を1種類かけて読み取る（step ごとに種類を順番に変える）
export function attemptFadedCameraDecode(
  video: HTMLVideoElement,
  cropRatio: number,
  step: number,
  codeReader: BrowserQRCodeReader
): FadedDecodeResult {
  const kind = CAMERA_STEPS[step % CAMERA_STEPS.length];
  const side = Math.round(Math.min(video.videoWidth, video.videoHeight) * cropRatio);
  if (side <= 0) return { successText: null, successMethod: null, successLabel: null, tried: [] };

  const crop = document.createElement("canvas");
  crop.width = side;
  crop.height = side;
  const ctx = crop.getContext("2d");
  if (!ctx) return { successText: null, successMethod: null, successLabel: null, tried: [] };
  ctx.drawImage(
    video,
    Math.round((video.videoWidth - side) / 2),
    Math.round((video.videoHeight - side) / 2),
    side,
    side,
    0,
    0,
    side,
    side
  );
  const gray = canvasToGray(crop);
  releaseCanvas(crop);
  if (!gray) return { successText: null, successMethod: null, successLabel: null, tried: [] };

  const normalized = normalizeLocalContrast(gray);
  let canvas: HTMLCanvasElement | null;
  let label: string;
  if (kind === "upscale") {
    const upscale = side * 2 <= CAMERA_MAX_UPSCALED_SIDE ? 2 : 1;
    canvas = grayToCanvas(applyFadedFilter(normalized, "binary100"), upscale);
    label = `かすれ補正：白黒(100)・${upscale}倍(${side * upscale}×${side * upscale})`;
  } else {
    canvas = grayToCanvas(applyFadedFilter(normalized, kind));
    label = `${FADED_FILTER_LABEL[kind]}(${side}×${side})`;
  }
  if (!canvas) return { successText: null, successMethod: null, successLabel: null, tried: [label] };

  const hit = decodeCanvas(canvas, codeReader);
  releaseCanvas(canvas);
  return hit
    ? { successText: hit.text, successMethod: hit.method, successLabel: label, tried: [label] }
    : { successText: null, successMethod: null, successLabel: null, tried: [label] };
}
