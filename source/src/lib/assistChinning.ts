// アシストチンニングだけの「スタック重量から挙上重量を計算する」処理。
// 挙上重量（体重 − スタック重量）はtraining_sets.weightに保存するため、
// 総トレーニング重量の計算（trainingVolume.ts）はほかの種目と同じものをそのまま使う。

export const ASSIST_CHINNING_EXERCISE_NAME = "アシストチンニング";

// auto：測定値に追従／manual：画面で入力した値／saved：保存済みの記録の値（測定値が変わっても変えない）
export type AssistBodyWeightSource = "auto" | "manual" | "saved";

type AssistSet = { weight: string; stackWeight: string };

type AssistExercise = {
  exerciseName: string;
  assistBodyWeight: string;
  assistBodyWeightSource: AssistBodyWeightSource;
  sets: AssistSet[];
};

// 全角・半角や空白の違いがあっても同じ種目として扱う（別の種目には反応しない）
export function isAssistChinning(exerciseName: string): boolean {
  return (
    exerciseName.normalize("NFKC").replace(/\s+/g, "") ===
    ASSIST_CHINNING_EXERCISE_NAME
  );
}

function parseKg(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

// 小数の計算で出る誤差（60.3 − 10.1 = 50.199999…）を消して、入力欄に入れる文字にする
export function toKgString(value: number): string {
  return String(Math.round(value * 100) / 100);
}

// 体重 − スタック重量。計算できないとき（体重が無い・スタック重量が体重を超える等）は空欄を返す
export function calculateAssistedWeight(
  bodyWeight: string,
  stackWeight: string
): string {
  if (getAssistSetProblem(bodyWeight, stackWeight) !== null) {
    return "";
  }
  const stack = parseKg(stackWeight);
  if (stack === null) {
    return "";
  }
  return toKgString((parseKg(bodyWeight) ?? 0) - stack);
}

export type AssistSetProblem =
  | "bodyMissing"
  | "bodyInvalid"
  | "stackInvalid"
  | "stackTooLarge";

// スタック重量を入力したセットの問題を調べる（スタック重量が空欄のセットは対象外）。
// DBの制限（スタック重量0以上・体重0より大きい）と同じ内容。保存の途中で失敗しないよう、保存前に止めるために使う
export function getAssistSetProblem(
  bodyWeight: string,
  stackWeight: string
): AssistSetProblem | null {
  if (!stackWeight.trim()) {
    return null;
  }
  const stack = parseKg(stackWeight);
  if (stack === null || stack < 0) {
    return "stackInvalid";
  }
  if (!bodyWeight.trim()) {
    return "bodyMissing";
  }
  const body = parseKg(bodyWeight);
  if (body === null || body <= 0) {
    return "bodyInvalid";
  }
  return stack > body ? "stackTooLarge" : null;
}

export function assistSetProblemMessage(problem: AssistSetProblem): string {
  switch (problem) {
    case "bodyMissing":
      return "アシストチンニングの体重を入力してください。";
    case "bodyInvalid":
      return "アシストチンニングの体重は0より大きい数値で入力してください。";
    case "stackInvalid":
      return "アシストチンニングのスタック重量は0以上の数値で入力してください。";
    case "stackTooLarge":
      return "アシストチンニングのスタック重量が体重を超えています。";
  }
}

// 体重が変わったときに、スタック重量を入力したセットだけ重量を計算し直す。
// スタック重量が空欄のセット（機能の追加前の記録など）の重量は変えない
export function recalculateAssistSets<S extends AssistSet>(
  sets: S[],
  bodyWeight: string
): S[] {
  return sets.map((set) =>
    set.stackWeight.trim()
      ? { ...set, weight: calculateAssistedWeight(bodyWeight, set.stackWeight) }
      : set
  );
}

// 測定値に追従する種目にだけ、測定値の体重を入れる。変更が無ければ同じ配列を返す
export function applyMeasuredBodyWeight<E extends AssistExercise>(
  exercises: E[],
  measuredWeight: string
): E[] {
  let changed = false;
  const next = exercises.map((ex) => {
    if (
      !isAssistChinning(ex.exerciseName) ||
      ex.assistBodyWeightSource !== "auto" ||
      ex.assistBodyWeight === measuredWeight
    ) {
      return ex;
    }
    changed = true;
    return {
      ...ex,
      assistBodyWeight: measuredWeight,
      sets: recalculateAssistSets(ex.sets, measuredWeight),
    };
  });
  return changed ? next : exercises;
}

// 保存する行に足す列。アシストチンニング以外や、DBに列が無いときは何も足さない
// （ほかの種目の保存内容を今までと同じにするため）
export function assistSetColumns(
  enabled: boolean,
  bodyWeight: string,
  stackWeight: string
): { assist_stack_weight?: number | null; assist_body_weight?: number | null } {
  if (!enabled) {
    return {};
  }
  const stack = parseKg(stackWeight);
  return {
    assist_stack_weight: stack,
    assist_body_weight: stack === null ? null : parseKg(bodyWeight),
  };
}

// 保存済みのセットから、画面の体重欄に出す値を取り出す（計算の根拠が残っていれば、測定値より優先する）
export function savedAssistBodyWeight(
  sets: { assist_body_weight?: number | null }[]
): string {
  const saved = sets.find(
    (set) => set.assist_body_weight !== null && set.assist_body_weight !== undefined
  );
  return saved?.assist_body_weight != null ? String(saved.assist_body_weight) : "";
}
