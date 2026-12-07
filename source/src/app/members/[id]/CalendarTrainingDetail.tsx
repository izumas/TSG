"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { GYM_EXERCISE_CATALOG_TABLE } from "@/lib/trainingSessionHistory";
import {
  buildBodyPartsByExerciseName,
  type BodyPartsByExerciseName,
} from "@/lib/exerciseBodyParts";
import TrainingDateGroup from "./training-sessions/TrainingDateGroup";

const supabase = createSupabaseBrowserClient();

type DateGroupProps = ComponentProps<typeof TrainingDateGroup>;

type LoadedDetail = {
  sessions: DateGroupProps["sessions"];
  bodyPartsByExerciseName: BodyPartsByExerciseName;
  bodyWeightHistory: DateGroupProps["bodyWeightHistory"];
};

// 来店カレンダーの詳細ポップアップに出す、その日のトレーニング内容（参照専用）。
// 表示はトレーニング記録一覧と同じ部品（TrainingDateGroup）を canManage=false で使うため、
// 種目の順番・セット・備考・種目メモ・ウォームアップの表示は一覧と同じで、
// 並び替え・編集・削除・スタッフ専用メモは出さない（読み取りだけで、保存は一切しない）。
// 問い合わせはトレーニング記録一覧（training-sessions/page.tsx）と同じ内容をその日付だけに絞ったもの
export default function CalendarTrainingDetail({
  memberId,
  date,
}: {
  memberId: string;
  date: string;
}) {
  const [detail, setDetail] = useState<LoadedDetail | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const { data: sessions, error } = await supabase
        .from("training_sessions")
        // training_setsは一覧と同じく「*」で読む（SQLの実行前の列があっても読めるように）
        .select(
          "id, training_date, notes, training_session_exercises(id, exercise_name, order_index, day_order, note, training_sets(*))"
        )
        .eq("member_id", memberId)
        .eq("training_date", date)
        // 同じ日付の記録は作成した順（古い順）。種目の順番はTrainingDateGroupが一覧と同じルールで並べる
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .returns<DateGroupProps["sessions"]>();

      // 部位ラベル・体重は補助の表示なので、読めなくても記録の表示は続ける
      const { data: catalogRows } = await supabase
        .from(GYM_EXERCISE_CATALOG_TABLE)
        .select("exercise_name, body_part");

      const { data: bodyWeightRows } = await supabase
        .from("body_measurements")
        .select("measurement_date, weight")
        .eq("member_id", memberId)
        .not("weight", "is", null)
        .lte("measurement_date", date)
        .order("measurement_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(1)
        .returns<DateGroupProps["bodyWeightHistory"]>();

      if (cancelled) {
        return;
      }
      if (error || !sessions) {
        // 英語のエラー内容は画面に出さずconsoleにだけ残す
        console.error(error);
        setFailed(true);
        return;
      }
      setDetail({
        sessions,
        bodyPartsByExerciseName: buildBodyPartsByExerciseName(catalogRows ?? []),
        bodyWeightHistory: bodyWeightRows ?? [],
      });
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [memberId, date]);

  if (failed) {
    return (
      <p className="text-sm text-red-700">
        トレーニング内容を読み込めませんでした。時間をおいて再度お試しください。
      </p>
    );
  }

  if (!detail) {
    return <p className="text-sm text-gray-500">トレーニング内容を読み込み中...</p>;
  }

  if (detail.sessions.length === 0) {
    return (
      <p className="text-sm text-gray-500">この日のトレーニング記録はありません。</p>
    );
  }

  return (
    <TrainingDateGroup
      date={date}
      sessions={detail.sessions}
      memberId={memberId}
      canManage={false}
      staffNotesBySessionId={null}
      bodyPartsByExerciseName={detail.bodyPartsByExerciseName}
      bodyWeightHistory={detail.bodyWeightHistory}
    />
  );
}
