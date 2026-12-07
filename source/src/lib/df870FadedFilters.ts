// DF870の古い測定票（感熱紙の印字がかすれて薄くなったQRコード）向けの画像補正の計算部分。
// 画面やcanvasには依存しない純粋な計算だけを置く（PCでの試験からもそのまま呼べるようにするため）。
// 使い方は df870FadedPreprocess.ts を参照。
//
// 考え方：
// - 色あせた印字は、黒いマスが薄い灰色になり、紙の黄ばみ・照明のむらもあるため、
//   画像全体で1つのしきい値を使う方法（今までの処理）では薄いマスが白に消えてしまう
// - そこで「その場所の周りの平均の明るさ」との差を、周りの明暗のばらつきで割って引き伸ばす
//   （局所コントラストの正規化）。薄い印字でも、周りより少しでも暗ければ黒くはっきりする

// 輝度（0〜255）の配列。width×height の順に並ぶ
export type GrayImage = { data: Float32Array; width: number; height: number };

// 積分画像を使って、各点の周り（半径 radius の正方形）の平均を求める
function localMean(src: Float32Array, width: number, height: number, radius: number): Float32Array {
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    for (let x = 0; x < width; x++) {
      rowSum += src[y * width + x];
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + rowSum;
    }
  }
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width, x + radius + 1);
      const sum =
        integral[y1 * stride + x1] -
        integral[y0 * stride + x1] -
        integral[y1 * stride + x0] +
        integral[y0 * stride + x0];
      out[y * width + x] = sum / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

// 局所コントラストの正規化：周りの平均との差を、周りのばらつき（標準偏差）で割って引き伸ばす。
// radius を省略すると、画像の大きさから自動で決める（QRの1マスの数倍程度の範囲になるように）
export function normalizeLocalContrast(image: GrayImage, radius?: number): GrayImage {
  const { data, width, height } = image;
  const r = radius ?? Math.max(8, Math.min(40, Math.round(Math.min(width, height) / 40)));
  const mean = localMean(data, width, height, r);
  const squares = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) squares[i] = data[i] * data[i];
  const meanOfSquares = localMean(squares, width, height, r);
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const variance = Math.max(1, meanOfSquares[i] - mean[i] * mean[i]);
    // ばらつきがほとんど無い場所（紙の白い部分など）を必要以上に強調しないよう、下限を設ける
    const spread = Math.max(Math.sqrt(variance), 6);
    out[i] = Math.max(0, Math.min(255, 128 + ((data[i] - mean[i]) / spread) * 60));
  }
  return { data: out, width, height };
}

// 白黒にする（threshold より明るければ白、暗ければ黒）
export function binarize(image: GrayImage, threshold: number): GrayImage {
  const out = new Float32Array(image.data.length);
  for (let i = 0; i < out.length; i++) out[i] = image.data[i] > threshold ? 255 : 0;
  return { data: out, width: image.width, height: image.height };
}

// 黒を1点ずつ太らせる（3×3の最小値）。かすれて途切れた黒い点・線をつなぐ
export function thickenDark(image: GrayImage): GrayImage {
  const { data, width, height } = image;
  const out = new Float32Array(data.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let min = 255;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= width) continue;
          const v = data[yy * width + xx];
          if (v < min) min = v;
        }
      }
      out[y * width + x] = min;
    }
  }
  return { data: out, width, height };
}

// 補正の種類（試す順番）。正規化した画像をもとに作る
export type FadedFilterKind =
  | "normalized"
  | "binary100"
  | "binary115"
  | "binary128"
  | "binary140"
  | "thickened";

export const FADED_FILTER_LABEL: Record<FadedFilterKind, string> = {
  normalized: "かすれ補正：明暗の引き伸ばし",
  binary100: "かすれ補正：白黒(100)",
  binary115: "かすれ補正：白黒(115)",
  binary128: "かすれ補正：白黒(128)",
  binary140: "かすれ補正：白黒(140)",
  thickened: "かすれ補正：黒を太らせる",
};

export function applyFadedFilter(normalized: GrayImage, kind: FadedFilterKind): GrayImage {
  switch (kind) {
    case "normalized":
      return normalized;
    case "binary100":
      return binarize(normalized, 100);
    case "binary115":
      return binarize(normalized, 115);
    case "binary128":
      return binarize(normalized, 128);
    case "binary140":
      return binarize(normalized, 140);
    case "thickened":
      return thickenDark(normalized);
  }
}
