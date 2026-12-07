// DF870の値は小数2桁のため、引き算の誤差（例：33.349999…）を2桁で丸める
function roundToTwoDecimals(value: number): number {
  return Number(value.toFixed(2));
}

export type DF870Measurement = {
  measurementDate: string | null;
  weight: number | null;
  bodyFatPercentage: number | null;
  muscleMass: number | null;
  basalMetabolicRate: number | null;
  height: number | null;
  waistCircumference: number | null;
  bodyFatMass: number | null;
  visceralFatIndex: number | null;
  // QRコードに直接対応する項目が無いため、体重(WT)－体脂肪量(FB)－推定骨量(BV)で算出する
  // （2026-10-15の測定票の除脂肪量 33.35 = 48.50 − 13.25 − 1.90 で一致を確認）。
  // 2026-10-24 から入力・一覧の画面には表示せず、保存もしない
  leanBodyMass: number | null;
};

export function parseDF870QrText(text: string): DF870Measurement | null {
  if (!text.startsWith("DF870")) {
    return null;
  }

  const params = new URLSearchParams(text.replace(/^DF870&?/, ""));

  const getNumber = (key: string): number | null => {
    const value = params.get(key);
    if (!value) return null;
    const n = Number(value);
    return Number.isNaN(n) ? null : n;
  };

  const sy = params.get("SY");
  const sm = params.get("SM");
  const sd = params.get("SD");

  const measurementDate =
    sy && sm && sd
      ? `${sy}-${sm.padStart(2, "0")}-${sd.padStart(2, "0")}`
      : null;

  const weight = getNumber("WT");
  const bodyFatMass = getNumber("FB");
  const boneMass = getNumber("BV");
  const leanBodyMass =
    weight !== null && bodyFatMass !== null && boneMass !== null
      ? roundToTwoDecimals(weight - bodyFatMass - boneMass)
      : null;

  return {
    measurementDate,
    weight,
    bodyFatPercentage: getNumber("BP"),
    // 骨格筋量は WX（2026-10-15の測定票の骨格筋量 14.45 = WX=14.45 で一致を確認）。
    // 以前使っていた SS は測定票の「除脂肪量」欄の「四肢」の値（同じ票で 13.75 = SS=13.75）
    muscleMass: getNumber("WX"),
    basalMetabolicRate: getNumber("BL"),
    height: getNumber("HI"),
    waistCircumference: getNumber("WA"),
    bodyFatMass,
    visceralFatIndex: getNumber("VF"),
    leanBodyMass,
  };
}
