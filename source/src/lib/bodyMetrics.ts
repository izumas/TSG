// 身長(cm)と体重(kg)からBMIを計算する（保存はせず表示のみに使う）
export function calculateBmi(
  heightCm: number | null | undefined,
  weightKg: number | null | undefined
): number | null {
  if (!heightCm || !weightKg) {
    return null;
  }

  const heightM = heightCm / 100;
  const bmi = weightKg / (heightM * heightM);

  return Number.isFinite(bmi) ? Math.round(bmi * 10) / 10 : null;
}

// 表示用に小数点以下1桁へ丸める（例：10.15 → 10.2）。
// 保存されている元の数値は変更しない、表示専用の処理。
// 単純な `Math.round(value * 10) / 10` は浮動小数点の誤差で
// 10.15 が 10.1 になってしまうことがあるため、指数表記を経由して丸める。
export function roundToOneDecimal(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null;
  }

  return Number(`${Math.round(Number(`${value}e1`))}e-1`);
}

// BMIの判定（DF870の基準）
export function classifyBmi(bmi: number | null | undefined): string | null {
  if (bmi === null || bmi === undefined || !Number.isFinite(bmi)) {
    return null;
  }

  if (bmi <= 18.4) return "低体重";
  if (bmi <= 24.9) return "普通体重";
  if (bmi <= 29.9) return "肥満（1度）";
  if (bmi <= 34.9) return "肥満（2度）";
  if (bmi <= 39.9) return "肥満（3度）";
  return "肥満（4度）";
}

// 内臓脂肪指数の判定（DF870の基準）
export function classifyVisceralFatIndex(
  index: number | null | undefined
): string | null {
  if (index === null || index === undefined || !Number.isFinite(index)) {
    return null;
  }

  if (index <= 79) return "非肥満";
  if (index <= 149) return "注意";
  return "要注意";
}

// 性別ごとの基準による判定（体脂肪率・骨格筋率）は2026-11-01に削除した（PROJECT_STATUS 70章）。
// 性別は入力・保存せず、体組成の数値は DF870 の測定結果をそのまま記録する

// 骨格筋量(kg)と体重(kg)から骨格筋率(%)を計算する（保存はせず表示のみに使う）
export function calculateSkeletalMuscleRate(
  skeletalMuscleMassKg: number | null | undefined,
  weightKg: number | null | undefined
): number | null {
  if (!skeletalMuscleMassKg || !weightKg) {
    return null;
  }

  const rate = (skeletalMuscleMassKg / weightKg) * 100;

  return roundToOneDecimal(rate);
}

// ここから下は判定文字の「見た目（強調表示）」だけを決める処理。
// 判定基準・しきい値（上記のclassifyXxx関数）には一切手を加えていない。
export type JudgmentSeverity = "danger" | "warning" | "normal";

// 明確に注意が必要な判定（赤系で強調）
const DANGER_JUDGMENTS = new Set([
  "肥満（1度）",
  "肥満（2度）",
  "肥満（3度）",
  "肥満（4度）",
  "中程度肥満",
  "高度肥満",
  "高い",
  "注意",
  "要注意",
]);

// 軽度の注意が必要な判定（オレンジ系で強調）
const WARNING_JUDGMENTS = new Set(["低体重", "軽度肥満", "低い", "やや高い"]);

export function getJudgmentSeverity(
  judgment: string | null | undefined
): JudgmentSeverity {
  if (!judgment) {
    return "normal";
  }
  if (DANGER_JUDGMENTS.has(judgment)) {
    return "danger";
  }
  if (WARNING_JUDGMENTS.has(judgment)) {
    return "warning";
  }
  return "normal";
}

// 判定文字にそのまま適用できるスタイルを返す（色・太さのみ）
export function getJudgmentStyle(judgment: string | null | undefined): {
  color: string;
  fontWeight: "bold" | "normal";
} {
  const severity = getJudgmentSeverity(judgment);

  if (severity === "danger") {
    return { color: "#dc2626", fontWeight: "bold" };
  }
  if (severity === "warning") {
    return { color: "#d97706", fontWeight: "bold" };
  }
  return { color: "#333333", fontWeight: "normal" };
}
