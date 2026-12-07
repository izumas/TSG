// 種目ごとの前回の記録（その会員が最後にその種目を行った日）を、取得した行から選ぶ（PROJECT_STATUS.md 117章）。
// 取得（Supabaseへの問い合わせ）は trainingSessionHistory.ts の getPreviousExerciseRecord が行う。
// ※ テスト（node --test）から直接読み込めるよう、他のファイルを import しない

export type PreviousExerciseSet = {
  setNumber: number;
  weight: number | null;
  reps: number;
  // アシストチンニングのスタック重量（ほかの種目は空欄）
  stackWeight: number | null;
  // 自重のセットか（重量は空欄で、換算用の数値は表示もコピーもしない）
  isBodyweight: boolean;
  // セットの備考（training_sets.memo）。表示だけで、コピーはしない
  memo: string | null;
};

export type PreviousExerciseRecord = {
  trainingDate: string;
  sets: PreviousExerciseSet[];
};

export type PreviousExerciseRow = {
  session_id: string;
  training_sessions: { member_id?: string; training_date: string } | null;
  training_sets: {
    set_number: number;
    weight: number | null;
    reps: number;
    // SQL（migrate_assist_chinning.sql）の実行前は列が無い
    assist_stack_weight?: number | null;
    bodyweight_conversion_kg?: number | null;
    memo?: string | null;
  }[];
};

// 取得した行のうち、この会員の・除外するセッション以外の、最も新しい日付の1件を前回とする。
// セットは保存された番号（set_number）の順。該当が無ければ null
export function pickPreviousExerciseRecord(
  rows: PreviousExerciseRow[],
  memberId: string,
  excludeSessionId?: string
): PreviousExerciseRecord | null {
  const candidates = rows.filter(
    (row) =>
      row.training_sessions &&
      // 念のため、他の会員の行が混ざっても使わない（問い合わせとRLSでも会員を絞っている）
      (row.training_sessions.member_id === undefined ||
        row.training_sessions.member_id === memberId) &&
      row.session_id !== excludeSessionId
  );
  if (candidates.length === 0) {
    return null;
  }

  // 日付の新しい順（同じ日付は取得した順のまま）
  const latest = [...candidates].sort((a, b) =>
    b.training_sessions!.training_date.localeCompare(a.training_sessions!.training_date)
  )[0];

  return {
    trainingDate: latest.training_sessions!.training_date,
    sets: [...latest.training_sets]
      .sort((a, b) => a.set_number - b.set_number)
      .map((s) => ({
        setNumber: s.set_number,
        weight: s.weight,
        reps: s.reps,
        stackWeight: s.assist_stack_weight ?? null,
        isBodyweight: s.bodyweight_conversion_kg !== null && s.bodyweight_conversion_kg !== undefined,
        memo: s.memo?.trim() ? s.memo : null,
      })),
  };
}
