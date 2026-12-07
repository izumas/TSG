"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { generateId } from "@/lib/generateId";
import {
  SET_MEMO_MAX_LENGTH,
  isSetMemoTooLong,
  toSetMemoValue,
} from "@/lib/setMemo";
import { orderExercisesForDate } from "@/lib/trainingDayOrder";
import type { BodyPartsByExerciseName } from "@/lib/exerciseBodyParts";
import BodyPartLabel from "@/components/BodyPartLabel";
import {
  AssistBodyWeightSource,
  assistSetColumns,
  assistSetProblemMessage,
  calculateAssistedWeight,
  getAssistSetProblem,
  isAssistChinning,
  recalculateAssistSets,
  savedAssistBodyWeight,
} from "@/lib/assistChinning";
import { useAssistChinning } from "@/lib/useAssistChinning";
import {
  BODYWEIGHT_WEIGHT_LABEL,
  bodyweightSetColumns,
  calculateDailyStats,
  getBodyweightSaveProblem,
  isBodyweightSet,
  needsBodyweightConversion,
  toVolumeInputExercises,
  toVolumeInputSets,
} from "@/lib/bodyweightConversion";
import { useBodyweightConversion } from "@/lib/useBodyweightConversion";
import {
  defaultWarmupReps,
  exerciseDisplayName,
  getWarmupSaveProblem,
  isWarmupActivity,
  warmupRepsFromSavedSets,
  warmupSetsToSave,
} from "@/lib/warmup";
import { preventEnterSubmit } from "@/lib/preventEnterSubmit";
import {
  ensureVisitRecordForDate,
  isFixedNameActivity,
  isNonSetActivity,
  PreviousExerciseSet,
} from "@/lib/trainingSessionHistory";
import {
  clearDraft,
  computeBaselineSnapshot,
  getEditDraftKey,
  loadDraft,
  saveDraft,
} from "@/lib/trainingSessionDraft";
import {
  calculateExerciseVolume,
  calculateSessionVolume,
  formatVolume,
} from "@/lib/trainingVolume";
import BackToMemberListLink from "@/components/BackToMemberListLink";
import CopyFromPreviousSetButton from "@/components/CopyFromPreviousSetButton";
import AssistBodyWeightField from "@/components/AssistBodyWeightField";
import BodyweightNotice from "@/components/BodyweightNotice";
import BodyweightToggleButton from "@/components/BodyweightToggleButton";
import DailyTrainingSummary from "@/components/DailyTrainingSummary";
import AssistSetHeader, {
  ASSIST_SET_LAYOUT,
  assistGroupStyle,
} from "@/components/AssistSetHeader";
import ExerciseEntryFields from "@/components/ExerciseEntryFields";
import PreviousExerciseRecord from "@/components/PreviousExerciseRecord";
import PreviousSetHint from "@/components/PreviousSetHint";
import WarmupRepsFields from "@/components/WarmupRepsFields";

const supabase = createSupabaseBrowserClient();

type TrainingSet = {
  id: string;
  set_number: number;
  weight: number | null;
  reps: number;
  memo: string | null;
  // アシストチンニングの計算の根拠（ほかの種目は空欄。SQLの実行前は列が無い）
  assist_stack_weight?: number | null;
  assist_body_weight?: number | null;
  // 自重のセットで使った換算重量（通常のセットは空欄。SQLの実行前は列が無い）
  bodyweight_conversion_kg?: number | null;
};

type TrainingSessionExercise = {
  id: string;
  exercise_name: string;
  order_index: number;
  day_order: number | null;
  note: string | null;
  training_sets: TrainingSet[];
};

type TrainingSession = {
  id: string;
  training_date: string;
  notes: string | null;
  training_session_exercises: TrainingSessionExercise[];
};

type SetInput = {
  key: string;
  weight: string;
  reps: string;
  // セットごとの自由入力メモ（training_sets.memo。最大10文字・任意・会員にも表示）
  memo: string;
  // 保存済みのメモ（読み込んだときの値）。この画面で追加したセットは無し。
  // メモを変更していなければ、10文字を超える古いメモも切り捨てずにそのまま保存し直すために使う
  savedMemo?: string | null;
  // アシストチンニングのスタック重量（ほかの種目は常に空欄）
  stackWeight: string;
  // 保存済みの自重のセットで使った換算重量（これがあるセットは、会員の今の換算重量を使わない）
  savedBodyweightKg?: string;
};

type ExerciseInput = {
  key: string;
  // この種目が属する記録（training_sessions.id）。並べ替えても記録の移動・統合はしない。
  // この画面で新しく追加した種目は、いちばん古い記録（記録1）に属する
  sessionId: string;
  exerciseName: string;
  bodyPart: string;
  note: string;
  // アシストチンニングの計算に使う体重とその出どころ（ほかの種目では使わない）
  assistBodyWeight: string;
  assistBodyWeightSource: AssistBodyWeightSource;
  sets: SetInput[];
};

function newSet(): SetInput {
  return { key: generateId(), weight: "", reps: "", memo: "", stackWeight: "" };
}

// 新規作成画面と同じく、新しく追加した種目・選び直した種目には最初から5セット分の入力欄を用意する。
// 保存済みの種目は、保存されているセット数のまま表示する（toInitialExercises）。
// 使わなかった（重量・回数・メモがすべて空欄の）セットは保存しない（handleSubmit参照）
const DEFAULT_SET_COUNT = 5;

function newSets(): SetInput[] {
  return Array.from({ length: DEFAULT_SET_COUNT }, () => newSet());
}

// 「ウォームアップ」の5種目の回数欄。並び順が種目の番号（warmup.ts の WARMUP_ITEMS）。
// 新しく選んだときは初期値、保存済みの記録は保存された回数（記録の無い種目は空欄）
function newWarmupSets(reps: string[] = defaultWarmupReps()): SetInput[] {
  return reps.map((value) => ({ ...newSet(), reps: value }));
}

// セット数が5未満の場合、末尾に空欄のセットを足して5セット分にそろえる
function padSets(sets: SetInput[]): SetInput[] {
  const missing = DEFAULT_SET_COUNT - sets.length;
  return missing > 0
    ? [...sets, ...Array.from({ length: missing }, () => newSet())]
    : sets;
}

// 保存済みのメモをこの画面で変更していないか（変更していなければ元の値のまま保存し直す）
function isSavedMemoUnchanged(set: SetInput): boolean {
  return (
    set.savedMemo !== undefined &&
    set.savedMemo !== null &&
    set.memo === set.savedMemo
  );
}

// 重量・回数・メモがすべて未入力のセット（使わなかった入力欄）。
// メモだけ入力したセットは空欄扱いにせず、回数の入力漏れとして知らせる（メモが黙って消えないように）
function isEmptySet(set: SetInput): boolean {
  return (
    !set.weight.trim() &&
    !set.reps.trim() &&
    !set.memo.trim() &&
    !set.stackWeight.trim()
  );
}

function newExercise(sessionId: string): ExerciseInput {
  return {
    key: generateId(),
    sessionId,
    exerciseName: "",
    bodyPart: "",
    note: "",
    assistBodyWeight: "",
    assistBodyWeightSource: "auto",
    sets: newSets(),
  };
}

// その日付の全記録の種目を、一覧画面と同じ並び順（orderExercisesForDate）で1つの一覧にする
function toInitialExercises(sessions: TrainingSession[]): ExerciseInput[] {
  const ordered = orderExercisesForDate(sessions);

  if (ordered.length === 0) {
    return [newExercise(sessions[0].id)];
  }

  return ordered.map(({ sessionId, exercise: ex }) => {
    // 計算の根拠が保存されていれば、その体重を使う（後から測定値が変わっても記録は変わらない）
    const savedBodyWeight = savedAssistBodyWeight(ex.training_sets);

    // 「ウォームアップ」は、set_number（種目の番号）ごとの回数を5行の欄に戻す
    if (isWarmupActivity(ex.exercise_name)) {
      return {
        key: generateId(),
        sessionId,
        exerciseName: ex.exercise_name,
        bodyPart: "",
        note: ex.note ?? "",
        assistBodyWeight: "",
        assistBodyWeightSource: "auto" as const,
        sets: newWarmupSets(warmupRepsFromSavedSets(ex.training_sets)),
      };
    }

    return {
      key: generateId(),
      sessionId,
      exerciseName: ex.exercise_name,
      bodyPart: "",
      note: ex.note ?? "",
      assistBodyWeight: savedBodyWeight,
      assistBodyWeightSource: savedBodyWeight ? "saved" : "auto",
      sets: [...ex.training_sets]
        .sort((a, b) => a.set_number - b.set_number)
        .map((s) => ({
          key: generateId(),
          weight:
            s.bodyweight_conversion_kg !== null &&
            s.bodyweight_conversion_kg !== undefined
              ? BODYWEIGHT_WEIGHT_LABEL
              : s.weight !== null
                ? String(s.weight)
                : "",
          savedBodyweightKg:
            s.bodyweight_conversion_kg !== null &&
            s.bodyweight_conversion_kg !== undefined
              ? String(s.bodyweight_conversion_kg)
              : undefined,
          reps: String(s.reps),
          // メモ欄の追加前に保存されたセットはnull（＝空欄）
          memo: s.memo ?? "",
          savedMemo: s.memo,
          stackWeight:
            s.assist_stack_weight !== null && s.assist_stack_weight !== undefined
              ? String(s.assist_stack_weight)
              : "",
        })),
    };
  });
}

// 記録2以降の既存メモ（全体メモ・スタッフ専用メモ）を、編集できない形で表示する
function ReadOnlyEarlierNote({ label, text }: { label: string; text: string }) {
  return (
    <div
      style={{
        padding: "10px 12px",
        borderRadius: "10px",
        border: "1px solid #e5e7eb",
        backgroundColor: "#f9fafb",
        fontSize: "14px",
        color: "#444",
      }}
    >
      <div style={{ fontSize: "12px", fontWeight: "bold", color: "#666" }}>
        {label}
      </div>
      <div style={{ marginTop: "4px", whiteSpace: "pre-wrap" }}>{text}</div>
    </div>
  );
}

// 同じ日付のトレーニング記録（1件または複数件）を、1つの画面・1つの保存ボタンでまとめて編集する。
// ・全記録の種目を1つの一覧に並べ、記録をまたいで「↑」「↓」で並べ替えられる
// ・各種目は元の記録に属したまま（記録の移動・統合・削除はしない）。保存時に、その日の中での
//   順番をday_orderに、各記録の中での順番をorder_indexに書き込む
// ・全体メモ・スタッフ専用メモは、いちばん古い記録（記録1）のものだけを編集する。
//   記録2以降の既存メモは削除せずDBに残し、読むだけで表示する
export default function EditTrainingSessionForm({
  memberId,
  sessions,
  staffNotesBySessionId,
  bodyPartsByExerciseName,
}: {
  memberId: string;
  // 種目名 → 種目マスターに登録されている部位（種目名の横のラベル用。未登録の種目は含まれない）
  bodyPartsByExerciseName: BodyPartsByExerciseName;
  // その日付の全記録（作成した順＝古い順。1件以上）。sessions[0]が記録1
  sessions: TrainingSession[];
  // 記録ごとのスタッフ専用メモ（training_session_staff_notes）。編集画面はトレーナー専用のため、
  // 呼び出し元のpage.tsxでリダイレクト判定の後にだけ取得して渡される。
  // 読み込みに失敗した場合はnull（空欄で上書き保存しないよう入力欄を出さない）
  staffNotesBySessionId: Record<string, string | null> | null;
}) {
  const router = useRouter();
  // 記録1（全体メモ・スタッフ専用メモの編集先、新しく追加した種目の保存先）
  const primarySession = sessions[0];
  const otherSessions = sessions.slice(1);
  const staffNotesLoadFailed = staffNotesBySessionId === null;
  const initialStaffNotes = staffNotesBySessionId?.[primarySession.id] ?? null;
  // 下書きは、その日付の記録の組み合わせごとに分ける
  const draftKey = getEditDraftKey(
    `date:${sessions.map((session) => session.id).join(",")}`
  );

  // 初回表示（サーバー側の描画とクライアント側の最初の描画）を必ず一致させるため、
  // 初期状態は常にSupabaseから読み込んだ内容（sessions）だけから計算する。
  // ブラウザ内の下書き（localStorage）はサーバー側には存在しないため、
  // 初期状態の計算に使ってしまうとサーバーとクライアントの表示がズレて
  // Hydrationエラーの原因になる。下書きの復元はマウント後（クライアント側のみ）に行う。
  const [trainingDate, setTrainingDate] = useState(primarySession.training_date);
  const [sessionNotes, setSessionNotes] = useState(primarySession.notes ?? "");
  // スタッフ専用メモは会員の目に触れない内容のため、ブラウザ内の下書き（localStorage）には含めない
  const [staffNotes, setStaffNotes] = useState(initialStaffNotes ?? "");
  const [savedStaffNotes, setSavedStaffNotes] = useState(
    initialStaffNotes ?? ""
  );
  const [exercises, setExercises] = useState<ExerciseInput[]>(() =>
    toInitialExercises(sessions)
  );

  const {
    status: bodyweightStatus,
    lookupStatus: bodyweightLookupStatus,
    autoBodyweightKg,
  } = useBodyweightConversion(supabase, memberId, trainingDate);

  const { columnsStatus, bodyWeightLookup } = useAssistChinning({
    supabase,
    memberId,
    trainingDate,
    exercises,
    setExercises,
    // 読み込んだセットに新しい列があれば、確認を待たない。
    // この画面の保存は種目を入れ直すため、確認の失敗で計算の根拠を消さないようにする
    columnsKnownToExist: sessions.some((session) =>
      session.training_session_exercises.some((exercise) =>
        exercise.training_sets.some((set) => "assist_stack_weight" in set)
      )
    ),
  });

  // 下書き作成後にSupabase側の内容が変わっていないかを判定するための指紋。
  // sessionsの内容だけから計算するため、サーバー・クライアントで必ず同じ値になる。
  const [baseline] = useState(() =>
    computeBaselineSnapshot(
      primarySession.training_date,
      primarySession.notes ?? "",
      toInitialExercises(sessions)
    )
  );

  // 初回の自動保存（下書き復元前の内容での上書き）を1回だけ防ぐためのフラグ
  const skipNextAutosaveRef = useRef(true);

  // マウント後（クライアント側のみ）に、指紋が一致する下書きがあれば復元する。
  // setStateはPromiseのコールバック内で呼び出し、外部システム（localStorage）からの
  // 読み込み結果を反映する処理であることを明確にする。
  useEffect(() => {
    let cancelled = false;

    Promise.resolve().then(() => {
      if (cancelled) {
        return;
      }

      const draft = loadDraft(draftKey);

      if (draft && draft.baselineSnapshot === baseline) {
        setTrainingDate(draft.trainingDate);
        setSessionNotes(draft.sessionNotes);
        setExercises(
          draft.exercises.map((ex) => ({
            key: generateId(),
            // 下書きに記録の情報が無い・この日付の記録ではない場合は記録1に属させる
            sessionId:
              ex.sessionId && sessions.some((s) => s.id === ex.sessionId)
                ? ex.sessionId
                : primarySession.id,
            exerciseName: ex.exerciseName,
            bodyPart: ex.bodyPart,
            note: ex.note,
            assistBodyWeight: ex.assistBodyWeight ?? "",
            assistBodyWeightSource: ex.assistBodyWeightSource ?? "auto",
            sets: ex.sets.map((s) => ({
              key: generateId(),
              weight: s.weight,
              reps: s.reps,
              memo: s.memo ?? "",
              stackWeight: s.stackWeight ?? "",
              savedBodyweightKg: s.savedBodyweightKg,
            })),
          }))
        );
      } else if (draft) {
        // Supabase側の内容が下書き作成後に変わっている（＝古い下書き）ため破棄する
        clearDraft(draftKey);
      }
    });

    return () => {
      cancelled = true;
    };
    // sessions・primarySessionはこの画面を開いている間変わらない（サーバーから渡された値）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey, baseline]);

  const [saveState, setSaveState] = useState<
    "idle" | "saving" | "success" | "error"
  >("idle");
  const [statusMessage, setStatusMessage] = useState("");

  // 保存成功の表示は一定時間で消す（まとめ編集画面のようにその場に留まる場合に、
  // ボタンや表示が押せないまま固まって見えないようにするため）
  useEffect(() => {
    if (saveState !== "success") {
      return;
    }
    const timer = setTimeout(() => setSaveState("idle"), 3000);
    return () => clearTimeout(timer);
  }, [saveState]);

  // 入力内容が変わるたびに、ブラウザ内に一時保存する（Supabaseへは保存しない）
  useEffect(() => {
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      return;
    }

    saveDraft(draftKey, {
      trainingDate,
      sessionNotes,
      exercises: exercises.map((ex) => ({
        sessionId: ex.sessionId,
        exerciseName: ex.exerciseName,
        bodyPart: ex.bodyPart,
        note: ex.note,
        assistBodyWeight: ex.assistBodyWeight,
        assistBodyWeightSource: ex.assistBodyWeightSource,
        sets: ex.sets.map((s) => ({
          weight: s.weight,
          reps: s.reps,
          memo: s.memo,
          stackWeight: s.stackWeight,
          savedBodyweightKg: s.savedBodyweightKg,
        })),
      })),
      baselineSnapshot: baseline,
    });
  }, [draftKey, trainingDate, sessionNotes, exercises, baseline]);

  // この画面で追加した種目は記録1に属させる（並べ替えで表示位置は自由に変えられる）
  function addExercise() {
    setExercises((prev) => [...prev, newExercise(primarySession.id)]);
  }

  function removeExercise(exerciseKey: string) {
    setExercises((prev) => prev.filter((ex) => ex.key !== exerciseKey));
  }

  function updateExerciseNote(exerciseKey: string, value: string) {
    setExercises((prev) =>
      prev.map((ex) =>
        ex.key === exerciseKey ? { ...ex, note: value } : ex
      )
    );
  }

  // 種目の実施順を入れ替える（配列の並び順がそのまま保存時のorder_indexになる）
  function moveExercise(exerciseKey: string, direction: "up" | "down") {
    setExercises((prev) => {
      const index = prev.findIndex((ex) => ex.key === exerciseKey);
      if (index === -1) {
        return prev;
      }

      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= prev.length) {
        return prev;
      }

      const next = [...prev];
      [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
      return next;
    });
  }

  function updateExerciseName(exerciseKey: string, value: string) {
    setExercises((prev) =>
      prev.map((ex) =>
        // 種目を変えたら、前の種目のセット内容・メモは引き継がない
        ex.key === exerciseKey
          ? {
              ...ex,
              exerciseName: value,
              note: "",
              assistBodyWeight: "",
              assistBodyWeightSource: "auto",
              sets: newSets(),
            }
          : ex
      )
    );
  }

  // 「＋ 新しい種目を追加」で追加した種目を選ぶ。入力途中の内容を消さないよう、セット・メモはそのまま残す
  // （スタック重量と体重はアシストチンニングだけの値なので、別の種目には引き継がない）
  function selectAddedExercise(exerciseKey: string, value: string) {
    setExercises((prev) =>
      prev.map((ex) =>
        ex.key === exerciseKey
          ? {
              ...ex,
              exerciseName: value,
              assistBodyWeight: "",
              assistBodyWeightSource: "auto",
              sets: ex.sets.map((s) => ({ ...s, stackWeight: "" })),
            }
          : ex
      )
    );
  }

  // 重量を「自重」と数値入力で切り替える。数値に戻すと重量は空欄から入力し直す
  function toggleBodyweight(exerciseKey: string, setKey: string) {
    setExercises((prev) =>
      prev.map((ex) =>
        ex.key === exerciseKey
          ? {
              ...ex,
              sets: ex.sets.map((s) =>
                s.key === setKey
                  ? {
                      ...s,
                      weight: isBodyweightSet(s.weight)
                        ? ""
                        : BODYWEIGHT_WEIGHT_LABEL,
                      savedBodyweightKg: undefined,
                    }
                  : s
              ),
            }
          : ex
      )
    );
  }

  // 体重を画面で書き換えたら、スタック重量を入力したセットの重量を計算し直す
  function updateAssistBodyWeight(exerciseKey: string, value: string) {
    setExercises((prev) =>
      prev.map((ex) =>
        ex.key === exerciseKey
          ? {
              ...ex,
              assistBodyWeight: value,
              assistBodyWeightSource: "manual",
              sets: recalculateAssistSets(ex.sets, value),
            }
          : ex
      )
    );
  }

  function updateExerciseBodyPart(exerciseKey: string, value: string) {
    setExercises((prev) =>
      prev.map((ex) =>
        // 部位を変更したら、選択中の種目・セット内容・メモをすべて解除する
        // （部位と候補一覧と選択中の種目が食い違わないようにするため）。
        // 「ストレッチ」「会話」「ウォームアップ」は種目候補から選ばせず、部位名をそのまま種目名にする。
        // 「ウォームアップ」は5種目の回数欄に初期値を入れる
        ex.key === exerciseKey
          ? {
              ...ex,
              bodyPart: value,
              exerciseName: isFixedNameActivity(value) ? value : "",
              note: "",
              assistBodyWeight: "",
              assistBodyWeightSource: "auto",
              sets: isWarmupActivity(value) ? newWarmupSets() : newSets(),
            }
          : ex
      )
    );
  }

  function addSet(exerciseKey: string) {
    setExercises((prev) =>
      prev.map((ex) =>
        ex.key === exerciseKey ? { ...ex, sets: [...ex.sets, newSet()] } : ex
      )
    );
  }

  function removeSet(exerciseKey: string, setKey: string) {
    setExercises((prev) =>
      prev.map((ex) =>
        ex.key === exerciseKey
          ? { ...ex, sets: ex.sets.filter((s) => s.key !== setKey) }
          : ex
      )
    );
  }

  // 前回記録の各セットの重量・回数を、今回のセット欄にコピーする（ボタンを押したときだけ実行）
  function copySetsFromPrevious(
    exerciseKey: string,
    previousSets: PreviousExerciseSet[]
  ) {
    setExercises((prev) =>
      prev.map((ex) =>
        ex.key === exerciseKey
          ? {
              ...ex,
              // 前回が5セット未満の場合も、残りは空欄の入力欄として表示する（新規作成画面と同じ）
              sets: padSets(
                previousSets.map((s) => {
                  // アシストチンニングはスタック重量をコピーし、重量は今回の体重で計算し直す
                  const stackWeight =
                    isAssistChinning(ex.exerciseName) && s.stackWeight !== null
                      ? String(s.stackWeight)
                      : "";
                  return {
                    key: generateId(),
                    weight: stackWeight
                      ? calculateAssistedWeight(ex.assistBodyWeight, stackWeight)
                      : s.isBodyweight
                        ? BODYWEIGHT_WEIGHT_LABEL
                        : s.weight !== null
                          ? String(s.weight)
                          : "",
                    reps: String(s.reps),
                    // メモはその日ごとの内容のため、前回の記録からはコピーしない
                    memo: "",
                    stackWeight,
                  };
                })
              ),
            }
          : ex
      )
    );
  }

  function updateSet(
    exerciseKey: string,
    setKey: string,
    field: "weight" | "reps" | "memo" | "stackWeight",
    value: string
  ) {
    setExercises((prev) =>
      prev.map((ex) =>
        ex.key === exerciseKey
          ? {
              ...ex,
              sets: ex.sets.map((s) => {
                if (s.key !== setKey) {
                  return s;
                }
                // スタック重量を入力したら、重量（体重 − スタック重量）も計算する
                return field === "stackWeight"
                  ? {
                      ...s,
                      stackWeight: value,
                      weight: calculateAssistedWeight(ex.assistBodyWeight, value),
                    }
                  : { ...s, [field]: value };
              }),
            }
          : ex
      )
    );
  }

  // 直前のセットの「重量」「回数」「メモ」「スタック重量」のうち1項目だけを、このセットにコピーする（↓ボタン）。
  // ほかの項目には触れない（スタック重量だけは、重量も計算し直す）。コピー後の内容は自由に書き換えられる。
  // 直前のセットのその項目が空欄の場合は何もしない
  function copyFromPreviousSet(
    exerciseKey: string,
    setIndex: number,
    field: "weight" | "reps" | "memo" | "stackWeight"
  ) {
    setExercises((prev) =>
      prev.map((ex) => {
        if (ex.key !== exerciseKey || setIndex < 1) {
          return ex;
        }
        const source = ex.sets[setIndex - 1];
        if (!source || !source[field].trim()) {
          return ex;
        }
        return {
          ...ex,
          sets: ex.sets.map((s, i) => {
            if (i !== setIndex) {
              return s;
            }
            return field === "stackWeight"
              ? {
                  ...s,
                  stackWeight: source.stackWeight,
                  weight: calculateAssistedWeight(
                    ex.assistBodyWeight,
                    source.stackWeight
                  ),
                }
              : field === "weight"
                ? {
                    ...s,
                    weight: source.weight,
                    savedBodyweightKg: source.savedBodyweightKg,
                  }
                : { ...s, [field]: source[field] };
          }),
        };
      })
    );
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!trainingDate) {
      setSaveState("error");
      setStatusMessage("日付を入力してください。");
      return;
    }

    if (exercises.length === 0) {
      setSaveState("error");
      setStatusMessage("少なくとも1つの種目を追加してください。");
      return;
    }

    for (const ex of exercises) {
      if (!ex.exerciseName.trim()) {
        setSaveState("error");
        setStatusMessage("種目名を入力してください。");
        return;
      }
      // 「ウォームアップ」は5種目の回数だけを確かめる（重量・セットの確認は無い）
      if (isWarmupActivity(ex.exerciseName)) {
        const warmupProblem = getWarmupSaveProblem(ex.sets.map((s) => s.reps));
        if (warmupProblem) {
          setSaveState("error");
          setStatusMessage(warmupProblem);
          return;
        }
        continue;
      }
      // 「ストレッチ」「会話」は重量・回数・セットの入力自体が無いため、
      // 以降のセット関連チェックは行わない
      if (isNonSetActivity(ex.exerciseName)) {
        continue;
      }
      // 重量・回数・メモがすべて空欄のセットは「使わなかった入力欄」として保存対象から外す。
      // 何か入力されているセットは、従来どおり回数必須・数値チェックを行う
      const filledSets = ex.sets.filter((s) => !isEmptySet(s));
      if (filledSets.length === 0) {
        setSaveState("error");
        setStatusMessage(
          `「${ex.exerciseName}」に少なくとも1セット入力してください。`
        );
        return;
      }
      if (isAssistChinning(ex.exerciseName)) {
        if (columnsStatus === "checking" || columnsStatus === "failed") {
          setSaveState("error");
          setStatusMessage(
            "スタック重量の準備を確認できていません。少し待ってから保存するか、画面を再読み込みしてください。"
          );
          return;
        }
        if (columnsStatus === "ready") {
          if (
            ex.assistBodyWeightSource === "auto" &&
            bodyWeightLookup.status === "loading"
          ) {
            setSaveState("error");
            setStatusMessage(
              "体重の測定値を確認しています。少し待ってからもう一度保存してください。"
            );
            return;
          }
          for (const s of filledSets) {
            const problem = getAssistSetProblem(
              ex.assistBodyWeight,
              s.stackWeight
            );
            if (problem) {
              setSaveState("error");
              setStatusMessage(assistSetProblemMessage(problem));
              return;
            }
          }
        }
      }
      for (const s of filledSets) {
        if (!s.reps) {
          setSaveState("error");
          setStatusMessage(`「${ex.exerciseName}」の回数を入力してください。`);
          return;
        }
        if (Number.isNaN(Number(s.reps))) {
          setSaveState("error");
          setStatusMessage(
            `「${ex.exerciseName}」の回数は数値で入力してください。`
          );
          return;
        }
        if (
          s.weight !== "" &&
          !isBodyweightSet(s.weight) &&
          Number.isNaN(Number(s.weight))
        ) {
          setSaveState("error");
          setStatusMessage(
            `「${ex.exerciseName}」の重量は数値で入力してください。`
          );
          return;
        }
        // 新しく入力・変更したメモだけ文字数を確認する（変更していない古いメモはそのまま残す）
        if (!isSavedMemoUnchanged(s) && isSetMemoTooLong(s.memo)) {
          setSaveState("error");
          setStatusMessage(
            `「${ex.exerciseName}」のセットメモは${SET_MEMO_MAX_LENGTH}文字以内で入力してください。`
          );
          return;
        }
      }
    }

    const bodyweightProblem = getBodyweightSaveProblem(
      exercises,
      autoBodyweightKg,
      bodyweightStatus,
      bodyweightLookupStatus
    );
    if (bodyweightProblem) {
      setSaveState("error");
      setStatusMessage(bodyweightProblem);
      return;
    }

    setSaveState("saving");
    setStatusMessage("");

    try {
      // 1. 各記録の日付を更新する（全体メモは記録1のものだけを編集する。
      //    記録2以降の全体メモは更新対象に含めず、既存の内容をそのまま残す）
      for (const session of sessions) {
        const { error: sessionError } = await supabase
          .from("training_sessions")
          .update(
            session.id === primarySession.id
              ? { training_date: trainingDate, notes: sessionNotes || null }
              : { training_date: trainingDate }
          )
          .eq("id", session.id);

        if (sessionError) {
          throw sessionError;
        }
      }

      // 画面上の並び順（＝その日の中での順番）を種目ごとに記録しておく。
      // 万一この日付の記録ではない記録が付いていた場合は、記録1に属させる（種目が消えないように）
      const orderedExercises = exercises.map((exercise, dayOrder) => ({
        exercise,
        dayOrder,
        sessionId: sessions.some((s) => s.id === exercise.sessionId)
          ? exercise.sessionId
          : primarySession.id,
      }));

      // 2. 記録ごとに、その記録に属する種目を入れ直す（従来どおりの保存方法）。
      //    order_index＝その記録の中での順番、day_order＝その日の全記録をまたいだ順番
      for (const session of sessions) {
        const { error: deleteError } = await supabase
          .from("training_session_exercises")
          .delete()
          .eq("session_id", session.id);

        if (deleteError) {
          throw deleteError;
        }

        const sessionExercises = orderedExercises.filter(
          (item) => item.sessionId === session.id
        );

        for (let i = 0; i < sessionExercises.length; i++) {
          const { exercise, dayOrder } = sessionExercises[i];

          const { data: exerciseRow, error: exerciseError } = await supabase
            .from("training_session_exercises")
            .insert({
              session_id: session.id,
              exercise_name: exercise.exerciseName,
              order_index: i,
              day_order: dayOrder,
              note: exercise.note || null,
            })
            .select()
            .single();

          if (exerciseError || !exerciseRow) {
            throw exerciseError ?? new Error("種目の保存に失敗しました。");
          }

          // 「ストレッチ」「会話」は重量・回数の入力が無いため、DBのNOT NULL制約を
          // 満たすためだけのプレースホルダー（1セット・回数0・重量null）を保存する
          // 「ウォームアップ」は回数を入れた種目だけを、種目の番号（set_number）のまま保存する（重量は空欄）
          const setsToInsert = isWarmupActivity(exercise.exerciseName)
            ? warmupSetsToSave(exercise.sets.map((set) => set.reps)).map(
                (set) => ({ exercise_id: exerciseRow.id, ...set })
              )
            : isNonSetActivity(exercise.exerciseName)
            ? [
                {
                  exercise_id: exerciseRow.id,
                  set_number: 1,
                  weight: null,
                  reps: 0,
                  memo: null,
                },
              ]
            : // 空欄のセットは除き、入力されたセットだけを1から順に番号を振って保存する
              exercise.sets
                .filter((set) => !isEmptySet(set))
                .map((set, setIndex) => ({
                exercise_id: exerciseRow.id,
                set_number: setIndex + 1,
                weight:
                set.weight && !isBodyweightSet(set.weight)
                  ? Number(set.weight)
                  : null,
              // 自重のセットだけ、使った換算重量を残す（通常のセットには列を送らない）
              ...bodyweightSetColumns(set, autoBodyweightKg),
                reps: Number(set.reps),
                // 変更していない保存済みのメモは元の値のまま（10文字を超えていても切り捨てない）
                memo: isSavedMemoUnchanged(set)
                  ? (set.savedMemo ?? null)
                  : toSetMemoValue(set.memo),
                // アシストチンニング以外の種目では、新しい列を送らない
                ...assistSetColumns(
                  isAssistChinning(exercise.exerciseName) &&
                    columnsStatus === "ready",
                  exercise.assistBodyWeight,
                  set.stackWeight
                ),
              }));

          const { error: setsError } = await supabase
            .from("training_sets")
            .insert(setsToInsert);

          if (setsError) {
            throw setsError;
          }

          // 種目はジム共通の種目一覧（種目一覧管理画面）から選ぶため、保存時に種目一覧へは追加しない
        }
      }

      await ensureVisitRecordForDate(supabase, memberId, trainingDate);

      // スタッフ専用メモは内容が変わった場合だけ保存する（一覧画面のメモ欄・member_staff_notesと同じく、
      // 無ければINSERT・あればUPDATE。空欄にした場合は行を残してnotesをnullにする）
      let staffNoteFailed = false;
      if (!staffNotesLoadFailed && staffNotes !== savedStaffNotes) {
        const { error: staffNoteError } = await supabase
          .from("training_session_staff_notes")
          .upsert(
            {
              // スタッフ専用メモは記録1にだけ保存する（記録2以降の既存メモには触れない）
              session_id: primarySession.id,
              notes: staffNotes || null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "session_id" }
          );

        if (staffNoteError) {
          console.error(staffNoteError);
          staffNoteFailed = true;
        } else {
          setSavedStaffNotes(staffNotes);
        }
      }

      clearDraft(draftKey);
      router.refresh();

      // 記録自体は保存済み。編集の保存は何度行っても記録が増えないため、
      // その場に留まってもう一度保存してもらう
      if (staffNoteFailed) {
        setSaveState("error");
        setStatusMessage(
          "トレーニング記録は保存しましたが、スタッフ専用メモを保存できませんでした。もう一度保存してください。"
        );
        return;
      }

      setSaveState("success");

      // 保存できたことが分かるように少し表示してから一覧画面へ戻る
      setTimeout(() => {
        router.push(`/members/${memberId}/training-sessions`);
      }, 800);
    } catch (err) {
      console.error(err);
      setSaveState("error");
      setStatusMessage("保存できませんでした。もう一度お試しください");
    }
  }

  // その日付の全記録の種目をまとめた総重量
  // 「ウォームアップ」は重量が空欄のため総重量に入らない（0kg）。実施種目数・セット数には含める
  const sessionVolume = calculateSessionVolume(
    toVolumeInputExercises(exercises, autoBodyweightKg)
  );
  const dailyStats = calculateDailyStats(exercises, isNonSetActivity);

  // 部位・種目の選択欄を開いている種目（表示の切り替えだけ。保存内容には関係しない）。
  // 種目が決まっている種目は閉じた状態で表示し、縦に長くならないようにする
  const [openSelectorKeys, setOpenSelectorKeys] = useState<Set<string>>(
    () => new Set()
  );

  function toggleSelector(exerciseKey: string) {
    setOpenSelectorKeys((prev) => {
      const next = new Set(prev);
      if (next.has(exerciseKey)) {
        next.delete(exerciseKey);
      } else {
        next.add(exerciseKey);
      }
      return next;
    });
  }

  // iPadで指導中に使いやすいよう、入力欄・ボタン・余白を小さめにそろえる（見た目だけの指定）。
  // 文字は16px（iPadで入力時に画面が拡大されないため）
  const smallInputStyle = {
    height: "36px",
    padding: "0 8px",
    fontSize: "16px",
    borderRadius: "8px",
    border: "1px solid #ddd",
    boxSizing: "border-box",
  } as const;
  const smallButtonStyle = {
    height: "36px",
    padding: "0 10px",
    fontSize: "14px",
    borderRadius: "8px",
    border: "1px solid #ddd",
    background: "white",
    cursor: "pointer",
  } as const;
  const sectionLabelStyle = {
    fontSize: "13px",
    color: "#555",
    fontWeight: "bold",
  } as const;
  const textareaStyle = {
    display: "block",
    width: "100%",
    marginTop: "4px",
    padding: "6px 8px",
    fontSize: "16px",
    borderRadius: "8px",
    border: "1px solid #ddd",
    boxSizing: "border-box",
  } as const;

  return (
    <main
      style={{
        minHeight: "100vh",
        padding: "16px 12px",
        backgroundColor: "#f2efe9",
        fontFamily: "var(--font-app-sans)",
      }}
    >
      <div
        style={{
          maxWidth: "900px",
          margin: "0 auto",
          backgroundColor: "white",
          padding: "16px",
          borderRadius: "16px",
          boxShadow: "0 4px 20px rgba(0,0,0,0.08)",
        }}
      >
        <a
          href={`/members/${memberId}/training-sessions`}
          style={{ textDecoration: "none" }}
        >
          ← トレーニング記録へ戻る
        </a>
        {/* この画面はトレーナー専用（date/[date]/edit/page.tsxでリダイレクト済み） */}
        <BackToMemberListLink />

        <h1 style={{ marginTop: "8px", marginBottom: 0, fontSize: "20px" }}>
          {primarySession.training_date} のトレーニング記録の編集
        </h1>
        {otherSessions.length > 0 && (
          <p style={{ margin: "4px 0 0", color: "#666", fontSize: "13px" }}>
            この日付の{sessions.length}
            件の記録の種目をまとめて表示しています。「↑」「↓」で記録をまたいで並べ替えられ、保存すると並び順も保存されます。
          </p>
        )}

        {saveState === "success" && (
          <div
            style={{
              marginTop: "10px",
              padding: "8px 12px",
              borderRadius: "8px",
              backgroundColor: "#f0fdf4",
              border: "1px solid #86efac",
              color: "#16a34a",
              fontWeight: "bold",
              fontSize: "15px",
            }}
          >
            ✓ 保存しました
          </div>
        )}

        {saveState === "error" && statusMessage && (
          <div
            style={{
              marginTop: "10px",
              padding: "8px 12px",
              borderRadius: "8px",
              backgroundColor: "#fef2f2",
              border: "1px solid #fecaca",
              color: "#dc2626",
              fontWeight: "bold",
              fontSize: "15px",
            }}
          >
            {statusMessage}
          </div>
        )}

        {/* 入力欄でEnterを押しても保存しない（保存は「保存」ボタンだけ）。
            重量・回数・備考の欄はカーソルを自動で移さず、次の欄はタップして選ぶ */}
        <form
          onSubmit={handleSubmit}
          onKeyDown={preventEnterSubmit}
          style={{ display: "grid", gap: "10px", marginTop: "12px" }}
        >
          {/* 日付と本日の総トレーニング重量を1行に */}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "flex-end",
              gap: "12px",
            }}
          >
            <label style={sectionLabelStyle}>
              日付
              <input
                type="date"
                value={trainingDate}
                onChange={(e) => setTrainingDate(e.target.value)}
                style={{
                  ...smallInputStyle,
                  display: "block",
                  marginTop: "4px",
                  width: "11rem",
                }}
              />
            </label>

            <div style={{ flex: "1 1 220px" }}>
              <DailyTrainingSummary volume={sessionVolume} stats={dailyStats} />
            </div>

            <BodyweightNotice
              status={bodyweightStatus}
              lookupStatus={bodyweightLookupStatus}
              needsConversion={needsBodyweightConversion(
                exercises,
                autoBodyweightKg
              )}
            />
          </div>

          {/* 全体メモとスタッフ専用メモを横に並べる（狭い画面では縦に折り返す） */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: "10px",
            }}
          >
            <div>
              <label style={sectionLabelStyle}>
                全体メモ
                <textarea
                  value={sessionNotes}
                  onChange={(e) => setSessionNotes(e.target.value)}
                  rows={2}
                  style={textareaStyle}
                />
              </label>

              {/* 記録2以降の既存の全体メモ：削除せずDBに残し、読むだけで表示する */}
              {otherSessions.map((session, index) =>
                session.notes && session.notes.trim() ? (
                  <div key={session.id} style={{ marginTop: "6px" }}>
                    <ReadOnlyEarlierNote
                      label={`以前の全体メモ（記録${index + 2}・読むだけ）`}
                      text={session.notes}
                    />
                  </div>
                ) : null
              )}
            </div>

            <div>
              <label style={sectionLabelStyle}>
                スタッフ専用メモ
                <span
                  style={{
                    marginLeft: "6px",
                    fontSize: "12px",
                    fontWeight: "normal",
                    color: "#b91c1c",
                  }}
                >
                  ※会員本人には表示されません
                </span>
                {staffNotesLoadFailed ? (
                  <span
                    style={{
                      display: "block",
                      marginTop: "4px",
                      fontSize: "14px",
                      fontWeight: "normal",
                      color: "#dc2626",
                    }}
                  >
                    スタッフ専用メモを読み込めませんでした。時間をおいて再度お試しください。
                  </span>
                ) : (
                  <textarea
                    value={staffNotes}
                    onChange={(e) => setStaffNotes(e.target.value)}
                    rows={2}
                    style={textareaStyle}
                  />
                )}
              </label>

              {/* 記録2以降の既存のスタッフ専用メモ：削除せずDBに残し、読むだけで表示する */}
              {!staffNotesLoadFailed &&
                otherSessions.map((session, index) => {
                  const note = staffNotesBySessionId?.[session.id];
                  return note && note.trim() ? (
                    <div key={session.id} style={{ marginTop: "6px" }}>
                      <ReadOnlyEarlierNote
                        label={`以前のスタッフ専用メモ（記録${index + 2}・読むだけ）`}
                        text={note}
                      />
                    </div>
                  ) : null;
                })}
            </div>
          </div>

          <div>
            {exercises.map((exercise, exerciseIndex) => {
              const isFirst = exerciseIndex === 0;
              const isLast = exerciseIndex === exercises.length - 1;
              // 種目が未選択の種目は、選択欄を最初から開いておく
              const selectorOpen =
                !exercise.exerciseName || openSelectorKeys.has(exercise.key);
              const isAssist = isAssistChinning(exercise.exerciseName);
              // スタック重量の入力欄は、DBに列があるアシストチンニングだけに出す
              const showStackWeight = isAssist && columnsStatus === "ready";

              return (
                <div
                  key={exercise.key}
                  style={{
                    border: "1px solid #ddd",
                    borderLeft: "5px solid #2563eb",
                    borderRadius: "12px",
                    padding: "10px 12px",
                    marginBottom: "10px",
                    backgroundColor: "#fafbff",
                  }}
                >
                  {/* 種目名と「↑」「↓」・部位/種目の変更・削除を同じ行に */}
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      gap: "8px",
                    }}
                  >
                    <span
                      style={{ fontSize: "12px", color: "#666", fontWeight: "bold" }}
                    >
                      種目{exerciseIndex + 1}
                    </span>
                    <span
                      style={{
                        fontSize: "18px",
                        fontWeight: "bold",
                        color: exercise.exerciseName ? "black" : "#6b7280",
                        marginRight: "auto",
                      }}
                    >
                      {/* 部位ラベル（種目名の左側）：この画面で部位を選んで種目を決めた場合はその部位、
                          それ以外は種目マスターに登録されている部位。どちらも無ければ表示しない。
                          「ストレッチ」「会話」「ウォームアップ」は種目名＝部位のため表示しない */}
                      {exercise.exerciseName &&
                        !isFixedNameActivity(exercise.exerciseName) && (
                          <BodyPartLabel
                            parts={
                              exercise.bodyPart &&
                              !isFixedNameActivity(exercise.bodyPart)
                                ? [exercise.bodyPart]
                                : (bodyPartsByExerciseName[exercise.exerciseName] ?? [])
                            }
                          />
                        )}
                      {/* ウォームアップは表示名「バランスボールウォームアップ」で出す（125章） */}
                      {exerciseDisplayName(exercise.exerciseName) || "（種目未選択）"}
                    </span>

                    <button
                      type="button"
                      onClick={() => moveExercise(exercise.key, "up")}
                      disabled={isFirst}
                      aria-label="種目を1つ上へ移動"
                      style={{
                        ...smallButtonStyle,
                        width: "44px",
                        padding: 0,
                        fontSize: "18px",
                        cursor: isFirst ? "default" : "pointer",
                        opacity: isFirst ? 0.35 : 1,
                      }}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => moveExercise(exercise.key, "down")}
                      disabled={isLast}
                      aria-label="種目を1つ下へ移動"
                      style={{
                        ...smallButtonStyle,
                        width: "44px",
                        padding: 0,
                        fontSize: "18px",
                        cursor: isLast ? "default" : "pointer",
                        opacity: isLast ? 0.35 : 1,
                      }}
                    >
                      ↓
                    </button>

                    {exercise.exerciseName && (
                      <button
                        type="button"
                        onClick={() => toggleSelector(exercise.key)}
                        aria-expanded={selectorOpen}
                        style={{ ...smallButtonStyle, color: "#2563eb" }}
                      >
                        {selectorOpen ? "選択欄を閉じる" : "部位・種目を変更"}
                      </button>
                    )}

                    {exercises.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const confirmed = window.confirm(
                            "この種目を削除しますか？入力したセットもすべて削除されます。"
                          );
                          if (confirmed) {
                            removeExercise(exercise.key);
                          }
                        }}
                        style={{
                          ...smallButtonStyle,
                          border: "1px solid #e0a0a0",
                          color: "#b00020",
                        }}
                      >
                        種目を削除
                      </button>
                    )}
                  </div>

                  {selectorOpen && (
                    <div
                      style={{
                        marginTop: "8px",
                        padding: "8px",
                        borderRadius: "8px",
                        backgroundColor: "white",
                        border: "1px solid #e5e7eb",
                      }}
                    >
                      <ExerciseEntryFields
                        exerciseName={exercise.exerciseName}
                        bodyPart={exercise.bodyPart}
                        onExerciseNameChange={(value) =>
                          updateExerciseName(exercise.key, value)
                        }
                        onBodyPartChange={(value) =>
                          updateExerciseBodyPart(exercise.key, value)
                        }
                        onExerciseAdded={(value) =>
                          selectAddedExercise(exercise.key, value)
                        }
                        compact
                      />
                    </div>
                  )}

                  {/* 「ウォームアップ」は5種目の回数だけを入力する専用の欄（124章） */}
                  {isWarmupActivity(exercise.exerciseName) && (
                    <WarmupRepsFields
                      reps={exercise.sets.map((s) => s.reps)}
                      onChange={(index, value) => {
                        const target = exercise.sets[index];
                        if (target) {
                          updateSet(exercise.key, target.key, "reps", value);
                        }
                      }}
                    />
                  )}

                  {!isFixedNameActivity(exercise.exerciseName) && (
                    <div style={{ marginTop: "6px" }}>
                      <PreviousExerciseRecord
                        memberId={memberId}
                        exerciseName={exercise.exerciseName}
                        excludeSessionId={exercise.sessionId}
                        onCopy={(sets) =>
                          copySetsFromPrevious(exercise.key, sets)
                        }
                        compact
                      />

                      {isAssist && (
                        <AssistBodyWeightField
                          columnsStatus={columnsStatus}
                          value={exercise.assistBodyWeight}
                          source={exercise.assistBodyWeightSource}
                          lookup={bodyWeightLookup}
                          stackExceedsBodyWeight={exercise.sets.some(
                            (s) =>
                              getAssistSetProblem(
                                exercise.assistBodyWeight,
                                s.stackWeight
                              ) === "stackTooLarge"
                          )}
                          onChange={(value) =>
                            updateAssistBodyWeight(exercise.key, value)
                          }
                        />
                      )}

                      {showStackWeight && <AssistSetHeader />}

                      {/* 各セット：番号・重量（↓）kg・回数（↓）回・メモ・削除・前回を横一列に */}
                      {exercise.sets.map((set, setIndex) => (
                        <div
                          key={set.key}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            flexWrap: "wrap",
                            gap: showStackWeight ? `${ASSIST_SET_LAYOUT.gap}px` : "6px",
                            marginTop: "4px",
                          }}
                        >
                          <span
                            style={{
                              width: "22px",
                              height: "22px",
                              minWidth: "22px",
                              borderRadius: "50%",
                              backgroundColor: "#2563eb",
                              color: "white",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: "12px",
                              fontWeight: "bold",
                            }}
                          >
                            {setIndex + 1}
                          </span>

                          {/* アシストチンニングだけ：スタック重量の入力欄・単位・直前のセットからのコピー（↓） */}
                          {showStackWeight && (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                whiteSpace: "nowrap",
                                ...assistGroupStyle(ASSIST_SET_LAYOUT.stackGroupWidth),
                              }}
                            >
                              <input
                                type="number"
                                step="any"
                                min="0"
                                inputMode="decimal"
                                value={set.stackWeight}
                                onChange={(e) =>
                                  updateSet(
                                    exercise.key,
                                    set.key,
                                    "stackWeight",
                                    e.target.value
                                  )
                                }
                                aria-label={`${setIndex + 1}セット目のスタック重量（kg）`}
                                style={{
                                  ...smallInputStyle,
                                  width: `${ASSIST_SET_LAYOUT.numberInputWidth}px`,
                                  padding: ASSIST_SET_LAYOUT.inputPadding,
                                }}
                              />
                              <span style={{ fontSize: "14px", color: "#555" }}>kg</span>
                              <CopyFromPreviousSetButton
                                visible={setIndex > 0}
                                onClick={() =>
                                  copyFromPreviousSet(exercise.key, setIndex, "stackWeight")
                                }
                                label={`${setIndex + 1}セット目に前のセットのスタック重量をコピー`}
                                height="36px"
                              />
                            </span>
                          )}

                          {/* 重量の入力欄・直前のセットからのコピー（↓）・単位を1まとまりにする */}
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                              whiteSpace: "nowrap",
                              ...(showStackWeight
                                ? assistGroupStyle(ASSIST_SET_LAYOUT.weightGroupWidth)
                                : {}),
                            }}
                          >
                            {/* 自重のセットは「自重」とだけ表示し、換算用の数値は出さない */}
                            {isBodyweightSet(set.weight) ? (
                              <span
                                aria-label={`${setIndex + 1}セット目の重量：${BODYWEIGHT_WEIGHT_LABEL}`}
                                style={{
                                  ...smallInputStyle,
                                  width: showStackWeight
                                    ? `${ASSIST_SET_LAYOUT.numberInputWidth}px`
                                    : "76px",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  fontWeight: "bold",
                                  color: "#3730a3",
                                  backgroundColor: "#eef2ff",
                                }}
                              >
                                {BODYWEIGHT_WEIGHT_LABEL}
                              </span>
                            ) : (
                              <input
                                type="number"
                                // アシストチンニングの計算結果は小数第2位まであるため、刻みを制限しない
                                step={showStackWeight ? "any" : "0.1"}
                                value={set.weight}
                                // スタック重量を入力したセットの重量は自動計算（書き換えない）
                                readOnly={showStackWeight && !!set.stackWeight.trim()}
                                onChange={(e) =>
                                  updateSet(
                                    exercise.key,
                                    set.key,
                                    "weight",
                                    e.target.value
                                  )
                                }
                                aria-label={`${setIndex + 1}セット目の重量（kg）`}
                                style={{
                                  ...smallInputStyle,
                                  width: "76px",
                                  ...(showStackWeight
                                    ? {
                                        width: `${ASSIST_SET_LAYOUT.numberInputWidth}px`,
                                        padding: ASSIST_SET_LAYOUT.inputPadding,
                                      }
                                    : {}),
                                  ...(showStackWeight && set.stackWeight.trim()
                                    ? { backgroundColor: "#f3f4f6" }
                                    : {}),
                                }}
                              />
                            )}
                            {/* 単位は入力欄のすぐ右に置き、↓（直前のセットからコピー）はその後ろに置く */}
                            <span
                              style={{
                                fontSize: "14px",
                                color: "#555",
                                visibility: isBodyweightSet(set.weight)
                                  ? "hidden"
                                  : "visible",
                              }}
                            >
                              kg
                            </span>
                            {/* アシストチンニングは体重からの計算があるため「自重」を出さない（1行に収めるためにも） */}
                            {bodyweightStatus === "ready" &&
                              (!showStackWeight || isBodyweightSet(set.weight)) && (
                                <BodyweightToggleButton
                                  selected={isBodyweightSet(set.weight)}
                                  onClick={() => toggleBodyweight(exercise.key, set.key)}
                                  setNumber={setIndex + 1}
                                />
                              )}
                            <CopyFromPreviousSetButton
                              visible={
                                setIndex > 0 &&
                                !(showStackWeight && set.stackWeight.trim())
                              }
                              onClick={() =>
                                copyFromPreviousSet(exercise.key, setIndex, "weight")
                              }
                              label={`${setIndex + 1}セット目に前のセットの重量をコピー`}
                              height="36px"
                            />
                          </span>

                          {/* 回数の入力欄・直前のセットからのコピー（↓）・単位 */}
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                              whiteSpace: "nowrap",
                              ...(showStackWeight
                                ? assistGroupStyle(ASSIST_SET_LAYOUT.repsGroupWidth)
                                : {}),
                            }}
                          >
                            <input
                              type="number"
                              value={set.reps}
                              onChange={(e) =>
                                updateSet(
                                  exercise.key,
                                  set.key,
                                  "reps",
                                  e.target.value
                                )
                              }
                              aria-label={`${setIndex + 1}セット目の回数`}
                              style={{
                                ...smallInputStyle,
                                width: "60px",
                                ...(showStackWeight
                                  ? {
                                      width: `${ASSIST_SET_LAYOUT.repsInputWidth}px`,
                                      padding: ASSIST_SET_LAYOUT.inputPadding,
                                    }
                                  : {}),
                              }}
                            />
                            {/* 単位は入力欄のすぐ右に置き、↓（直前のセットからコピー）はその後ろに置く */}
                            <span style={{ fontSize: "14px", color: "#555" }}>回</span>
                            <CopyFromPreviousSetButton
                              visible={setIndex > 0}
                              onClick={() =>
                                copyFromPreviousSet(exercise.key, setIndex, "reps")
                              }
                              label={`${setIndex + 1}セット目に前のセットの回数をコピー`}
                              height="36px"
                            />
                          </span>

                          {/* セットごとの自由入力メモ（任意・最大10文字・会員にも表示）と、
                              直前のセットからのコピー（↓）を1まとまりにする */}
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                              whiteSpace: "nowrap",
                              ...(showStackWeight
                                ? assistGroupStyle(ASSIST_SET_LAYOUT.memoGroupWidth)
                                : {}),
                            }}
                          >
                            <input
                              type="text"
                              value={set.memo}
                              maxLength={SET_MEMO_MAX_LENGTH}
                              onChange={(e) =>
                                updateSet(
                                  exercise.key,
                                  set.key,
                                  "memo",
                                  e.target.value
                                )
                              }
                              // キーボードの改行キーは「完了」（キーボードを閉じるだけ。
                              // 保存させない処理はフォーム全体の onKeyDown で行う）
                              enterKeyHint="done"
                              aria-label={`${setIndex + 1}セット目のメモ（10文字まで）`}
                              style={{
                                ...smallInputStyle,
                                width: showStackWeight
                                  ? `${ASSIST_SET_LAYOUT.memoInputWidth}px`
                                  : "11em",
                              }}
                            />
                            <CopyFromPreviousSetButton
                              visible={setIndex > 0}
                              onClick={() =>
                                copyFromPreviousSet(exercise.key, setIndex, "memo")
                              }
                              label={`${setIndex + 1}セット目に前のセットのメモをコピー`}
                              height="36px"
                            />
                          </span>

                          {exercise.sets.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeSet(exercise.key, set.key)}
                              aria-label={`${setIndex + 1}セット目を削除`}
                              style={{
                                ...smallButtonStyle,
                                width: "36px",
                                padding: 0,
                                fontSize: "16px",
                                border: "1px solid #e0a0a0",
                                color: "#b00020",
                              }}
                            >
                              ×
                            </button>
                          )}

                          <PreviousSetHint
                            memberId={memberId}
                            exerciseName={exercise.exerciseName}
                            excludeSessionId={exercise.sessionId}
                            setIndex={setIndex}
                          />
                        </div>
                      ))}

                      {/* 種目総重量と「＋ セットを追加」を1行に */}
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          gap: "10px",
                          marginTop: "6px",
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => addSet(exercise.key)}
                          style={{
                            ...smallButtonStyle,
                            border: "1px solid #2563eb",
                            color: "#2563eb",
                            fontWeight: "bold",
                          }}
                        >
                          ＋ セットを追加
                        </button>
                        <span style={{ fontWeight: "bold", color: "#333", fontSize: "14px" }}>
                          種目総重量：
                          {formatVolume(
                            calculateExerciseVolume(
                              toVolumeInputSets(exercise.sets, autoBodyweightKg)
                            )
                          )}{" "}
                          kg
                        </span>
                      </div>
                    </div>
                  )}

                  {/* 種目メモ（項目名と入力欄を1行に） */}
                  <label
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "8px",
                      marginTop: "6px",
                      fontSize: "13px",
                      color: "#555",
                    }}
                  >
                    <span style={{ paddingTop: "8px", whiteSpace: "nowrap" }}>
                      種目メモ
                    </span>
                    <textarea
                      value={exercise.note}
                      onChange={(e) =>
                        updateExerciseNote(exercise.key, e.target.value)
                      }
                      rows={1}
                      style={{ ...textareaStyle, marginTop: 0, flex: 1 }}
                    />
                  </label>
                </div>
              );
            })}

            <button
              type="button"
              onClick={addExercise}
              style={{
                padding: "8px 16px",
                fontSize: "16px",
                minHeight: "44px",
                width: "100%",
                borderRadius: "10px",
                border: "2px dashed #16a34a",
                color: "#16a34a",
                background: "white",
                cursor: "pointer",
                fontWeight: "bold",
                boxSizing: "border-box",
              }}
            >
              ＋ 種目を追加
            </button>
          </div>

          <button
            type="submit"
            disabled={saveState === "saving"}
            style={{
              height: "48px",
              fontSize: "17px",
              fontWeight: "bold",
              borderRadius: "10px",
              border: "none",
              color: "white",
              backgroundColor: "#2563eb",
              cursor: saveState === "saving" ? "default" : "pointer",
              opacity: saveState === "saving" ? 0.6 : 1,
            }}
          >
            {saveState === "saving" ? "保存中..." : "保存"}
          </button>
        </form>
      </div>
    </main>
  );
}
