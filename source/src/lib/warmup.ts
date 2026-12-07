// 「ウォームアップ」専用の入力（124章）。バランスボールを使う高齢会員向けの5種目を、1つの記録としてまとめて入力する。
//
// 保存形式（既存の表をそのまま使い、DBは変更しない）：
// ・training_session_exercises：種目名「ウォームアップ」の1行（「ストレッチ」「会話」と同じく、部位名＝種目名の特別枠。
//   種目一覧 gym_exercise_catalog には登録しない）
// ・training_sets：5種目のうち回数を入れたものだけ。set_number が種目の番号（1＝尻前後 … 5＝尻ジャンプ）、
//   reps が回数、weight は空欄（重量は扱わない＝総トレーニング重量に入らない）
//
// テストから直接読み込むため、このファイルは他のファイルを読み込まない

export const WARMUP_ACTIVITY_NAME = "ウォームアップ";

// 表示順＝set_number の順（並びを変えると保存済みの記録の読み方が変わるため、後ろに足すだけにする）
export const WARMUP_ITEMS = [
  { name: "尻前後", defaultReps: 10 },
  { name: "尻左右", defaultReps: 10 },
  { name: "尻左回転", defaultReps: 5 },
  { name: "尻右回転", defaultReps: 5 },
  { name: "尻ジャンプ", defaultReps: 20 },
] as const;

export function isWarmupActivity(name: string): boolean {
  return name.trim() === WARMUP_ACTIVITY_NAME;
}

// 入力画面の種目のタイトル・保存済みの記録・履歴での表示名（125章）。
// 保存する種目名と部位ボタンの名前は「ウォームアップ」のまま（識別のための値は変えない）
export const WARMUP_DISPLAY_NAME = "バランスボールウォームアップ";

// 種目名を画面に出すときの名前。ウォームアップだけ表示名に置き換え、ほかの種目はそのまま
export function exerciseDisplayName(name: string): string {
  return isWarmupActivity(name) ? WARMUP_DISPLAY_NAME : name;
}

// set_number（1から）に対応する種目名。範囲外は null
export function warmupItemName(setNumber: number): string | null {
  return WARMUP_ITEMS[setNumber - 1]?.name ?? null;
}

// 新しく「ウォームアップ」を追加したときの回数（初期値）。5種目ぶん、上から順に
export function defaultWarmupReps(): string[] {
  return WARMUP_ITEMS.map((item) => String(item.defaultReps));
}

// 保存済みのセットから、5種目それぞれの回数を取り出す（記録の無い種目は空欄）
export function warmupRepsFromSavedSets(
  sets: { set_number: number; reps: number }[]
): string[] {
  return WARMUP_ITEMS.map((_, index) => {
    const saved = sets.find((set) => set.set_number === index + 1);
    return saved ? String(saved.reps) : "";
  });
}

// 保存する行（回数が空欄の種目は保存しない）。set_number は種目の番号のまま（詰めない）
export function warmupSetsToSave(
  reps: string[]
  // 型は通常のセットの保存行と同じにそろえる（同じ insert に渡すため）。値は常に空欄
): { set_number: number; reps: number; weight: number | null; memo: string | null }[] {
  return WARMUP_ITEMS.flatMap((_, index) => {
    const value = (reps[index] ?? "").trim();
    return value
      ? [{ set_number: index + 1, reps: Number(value), weight: null, memo: null }]
      : [];
  });
}

// 保存を止める理由（問題が無ければ null）
export function getWarmupSaveProblem(reps: string[]): string | null {
  const filled = reps.map((value) => value.trim()).filter(Boolean);
  if (filled.length === 0) {
    return `「${WARMUP_DISPLAY_NAME}」の回数を1つ以上入力してください。`;
  }
  if (filled.some((value) => !/^\d+$/.test(value))) {
    return `「${WARMUP_DISPLAY_NAME}」の回数は0以上の整数で入力してください。`;
  }
  return null;
}
