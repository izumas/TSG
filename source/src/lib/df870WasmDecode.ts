import { isDF870Text } from "./df870FadedPreprocess";
import {
  normalizeLocalContrast,
  thickenDark,
  type GrayImage,
} from "./df870FadedFilters";

// 写真からDF870のQRコードを読み取る最初の段階（zxing-wasm＝zxing-cpp のWebAssembly版）。
// 感熱紙の印字がかすれた古い測定票でも、ZXing・jsQRより読み取りやすく、処理も速い。
// - QRの誤り訂正を通った（isValid）内容のうち、DF870の形のものだけを成功として返す。
//   推測で補ったり、不確かな値を返したりはしない
// - 読めないときや、部品の読み込みに失敗したときは null を返し、今までの読み取りへそのまま進む
// - WebAssemblyの部品は容量が大きいので、写真を読むときに初めて読み込む

export type WasmDecodeResult = {
  successText: string | null;
  successLabel: string | null;
  // 試した内容の説明（不具合の調査用の表示に使う）
  tried: string[];
};

// 試す大きさ（長い辺のピクセル数）。iPadの写真（約1200万画素）をそのまま何枚も扱わないようにする
const RAW_LONG_SIDES = [2000, 3200];
const FILTER_LONG_SIDES = [2000, 1400];

type Binarizer = "LocalAverage" | "GlobalHistogram";

function scaleToLongSide(
  source: CanvasImageSource,
  width: number,
  height: number,
  longSide: number
): HTMLCanvasElement | null {
  const scale = Math.min(1, longSide / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function imageDataToGray(image: ImageData): GrayImage {
  const data = new Float32Array(image.width * image.height);
  for (let i = 0, p = 0; p < data.length; i += 4, p++) {
    data[p] =
      0.299 * image.data[i] + 0.587 * image.data[i + 1] + 0.114 * image.data[i + 2];
  }
  return { data, width: image.width, height: image.height };
}

function grayToImageData(gray: GrayImage): ImageData {
  const out = new ImageData(gray.width, gray.height);
  for (let p = 0; p < gray.data.length; p++) {
    const value = gray.data[p];
    out.data[p * 4] = value;
    out.data[p * 4 + 1] = value;
    out.data[p * 4 + 2] = value;
    out.data[p * 4 + 3] = 255;
  }
  return out;
}

async function loadReader() {
  const { prepareZXingModule, readBarcodes } = await import("zxing-wasm/reader");
  // 部品のファイルはアプリに同梱する（外部のサイトから読み込まない）。
  // 同梱先の _next/static は src/proxy.ts のログイン確認の対象外
  const wasmUrl = new URL(
    "../../node_modules/zxing-wasm/dist/reader/zxing_reader.wasm",
    import.meta.url
  ).href;
  prepareZXingModule({ overrides: { locateFile: () => wasmUrl } });

  return async (image: ImageData, binarizer: Binarizer): Promise<string | null> => {
    const results = await readBarcodes(image, {
      formats: ["QRCode"],
      tryHarder: true,
      tryRotate: true,
      tryInvert: true,
      tryDownscale: true,
      maxNumberOfSymbols: 1,
      binarizer,
    });
    const hit = results.find(
      (result) => result.isValid && result.text && isDF870Text(result.text)
    );
    return hit ? hit.text.trim() : null;
  };
}

export async function attemptWasmPhotoDecode(
  source: CanvasImageSource,
  width: number,
  height: number
): Promise<WasmDecodeResult> {
  const tried: string[] = [];
  const success = (text: string, label: string): WasmDecodeResult => ({
    successText: text,
    successLabel: label,
    tried,
  });

  try {
    const read = await loadReader();
    const longest = Math.max(width, height);
    const sizes = (list: number[]) =>
      Array.from(new Set(list.map((side) => Math.min(side, longest))));

    // そのままの写真を、2種類の白黒の判定方法で読む
    for (const side of sizes(RAW_LONG_SIDES)) {
      const canvas = scaleToLongSide(source, width, height, side);
      if (!canvas) continue;
      const image = canvas
        .getContext("2d")
        ?.getImageData(0, 0, canvas.width, canvas.height);
      const size = `${canvas.width}×${canvas.height}`;
      canvas.width = 0;
      canvas.height = 0;
      if (!image) continue;
      for (const binarizer of ["LocalAverage", "GlobalHistogram"] as const) {
        const label = `高精度：${binarizer}(${size})`;
        tried.push(label);
        const text = await read(image, binarizer);
        if (text) return success(text, label);
      }
    }

    // 読めなければ、かすれ補正をかけて読む（局所コントラストの正規化・黒を太らせる）
    for (const side of sizes(FILTER_LONG_SIDES)) {
      const canvas = scaleToLongSide(source, width, height, side);
      if (!canvas) continue;
      const image = canvas
        .getContext("2d")
        ?.getImageData(0, 0, canvas.width, canvas.height);
      canvas.width = 0;
      canvas.height = 0;
      if (!image) continue;
      const size = `${image.width}×${image.height}`;
      const normalized = normalizeLocalContrast(imageDataToGray(image));

      let label = `高精度：明暗の引き伸ばし(${size})`;
      tried.push(label);
      let text = await read(grayToImageData(normalized), "LocalAverage");
      if (text) return success(text, label);

      label = `高精度：黒を太らせる(${size})`;
      tried.push(label);
      text = await read(grayToImageData(thickenDark(normalized)), "LocalAverage");
      if (text) return success(text, label);
    }
  } catch (err) {
    // 部品の読み込みに失敗しても、今までの読み取りへ進むので想定内として扱う
    console.warn("[zxing-wasmの読み取りに失敗：今までの読み取りへ進む]", err);
    tried.push("高精度：部品を読み込めませんでした");
  }

  return { successText: null, successLabel: null, tried };
}
