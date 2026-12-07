"use client";

import { ChangeEvent, useEffect, useRef, useState } from "react";
import { BrowserQRCodeReader } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType, NotFoundException } from "@zxing/library";
import jsQR from "jsqr";
import {
  attemptDF870Decode,
  buildDF870Variants,
  type DF870PreprocessVariantResult,
} from "@/lib/df870PhotoPreprocess";
import {
  attemptFadedCameraDecode,
  attemptFadedPhotoDecode,
} from "@/lib/df870FadedPreprocess";
import { attemptWasmPhotoDecode } from "@/lib/df870WasmDecode";

// ガイド枠は、映像の短辺に対する割合で中央に表示する（見た目の目安）。
// 検出処理では、この枠よりひと回り広い範囲を「中央付近」として切り出しに使う。
const GUIDE_RATIO = 0.7;
const CROP_RATIO = Math.min(GUIDE_RATIO * 1.3, 1);
const UPSCALE_FACTORS = [2, 3, 4];
// 拡大後の画像が大きくなりすぎる（＝処理が重くなりすぎる）のを防ぐ上限
const MAX_UPSCALED_SIDE = 3000;
// 通常の多重解析（複数の画像バリエーション×複数ライブラリ）は負荷が高いため、
// 毎フレームではなく一定間隔（ミリ秒）ごとに実行する
const DETECTION_INTERVAL_MS = 200;
// OpenCVによる四隅検出・台形補正はさらに負荷が高いため、より長い間隔で実行する
const CV_DETECTION_INTERVAL_MS = 600;
// 古い測定票（印字がかすれたQRコード）向けの補正（df870FadedPreprocess.ts）は、
// 通常の解析が失敗した直後にだけ、この間隔で1種類ずつ試す（映像が止まらないようにするため）
const FADED_DETECTION_INTERVAL_MS = 900;
// 台形補正後の画像の一辺のサイズ（十分な解像度でZXingに渡すため）
const WARP_OUTPUT_SIZE = 2000;
// ファインダーパターン検出で見つけた四隅の外側に、quiet zone（余白）を確保するための拡大率
const QUAD_MARGIN_SCALE = 1.25;

type ScanStatus = "scanning" | "detecting" | "success" | "retry";
type LibStatus = "未試行" | "成功" | "失敗";
type CvStatus = "未試行" | "検出成功" | "検出失敗";

const STATUS_COLOR: Record<ScanStatus, string> = {
  scanning: "rgba(255, 255, 255, 0.9)",
  detecting: "#facc15",
  success: "#22c55e",
  retry: "#ef4444",
};

const STATUS_MESSAGE: Record<ScanStatus, string> = {
  scanning: "QRコードを枠内に合わせてください",
  detecting: "検出中...",
  success: "✓ 読み取り成功",
  retry: "認識できませんでした。もう一度お試しください",
};

const DEBUG_STATE_LABEL: Record<ScanStatus, { label: string; color: string }> = {
  scanning: { label: "未検出", color: "#6b7280" },
  detecting: { label: "検出中...", color: "#d97706" },
  success: { label: "解析成功", color: "#16a34a" },
  retry: { label: "QR検出成功・解析失敗", color: "#dc2626" },
};

function libStatusColor(status: LibStatus): string {
  if (status === "成功") return "#16a34a";
  if (status === "失敗") return "#dc2626";
  return "#9ca3af";
}

function createHints(): Map<DecodeHintType, unknown> {
  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.TRY_HARDER, true);
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.QR_CODE]);
  return hints;
}

type ImageVariant = {
  label: string;
  canvas: HTMLCanvasElement;
};

// 単純な平均輝度しきい値で二値化したcanvasを作る
function binarizeCanvas(source: HTMLCanvasElement): HTMLCanvasElement | null {
  const binCanvas = document.createElement("canvas");
  binCanvas.width = source.width;
  binCanvas.height = source.height;
  const binCtx = binCanvas.getContext("2d");
  if (!binCtx) {
    return null;
  }
  binCtx.drawImage(source, 0, 0);
  const imageData = binCtx.getImageData(0, 0, source.width, source.height);
  const data = imageData.data;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    sum += data[i];
  }
  const threshold = sum / (data.length / 4);
  for (let i = 0; i < data.length; i += 4) {
    const value = data[i] > threshold ? 255 : 0;
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
  }
  binCtx.putImageData(imageData, 0, 0);
  return binCanvas;
}

// カメラ映像・写真のいずれからも、解析用の画像バリエーションを複数作る。
// ・フル画像（グレースケール＋コントラスト強調）
// ・中央付近を、そのまま／2〜4倍に拡大／二値化
// DF870のように1マスが小さい高密度QRコードは、フル画像のままだと
// モジュールが数ピクセルしかなく解析できないことがあるため、
// 中央部分を拡大した版を別途用意して試す。
// source: <video>（カメラ映像）または画像（写真アップロード）のどちらも渡せる。
function buildImageVariants(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number
): ImageVariant[] {
  const variants: ImageVariant[] = [];

  const fullCanvas = document.createElement("canvas");
  fullCanvas.width = sourceWidth;
  fullCanvas.height = sourceHeight;
  const fullCtx = fullCanvas.getContext("2d");
  if (fullCtx) {
    fullCtx.filter = "grayscale(1) contrast(1.6) brightness(1.05)";
    fullCtx.drawImage(source, 0, 0, sourceWidth, sourceHeight);
    fullCtx.filter = "none";
    variants.push({
      label: `フル(${sourceWidth}×${sourceHeight})`,
      canvas: fullCanvas,
    });
  }

  const side = Math.round(Math.min(sourceWidth, sourceHeight) * CROP_RATIO);
  const cropX = Math.round((sourceWidth - side) / 2);
  const cropY = Math.round((sourceHeight - side) / 2);

  const cropCanvas = document.createElement("canvas");
  cropCanvas.width = side;
  cropCanvas.height = side;
  const cropCtx = cropCanvas.getContext("2d");
  if (!cropCtx) {
    return variants;
  }
  cropCtx.filter = "grayscale(1) contrast(1.6) brightness(1.05)";
  cropCtx.drawImage(source, cropX, cropY, side, side, 0, 0, side, side);
  cropCtx.filter = "none";
  variants.push({ label: `中央切り出し(${side}×${side})`, canvas: cropCanvas });

  for (const scale of UPSCALE_FACTORS) {
    if (side * scale > MAX_UPSCALED_SIDE) {
      continue;
    }
    const scaledCanvas = document.createElement("canvas");
    scaledCanvas.width = side * scale;
    scaledCanvas.height = side * scale;
    const scaledCtx = scaledCanvas.getContext("2d");
    if (!scaledCtx) {
      continue;
    }
    scaledCtx.imageSmoothingEnabled = false;
    scaledCtx.drawImage(cropCanvas, 0, 0, scaledCanvas.width, scaledCanvas.height);
    variants.push({
      label: `中央${scale}倍拡大(${scaledCanvas.width}×${scaledCanvas.height})`,
      canvas: scaledCanvas,
    });
  }

  const binCanvas = binarizeCanvas(cropCanvas);
  if (binCanvas) {
    variants.push({ label: `中央二値化(${side}×${side})`, canvas: binCanvas });
  }

  return variants;
}

// 台形補正（透視変換）後の正方形画像から、解析用のバリエーションを作る。
// 補正後の画像はすでにQRコード部分だけに切り詰められているため、
// これ以上の切り出し・拡大はせず、前処理のバリエーションだけを用意する。
function buildWarpedVariants(canvas: HTMLCanvasElement): ImageVariant[] {
  const variants: ImageVariant[] = [
    { label: `補正後そのまま(${canvas.width}×${canvas.height})`, canvas },
  ];

  const grayCanvas = document.createElement("canvas");
  grayCanvas.width = canvas.width;
  grayCanvas.height = canvas.height;
  const grayCtx = grayCanvas.getContext("2d");
  if (grayCtx) {
    grayCtx.filter = "grayscale(1) contrast(1.6) brightness(1.05)";
    grayCtx.drawImage(canvas, 0, 0);
    grayCtx.filter = "none";
    variants.push({
      label: `補正後グレースケール(${canvas.width}×${canvas.height})`,
      canvas: grayCanvas,
    });
  }

  const binCanvas = binarizeCanvas(canvas);
  if (binCanvas) {
    variants.push({
      label: `補正後二値化(${canvas.width}×${canvas.height})`,
      canvas: binCanvas,
    });
  }

  return variants;
}

type DecodeAttemptResult = {
  zxingStatus: LibStatus;
  jsqrStatus: LibStatus;
  attemptedSizes: string;
  successText: string | null;
  successMethod: "ZXing" | "jsQR" | null;
  successSize: string;
  error: string | null;
};

// 用意した画像バリエーションに対して、ZXing→（失敗時のみ）jsQRの順に読み取りを試す。
// カメラの連続解析・写真の一括解析・台形補正後画像の解析、すべてから共通で使う。
function attemptDecode(
  variants: ImageVariant[],
  codeReader: BrowserQRCodeReader
): DecodeAttemptResult {
  let zxingSucceeded = false;
  let jsqrAttempted = false;
  let jsqrSucceeded = false;
  let successText: string | null = null;
  let successMethod: "ZXing" | "jsQR" | null = null;
  let successSize = "-";
  let lastCaughtError: string | null = null;

  for (const variant of variants) {
    try {
      const result = codeReader.decodeFromCanvas(variant.canvas);
      zxingSucceeded = true;
      successText = result.getText();
      successMethod = "ZXing";
      successSize = variant.label;
      break;
    } catch (err) {
      if (!(err instanceof NotFoundException)) {
        console.error("[ZXing解析エラー]", err);
        lastCaughtError = err instanceof Error ? err.message : String(err);
      }
    }
  }

  if (!successText) {
    jsqrAttempted = true;
    for (const variant of variants) {
      const ctx = variant.canvas.getContext("2d");
      if (!ctx) {
        continue;
      }
      try {
        const imageData = ctx.getImageData(
          0,
          0,
          variant.canvas.width,
          variant.canvas.height
        );
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: "attemptBoth",
        });
        if (code && code.data) {
          jsqrSucceeded = true;
          successText = code.data;
          successMethod = "jsQR";
          successSize = variant.label;
          break;
        }
      } catch (err) {
        console.error("[jsQR解析エラー]", err);
        lastCaughtError = err instanceof Error ? err.message : String(err);
      }
    }
  }

  return {
    zxingStatus: zxingSucceeded ? "成功" : "失敗",
    jsqrStatus: jsqrAttempted ? (jsqrSucceeded ? "成功" : "失敗") : "未試行",
    attemptedSizes: variants.map((v) => v.label).join(" / "),
    successText,
    successMethod,
    successSize,
    error: lastCaughtError,
  };
}

// ---- ここから、OpenCV.jsを使った「QRコードの四隅を検出して正面向きに補正する」処理 ----
// OpenCV.js本体はサイズが大きいため、実際にカメラ／写真読み取りを使うときだけ
// 動的import（コード分割）で読み込む。型は自分たちが使う分だけ最小限に定義する。

type MinimalCvMat = {
  delete(): void;
  data32F: Float32Array;
  data32S: Int32Array;
  rows: number;
  cols: number;
};

type MinimalCvMatVector = {
  size(): number;
  get(i: number): MinimalCvMat;
  delete(): void;
};

type MinimalCvRect = { x: number; y: number; width: number; height: number };

type MinimalCv = {
  Mat: new () => MinimalCvMat;
  MatVector: new () => MinimalCvMatVector;
  imread(canvas: HTMLCanvasElement): MinimalCvMat;
  imshow(canvas: HTMLCanvasElement, mat: MinimalCvMat): void;
  cvtColor(src: MinimalCvMat, dst: MinimalCvMat, code: number): void;
  adaptiveThreshold(
    src: MinimalCvMat,
    dst: MinimalCvMat,
    maxValue: number,
    adaptiveMethod: number,
    thresholdType: number,
    blockSize: number,
    c: number
  ): void;
  findContours(
    image: MinimalCvMat,
    contours: MinimalCvMatVector,
    hierarchy: MinimalCvMat,
    mode: number,
    method: number
  ): void;
  boundingRect(contour: MinimalCvMat): MinimalCvRect;
  matFromArray(
    rows: number,
    cols: number,
    type: number,
    array: number[]
  ): MinimalCvMat;
  getPerspectiveTransform(src: MinimalCvMat, dst: MinimalCvMat): MinimalCvMat;
  warpPerspective(
    src: MinimalCvMat,
    dst: MinimalCvMat,
    M: MinimalCvMat,
    dsize: { width: number; height: number },
    flags: number,
    borderMode: number,
    borderValue: unknown
  ): void;
  Size: new (width: number, height: number) => { width: number; height: number };
  Scalar: new (a: number, b: number, c: number, d: number) => unknown;
  QRCodeDetector: new () => {
    detect(img: MinimalCvMat, points: MinimalCvMat): boolean;
    delete(): void;
  };
  COLOR_RGBA2GRAY: number;
  CV_32FC2: number;
  INTER_CUBIC: number;
  BORDER_CONSTANT: number;
  ADAPTIVE_THRESH_GAUSSIAN_C: number;
  THRESH_BINARY_INV: number;
  RETR_TREE: number;
  CHAIN_APPROX_SIMPLE: number;
  onRuntimeInitialized?: () => void;
};

let cvLoadPromise: Promise<MinimalCv> | null = null;

// OpenCV.js本体を読み込み・初期化する。
// 注意：iPad Safari（Turbopackの開発サーバー環境）では、OpenCV.js（巨大なWASM）の
// 動的import解決の過程で「this is not a Promise」が発生することが実機調査で判明している
// （呼び出し側のasync/await化だけでは解消しないため、OpenCVは元々「あれば使う補助手段」
// として設計し、失敗時はZXing/jsQR/DF870専用前処理側で読み取りを継続する運用にしている）。
async function loadOpenCvInternal(): Promise<MinimalCv> {
  const mod = await import("@techstark/opencv-js");
  const cv = ((mod as { default?: unknown }).default ?? mod) as MinimalCv;
  if (typeof cv.Mat === "function") {
    return cv;
  }
  return new Promise<MinimalCv>((resolve) => {
    cv.onRuntimeInitialized = () => resolve(cv);
  });
}

// OpenCV.jsを一度だけ読み込み・初期化する（複数回呼んでも同じPromiseを共有する）
function loadOpenCv(): Promise<MinimalCv> {
  if (!cvLoadPromise) {
    cvLoadPromise = loadOpenCvInternal();
  }
  return cvLoadPromise;
}

type Point = { x: number; y: number };

// 4点を「左上・右上・右下・左下」の順に並べ替える
// （x+yが最小＝左上、最大＝右下。y-xが最小＝右上、最大＝左下、という一般的な手法）
function orderQuadPoints(points: Point[]): Point[] {
  const bySum = [...points].sort((a, b) => a.x + a.y - (b.x + b.y));
  const topLeft = bySum[0];
  const bottomRight = bySum[bySum.length - 1];
  const byDiff = [...points].sort((a, b) => a.y - a.x - (b.y - b.x));
  const topRight = byDiff[0];
  const bottomLeft = byDiff[byDiff.length - 1];
  return [topLeft, topRight, bottomRight, bottomLeft];
}

// 4点の重心を中心に、外側へscale倍だけ広げる（quiet zone＝余白の確保のため）
function expandQuad(points: Point[], scale: number): Point[] {
  const cx = points.reduce((s, p) => s + p.x, 0) / points.length;
  const cy = points.reduce((s, p) => s + p.y, 0) / points.length;
  return points.map((p) => ({
    x: cx + (p.x - cx) * scale,
    y: cy + (p.y - cy) * scale,
  }));
}

type FinderCandidate = { x: number; y: number; size: number };

// oを頂点として、o→a、o→bの2つのベクトルがなす角度（度）
function angleAtVertex(o: Point, a: Point, b: Point): number {
  const v1 = { x: a.x - o.x, y: a.y - o.y };
  const v2 = { x: b.x - o.x, y: b.y - o.y };
  const mag1 = Math.hypot(v1.x, v1.y);
  const mag2 = Math.hypot(v2.x, v2.y);
  if (mag1 === 0 || mag2 === 0) {
    return 180;
  }
  const cos = Math.max(
    -1,
    Math.min(1, (v1.x * v2.x + v1.y * v2.y) / (mag1 * mag2))
  );
  return (Math.acos(cos) * 180) / Math.PI;
}

// o→a と o→b の外積（符号だけを見て、a・bの左右関係＝画面上での向きの判定に使う）
function cross(o: Point, a: Point, b: Point): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

// 検出したファインダーパターン候補の中から、QRコードの3つのファインダーパターン
// （左上・右上・左下）らしい組み合わせを1つ選ぶ。
// ・3つの大きさが物理的に近いこと（ファインダーパターンは同じ大きさの模様）
// ・どれか1つを頂点としたとき、残り2つへの角度がおよそ90度に近いこと（QRコードの直角の角）
// の2条件でスコアリングし、最も良いものを返す。
function pickBestFinderTriple(
  candidates: FinderCandidate[]
): [Point, Point, Point] | null {
  let best: [Point, Point, Point] | null = null;
  let bestScore = Infinity;

  for (let a = 0; a < candidates.length; a++) {
    for (let b = a + 1; b < candidates.length; b++) {
      for (let c = b + 1; c < candidates.length; c++) {
        const trio = [candidates[a], candidates[b], candidates[c]];
        const sizes = trio.map((t) => t.size);
        const avgSize = (sizes[0] + sizes[1] + sizes[2]) / 3;
        const sizeVariance =
          Math.max(...sizes.map((s) => Math.abs(s - avgSize))) / avgSize;
        if (sizeVariance > 0.6) {
          continue;
        }

        for (let cornerIdx = 0; cornerIdx < 3; cornerIdx++) {
          const corner = trio[cornerIdx];
          const others = trio.filter((_, i) => i !== cornerIdx);
          const angle = angleAtVertex(corner, others[0], others[1]);
          const angleDiff = Math.abs(angle - 90);
          if (angleDiff > 35) {
            continue;
          }
          const score = angleDiff + sizeVariance * 100;
          if (score < bestScore) {
            bestScore = score;
            best = [corner, others[0], others[1]];
          }
        }
      }
    }
  }

  return best;
}

// 二値化画像から、入れ子（同心状）になった輪郭＝ファインダーパターン候補を探す。
// QRコードのファインダーパターンは「四角の中に四角、その中にさらに四角」という
// 3重の入れ子構造をしているため、輪郭の階層情報（hierarchy）を使って絞り込む。
function findFinderCandidates(
  cv: MinimalCv,
  binary: MinimalCvMat,
  imageWidth: number,
  imageHeight: number
): FinderCandidate[] {
  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();
  cv.findContours(
    binary,
    contours,
    hierarchy,
    cv.RETR_TREE,
    cv.CHAIN_APPROX_SIMPLE
  );

  const hierarchyData = hierarchy.data32S;
  const candidates: FinderCandidate[] = [];

  for (let i = 0; i < contours.size(); i++) {
    let depth = 0;
    let childIdx = hierarchyData[i * 4 + 2];
    while (childIdx !== -1 && depth < 10) {
      depth++;
      childIdx = hierarchyData[childIdx * 4 + 2];
    }

    if (depth >= 2) {
      const cnt = contours.get(i);
      const rect = cv.boundingRect(cnt);
      cnt.delete();

      if (rect.width < 8 || rect.height < 8) {
        continue;
      }
      const aspect = rect.width / rect.height;
      if (aspect < 0.6 || aspect > 1.6) {
        continue;
      }
      if (rect.width > imageWidth * 0.5 || rect.height > imageHeight * 0.5) {
        continue;
      }

      candidates.push({
        x: rect.x + rect.width / 2,
        y: rect.y + rect.height / 2,
        size: (rect.width + rect.height) / 2,
      });
    }
  }

  contours.delete();
  hierarchy.delete();

  return candidates;
}

// ファインダーパターン3つ（左上・右上・左下）から、QRコード外周の四隅を推定する。
// 右下にはファインダーパターンが無いため、平行四辺形の法則で位置を計算で求める。
function quadFromFinderTriple(triple: [Point, Point, Point]): Point[] {
  const [corner, p1, p2] = triple;
  const isRightHanded = cross(corner, p1, p2) > 0;
  const topLeft = corner;
  const topRight = isRightHanded ? p1 : p2;
  const bottomLeft = isRightHanded ? p2 : p1;
  const bottomRight = {
    x: topRight.x + bottomLeft.x - topLeft.x,
    y: topRight.y + bottomLeft.y - topLeft.y,
  };
  return expandQuad(
    [topLeft, topRight, bottomRight, bottomLeft],
    QUAD_MARGIN_SCALE
  );
}

type QuadDetectionMethod = "QRCodeDetector" | "ファインダーパターン検出";

type QuadDetectionResult = {
  quad: Point[];
  method: QuadDetectionMethod;
};

// QRコードの四隅（外周の四角形）を検出する。
// 1. まずOpenCVのQRCodeDetector（QR専用の角検出）を試す
// 2. それで見つからない場合、3つのファインダーパターンを個別に探して四隅を推定する
// のどちらかで見つかった四隅を返す。どちらも失敗すればnull。
function detectQrQuad(cv: MinimalCv, gray: MinimalCvMat): QuadDetectionResult | null {
  let points: MinimalCvMat | null = null;
  try {
    points = new cv.Mat();
    const detector = new cv.QRCodeDetector();
    const found = detector.detect(gray, points);
    detector.delete();

    const coords = found ? Array.from(points.data32F) : [];
    if (found && coords.length >= 8) {
      const rawPoints: Point[] = [];
      for (let i = 0; i < 4; i++) {
        rawPoints.push({ x: coords[i * 2], y: coords[i * 2 + 1] });
      }
      return {
        quad: expandQuad(orderQuadPoints(rawPoints), 1.1),
        method: "QRCodeDetector",
      };
    }
  } catch (err) {
    console.error("[QRCodeDetectorエラー]", err);
  } finally {
    points?.delete();
  }

  let binary: MinimalCvMat | null = null;
  try {
    binary = new cv.Mat();
    // 照明ムラのある印刷物・写真でも安定するよう、適応的二値化を使う
    cv.adaptiveThreshold(
      gray,
      binary,
      255,
      cv.ADAPTIVE_THRESH_GAUSSIAN_C,
      cv.THRESH_BINARY_INV,
      51,
      9
    );

    const candidates = findFinderCandidates(cv, binary, gray.cols, gray.rows);
    if (candidates.length < 3) {
      return null;
    }

    const triple = pickBestFinderTriple(candidates);
    if (!triple) {
      return null;
    }

    return { quad: quadFromFinderTriple(triple), method: "ファインダーパターン検出" };
  } catch (err) {
    console.error("[ファインダーパターン検出エラー]", err);
    return null;
  } finally {
    binary?.delete();
  }
}

type PerspectiveResult = {
  before: HTMLCanvasElement;
  after: HTMLCanvasElement;
  method: QuadDetectionMethod;
};

// 画像からQRコードの四隅を検出し、透視変換（perspective transform）で
// 正面向きの正方形画像に補正する。斜め・台形に映ったQRコードでも、
// 補正後はモジュールが均等な格子状になるため読み取りやすくなる。
// 検出できなかった場合はnullを返す。
function detectAndWarpQr(
  cv: MinimalCv,
  sourceCanvas: HTMLCanvasElement
): PerspectiveResult | null {
  let src: MinimalCvMat | null = null;
  let gray: MinimalCvMat | null = null;
  let srcTri: MinimalCvMat | null = null;
  let dstTri: MinimalCvMat | null = null;
  let transform: MinimalCvMat | null = null;
  let warped: MinimalCvMat | null = null;

  try {
    src = cv.imread(sourceCanvas);
    gray = new cv.Mat();
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);

    const detection = detectQrQuad(cv, gray);
    if (!detection) {
      return null;
    }

    const size = WARP_OUTPUT_SIZE;
    srcTri = cv.matFromArray(
      4,
      1,
      cv.CV_32FC2,
      detection.quad.flatMap((p) => [p.x, p.y])
    );
    dstTri = cv.matFromArray(
      4,
      1,
      cv.CV_32FC2,
      [0, 0, size, 0, size, size, 0, size]
    );

    transform = cv.getPerspectiveTransform(srcTri, dstTri);
    warped = new cv.Mat();
    // INTER_CUBICを使い、DF870のような細かいモジュールをできるだけ潰さないようにする
    cv.warpPerspective(
      src,
      warped,
      transform,
      new cv.Size(size, size),
      cv.INTER_CUBIC,
      cv.BORDER_CONSTANT,
      new cv.Scalar(255, 255, 255, 255)
    );

    const afterCanvas = document.createElement("canvas");
    afterCanvas.width = size;
    afterCanvas.height = size;
    cv.imshow(afterCanvas, warped);

    return { before: sourceCanvas, after: afterCanvas, method: detection.method };
  } catch (err) {
    console.error("[OpenCV四隅検出・台形補正エラー]", err);
    return null;
  } finally {
    src?.delete();
    gray?.delete();
    srcTri?.delete();
    dstTri?.delete();
    transform?.delete();
    warped?.delete();
  }
}
// ---- OpenCV.js関連ここまで ----

// 写真ファイルを画像として読み込む。
// createImageBitmap()はiPad Safari（特にLAN内IPアドレス等の非セキュアな接続）で
// 正常なPromiseを返さず「!this is not a Promise」のようなエラーになることがあるため、
// 使わず、常に正しく動作するImage要素＋Object URLの組み合わせで読み込む。
function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("画像を読み込めませんでした。別の画像でお試しください。"));
    };
    img.src = url;
  });
}

// ---- 写真（iPadのカメラで撮影した画像）からの読み取りの補助 ----
// iPadのカメラの写真は約1200万画素と大きく、そのままの大きさで多くの画像を作ると
// 古いiPadではメモリが足りず、画像が真っ白になって読み取れないことがある。
// そのため、まず「適度な大きさに縮めた写真」で読み取りを試す
// （撮影した写真ではQRコードのマスが十分大きく写るため、縮めても読み取れることが多い）。
// 見つからなければ、これまでの処理（元の大きさでの解析・四隅の補正・DF870専用の前処理）に進む。
const PHOTO_LONG_SIDES = [1600, 2400, 1200, 3200];

// 写真を、長い辺が longSide 以下になるように縮めて描く（元より大きくはしない）
function drawScaledPhoto(
  img: HTMLImageElement,
  longSide: number
): HTMLCanvasElement | null {
  const scale = Math.min(1, longSide / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return null;
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// 使い終わった画像の作業領域をすぐに片付ける（iPadのメモリ不足を防ぐ）
function releaseCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

// 縮めた写真（そのまま・白黒にしたもの）で読み取りを試す
function attemptScaledPhotoDecode(
  img: HTMLImageElement,
  codeReader: BrowserQRCodeReader
): DecodeAttemptResult {
  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  const tried: string[] = [];
  let last: DecodeAttemptResult | null = null;
  const done = new Set<number>();
  for (const side of PHOTO_LONG_SIDES) {
    const target = Math.min(side, longest);
    if (done.has(target)) {
      continue;
    }
    done.add(target);
    const canvas = drawScaledPhoto(img, target);
    if (!canvas) {
      continue;
    }
    const variants: ImageVariant[] = [
      { label: `縮小(${canvas.width}×${canvas.height})`, canvas },
    ];
    const bin = binarizeCanvas(canvas);
    if (bin) {
      variants.push({ label: `縮小・白黒(${bin.width}×${bin.height})`, canvas: bin });
    }
    const result = attemptDecode(variants, codeReader);
    tried.push(result.attemptedSizes);
    variants.forEach((v) => releaseCanvas(v.canvas));
    last = result;
    if (result.successText) {
      return { ...result, attemptedSizes: tried.join(" / ") };
    }
  }
  return {
    zxingStatus: last?.zxingStatus ?? "未試行",
    jsqrStatus: last?.jsqrStatus ?? "未試行",
    attemptedSizes: tried.join(" / ") || "-",
    successText: null,
    successMethod: null,
    successSize: "-",
    error: last?.error ?? null,
  };
}
// ---- 写真からの読み取りの補助ここまで ----

// QRのボタンの見た目。背景を白にしているので文字色と枠も必ず指定する
// （指定しないと、iPadがダークモードのときに globals.css の薄い文字色を受け継ぎ、白地でほぼ読めなくなる）
const QR_ACTION_BUTTON_STYLE = {
  minHeight: "44px",
  padding: "10px 16px",
  fontSize: "15px",
  fontWeight: "bold",
  borderRadius: "8px",
  border: "1px solid #6b7280",
  background: "white",
  color: "#111827",
  cursor: "pointer",
} as const;

export default function QrScanButton({
  onDetected,
}: {
  // 読み取ったQRコードの内容が有効だったかどうかをtrue/falseで返す。
  // falseの場合はカメラを止めず、そのまま読み取りを続ける。
  onDetected: (text: string) => boolean;
}) {
  const [scanning, setScanning] = useState(false);
  const [status, setStatus] = useState<ScanStatus>("scanning");
  const [error, setError] = useState("");
  // http の接続でカメラを使えないときに案内する、同じ画面の https のアドレス（63章のHTTPS入口・3443番）
  const [secureUrl, setSecureUrl] = useState("");

  // 「写真からQRを読み取る」機能用の状態（カメラのライブ解析とは独立させている）
  const [photoResult, setPhotoResult] = useState<{
    stage: "analyzing" | "done";
    zxingStatus: LibStatus;
    jsqrStatus: LibStatus;
    attemptedSizes: string;
    successMethod: "zxing-cpp" | "ZXing" | "jsQR" | null;
    successSize: string;
    rawText: string | null;
    error: string | null;
    cvStatus: CvStatus;
    cvMethod: QuadDetectionMethod | null;
    beforeImageUrl: string | null;
    afterImageUrl: string | null;
    // DF870専用前処理（液晶画面撮影対応）の結果。一般QRでは使わないためnullのまま
    df870Results: DF870PreprocessVariantResult[] | null;
    df870SuccessLabel: string | null;
  } | null>(null);
  const photoFileInputRef = useRef<HTMLInputElement | null>(null);
  // 写真から読み取った内容を、身体測定のフォームがDF870の測定結果として受け付けたか
  const [photoAccepted, setPhotoAccepted] = useState<boolean | null>(null);

  // 原因調査用の一時的なデバッグ表示
  const [debugInfo, setDebugInfo] = useState({
    zxingStatus: "未試行" as LibStatus,
    jsqrStatus: "未試行" as LibStatus,
    lastAttemptSizes: "-",
    lastSuccessSize: "-",
    lastSuccessMethod: null as "ZXing" | "jsQR" | null,
    lastRawText: null as string | null,
    detectionCount: 0,
    lastError: null as string | null,
    cvStatus: "未試行" as CvStatus,
    cvMethod: null as QuadDetectionMethod | null,
    beforeImageUrl: null as string | null,
    afterImageUrl: null as string | null,
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const codeReaderRef = useRef<BrowserQRCodeReader | null>(null);
  const cvRef = useRef<MinimalCv | null>(null);
  const lastAttemptTimeRef = useRef(0);
  const lastCvAttemptTimeRef = useRef(0);
  const lastFadedAttemptTimeRef = useRef(0);
  const fadedStepRef = useRef(0);
  // 検出後の判定中（detecting/success/retryの表示中）は、
  // 同じQRコードに対して連続でonDetectedを呼び直さないようにするためのフラグ
  const processingRef = useRef(false);
  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  function clearPendingTimeouts() {
    timeoutsRef.current.forEach((t) => clearTimeout(t));
    timeoutsRef.current = [];
  }

  function stopScanning() {
    clearPendingTimeouts();
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    processingRef.current = false;
    setStatus("scanning");
    setScanning(false);
  }

  function handleSuccessfulAttempt(attempt: DecodeAttemptResult) {
    if (!attempt.successText || !attempt.successMethod) {
      return;
    }

    processingRef.current = true;
    setStatus("detecting");

    const detectedText = attempt.successText;
    const successMethod = attempt.successMethod;
    const successSize = attempt.successSize;
    setDebugInfo((prev) => ({
      ...prev,
      detectionCount: prev.detectionCount + 1,
      lastRawText: detectedText,
      lastSuccessMethod: successMethod,
      lastSuccessSize: successSize,
    }));

    const t1 = setTimeout(() => {
      const accepted = onDetected(detectedText);

      if (accepted) {
        setStatus("success");
        const t2 = setTimeout(() => {
          stopScanning();
        }, 900);
        timeoutsRef.current.push(t2);
      } else {
        setStatus("retry");
        const t2 = setTimeout(() => {
          setStatus("scanning");
          processingRef.current = false;
        }, 1200);
        timeoutsRef.current.push(t2);
      }
    }, 200);
    timeoutsRef.current.push(t1);
  }

  function runDetectionRound(video: HTMLVideoElement) {
    const codeReader = codeReaderRef.current;
    if (!codeReader) {
      return;
    }

    const variants = buildImageVariants(
      video,
      video.videoWidth,
      video.videoHeight
    );
    if (variants.length === 0) {
      return;
    }

    const attempt = attemptDecode(variants, codeReader);

    setDebugInfo((prev) => ({
      ...prev,
      zxingStatus: attempt.zxingStatus,
      jsqrStatus: attempt.jsqrStatus,
      lastAttemptSizes: attempt.attemptedSizes,
      lastError: attempt.error,
    }));

    if (attempt.successText) {
      handleSuccessfulAttempt(attempt);
      return;
    }

    // 通常の解析で見つからなかった場合のみ、OpenCVで四隅を検出して
    // 台形補正した画像でも試す（負荷が高いため間隔を空けて実行する）
    const cv = cvRef.current;
    if (!cv) {
      return;
    }
    const now = performance.now();
    if (now - lastCvAttemptTimeRef.current < CV_DETECTION_INTERVAL_MS) {
      return;
    }
    lastCvAttemptTimeRef.current = now;

    const rawCanvas = document.createElement("canvas");
    rawCanvas.width = video.videoWidth;
    rawCanvas.height = video.videoHeight;
    const rawCtx = rawCanvas.getContext("2d");
    if (!rawCtx) {
      return;
    }
    rawCtx.drawImage(video, 0, 0, rawCanvas.width, rawCanvas.height);

    const warpResult = detectAndWarpQr(cv, rawCanvas);
    if (!warpResult) {
      setDebugInfo((prev) => ({ ...prev, cvStatus: "検出失敗", cvMethod: null }));
      return;
    }

    const warpedVariants = buildWarpedVariants(warpResult.after);
    const warpedAttempt = attemptDecode(warpedVariants, codeReader);

    setDebugInfo((prev) => ({
      ...prev,
      cvStatus: "検出成功",
      cvMethod: warpResult.method,
      beforeImageUrl: warpResult.before.toDataURL("image/jpeg", 0.7),
      afterImageUrl: warpResult.after.toDataURL("image/jpeg", 0.85),
      zxingStatus: warpedAttempt.zxingStatus,
      jsqrStatus: warpedAttempt.jsqrStatus,
      lastAttemptSizes: `${attempt.attemptedSizes} / [台形補正後] ${warpedAttempt.attemptedSizes}`,
      lastError: warpedAttempt.error ?? attempt.error,
    }));

    if (warpedAttempt.successText) {
      handleSuccessfulAttempt(warpedAttempt);
    }
  }

  // 古い測定票（印字がかすれたQRコード）向けの補正で読み取る。
  // 通常の解析（runDetectionRound）が失敗した直後にだけ呼ぶ。DF870の形の内容のときだけ成功になる
  function runFadedRound(video: HTMLVideoElement) {
    const codeReader = codeReaderRef.current;
    if (!codeReader) {
      return;
    }
    const step = fadedStepRef.current;
    fadedStepRef.current = step + 1;
    const faded = attemptFadedCameraDecode(video, CROP_RATIO, step, codeReader);
    if (!faded.successText || !faded.successMethod) {
      return;
    }
    setDebugInfo((prev) => ({
      ...prev,
      zxingStatus: faded.successMethod === "ZXing" ? "成功" : prev.zxingStatus,
      jsqrStatus: faded.successMethod === "jsQR" ? "成功" : prev.jsqrStatus,
      lastAttemptSizes: `${prev.lastAttemptSizes} / [かすれ補正] ${faded.tried.join(" / ")}`,
    }));
    handleSuccessfulAttempt({
      zxingStatus: faded.successMethod === "ZXing" ? "成功" : "失敗",
      jsqrStatus: faded.successMethod === "jsQR" ? "成功" : "未試行",
      attemptedSizes: faded.tried.join(" / "),
      successText: faded.successText,
      successMethod: faded.successMethod,
      successSize: faded.successLabel ?? "-",
      error: null,
    });
  }

  function tick() {
    const video = videoRef.current;

    if (!video || video.readyState !== video.HAVE_ENOUGH_DATA) {
      rafRef.current = requestAnimationFrame(tick);
      return;
    }

    if (!processingRef.current) {
      const now = performance.now();
      if (now - lastAttemptTimeRef.current >= DETECTION_INTERVAL_MS) {
        lastAttemptTimeRef.current = now;
        runDetectionRound(video);
        // 通常の解析で読めなかったときだけ、かすれ補正を試す
        if (
          !processingRef.current &&
          now - lastFadedAttemptTimeRef.current >= FADED_DETECTION_INTERVAL_MS
        ) {
          lastFadedAttemptTimeRef.current = now;
          runFadedRound(video);
        }
      }
    }

    rafRef.current = requestAnimationFrame(tick);
  }

  async function startScanning() {
    setError("");
    setSecureUrl("");

    // カメラの映像を使う機能（navigator.mediaDevices.getUserMedia）は、ブラウザの決まりで
    // 安全な接続（https:// または localhost）でしか使えない。http://192.168.0.91:3000 のような
    // LAN内の http では navigator.mediaDevices 自体が無いため、呼ぶ前に確かめて日本語で案内する
    // （写真からの読み取りは安全な接続でなくても使える）
    const camera =
      typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
    if (!window.isSecureContext || typeof camera?.getUserMedia !== "function") {
      setError(
        window.isSecureContext
          ? "このブラウザではカメラを使えません。「写真からQRを読み取る」で、QRコードの写真から読み取ってください。"
          : "今の接続（http://）では、ブラウザの決まりでカメラを使えません。下のリンクで安全な接続（https://）に開き直すと使えます。「写真からQRを読み取る」でも、QRコードを撮影するか写真を選んで読み取れます。"
      );
      if (!window.isSecureContext) {
        const { hostname, pathname, search } = window.location;
        setSecureUrl(`https://${hostname}:3443${pathname}${search}`);
      }
      setScanning(false);
      return;
    }

    processingRef.current = false;
    lastAttemptTimeRef.current = 0;
    lastCvAttemptTimeRef.current = 0;
    lastFadedAttemptTimeRef.current = 0;
    fadedStepRef.current = 0;
    setStatus("scanning");
    setDebugInfo({
      zxingStatus: "未試行",
      jsqrStatus: "未試行",
      lastAttemptSizes: "-",
      lastSuccessSize: "-",
      lastSuccessMethod: null,
      lastRawText: null,
      detectionCount: 0,
      lastError: null,
      cvStatus: "未試行",
      cvMethod: null,
      beforeImageUrl: null,
      afterImageUrl: null,
    });

    // OpenCV.js（四隅検出・台形補正用）は容量が大きいため、
    // カメラ起動と並行してバックグラウンドで読み込む（読み込み完了まではcvRef.currentがnullのままで、
    // 通常のZXing/jsQR解析だけが動く＝既存の読み取り動作は変わらない）。
    // OpenCVの読み込みに失敗しても、四隅検出・台形補正という補助手段が使えないだけで、
    // 通常のZXing/jsQR解析はそのまま続行する＝想定内のフォールバックのためconsole.warnに留める。
    if (!cvRef.current) {
      (async () => {
        try {
          cvRef.current = await loadOpenCv();
        } catch (err) {
          console.warn(
            "[OpenCV読み込み失敗：四隅検出・台形補正なしで通常解析を継続]",
            err
          );
        }
      })();
    }

    try {
      if (!codeReaderRef.current) {
        // ZXingを主方式、jsQRを予備方式として使う。
        // TRY_HARDERにより、DF870のような高密度QRにも粘り強く対応させる。
        codeReaderRef.current = new BrowserQRCodeReader(createHints());
      }

      const stream = await camera.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          // DF870の印刷QRのように小さく細かいコードも読み取れるよう、
          // できるだけ高い解像度（カメラのネイティブ解像度に近い値）を要求する
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setScanning(true);
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      // 利用者の設定や端末の状態で起きる想定内の失敗は、開発中のエラー画面を出さないよう
      // console.warn に留め、理由に合わせた日本語の案内を表示する
      const name = err instanceof DOMException ? err.name : "";
      console.warn("[カメラを起動できませんでした]", err);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (name === "NotAllowedError" || name === "SecurityError") {
        setError(
          "カメラの利用が許可されていません。iPadの「設定」→「Safari」→「カメラ」で「許可」にしてから、もう一度お試しください。「写真からQRを読み取る」も使えます。"
        );
      } else if (name === "NotFoundError" || name === "OverconstrainedError") {
        setError(
          "使えるカメラが見つかりませんでした。「写真からQRを読み取る」で、QRコードの写真から読み取ってください。"
        );
      } else if (name === "NotReadableError" || name === "AbortError") {
        setError(
          "カメラを起動できませんでした。ほかのアプリがカメラを使っていないか確認してください。「写真からQRを読み取る」も使えます。"
        );
      } else {
        setError(
          "カメラを起動できませんでした。カメラの利用が許可されているか確認してください。「写真からQRを読み取る」も使えます。"
        );
      }
      setScanning(false);
    }
  }

  // 写真（ファイル）から静止画としてQRコードを読み取る。
  // カメラの動画フレームと違い、選んだ画像を「元の解像度のまま」1回だけ
  // じっくり解析するため、印刷が細かいDF870のQRコードにはこちらの方が向いている。
  // 通常の解析で見つからない場合は、OpenCVでの四隅検出・台形補正も試す。
  async function handlePhotoSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // 同じファイルを選び直しても onChange が発火するようにする
    e.target.value = "";
    if (!file) {
      return;
    }

    setError("");
    setPhotoAccepted(null);
    setPhotoResult({
      stage: "analyzing",
      zxingStatus: "未試行",
      jsqrStatus: "未試行",
      attemptedSizes: "-",
      successMethod: null,
      successSize: "-",
      rawText: null,
      error: null,
      cvStatus: "未試行",
      cvMethod: null,
      beforeImageUrl: null,
      afterImageUrl: null,
      df870Results: null,
      df870SuccessLabel: null,
    });

    // 例外が起きた処理段階を記録する（発生時のエラー表示に使う）
    let debugStage = "開始";
    try {
      debugStage = "QRコードリーダー準備(new BrowserQRCodeReader)";
      if (!codeReaderRef.current) {
        codeReaderRef.current = new BrowserQRCodeReader(createHints());
      }

      // 写真を縮小せず元の解像度のまま読み込む
      debugStage = "画像読み込み(loadImageFromFile)";
      const img = await loadImageFromFile(file);

      // 最初に高精度の読み取り（zxing-wasm）を試す。かすれた古い測定票にも強く、処理も速い。
      // DF870の形の内容のときだけ成功になる。読めなければ、今までの読み取りへそのまま進む
      debugStage = "高精度の読み取り(attemptWasmPhotoDecode)";
      const wasmAttempt = await attemptWasmPhotoDecode(
        img,
        img.naturalWidth,
        img.naturalHeight
      );
      if (wasmAttempt.successText) {
        URL.revokeObjectURL(img.src);
        setPhotoResult({
          stage: "done",
          zxingStatus: "未試行",
          jsqrStatus: "未試行",
          attemptedSizes: wasmAttempt.tried.join(" / "),
          successMethod: "zxing-cpp",
          successSize: wasmAttempt.successLabel ?? "-",
          rawText: wasmAttempt.successText,
          error: null,
          cvStatus: "未試行",
          cvMethod: null,
          beforeImageUrl: null,
          afterImageUrl: null,
          df870Results: null,
          df870SuccessLabel: null,
        });
        setPhotoAccepted(onDetected(wasmAttempt.successText));
        return;
      }

      // 次に、適度な大きさに縮めた写真で読み取りを試す（iPadで撮影した大きな写真向け）
      debugStage = "縮小した写真での解析(attemptScaledPhotoDecode)";
      const scaledAttempt = attemptScaledPhotoDecode(img, codeReaderRef.current);
      scaledAttempt.attemptedSizes = `${wasmAttempt.tried.join(" / ")} / ${scaledAttempt.attemptedSizes}`;
      if (scaledAttempt.successText) {
        URL.revokeObjectURL(img.src);
        setPhotoResult({
          stage: "done",
          zxingStatus: scaledAttempt.zxingStatus,
          jsqrStatus: scaledAttempt.jsqrStatus,
          attemptedSizes: scaledAttempt.attemptedSizes,
          successMethod: scaledAttempt.successMethod,
          successSize: scaledAttempt.successSize,
          rawText: scaledAttempt.successText,
          error: scaledAttempt.error,
          cvStatus: "未試行",
          cvMethod: null,
          beforeImageUrl: null,
          afterImageUrl: null,
          df870Results: null,
          df870SuccessLabel: null,
        });
        setPhotoAccepted(onDetected(scaledAttempt.successText));
        return;
      }

      debugStage = "画像バリエーション生成(buildImageVariants)";
      const variants = buildImageVariants(img, img.naturalWidth, img.naturalHeight);

      debugStage = "通常解析(attemptDecode)";
      const attempt = attemptDecode(variants, codeReaderRef.current);
      variants.forEach((v) => releaseCanvas(v.canvas));
      attempt.attemptedSizes = `${scaledAttempt.attemptedSizes} / ${attempt.attemptedSizes}`;

      if (attempt.successText) {
        URL.revokeObjectURL(img.src);
        setPhotoResult({
          stage: "done",
          zxingStatus: attempt.zxingStatus,
          jsqrStatus: attempt.jsqrStatus,
          attemptedSizes: attempt.attemptedSizes,
          successMethod: attempt.successMethod,
          successSize: attempt.successSize,
          rawText: attempt.successText,
          error: attempt.error,
          cvStatus: "未試行",
          cvMethod: null,
          beforeImageUrl: null,
          afterImageUrl: null,
          df870Results: null,
          df870SuccessLabel: null,
        });
        setPhotoAccepted(onDetected(attempt.successText));
        return;
      }

      // 通常の解析で見つからなかった場合、OpenCVで四隅を検出して台形補正を試す
      const rawCanvas = document.createElement("canvas");
      rawCanvas.width = img.naturalWidth;
      rawCanvas.height = img.naturalHeight;
      const rawCtx = rawCanvas.getContext("2d");
      if (rawCtx) {
        rawCtx.drawImage(img, 0, 0);
      }
      URL.revokeObjectURL(img.src);

      // OpenCVでの四隅検出・台形補正はあくまで補助手段のため、ここだけ別のtry/catchで囲む。
      // OpenCVの読み込み・検出に失敗しても、既に得られた通常解析（ZXing/jsQR）の結果は
      // 失わずに次のDF870専用前処理の判定材料として使う。
      let cvStatus: CvStatus = "未試行";
      let cvMethod: QuadDetectionMethod | null = null;
      let beforeImageUrl: string | null = null;
      let afterImageUrl: string | null = null;
      let warpedAttempt: DecodeAttemptResult | null = null;

      try {
        debugStage = "OpenCV読み込み(loadOpenCv)";
        const cv = await loadOpenCv();
        cvRef.current = cv;

        debugStage = "四隅検出・台形補正(detectAndWarpQr)";
        const warpResult = rawCtx ? detectAndWarpQr(cv, rawCanvas) : null;

        if (warpResult) {
          debugStage = "補正後画像の解析(attemptDecode)";
          const warpedVariants = buildWarpedVariants(warpResult.after);
          warpedAttempt = attemptDecode(warpedVariants, codeReaderRef.current);
          cvStatus = "検出成功";
          cvMethod = warpResult.method;
          beforeImageUrl = warpResult.before.toDataURL("image/jpeg", 0.7);
          afterImageUrl = warpResult.after.toDataURL("image/jpeg", 0.85);
        } else {
          cvStatus = "検出失敗";
        }
      } catch (cvErr) {
        // OpenCVは四隅検出・台形補正のための補助手段であり、失敗しても
        // このあとZXing/jsQRの通常解析結果・DF870専用前処理にそのままフォールバックするため、
        // 想定内の失敗としてconsole.warnに留める（console.errorにしない）。
        console.warn(
          `[OpenCV読み込み・検出に失敗：通常解析/DF870専用前処理へフォールバック：${debugStage}]`,
          cvErr
        );
        cvStatus = "検出失敗";
      }

      if (warpedAttempt?.successText) {
        setPhotoResult({
          stage: "done",
          zxingStatus: warpedAttempt.zxingStatus,
          jsqrStatus: warpedAttempt.jsqrStatus,
          attemptedSizes: `${attempt.attemptedSizes} / [台形補正後] ${warpedAttempt.attemptedSizes}`,
          successMethod: warpedAttempt.successMethod,
          successSize: warpedAttempt.successSize,
          rawText: warpedAttempt.successText,
          error: warpedAttempt.error ?? attempt.error,
          cvStatus,
          cvMethod,
          beforeImageUrl,
          afterImageUrl,
          df870Results: null,
          df870SuccessLabel: null,
        });
        setPhotoAccepted(onDetected(warpedAttempt.successText));
        return;
      }

      // ここまでの一般的な解析（通常解析＋OpenCV台形補正）で見つからなかった場合のみ、
      // DF870（体組成計）の液晶画面撮影専用の前処理を試す。
      debugStage = "DF870専用前処理(buildDF870Variants)";
      const df870Variants = buildDF870Variants(rawCanvas, rawCanvas.width, rawCanvas.height);

      debugStage = "DF870専用前処理の解析(attemptDF870Decode)";
      const df870Result = attemptDF870Decode(df870Variants, codeReaderRef.current);

      // ここまでのすべての解析で読めなかったときだけ、古い測定票（印字がかすれたQRコード）向けの
      // 補正を試す（DF870の形の内容のときだけ成功になる。df870FadedPreprocess.ts）
      if (!df870Result.successText) {
        debugStage = "かすれ補正(attemptFadedPhotoDecode)";
        const faded = attemptFadedPhotoDecode(rawCanvas, codeReaderRef.current);
        if (faded.successText) {
          setPhotoResult({
            stage: "done",
            zxingStatus: faded.successMethod === "ZXing" ? "成功" : "失敗",
            jsqrStatus: faded.successMethod === "jsQR" ? "成功" : "未試行",
            attemptedSizes: `${attempt.attemptedSizes} / [かすれ補正] ${faded.tried.join(" / ")}`,
            successMethod: faded.successMethod,
            successSize: faded.successLabel ?? "-",
            rawText: faded.successText,
            error: null,
            cvStatus,
            cvMethod,
            beforeImageUrl,
            afterImageUrl,
            df870Results: df870Result.variantResults,
            df870SuccessLabel: null,
          });
          setPhotoAccepted(onDetected(faded.successText));
          return;
        }
        attempt.attemptedSizes = `${attempt.attemptedSizes} / [かすれ補正] ${faded.tried.join(" / ")}`;
      }

      setPhotoResult({
        stage: "done",
        zxingStatus: warpedAttempt?.zxingStatus ?? attempt.zxingStatus,
        jsqrStatus: warpedAttempt?.jsqrStatus ?? attempt.jsqrStatus,
        attemptedSizes: warpedAttempt
          ? `${attempt.attemptedSizes} / [台形補正後] ${warpedAttempt.attemptedSizes}`
          : attempt.attemptedSizes,
        successMethod: df870Result.successMethod,
        successSize: df870Result.successLabel ?? "-",
        rawText: df870Result.successText,
        error: df870Result.successText ? null : warpedAttempt?.error ?? attempt.error,
        cvStatus,
        cvMethod,
        beforeImageUrl,
        afterImageUrl,
        df870Results: df870Result.variantResults,
        df870SuccessLabel: df870Result.successLabel,
      });

      if (df870Result.successText) {
        setPhotoAccepted(onDetected(df870Result.successText));
      }
    } catch (err) {
      console.error(`[写真からのQR解析エラー：${debugStage}]`, err);
      const baseMessage =
        err instanceof Error
          ? err.message
          : "画像を読み込めませんでした。別の画像でお試しください。";
      // 原因調査用：例外が起きた処理段階とスタックトレースを画面にも表示する
      const stack = err instanceof Error && err.stack ? err.stack : "(スタックトレースなし)";
      setPhotoResult({
        stage: "done",
        zxingStatus: "未試行",
        jsqrStatus: "未試行",
        attemptedSizes: "-",
        successMethod: null,
        successSize: "-",
        rawText: null,
        error: `【発生段階】${debugStage}\n【メッセージ】${baseMessage}\n【スタック】${stack}`,
        cvStatus: "未試行",
        cvMethod: null,
        beforeImageUrl: null,
        afterImageUrl: null,
        df870Results: null,
        df870SuccessLabel: null,
      });
    }
  }

  useEffect(() => {
    return () => {
      stopScanning();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={{ marginTop: "8px" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
        {!scanning && (
          <button
            type="button"
            onClick={startScanning}
            style={QR_ACTION_BUTTON_STYLE}
          >
            QRコードを読み取る
          </button>
        )}

        <button
          type="button"
          onClick={() => photoFileInputRef.current?.click()}
          style={QR_ACTION_BUTTON_STYLE}
        >
          写真からQRを読み取る
        </button>
      </div>
      <div style={{ marginTop: "6px", fontSize: "13px", color: "#555" }}>
        iPadでは「写真からQRを読み取る」→「写真を撮る」で、DF870のQRコードをその場で撮影できます。
      </div>

      <input
        ref={photoFileInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoSelected}
        style={{ display: "none" }}
      />

      {/* 「写真からQRを読み取る」の結果表示 */}
      {photoResult && (
        <div
          style={{
            marginTop: "12px",
            padding: "16px",
            borderRadius: "10px",
            background: "#f5f5f5",
            border: "2px solid #ddd",
          }}
        >
          <div
            style={{
              fontSize: "14px",
              color: "#666",
              marginBottom: "10px",
            }}
          >
            写真からの読み取り結果
          </div>

          {photoResult.stage === "analyzing" ? (
            <div style={{ fontSize: "16px", fontWeight: "bold" }}>
              QRコードを読み取っています...（数秒かかることがあります）
            </div>
          ) : (
            <>
              {/* 利用者向けの結果（成功・失敗と、撮り直しのこつ） */}
              {photoResult.rawText && photoAccepted ? (
                <div
                  style={{ fontSize: "16px", fontWeight: "bold", color: "#15803d" }}
                >
                  ✓ QRコードを読み取りました。下の各項目に入った値を確認してから保存してください。
                </div>
              ) : photoResult.rawText ? (
                <div
                  style={{ fontSize: "16px", fontWeight: "bold", color: "#b00020" }}
                >
                  QRコードは読み取れましたが、DF870の測定結果のQRコードではありませんでした。DF870の画面に表示されたQRコードを撮影してください。
                </div>
              ) : (
                <div>
                  <div
                    style={{ fontSize: "16px", fontWeight: "bold", color: "#b00020" }}
                  >
                    QRコードを読み取れませんでした。
                  </div>
                  <ul
                    style={{
                      margin: "8px 0 0",
                      paddingLeft: "20px",
                      fontSize: "15px",
                      color: "#333",
                      lineHeight: 1.7,
                    }}
                  >
                    <li>QRコードが写真の中央に、大きくはっきり写るように撮ってください</li>
                    <li>QRコードの正面から、ピントが合ってから撮ってください</li>
                    <li>光の反射や影がQRコードにかからないようにしてください</li>
                    <li>印字がとても薄い古い測定票は、読み取れないことがあります</li>
                    <li>読み取れないときは、各項目を手で入力するか、下の欄にQRコードの内容を貼り付けて入力できます</li>
                  </ul>
                </div>
              )}

              {/* 不具合の調査用の詳しい情報（ふだんは閉じておく） */}
              <details style={{ marginTop: "12px" }}>
                <summary
                  style={{ fontSize: "13px", color: "#666", cursor: "pointer" }}
                >
                  詳しい情報（不具合の調査用）
                </summary>
                <div style={{ marginTop: "10px" }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "8px",
                  marginBottom: "10px",
                }}
              >
                <div
                  style={{
                    padding: "10px",
                    borderRadius: "8px",
                    textAlign: "center",
                    fontSize: "16px",
                    fontWeight: "bold",
                    color: "white",
                    background: libStatusColor(photoResult.zxingStatus),
                  }}
                >
                  ZXing：{photoResult.zxingStatus}
                </div>
                <div
                  style={{
                    padding: "10px",
                    borderRadius: "8px",
                    textAlign: "center",
                    fontSize: "16px",
                    fontWeight: "bold",
                    color: "white",
                    background: libStatusColor(photoResult.jsqrStatus),
                  }}
                >
                  jsQR：{photoResult.jsqrStatus}
                </div>
              </div>

              <div
                style={{
                  fontSize: "13px",
                  color: "#666",
                  marginBottom: "10px",
                  wordBreak: "break-all",
                }}
              >
                四隅検出・台形補正：{photoResult.cvStatus}
                {photoResult.cvMethod ? `（方式：${photoResult.cvMethod}）` : ""}
                ／ 試した画像：
                {photoResult.attemptedSizes}
              </div>

              {(photoResult.beforeImageUrl || photoResult.afterImageUrl) && (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "8px",
                    marginBottom: "10px",
                  }}
                >
                  {photoResult.beforeImageUrl && (
                    <div>
                      <div style={{ fontSize: "12px", color: "#666" }}>
                        補正前
                      </div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photoResult.beforeImageUrl}
                        alt="補正前の画像"
                        style={{
                          width: "100%",
                          borderRadius: "8px",
                          border: "1px solid #ddd",
                        }}
                      />
                    </div>
                  )}
                  {photoResult.afterImageUrl && (
                    <div>
                      <div style={{ fontSize: "12px", color: "#666" }}>
                        補正後
                      </div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photoResult.afterImageUrl}
                        alt="補正後の画像"
                        style={{
                          width: "100%",
                          borderRadius: "8px",
                          border: "1px solid #ddd",
                        }}
                      />
                    </div>
                  )}
                </div>
              )}

              <div
                style={{
                  fontSize: "18px",
                  fontWeight: "bold",
                  fontFamily: "monospace",
                  wordBreak: "break-all",
                  background: "white",
                  border: "1px solid #ddd",
                  borderRadius: "8px",
                  padding: "12px",
                  minHeight: "24px",
                }}
              >
                {photoResult.rawText ? (
                  <>
                    ✓ 読み取り成功（方式：{photoResult.successMethod} / 画像：
                    {photoResult.successSize}）
                    <br />
                    {photoResult.rawText}
                  </>
                ) : (
                  "読み取れませんでした"
                )}
              </div>

              {photoResult.error && (
                <div
                  style={{
                    marginTop: "10px",
                    fontSize: "13px",
                    color: "#b00020",
                    fontWeight: "bold",
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-all",
                  }}
                >
                  エラー：{photoResult.error}
                </div>
              )}

              {/* DF870（体組成計）液晶画面撮影専用の前処理結果（検証用の一時表示） */}
              {photoResult.df870Results && photoResult.df870Results.length > 0 && (
                <div style={{ marginTop: "14px" }}>
                  <div
                    style={{
                      fontSize: "14px",
                      color: "#666",
                      marginBottom: "6px",
                    }}
                  >
                    DF870専用前処理の結果（
                    {photoResult.df870SuccessLabel
                      ? `成功：${photoResult.df870SuccessLabel}`
                      : "いずれも失敗"}
                    )
                  </div>
                  <div
                    style={{
                      maxHeight: "260px",
                      overflowY: "auto",
                      border: "1px solid #ddd",
                      borderRadius: "8px",
                    }}
                  >
                    <table
                      style={{
                        width: "100%",
                        borderCollapse: "collapse",
                        fontSize: "12px",
                      }}
                    >
                      <thead>
                        <tr style={{ background: "#eee" }}>
                          <th style={{ textAlign: "left", padding: "6px" }}>
                            前処理バリエーション
                          </th>
                          <th style={{ padding: "6px" }}>ZXing</th>
                          <th style={{ padding: "6px" }}>jsQR</th>
                        </tr>
                      </thead>
                      <tbody>
                        {photoResult.df870Results.map((r) => (
                          <tr
                            key={r.label}
                            style={{
                              background:
                                r.label === photoResult.df870SuccessLabel
                                  ? "#dcfce7"
                                  : "white",
                              borderTop: "1px solid #eee",
                            }}
                          >
                            <td style={{ padding: "6px", wordBreak: "break-all" }}>
                              {r.label}
                            </td>
                            <td
                              style={{
                                padding: "6px",
                                textAlign: "center",
                                color: libStatusColor(r.zxingStatus),
                                fontWeight: "bold",
                              }}
                            >
                              {r.zxingStatus}
                            </td>
                            <td
                              style={{
                                padding: "6px",
                                textAlign: "center",
                                color: libStatusColor(r.jsqrStatus),
                                fontWeight: "bold",
                              }}
                            >
                              {r.jsqrStatus}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
                </div>
              </details>
            </>
          )}
        </div>
      )}

      {/*
        video要素は常にDOMに存在させておく（scanningがtrueになってから
        条件付きで描画すると、startScanning内でvideoRef.currentがまだnullの
        タイミングでsrcObjectを設定してしまい、映像が繋がらなくなるため）。
        表示のON/OFFはstyleの切り替えだけで行う。
      */}
      <div
        style={{
          position: "relative",
          display: scanning ? "block" : "none",
          marginTop: "8px",
          width: "100%",
          maxWidth: "400px",
        }}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          style={{
            display: "block",
            width: "100%",
            borderRadius: "10px",
            background: "#000",
          }}
        />

        {/* ガイド枠：中央の正方形。中に薄い十字線を表示する */}
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            width: `${GUIDE_RATIO * 100}%`,
            aspectRatio: "1",
            transform: "translate(-50%, -50%)",
            border: `3px solid ${STATUS_COLOR[status]}`,
            borderRadius: "12px",
            boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.25)",
            transition: "border-color 0.2s ease",
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              position: "absolute",
              top: "50%",
              left: "0",
              right: "0",
              height: "1px",
              background: "rgba(255, 255, 255, 0.6)",
            }}
          />
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: "0",
              bottom: "0",
              width: "1px",
              background: "rgba(255, 255, 255, 0.6)",
            }}
          />
        </div>

        <div
          style={{
            position: "absolute",
            bottom: "10px",
            left: "50%",
            transform: "translateX(-50%)",
            padding: "6px 14px",
            borderRadius: "999px",
            fontSize: "13px",
            fontWeight: "bold",
            color: "white",
            background: "rgba(0, 0, 0, 0.6)",
            whiteSpace: "nowrap",
          }}
        >
          {STATUS_MESSAGE[status]}
        </div>
      </div>

      {/* 原因調査用の一時的なデバッグ表示 */}
      {scanning && (
        <div
          style={{
            marginTop: "12px",
            padding: "16px",
            borderRadius: "10px",
            background: "#f5f5f5",
            border: "2px solid #ddd",
          }}
        >
          <div
            style={{
              fontSize: "20px",
              fontWeight: "bold",
              padding: "10px",
              borderRadius: "8px",
              textAlign: "center",
              color: "white",
              background: DEBUG_STATE_LABEL[status].color,
              marginBottom: "10px",
            }}
          >
            {DEBUG_STATE_LABEL[status].label}（検出回数：{debugInfo.detectionCount}回）
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "8px",
              marginBottom: "10px",
            }}
          >
            <div
              style={{
                padding: "10px",
                borderRadius: "8px",
                textAlign: "center",
                fontSize: "16px",
                fontWeight: "bold",
                color: "white",
                background: libStatusColor(debugInfo.zxingStatus),
              }}
            >
              ZXing：{debugInfo.zxingStatus}
            </div>
            <div
              style={{
                padding: "10px",
                borderRadius: "8px",
                textAlign: "center",
                fontSize: "16px",
                fontWeight: "bold",
                color: "white",
                background: libStatusColor(debugInfo.jsqrStatus),
              }}
            >
              jsQR：{debugInfo.jsqrStatus}
            </div>
          </div>

          <div
            style={{
              fontSize: "13px",
              color: "#666",
              marginBottom: "10px",
              wordBreak: "break-all",
            }}
          >
            四隅検出・台形補正：{debugInfo.cvStatus}
            {debugInfo.cvMethod ? `（方式：${debugInfo.cvMethod}）` : ""}
            <br />
            今回試した画像：{debugInfo.lastAttemptSizes}
          </div>

          {(debugInfo.beforeImageUrl || debugInfo.afterImageUrl) && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "8px",
                marginBottom: "10px",
              }}
            >
              {debugInfo.beforeImageUrl && (
                <div>
                  <div style={{ fontSize: "12px", color: "#666" }}>補正前</div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={debugInfo.beforeImageUrl}
                    alt="補正前の画像"
                    style={{
                      width: "100%",
                      borderRadius: "8px",
                      border: "1px solid #ddd",
                    }}
                  />
                </div>
              )}
              {debugInfo.afterImageUrl && (
                <div>
                  <div style={{ fontSize: "12px", color: "#666" }}>補正後</div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={debugInfo.afterImageUrl}
                    alt="補正後の画像"
                    style={{
                      width: "100%",
                      borderRadius: "8px",
                      border: "1px solid #ddd",
                    }}
                  />
                </div>
              )}
            </div>
          )}

          <div
            style={{
              fontSize: "16px",
              fontFamily: "monospace",
              wordBreak: "break-all",
              background: "white",
              border: "1px solid #ddd",
              borderRadius: "8px",
              padding: "10px",
              minHeight: "24px",
            }}
          >
            {debugInfo.lastRawText ? (
              <>
                最後に成功した検出データ
                （方式：{debugInfo.lastSuccessMethod} / 画像：
                {debugInfo.lastSuccessSize}）：
                <br />
                {debugInfo.lastRawText.slice(0, 80)}
                {debugInfo.lastRawText.length > 80 ? "…" : ""}
              </>
            ) : (
              "検出データ：まだ一度も成功していません"
            )}
          </div>

          {debugInfo.lastError && (
            <div
              style={{
                marginTop: "10px",
                fontSize: "15px",
                color: "#b00020",
                fontWeight: "bold",
              }}
            >
              解析処理でエラーが発生しています：{debugInfo.lastError}
            </div>
          )}
        </div>
      )}

      {scanning && (
        <div style={{ marginTop: "8px" }}>
          <button
            type="button"
            onClick={stopScanning}
            style={QR_ACTION_BUTTON_STYLE}
          >
            読み取りをやめる
          </button>
        </div>
      )}

      {error && (
        <div style={{ color: "#b00020", marginTop: "8px" }}>{error}</div>
      )}

      {secureUrl && (
        <a
          href={secureUrl}
          style={{
            display: "inline-flex",
            alignItems: "center",
            minHeight: "44px",
            marginTop: "6px",
            fontSize: "15px",
            fontWeight: "bold",
            color: "#1d4ed8",
            textDecoration: "underline",
          }}
        >
          カメラが使える接続（https://）で開き直す
        </a>
      )}
    </div>
  );
}
