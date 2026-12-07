import { Dispatch, SetStateAction, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  applyMeasuredBodyWeight,
  AssistBodyWeightSource,
  isAssistChinning,
  toKgString,
} from "@/lib/assistChinning";

type SupabaseBrowserClient = ReturnType<typeof createSupabaseBrowserClient>;

// ready：新しい列がある／missing：SQLが未実行で列が無い／failed：通信の失敗などで確認できない
export type AssistColumnsStatus = "checking" | "ready" | "missing" | "failed";

export type BodyWeightLookup =
  | { status: "loading" }
  | { status: "found"; weight: string; date: string }
  | { status: "none" }
  | { status: "failed" };

const LOADING: BodyWeightLookup = { status: "loading" };
const NONE: BodyWeightLookup = { status: "none" };

type AssistExerciseState = {
  exerciseName: string;
  assistBodyWeight: string;
  assistBodyWeightSource: AssistBodyWeightSource;
  sets: { weight: string; stackWeight: string }[];
};

// 新規記録・まとめて編集の画面で共通に使う処理。アシストチンニングが選ばれている間だけ問い合わせる
// ・DBに新しい列があるかの確認。無ければ機能を出さず、列にも書き込まない
// ・トレーニング日以前で最も新しい体重の測定値の取得（未来の測定値は使わない）
// ・測定値に追従する種目への、体重の反映
export function useAssistChinning<E extends AssistExerciseState>({
  supabase,
  memberId,
  trainingDate,
  exercises,
  setExercises,
  columnsKnownToExist = false,
}: {
  supabase: SupabaseBrowserClient;
  memberId: string;
  trainingDate: string;
  exercises: E[];
  setExercises: Dispatch<SetStateAction<E[]>>;
  // 読み込んだ記録に新しい列が含まれていれば、確認を待たずに使える
  columnsKnownToExist?: boolean;
}): { columnsStatus: AssistColumnsStatus; bodyWeightLookup: BodyWeightLookup } {
  const enabled = exercises.some((ex) => isAssistChinning(ex.exerciseName));

  const [columnsStatus, setColumnsStatus] = useState<AssistColumnsStatus>(
    columnsKnownToExist ? "ready" : "checking"
  );

  useEffect(() => {
    if (!enabled || columnsKnownToExist) {
      return;
    }

    let cancelled = false;

    supabase
      .from("training_sets")
      .select("assist_stack_weight")
      .limit(1)
      .then(({ error }) => {
        if (cancelled) {
          return;
        }
        if (!error) {
          setColumnsStatus("ready");
        } else if (error.code === "42703") {
          setColumnsStatus("missing");
        } else {
          console.error("スタック重量の列の確認に失敗しました：", error.message);
          setColumnsStatus("failed");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [supabase, enabled, columnsKnownToExist]);

  const [measured, setMeasured] = useState<{
    memberId: string;
    trainingDate: string;
    lookup: BodyWeightLookup;
  } | null>(null);

  useEffect(() => {
    if (!enabled || !trainingDate) {
      return;
    }

    let cancelled = false;

    supabase
      .from("body_measurements")
      .select("weight, measurement_date")
      .eq("member_id", memberId)
      .lte("measurement_date", trainingDate)
      .not("weight", "is", null)
      .order("measurement_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1)
      .returns<{ weight: number; measurement_date: string }[]>()
      .then(({ data, error }) => {
        if (cancelled) {
          return;
        }
        if (error) {
          console.error("体重の測定値の取得に失敗しました：", error.message);
        }
        const row = data?.[0];
        setMeasured({
          memberId,
          trainingDate,
          lookup: error
            ? { status: "failed" }
            : row
              ? {
                  status: "found",
                  weight: toKgString(row.weight),
                  date: row.measurement_date,
                }
              : NONE,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [supabase, enabled, memberId, trainingDate]);

  // 日付を変えた直後は、前の日付の測定値を使わない（読み込み中として扱う）
  const bodyWeightLookup: BodyWeightLookup = !trainingDate
    ? NONE
    : measured?.memberId === memberId && measured.trainingDate === trainingDate
      ? measured.lookup
      : LOADING;

  // 測定値に追従する種目へ体重を入れる（下書きの復元の後や、種目を選んだ後にも反映する）
  const measuredWeight =
    bodyWeightLookup.status === "loading"
      ? null
      : bodyWeightLookup.status === "found"
        ? bodyWeightLookup.weight
        : "";

  useEffect(() => {
    if (!enabled || columnsStatus !== "ready" || measuredWeight === null) {
      return;
    }

    let cancelled = false;

    Promise.resolve().then(() => {
      if (!cancelled) {
        setExercises((prev) => applyMeasuredBodyWeight(prev, measuredWeight));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [enabled, columnsStatus, measuredWeight, exercises, setExercises]);

  return { columnsStatus, bodyWeightLookup };
}
