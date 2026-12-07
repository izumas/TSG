// トレーニング記録の入力途中データを、ブラウザ内（localStorage）に一時保存するための処理。
// Supabaseへは一切保存しない、ブラウザ側だけの下書き機能。
import type { AssistBodyWeightSource } from "@/lib/assistChinning";

export type TrainingSessionDraftSet = {
  weight: string;
  reps: string;
  // 「完了」ボタンは2026-10-10に廃止したため保存しない
  // （以前の下書きに残っている値は読み込み時に無視される）。
  // セットごとのメモ。メモ欄の追加前に保存された下書きには無いため省略可
  memo?: string;
  // アシストチンニングのスタック重量。機能の追加前の下書きには無いため省略可
  stackWeight?: string;
  // 保存済みの自重のセットで使った換算重量。機能の追加前の下書きには無いため省略可
  savedBodyweightKg?: string;
};

export type TrainingSessionDraftExercise = {
  // 日付まとめ編集画面用：この種目が属する記録（training_sessions.id）。
  // 新規作成画面の下書きや、以前の下書きには無いため省略可
  sessionId?: string;
  exerciseName: string;
  bodyPart: string;
  note: string;
  // アシストチンニングの体重とその出どころ。機能の追加前の下書きには無いため省略可
  assistBodyWeight?: string;
  assistBodyWeightSource?: AssistBodyWeightSource;
  sets: TrainingSessionDraftSet[];
};

export type TrainingSessionDraft = {
  trainingDate: string;
  sessionNotes: string;
  exercises: TrainingSessionDraftExercise[];
  // 編集画面用：下書きを保存した時点でSupabaseにあった内容の指紋（比較用）。
  // 新規作成画面の下書きでは使用しない。
  baselineSnapshot?: string;
};

const NEW_DRAFT_PREFIX = "tsg:training-draft:new:";
const EDIT_DRAFT_PREFIX = "tsg:training-draft:edit:";

// 会員ごとに分ける（新規作成画面用）
export function getNewDraftKey(memberId: string): string {
  return `${NEW_DRAFT_PREFIX}${memberId}`;
}

// トレーニング記録（セッション）ごとに分ける（編集画面用）
export function getEditDraftKey(sessionId: string): string {
  return `${EDIT_DRAFT_PREFIX}${sessionId}`;
}

export function loadDraft(key: string): TrainingSessionDraft | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as TrainingSessionDraft;
  } catch {
    return null;
  }
}

export function saveDraft(key: string, draft: TrainingSessionDraft): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // 一時保存に失敗しても入力操作自体は継続できるよう、エラーは無視する
  }
}

export function clearDraft(key: string): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.removeItem(key);
  } catch {
    // 削除に失敗しても致命的ではないため無視する
  }
}

// 編集画面で「今Supabaseにある内容」の指紋を作る。
// 下書きに保存された指紋と一致する場合だけ、その下書きを安全に復元してよいと判断する
// （一致しない＝下書き作成後にSupabase側の内容が変わった可能性があるため、復元しない）。
export function computeBaselineSnapshot(
  trainingDate: string,
  sessionNotes: string,
  exercises: {
    exerciseName: string;
    note: string;
    assistBodyWeight?: string;
    sets: {
      weight: string;
      reps: string;
      memo: string;
      stackWeight?: string;
      savedBodyweightKg?: string;
    }[];
  }[]
): string {
  return JSON.stringify({
    trainingDate,
    sessionNotes,
    exercises: exercises.map((ex) => ({
      exerciseName: ex.exerciseName,
      note: ex.note,
      // アシストチンニングの値は入力があるときだけ含める（ほかの種目の指紋は今までと同じ）
      assistBodyWeight: ex.assistBodyWeight || undefined,
      sets: ex.sets.map((s) => ({
        weight: s.weight,
        reps: s.reps,
        memo: s.memo,
        stackWeight: s.stackWeight || undefined,
        savedBodyweightKg: s.savedBodyweightKg || undefined,
      })),
    })),
  });
}
