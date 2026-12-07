type TrainingSet = {
  id: string;
  set_number: number;
  weight: number | null;
  reps: number;
  memo: string | null;
};

type TrainingSessionExercise = {
  id: string;
  exercise_name: string;
  order_index: number;
  note: string | null;
  training_sets: TrainingSet[];
};

type TrainingSession = {
  id: string;
  training_date: string;
  notes: string | null;
  training_session_exercises: TrainingSessionExercise[];
};

// 元のトレーニング記録（セッション）1件分の全体メモだけを表示する。
// 編集・削除は日付グループ単位（TrainingDateGroup）にまとめたため、ここには置かない。
export default function TrainingSessionCard({
  session,
}: {
  session: TrainingSession;
  memberId: string;
}) {
  if (!session.notes) {
    return null;
  }

  return (
    <div
      style={{
        borderTop: "1px solid #eee",
        paddingTop: "12px",
        marginTop: "12px",
        color: "#555",
      }}
    >
      全体メモ：{session.notes}
    </div>
  );
}
