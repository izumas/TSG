// 自重トレーニングの重量換算。画面の入力中は、重量の文字列を「自重」にしてセットを区別する。
// 換算重量はトレーニング日以前の最新の体重から自動で決める（bodyweightConversionKgFromWeight）。
// 保存時は重量を空欄にし、使った換算重量を training_sets.bodyweight_conversion_kg に残す
// （後日体重が変わっても、保存済みの記録の総重量は変わらない）。

export const BODYWEIGHT_WEIGHT_LABEL = "自重";

// ready：列を確認できた／missing：SQLが未実行で列が無い／failed：通信の失敗などで確認できない
export type BodyweightStatus = "loading" | "ready" | "missing" | "failed";

// トレーニング日以前の体重記録を探した結果
export type BodyweightLookupStatus = "loading" | "found" | "none" | "failed";

type InputSet = {
  weight: string;
  reps: string;
  // 保存済みの自重のセットで使った換算重量。新しく入力したセットには無い
  savedBodyweightKg?: string;
};

type InputExercise<S extends InputSet = InputSet> = {
  exerciseName: string;
  sets: S[];
};

export function isBodyweightSet(weight: string): boolean {
  return weight === BODYWEIGHT_WEIGHT_LABEL;
}

// 体重から換算重量を決める（5段階）。各段階の下限の体重は上の段階に入る（例：55kgちょうどは15kg）。
// 体重が0以下・数値でないときは決めない（null）
export function bodyweightConversionKgFromWeight(
  bodyWeight: number
): number | null {
  if (!Number.isFinite(bodyWeight) || bodyWeight <= 0) {
    return null;
  }
  if (bodyWeight < 55) {
    return 10;
  }
  if (bodyWeight < 70) {
    return 15;
  }
  if (bodyWeight < 85) {
    return 20;
  }
  if (bodyWeight < 100) {
    return 25;
  }
  return 30;
}

// 総重量の計算に使う重量。自重のセットは、保存時の換算重量か、今回の自動換算重量に置き換える
// （換算重量が決まらなければ空欄のまま＝0kgとして数え、勝手に決めない）
export function toVolumeInputSets<S extends InputSet>(
  sets: S[],
  autoBodyweightKg: string
): { weight: string; reps: string }[] {
  return sets.map((set) => ({
    weight: isBodyweightSet(set.weight)
      ? (set.savedBodyweightKg ?? autoBodyweightKg)
      : set.weight,
    reps: set.reps,
  }));
}

export function toVolumeInputExercises<S extends InputSet>(
  exercises: InputExercise<S>[],
  autoBodyweightKg: string
): { sets: { weight: string; reps: string }[] }[] {
  return exercises.map((exercise) => ({
    sets: toVolumeInputSets(exercise.sets, autoBodyweightKg),
  }));
}

// 保存時に足す列。通常のセットには足さない（今までと同じ内容で保存するため）。
// 保存済みの値があるセットは、その値のまま保存し直す
export function bodyweightSetColumns(
  set: { weight: string; savedBodyweightKg?: string },
  autoBodyweightKg: string
): { bodyweight_conversion_kg?: number } {
  if (!isBodyweightSet(set.weight)) {
    return {};
  }
  return {
    bodyweight_conversion_kg: Number(set.savedBodyweightKg ?? autoBodyweightKg),
  };
}

// 換算重量が決まっていない自重のセットがあるか（保存済みの値があるセットは対象外）
export function needsBodyweightConversion<S extends InputSet>(
  exercises: InputExercise<S>[],
  autoBodyweightKg: string
): boolean {
  return (
    !autoBodyweightKg &&
    exercises.some((exercise) =>
      exercise.sets.some(
        (set) => isBodyweightSet(set.weight) && !set.savedBodyweightKg
      )
    )
  );
}

// 保存を止める理由を返す（問題が無ければnull）。
// まとめて編集の保存は種目を入れ直すため、途中で失敗しないよう保存の前に確かめる
export function getBodyweightSaveProblem<S extends InputSet>(
  exercises: InputExercise<S>[],
  autoBodyweightKg: string,
  status: BodyweightStatus,
  lookupStatus: BodyweightLookupStatus
): string | null {
  const hasBodyweightSet = exercises.some((exercise) =>
    exercise.sets.some((set) => isBodyweightSet(set.weight))
  );
  if (!hasBodyweightSet) {
    return null;
  }
  if (status !== "ready") {
    return "自重の準備を確認できていません。少し待ってから保存するか、画面を再読み込みしてください。";
  }
  if (!needsBodyweightConversion(exercises, autoBodyweightKg)) {
    return null;
  }
  switch (lookupStatus) {
    case "loading":
      return "体重記録を確認しています。少し待ってからもう一度保存してください。";
    case "failed":
      return "体重記録を読み込めませんでした。画面を再読み込みしてください。";
    default:
      return "この日以前の体重記録がありません。自重のセットは換算重量が決まらないため保存できません。";
  }
}

// トレーニング日以前で最も新しい体重。history は新しい順に並べて渡す（未来の測定値は使わない）
export function findBodyWeightOnOrBefore(
  history: { measurement_date: string; weight: number }[],
  date: string
): number | null {
  const row = history.find((item) => item.measurement_date <= date);
  return row ? Number(row.weight) : null;
}

// 保存済みの自重のセットの計算説明。換算重量は常に保存値を出し、再計算しない。
// 体重は記録に保存されていないため、今の測定値から判定した換算重量が保存値と一致するときだけ添える
// （一致しなければ当時の体重を正確に復元できないので、推測して出さない）
export function formatBodyweightBasis(
  conversionKg: number,
  bodyWeight: number | null
): string {
  if (
    bodyWeight !== null &&
    bodyweightConversionKgFromWeight(bodyWeight) === Number(conversionKg)
  ) {
    return `（体重${Math.round(bodyWeight * 10) / 10}kg → 換算${conversionKg}kg）`;
  }
  return `（換算${conversionKg}kg）`;
}

// 前回の記録の表示（換算用の数値は出さない）
export function formatPreviousWeight(set: {
  weight: number | null;
  isBodyweight: boolean;
}): string {
  return set.isBodyweight
    ? BODYWEIGHT_WEIGHT_LABEL
    : `${set.weight ?? "-"}kg`;
}

export type DailyTrainingStats = { exerciseCount: number; setCount: number };

// 実施種目数と総セット数。種目名があり、入力のあるセットが1つ以上ある種目だけを数え、
// 空の入力行は数えない。同じ種目は1回だけ数える。
// 「ストレッチ」「会話」は筋トレ種目ではないため数えない（isNonSetActivityを渡す）
export function calculateDailyStats(
  exercises: {
    exerciseName: string;
    sets: { weight: string; reps: string; memo?: string; stackWeight?: string }[];
  }[],
  isNonSetActivity: (name: string) => boolean
): DailyTrainingStats {
  const names = new Set<string>();
  let setCount = 0;

  for (const exercise of exercises) {
    const name = exercise.exerciseName.trim();
    if (!name || isNonSetActivity(name)) {
      continue;
    }
    const filledSets = exercise.sets.filter(
      (set) =>
        set.weight.trim() ||
        set.reps.trim() ||
        set.memo?.trim() ||
        set.stackWeight?.trim()
    );
    if (filledSets.length > 0) {
      names.add(name);
      setCount += filledSets.length;
    }
  }

  return { exerciseCount: names.size, setCount };
}
