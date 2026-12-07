"use client";

import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  getPreviousExerciseRecord,
  PreviousExerciseRecord as PreviousExerciseRecordData,
} from "@/lib/trainingSessionHistory";
import { formatPreviousWeight } from "@/lib/bodyweightConversion";

const supabase = createSupabaseBrowserClient();

// セットごとの入力欄の近くに、前回の同じ何セット目の重量・回数だけを
// 小さく参考表示する部品（自動入力はしない）。
export default function PreviousSetHint({
  memberId,
  exerciseName,
  excludeSessionId,
  setIndex,
}: {
  memberId: string;
  exerciseName: string;
  excludeSessionId?: string;
  setIndex: number;
}) {
  const [record, setRecord] = useState<PreviousExerciseRecordData | null>(
    null
  );

  useEffect(() => {
    let cancelled = false;

    if (!exerciseName.trim()) {
      return;
    }

    getPreviousExerciseRecord(
      supabase,
      memberId,
      exerciseName,
      excludeSessionId
    ).then((result) => {
      if (!cancelled) {
        setRecord(result);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [memberId, exerciseName, excludeSessionId]);

  if (!exerciseName.trim() || !record) {
    return null;
  }

  const previousSet = record.sets[setIndex];
  if (!previousSet) {
    return null;
  }

  return (
    <div
      style={{
        fontSize: "12px",
        color: "#6b7280",
        whiteSpace: "nowrap",
      }}
    >
      前回 {formatPreviousWeight(previousSet)} × {previousSet.reps}回
    </div>
  );
}
