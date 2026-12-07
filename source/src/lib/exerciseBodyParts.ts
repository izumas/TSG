import { BODY_PARTS } from "@/lib/trainingSessionHistory";

// 種目名 → その種目に登録されている部位（例：{"ベンチプレス": ["胸"]}）。
// 部位はトレーニング記録には保存されておらず、ジム共通の種目一覧
// （gym_exercise_catalog.body_part）に登録されている情報だけを使う（来店カレンダーの部位表示と同じ情報源）。
// マスターに無い種目は含めない＝ラベルを表示しない（推測はしない）
export type BodyPartsByExerciseName = Record<string, string[]>;

export function buildBodyPartsByExerciseName(
  rows: { exercise_name: string; body_part: string }[]
): BodyPartsByExerciseName {
  const sets = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!row.exercise_name || !row.body_part) {
      continue;
    }
    const set = sets.get(row.exercise_name) ?? new Set<string>();
    set.add(row.body_part);
    sets.set(row.exercise_name, set);
  }

  // 1つの種目が複数の部位に登録されている場合は、部位ボタンと同じ順番で並べる
  const order = (part: string) => {
    const index = (BODY_PARTS as readonly string[]).indexOf(part);
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };

  const result: BodyPartsByExerciseName = {};
  for (const [name, parts] of sets) {
    result[name] = Array.from(parts).sort((a, b) => order(a) - order(b));
  }
  return result;
}
