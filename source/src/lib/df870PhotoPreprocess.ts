import { BrowserQRCodeReader } from "@zxing/browser";
import { ChecksumException, FormatException, NotFoundException } from "@zxing/library";
import jsQR from "jsqr";

// DF870（体組成計）の「本体画面をiPadのカメラで撮影した写真」専用の前処理。
// 印刷QR用の一般的な処理（QrScanButton.tsx側のbuildImageVariants）とは別に、
// 液晶画面特有の課題（格子状のモアレノイズ・コントラスト不足・照明ムラ）に
// 対応するための専用パイプラインとして分離している。
// 一般的なQRコードの読み取り処理（buildImageVariants・attemptDecode）は
// このファイルからは一切参照・変更しない。

// 元画像の解像度に関わらず、まずこのサイズに正規化してから重い処理をかける
// （処理時間とメモリ使用量を一定範囲に抑えるため）
const DF870_CROP_RATIO = 0.85;
const DF870_BASE_SIZE = 700;
const DF870_UPSCALES = [2, 3, 4];
const DF870_MAX_UPSCALED_SIDE = 2800;

export type LibStatus = "未試行" | "成功" | "失敗";

export type DF870PreprocessVariantResult = {
  label: string;
  zxingStatus: LibStatus;
  jsqrStatus: LibStatus;
};

export type DF870PreprocessResult = {
  variantResults: DF870PreprocessVariantResult[];
  successText: string | null;
  successMethod: "ZXing" | "jsQR" | null;
  successLabel: string | null;
};

type DF870ImageVariant = { label: string; canvas: HTMLCanvasElement };

// 1. 中央付近をQRらしい領域として切り出し、作業用サイズに正規化する。
// 縮小描画時にスムージングを有効にすることで、液晶の画素格子もある程度なじませる。
function cropAndNormalize(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number
): HTMLCanvasElement {
  const side = Math.round(Math.min(sourceWidth, sourceHeight) * DF870_CROP_RATIO);
  const cropX = Math.round((sourceWidth - side) / 2);
  const cropY = Math.round((sourceHeight - side) / 2);

  const canvas = document.createElement("canvas");
  canvas.width = DF870_BASE_SIZE;
  canvas.height = DF870_BASE_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, cropX, cropY, side, side, 0, 0, DF870_BASE_SIZE, DF870_BASE_SIZE);
  return canvas;
}

// 3. グレースケール化（輝度への変換）。以降の処理は数値配列上で行う。
function canvasToGray(canvas: HTMLCanvasElement): {
  data: Float32Array;
  width: number;
  height: number;
} {
  const { width, height } = canvas;
  const ctx = canvas.getContext("2d");
  const gray = new Float32Array(width * height);
  if (!ctx) {
    return { data: gray, width, height };
  }
  const src = ctx.getImageData(0, 0, width, height).data;
  for (let i = 0, p = 0; i < src.length; i += 4, p++) {
    gray[p] = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
  }
  return { data: gray, width, height };
}

// 6. 液晶の細かい格子ノイズ（モアレ）を弱めるための単純な3x3平滑化
function boxBlur3x3(gray: Float32Array, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          sum += gray[ny * width + nx];
          count++;
        }
      }
      out[y * width + x] = sum / count;
    }
  }
  return out;
}

// 4. コントラスト強調（上下2%の外れ値を切り捨ててから0〜255に引き伸ばす）
function contrastStretch(gray: Float32Array): Float32Array {
  const sorted = Float32Array.from(gray).sort();
  const lowIdx = Math.floor(sorted.length * 0.02);
  const highIdx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.98));
  const low = sorted[lowIdx];
  const high = sorted[highIdx];
  const range = high - low || 1;
  const out = new Float32Array(gray.length);
  for (let i = 0; i < gray.length; i++) {
    out[i] = Math.max(0, Math.min(255, ((gray[i] - low) / range) * 255));
  }
  return out;
}

// 5-a. 二値化方式その1：画像全体の平均値をしきい値にする単純な方式
function globalMeanThreshold(gray: Float32Array): Uint8ClampedArray {
  let sum = 0;
  for (let i = 0; i < gray.length; i++) sum += gray[i];
  const mean = sum / gray.length;
  const out = new Uint8ClampedArray(gray.length);
  for (let i = 0; i < gray.length; i++) out[i] = gray[i] > mean ? 255 : 0;
  return out;
}

// 5-b. 二値化方式その2：Otsuの判別分析法（ヒストグラムから最適なしきい値を自動算出）
function otsuThreshold(gray: Float32Array): Uint8ClampedArray {
  const histogram = new Array(256).fill(0);
  for (let i = 0; i < gray.length; i++) {
    histogram[Math.max(0, Math.min(255, Math.round(gray[i])))]++;
  }
  const total = gray.length;
  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * histogram[t];

  let sumB = 0;
  let weightB = 0;
  let maxVariance = -1;
  let threshold = 127;

  for (let t = 0; t < 256; t++) {
    weightB += histogram[t];
    if (weightB === 0) continue;
    const weightF = total - weightB;
    if (weightF === 0) break;
    sumB += t * histogram[t];
    const meanB = sumB / weightB;
    const meanF = (sumAll - sumB) / weightF;
    const variance = weightB * weightF * (meanB - meanF) * (meanB - meanF);
    if (variance > maxVariance) {
      maxVariance = variance;
      threshold = t;
    }
  }

  const out = new Uint8ClampedArray(gray.length);
  for (let i = 0; i < gray.length; i++) out[i] = gray[i] > threshold ? 255 : 0;
  return out;
}

// 5-c. 二値化方式その3：ブロックごとの局所平均としきい値を求める適応的二値化
// （液晶画面の照明ムラ・グレア対策）
function adaptiveBlockThreshold(
  gray: Float32Array,
  width: number,
  height: number,
  blockSize = 32,
  bias = 8
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(gray.length);
  for (let by = 0; by < height; by += blockSize) {
    const blockHeight = Math.min(blockSize, height - by);
    for (let bx = 0; bx < width; bx += blockSize) {
      const blockWidth = Math.min(blockSize, width - bx);
      let sum = 0;
      for (let y = by; y < by + blockHeight; y++) {
        for (let x = bx; x < bx + blockWidth; x++) {
          sum += gray[y * width + x];
        }
      }
      const localThreshold = sum / (blockWidth * blockHeight) - bias;
      for (let y = by; y < by + blockHeight; y++) {
        for (let x = bx; x < bx + blockWidth; x++) {
          const idx = y * width + x;
          out[idx] = gray[idx] > localThreshold ? 255 : 0;
        }
      }
    }
  }
  return out;
}

function grayArrayToCanvas(
  data: Float32Array | Uint8ClampedArray,
  width: number,
  height: number
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const imageData = ctx.createImageData(width, height);
  for (let i = 0, p = 0; i < data.length; i++, p += 4) {
    const v = Math.max(0, Math.min(255, Math.round(data[i])));
    imageData.data[p] = v;
    imageData.data[p + 1] = v;
    imageData.data[p + 2] = v;
    imageData.data[p + 3] = 255;
  }
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

// 2. 2倍〜4倍に拡大する（ニアレストネイバーでQRのモジュール境界を潰さない）
function upscaleCanvas(canvas: HTMLCanvasElement, scale: number): HTMLCanvasElement | null {
  const size = canvas.width * scale;
  if (size > DF870_MAX_UPSCALED_SIDE) {
    return null;
  }
  const out = document.createElement("canvas");
  out.width = size;
  out.height = size;
  const ctx = out.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, 0, 0, size, size);
  return out;
}

// DF870専用の画像バリエーション一式を作る：
// 中央切り出し→正規化→平滑化（モアレ低減）→コントラスト強調のうえで、
// 「平滑化グレースケールそのまま」「全体平均二値化」「Otsu二値化」「局所適応二値化」の
// 4パターンそれぞれを2〜4倍に拡大したものを候補として返す。
export function buildDF870Variants(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number
): DF870ImageVariant[] {
  const variants: DF870ImageVariant[] = [];

  const normalized = cropAndNormalize(source, sourceWidth, sourceHeight);
  const { data: rawGray, width, height } = canvasToGray(normalized);
  const blurred = boxBlur3x3(rawGray, width, height);
  const stretched = contrastStretch(blurred);

  const methods: { name: string; data: Float32Array | Uint8ClampedArray }[] = [
    { name: "グレースケール平滑化", data: stretched },
    { name: "二値化(全体平均)", data: globalMeanThreshold(stretched) },
    { name: "二値化(Otsu)", data: otsuThreshold(stretched) },
    { name: "二値化(局所適応)", data: adaptiveBlockThreshold(stretched, width, height) },
  ];

  for (const method of methods) {
    const baseCanvas = grayArrayToCanvas(method.data, width, height);
    for (const scale of DF870_UPSCALES) {
      const scaledCanvas = upscaleCanvas(baseCanvas, scale);
      if (!scaledCanvas) continue;
      variants.push({
        label: `${method.name}${scale}倍(${scaledCanvas.width}×${scaledCanvas.height})`,
        canvas: scaledCanvas,
      });
    }
  }

  return variants;
}

// 7・8・9. 用意した各バリエーションに順番にZXingを試し、
// 全滅した場合のみjsQRも同じバリエーションで試す。
// どのバリエーションが成功/失敗したかを、全件分そのまま記録して返す
// （既存のattemptDecodeと違い、最初の成功で打ち切らず、表示用に全件を集計する）。
export function attemptDF870Decode(
  variants: DF870ImageVariant[],
  codeReader: BrowserQRCodeReader
): DF870PreprocessResult {
  const variantResults: DF870PreprocessVariantResult[] = variants.map((v) => ({
    label: v.label,
    zxingStatus: "未試行",
    jsqrStatus: "未試行",
  }));

  let successText: string | null = null;
  let successMethod: "ZXing" | "jsQR" | null = null;
  let successLabel: string | null = null;

  variants.forEach((variant, i) => {
    try {
      const result = codeReader.decodeFromCanvas(variant.canvas);
      variantResults[i].zxingStatus = "成功";
      if (!successText) {
        successText = result.getText();
        successMethod = "ZXing";
        successLabel = variant.label;
      }
    } catch (err) {
      variantResults[i].zxingStatus = "失敗";
      // 複数の前処理バリエーションを総当たりする都合上、ほとんどの画像では
      // 「QRとして認識できない／チェックサム不一致／フォーマット不正」で失敗するのが
      // 想定内の挙動。これらはNext.jsのIssues一覧を埋めないようconsole.debugに留め、
      // それ以外の本当に予期しない例外だけconsole.errorに残す。
      if (
        err instanceof NotFoundException ||
        err instanceof ChecksumException ||
        err instanceof FormatException
      ) {
        console.debug("[DF870専用前処理 ZXing失敗（想定内）]", variant.label, err);
      } else {
        console.error("[DF870専用前処理 ZXing解析エラー]", variant.label, err);
      }
    }
  });

  if (!successText) {
    variants.forEach((variant, i) => {
      const ctx = variant.canvas.getContext("2d");
      if (!ctx) return;
      try {
        const imageData = ctx.getImageData(0, 0, variant.canvas.width, variant.canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: "attemptBoth",
        });
        if (code && code.data) {
          variantResults[i].jsqrStatus = "成功";
          if (!successText) {
            successText = code.data;
            successMethod = "jsQR";
            successLabel = variant.label;
          }
        } else {
          variantResults[i].jsqrStatus = "失敗";
        }
      } catch (err) {
        variantResults[i].jsqrStatus = "失敗";
        console.error("[DF870専用前処理 jsQR解析エラー]", variant.label, err);
      }
    });
  }

  return { variantResults, successText, successMethod, successLabel };
}
