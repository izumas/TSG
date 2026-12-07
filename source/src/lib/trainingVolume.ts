// 重量・回数から、その場で計算する「総トレーニング重量」の計算処理。
// Supabaseには保存せず、表示のたびに計算するためだけの関数。

export function calculateSetVolume(
  weight: string | null | undefined,
  reps: string | null | undefined
): number {
  if (!weight || !reps) {
    return 0;
  }

  const w = Number(weight);
  const r = Number(reps);

  if (!Number.isFinite(w) || !Number.isFinite(r)) {
    return 0;
  }

  return w * r;
}

export function calculateExerciseVolume(
  sets: { weight: string; reps: string }[]
): number {
  return sets.reduce(
    (total, set) => total + calculateSetVolume(set.weight, set.reps),
    0
  );
}

export function calculateSessionVolume(
  exercises: { sets: { weight: string; reps: string }[] }[]
): number {
  return exercises.reduce(
    (total, exercise) => total + calculateExerciseVolume(exercise.sets),
    0
  );
}

export function formatVolume(value: number): string {
  return value.toLocaleString("ja-JP");
}

// 保存済みの重量・回数（数値）を、上記の計算処理が受け取れる文字列の形に変換する。
// 自重のセットは重量が空欄で、保存時の換算重量（bodyweight_conversion_kg）を重量として数える
export function toVolumeSets(
  sets: {
    weight: number | null;
    reps: number;
    bodyweight_conversion_kg?: number | null;
  }[]
): { weight: string; reps: string }[] {
  return sets.map((s) => {
    const weight = s.bodyweight_conversion_kg ?? s.weight;
    return {
      weight: weight !== null ? String(weight) : "",
      reps: String(s.reps),
    };
  });
}
