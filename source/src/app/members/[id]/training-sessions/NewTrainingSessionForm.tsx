"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { generateId } from "@/lib/generateId";
import { getTodayInJapan } from "@/lib/todayInJapan";
import {
  SET_MEMO_MAX_LENGTH,
  isSetMemoTooLong,
  toSetMemoValue,
} from "@/lib/setMemo";
import {
  AssistBodyWeightSource,
  assistSetColumns,
  assistSetProblemMessage,
  calculateAssistedWeight,
  getAssistSetProblem,
  isAssistChinning,
  recalculateAssistSets,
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
  getNewDraftKey,
  loadDraft,
  saveDraft,
} from "@/lib/trainingSessionDraft";
import {
  calculateExerciseVolume,
  calculateSessionVolume,
  formatVolume,
} from "@/lib/trainingVolume";
import AssistBodyWeightField from "@/components/AssistBodyWeightField";
import BodyweightNotice from "@/components/BodyweightNotice";
import BodyweightToggleButton from "@/components/BodyweightToggleButton";
import DailyTrainingSummary from "@/components/DailyTrainingSummary";
import AssistSetHeader, {
  ASSIST_SET_LAYOUT,
  assistGroupStyle,
} from "@/components/AssistSetHeader";
import BackToMemberListLink from "@/components/BackToMemberListLink";
import BodyPartLabel from "@/components/BodyPartLabel";
import CopyFromPreviousSetButton from "@/components/CopyFromPreviousSetButton";
import ExerciseEntryFields from "@/components/ExerciseEntryFields";
import PreviousExerciseRecord from "@/components/PreviousExerciseRecord";
import PreviousMenuQuickView from "@/components/PreviousMenuQuickView";
import PastBodyPartMenus from "@/components/PastBodyPartMenus";
import PairCopyButton from "@/components/PairCopyButton";
import PairCopyInbox from "@/components/PairCopyInbox";
import type { PairCopyItem, PairCopyKind } from "@/lib/pairCopy";
import { usePairPartner } from "@/lib/usePairPartner";
import PreviousSetHint from "@/components/PreviousSetHint";
import WarmupRepsFields from "@/components/WarmupRepsFields";

const supabase = createSupabaseBrowserClient();

type SetInput = {
  key: string;
  weight: string;
  reps: string;
  // セットごとの自由入力メモ（training_sets.memo。最大10文字・任意・会員にも表示）
  memo: string;
  // アシストチンニングのスタック重量（ほかの種目は常に空欄）
  stackWeight: string;
  // 保存済みの自重のセットで使った換算重量（これがあるセットは、会員の今の換算重量を使わない）
  savedBodyweightKg?: string;
};

type ExerciseInput = {
  key: string;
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

// 通常は5セット程度行うため、各種目に最初から5セット分の入力欄を用意する。
// 使わなかった（重量・回数とも空欄の）セットは保存しない（handleSubmit参照）
const DEFAULT_SET_COUNT = 5;

function newSets(): SetInput[] {
  return Array.from({ length: DEFAULT_SET_COUNT }, () => newSet());
}

// 「ウォームアップ」の5種目の回数欄（初期値入り）。並び順が種目の番号（warmup.ts の WARMUP_ITEMS）
function newWarmupSets(): SetInput[] {
  return defaultWarmupReps().map((reps) => ({ ...newSet(), reps }));
}

// セット数が5未満の場合、末尾に空欄のセットを足して5セット分にそろえる
function padSets(sets: SetInput[]): SetInput[] {
  const missing = DEFAULT_SET_COUNT - sets.length;
  return missing > 0
    ? [...sets, ...Array.from({ length: missing }, () => newSet())]
    : sets;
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

// ペアにコピーするときの種目の種類（ウォームアップは5種目の回数、ストレッチ・会話はセット無し）
function pairCopyKind(exerciseName: string): PairCopyKind {
  return isWarmupActivity(exerciseName)
    ? "warmup"
    : isNonSetActivity(exerciseName)
      ? "nonSet"
      : "sets";
}

// 何も入力・選択していない種目（画面を開いたときの空の種目など）
function isBlankExercise(ex: ExerciseInput): boolean {
  return (
    !ex.exerciseName.trim() &&
    !ex.bodyPart.trim() &&
    !ex.note.trim() &&
    ex.sets.every(isEmptySet)
  );
}

function newExercise(): ExerciseInput {
  return {
    key: generateId(),
    exerciseName: "",
    bodyPart: "",
    note: "",
    assistBodyWeight: "",
    assistBodyWeightSource: "auto",
    sets: newSets(),
  };
}

export default function NewTrainingSessionForm() {
  const params = useParams();
  const router = useRouter();

  const id = params.id as string;
  const draftKey = getNewDraftKey(id);

  // 初回表示（サーバー側の描画とクライアント側の最初の描画）を必ず一致させるため、
  // 初期状態は常に「日付＝今日、メモなし、種目1件（空欄）」の固定値にする。
  // ブラウザ内の下書き（localStorage）はサーバー側には存在しないため、
  // 初期状態の計算に使ってしまうとサーバーとクライアントの表示がズレて
  // Hydrationエラーの原因になる。下書きの復元はマウント後（クライアント側のみ）に行う。
  // 初期値は日本時間の今日（UTC基準だと朝9時前に前日になるため）
  const [trainingDate, setTrainingDate] = useState(() => getTodayInJapan());
  const [sessionNotes, setSessionNotes] = useState("");
  // 記録ごとのスタッフ専用メモ（training_session_staff_notesに保存）。
  // この画面自体がトレーナー専用（new/page.tsxでリダイレクト済み）。
  // 会員の目に触れない内容のため、ブラウザ内の下書き（localStorage）には含めない
  const [staffNotes, setStaffNotes] = useState("");
  const [staffNoteWarning, setStaffNoteWarning] = useState("");
  const [exercises, setExercises] = useState<ExerciseInput[]>(() => [
    newExercise(),
  ]);

  const {
    status: bodyweightStatus,
    lookupStatus: bodyweightLookupStatus,
    autoBodyweightKg,
  } = useBodyweightConversion(supabase, id, trainingDate);

  const { columnsStatus, bodyWeightLookup } = useAssistChinning({
    supabase,
    memberId: id,
    trainingDate,
    exercises,
    setExercises,
  });

  // 「ペアにコピー」の固定ペアの相手（このiPadに記憶。ボタンに相手の略名を出す）
  const {
    partner: pairPartner,
    register: registerPairPartner,
    clear: clearPairPartner,
  } = usePairPartner(supabase, id);

  // 選んだ日付に、この会員のトレーニング記録が既にあるか（案内表示のためだけに使う）
  const [hasRecordOnDate, setHasRecordOnDate] = useState(false);
  useEffect(() => {
    if (!trainingDate) {
      return;
    }
    let cancelled = false;
    supabase
      .from("training_sessions")
      .select("id", { count: "exact", head: true })
      .eq("member_id", id)
      .eq("training_date", trainingDate)
      .then(({ count, error }) => {
        if (cancelled) {
          return;
        }
        // 確認できなかった場合は案内を出さない（保存の動きには影響しない）
        setHasRecordOnDate(!error && (count ?? 0) > 0);
      });
    return () => {
      cancelled = true;
    };
  }, [id, trainingDate]);

  // 初回の自動保存（下書き復元前の空データでの上書き）を1回だけ防ぐためのフラグ
  const skipNextAutosaveRef = useRef(true);

  // マウント後（クライアント側のみ）に、ブラウザ内の下書きがあれば復元する。
  // setStateはPromiseのコールバック内で呼び出し、外部システム（localStorage）からの
  // 読み込み結果を反映する処理であることを明確にする。
  useEffect(() => {
    let cancelled = false;

    Promise.resolve().then(() => {
      if (cancelled) {
        return;
      }

      const draft = loadDraft(draftKey);
      if (!draft) {
        return;
      }

      setTrainingDate(draft.trainingDate);
      setSessionNotes(draft.sessionNotes);
      setExercises(
        draft.exercises.map((ex) => ({
          key: generateId(),
          exerciseName: ex.exerciseName,
          bodyPart: ex.bodyPart,
          note: ex.note,
          assistBodyWeight: ex.assistBodyWeight ?? "",
          assistBodyWeightSource: ex.assistBodyWeightSource ?? "auto",
          // 以前の1セット方式の下書きでも、5セット分の入力欄で表示する
          sets: padSets(
            ex.sets.map((s) => ({
              key: generateId(),
              weight: s.weight,
              reps: s.reps,
              memo: s.memo ?? "",
              stackWeight: s.stackWeight ?? "",
              savedBodyweightKg: s.savedBodyweightKg,
            }))
          ),
        }))
      );
    });

    return () => {
      cancelled = true;
    };
  }, [draftKey]);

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
    });
  }, [draftKey, trainingDate, sessionNotes, exercises]);

  const [saveState, setSaveState] = useState<
    "idle" | "saving" | "success" | "error"
  >("idle");
  const [statusMessage, setStatusMessage] = useState("");

  // 保存成功の表示は一定時間で消す（まとめ編集画面などその場に留まる場面で、
  // ボタンが押せないまま固まって見えないようにするため）
  useEffect(() => {
    if (saveState !== "success") {
      return;
    }
    const timer = setTimeout(() => setSaveState("idle"), 3000);
    return () => clearTimeout(timer);
  }, [saveState]);

  // 種目カードのDOM要素を種目キーごとに覚えておき、種目追加後に自動で
  // そのカードまでスクロールできるようにする（表示・保存の仕組みには影響しない）
  const exerciseCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const pendingScrollKeyRef = useRef<string | null>(null);

  function addExercise() {
    const exercise = newExercise();
    pendingScrollKeyRef.current = exercise.key;
    setExercises((prev) => [...prev, exercise]);
  }

  // 種目を追加したら、続けて入力しやすいように新しい種目カードまで自動スクロールする
  useEffect(() => {
    const key = pendingScrollKeyRef.current;
    if (!key) {
      return;
    }

    const el = exerciseCardRefs.current[key];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      pendingScrollKeyRef.current = null;
    }
  }, [exercises]);

  // ペアからのコピー（受け取り箱の「追加」）を、入力欄の最後に新しい種目として足す。
  // 入力済みの種目には触れない（何も入力していない空の種目だけは、代わりに取り除く）。
  // 持ってくるのは部位・種目名・セット数・回数だけで、重量・メモは空欄。保存は「保存」ボタンだけ
  function acceptPairCopy(item: PairCopyItem) {
    const kind = pairCopyKind(item.exerciseName);
    const sets =
      kind === "warmup"
        ? item.reps.length === defaultWarmupReps().length
          ? item.reps.map((reps) => ({ ...newSet(), reps }))
          : newWarmupSets()
        : kind === "nonSet"
          ? newSets()
          : padSets(item.reps.map((reps) => ({ ...newSet(), reps })));
    const exercise: ExerciseInput = {
      ...newExercise(),
      exerciseName: item.exerciseName,
      bodyPart: item.bodyPart,
      sets,
    };
    pendingScrollKeyRef.current = exercise.key;
    setExercises((prev) => [...prev.filter((ex) => !isBlankExercise(ex)), exercise]);
  }

  function removeExercise(exerciseKey: string) {
    delete exerciseCardRefs.current[exerciseKey];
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
              // 前回が5セット未満の場合も、残りは空欄の入力欄として表示する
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
      // 重量・回数とも空欄のセットは「使わなかった入力欄」として保存対象から外す。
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
        // 日本語入力の変換中や下書きの復元で上限を超えた場合は、黙って切り捨てずに知らせる
        if (isSetMemoTooLong(s.memo)) {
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
      const { data: session, error: sessionError } = await supabase
        .from("training_sessions")
        .insert({
          member_id: id,
          training_date: trainingDate,
          notes: sessionNotes || null,
        })
        .select()
        .single();

      if (sessionError || !session) {
        throw sessionError ?? new Error("セッションの保存に失敗しました。");
      }

      for (let i = 0; i < exercises.length; i++) {
        const exercise = exercises[i];

        const { data: exerciseRow, error: exerciseError } = await supabase
          .from("training_session_exercises")
          .insert({
            session_id: session.id,
            exercise_name: exercise.exerciseName,
            order_index: i,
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
              memo: toSetMemoValue(set.memo),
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

      await ensureVisitRecordForDate(supabase, id, trainingDate);

      // 記録（session.id）が確定した後、文字が入っている場合だけスタッフ専用メモを保存する。
      // 失敗しても記録自体は保存済みのため、ここで再保存させると記録が二重に作られてしまう。
      // そのため失敗した旨を伝えたうえで一覧へ戻し、一覧のスタッフ専用メモ欄から入力し直してもらう
      let staffNoteFailed = false;
      if (staffNotes.trim()) {
        const { error: staffNoteError } = await supabase
          .from("training_session_staff_notes")
          .insert({
            session_id: session.id,
            notes: staffNotes,
            updated_at: new Date().toISOString(),
          });

        if (staffNoteError) {
          console.error(staffNoteError);
          staffNoteFailed = true;
          setStaffNoteWarning(
            "トレーニング記録は保存しましたが、スタッフ専用メモを保存できませんでした。一覧画面のスタッフ専用メモ欄から入力し直してください。"
          );
        }
      }

      clearDraft(draftKey);
      router.refresh();
      setSaveState("success");

      // 保存できたことが分かるように少し表示してから一覧画面へ戻る
      // （スタッフ専用メモの保存に失敗した場合は、案内を読めるよう長めに表示する）
      setTimeout(() => {
        router.push(`/members/${id}/training-sessions`);
      }, staffNoteFailed ? 3000 : 800);
    } catch (err) {
      console.error(err);
      setSaveState("error");
      setStatusMessage("保存できませんでした。もう一度お試しください");
    }
  }

  // 「ウォームアップ」は重量が空欄のため総重量に入らない（0kg）。実施種目数・セット数には含める
  const sessionVolume = calculateSessionVolume(
    toVolumeInputExercises(exercises, autoBodyweightKg)
  );
  const dailyStats = calculateDailyStats(exercises, isNonSetActivity);

  // 種目選択欄（部位・種目のボタン一覧）の開閉。日付まとめ編集画面と同じく、
  // 種目が未選択の種目は常に開き、種目を選んだら閉じてセット入力を見やすくする。
  // 「部位・種目を変更」ボタンで開き直せる（表示だけの状態で、保存内容には含まれない）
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

  // iPadで指導中に使いやすいよう、入力欄・ボタン・余白を小さめにそろえる（日付まとめ編集画面と同じ指定）。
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
  // メモ欄は最初は1行の高さ。長文を入力すると、入力に合わせて縦に広がる（autoGrow）。
  // 手で高さを変えることもできる
  const textareaStyle = {
    display: "block",
    width: "100%",
    marginTop: "4px",
    padding: "6px 8px",
    fontSize: "16px",
    lineHeight: 1.5,
    borderRadius: "8px",
    border: "1px solid #ddd",
    boxSizing: "border-box",
    resize: "vertical",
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
          href={`/members/${id}/training-sessions`}
          className="inline-block text-sm text-[#2563eb] no-underline hover:underline"
        >
          ← トレーニング記録へ戻る
        </a>
        {/* この画面はトレーナー専用（new/page.tsxでリダイレクト済み） */}
        <BackToMemberListLink />

        <h1 style={{ marginTop: "8px", marginBottom: 0, fontSize: "20px" }}>
          新しいトレーニングを記録
        </h1>

        {/* 前回メニュー早見表（参照専用・118章） */}
        <PreviousMenuQuickView memberId={id} />

        {/* ペア（ご夫妻など）の画面から「ペアにコピー」した種目の受け取り箱。この会員あてのものだけ */}
        <PairCopyInbox memberId={id} onAccept={acceptPairCopy} />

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

        {staffNoteWarning && (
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
            {staffNoteWarning}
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

          {/* 選んだ日付にこの会員の記録が既にある場合の案内（保存の動きは変えない）。
              ここで保存すると同じ日の記録が増えるため、まとめて編集する画面への入口を示す */}
          {trainingDate && hasRecordOnDate && (
            <div
              style={{
                padding: "8px 12px",
                borderRadius: "8px",
                backgroundColor: "#fffbeb",
                border: "1px solid #fcd34d",
                color: "#92400e",
                fontSize: "14px",
              }}
            >
              この日（{trainingDate}）の記録が既にあります。続きの種目は「まとめて編集」から追加すると、1つの画面で並び順もそろえられます。
              <a
                href={`/members/${id}/training-sessions/date/${encodeURIComponent(
                  trainingDate
                )}/edit`}
                style={{
                  display: "inline-block",
                  marginLeft: "6px",
                  color: "#2563eb",
                  fontWeight: "bold",
                }}
              >
                まとめて編集する
              </a>
            </div>
          )}

          {/* 全体メモとスタッフ専用メモを横に並べる（狭い画面では縦に折り返す） */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: "10px",
            }}
          >
            <label style={sectionLabelStyle}>
              全体メモ
              <textarea
                value={sessionNotes}
                onChange={(e) => {
                  setSessionNotes(e.target.value);
                  autoGrow(e.currentTarget);
                }}
                rows={1}
                style={textareaStyle}
              />
            </label>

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
              <textarea
                value={staffNotes}
                onChange={(e) => {
                  setStaffNotes(e.target.value);
                  autoGrow(e.currentTarget);
                }}
                rows={1}
                style={textareaStyle}
              />
            </label>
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
                  ref={(el) => {
                    exerciseCardRefs.current[exercise.key] = el;
                  }}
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
                      {/* 部位ラベル（種目名の左側）。この画面で選んだ部位を表示する。
                          「ストレッチ」「会話」「ウォームアップ」は種目名＝部位のため表示しない */}
                      {exercise.exerciseName &&
                        exercise.bodyPart &&
                        !isFixedNameActivity(exercise.exerciseName) && (
                          <BodyPartLabel parts={[exercise.bodyPart]} />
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

                  {/* 選んだ部位の過去3回の種目（開閉式・参照専用）。
                      「ウォームアップ」「ストレッチ」「会話」は部位＝種目名のため出さない */}
                  {exercise.bodyPart && !isFixedNameActivity(exercise.bodyPart) && (
                    <PastBodyPartMenus
                      memberId={id}
                      bodyPart={exercise.bodyPart}
                      trainingDate={trainingDate}
                    />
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
                        memberId={id}
                        exerciseName={exercise.exerciseName}
                        onCopy={(sets) =>
                          copySetsFromPrevious(exercise.key, sets)
                        }
                        table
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

                      {/* 各セット：番号・重量（↓）kg・回数（↓）回・メモ・削除・前回を横一列に。
                          最初から5セット分を表示し、空欄のセットは保存しない */}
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
                            memberId={id}
                            exerciseName={exercise.exerciseName}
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

                  {/* 部位・種目名・セット数・回数だけを、ペアの会員の受け取り箱に入れる（保存はしない） */}
                  {exercise.exerciseName && (
                    <PairCopyButton
                      sourceMemberId={id}
                      kind={pairCopyKind(exercise.exerciseName)}
                      bodyPart={exercise.bodyPart}
                      exerciseName={exercise.exerciseName}
                      sets={exercise.sets}
                      partner={pairPartner}
                      onRegisterPartner={registerPairPartner}
                      onClearPartner={clearPairPartner}
                    />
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
                      onChange={(e) => {
                        updateExerciseNote(exercise.key, e.target.value);
                        autoGrow(e.currentTarget);
                      }}
                      placeholder="例：次回42.5kg、右肩注意、フォーム良好"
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
              ＋ 次の種目を追加して入力を続ける
            </button>
          </div>

          <button
            type="submit"
            disabled={saveState === "saving"}
            style={{
              padding: "12px",
              fontSize: "17px",
              borderRadius: "10px",
              border: "1px solid #ddd",
              cursor: saveState === "saving" ? "default" : "pointer",
            }}
          >
            {saveState === "saving" ? "保存中..." : "保存"}
          </button>
        </form>
      </div>
    </main>
  );
}

// メモ欄の高さを入力内容に合わせて広げる（1行から始まり、長文になったら縦に伸びる）
function autoGrow(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight + 2}px`;
}
