import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import { buildBodyPartsByExerciseName } from "@/lib/exerciseBodyParts";
import { GYM_EXERCISE_CATALOG_TABLE } from "@/lib/trainingSessionHistory";
import EditTrainingSessionForm from "@/app/members/[id]/training-sessions/[sessionId]/edit/EditTrainingSessionForm";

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

export default async function EditTrainingDatePage({
  params,
}: {
  params: Promise<{ id: string; date: string }>;
}) {
  const { id, date } = await params;
  const decodedDate = decodeURIComponent(date);

  const profile = await getCurrentProfile();
  if (profile?.role !== "trainer") {
    redirect(`/members/${id}/training-sessions`);
  }

  const supabase = await createSupabaseServerClient();

  const { data: sessions, error } = await supabase
    .from("training_sessions")
    // training_setsは「*」で読む（列名を指定すると、スタック重量のSQLの実行前に編集画面が開けなくなるため）
    .select(
      "id, training_date, notes, training_session_exercises(id, exercise_name, order_index, day_order, note, training_sets(*))"
    )
    .eq("member_id", id)
    .eq("training_date", decodedDate)
    // 一覧画面と同じく、同じ日付の記録は作成した順（古い順）に並べる
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .returns<TrainingSession[]>();

  if (error || !sessions || sessions.length === 0) {
    return (
      <main
        style={{
          minHeight: "100vh",
          padding: "40px 20px",
          backgroundColor: "#f2efe9",
          fontFamily: "var(--font-app-sans)",
        }}
      >
        <div
          style={{
            maxWidth: "800px",
            margin: "0 auto",
            backgroundColor: "white",
            padding: "32px",
            borderRadius: "16px",
          }}
        >
          <a href={`/members/${id}/training-sessions`}>← トレーニング記録へ戻る</a>
          <h1 style={{ marginTop: "24px" }}>記録が見つかりません</h1>
        </div>
      </main>
    );
  }

  // 記録ごとのスタッフ専用メモ。この画面は上のリダイレクトでトレーナー専用のため、
  // 会員がこの問い合わせを行うことはない（RLSでもトレーナー専用）。
  // 読み込み失敗時はnullにして、フォーム側で空欄のまま上書き保存されないようにする
  const { data: staffNoteRows, error: staffNotesError } = await supabase
    .from("training_session_staff_notes")
    .select("session_id, notes")
    .in(
      "session_id",
      sessions.map((session) => session.id)
    );

  let staffNotesBySessionId: Record<string, string | null> | null = null;
  if (staffNotesError) {
    console.error(
      "スタッフ専用メモの取得に失敗しました：",
      staffNotesError.message
    );
  } else {
    staffNotesBySessionId = {};
    for (const row of staffNoteRows ?? []) {
      staffNotesBySessionId[row.session_id] = row.notes;
    }
  }

  // 種目名の横に表示する部位（ジム共通の種目一覧に登録されている部位。非表示の種目も含める）。
  // 読み込みに失敗した場合は部位ラベルを出さないだけで、編集には影響させない
  const { data: catalogRows, error: catalogError } = await supabase
    .from(GYM_EXERCISE_CATALOG_TABLE)
    .select("exercise_name, body_part");

  if (catalogError) {
    console.error("種目の部位の取得に失敗しました：", catalogError.message);
  }

  // その日付の全記録を1つの画面・1つの保存ボタンでまとめて編集する
  // （sessionsは作成した順。記録1＝いちばん古い記録）
  return (
    <EditTrainingSessionForm
      memberId={id}
      sessions={sessions}
      staffNotesBySessionId={staffNotesBySessionId}
      bodyPartsByExerciseName={buildBodyPartsByExerciseName(catalogRows ?? [])}
    />
  );
}
