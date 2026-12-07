import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import BackToMemberListLink from "@/components/BackToMemberListLink";
import { buildBodyPartsByExerciseName } from "@/lib/exerciseBodyParts";
import { GYM_EXERCISE_CATALOG_TABLE } from "@/lib/trainingSessionHistory";
import TrainingDateGroup from "./TrainingDateGroup";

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

// 既にtraining_date降順で取得済みの一覧を、表示側だけで日付ごとにまとめる
// （Supabaseへの問い合わせ・保存処理には手を加えない）
function groupSessionsByDate(
  sessions: TrainingSession[]
): { date: string; sessions: TrainingSession[] }[] {
  const groups: { date: string; sessions: TrainingSession[] }[] = [];

  for (const session of sessions) {
    const lastGroup = groups[groups.length - 1];
    if (lastGroup && lastGroup.date === session.training_date) {
      lastGroup.sessions.push(session);
    } else {
      groups.push({ date: session.training_date, sessions: [session] });
    }
  }

  return groups;
}

export default async function TrainingSessionsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const profile = await getCurrentProfile();
  const canManage = profile?.role === "trainer";

  const { data: sessions, error } = await supabase
    .from("training_sessions")
    // training_setsは「*」で読む（列名を指定すると、スタック重量のSQLの実行前に一覧全体が読めなくなるため）
    .select(
      "id, training_date, notes, training_session_exercises(id, exercise_name, order_index, day_order, note, training_sets(*))"
    )
    .eq("member_id", id)
    .order("training_date", { ascending: false })
    // 同じ日付に記録が複数ある場合は、作成した順（古い順）に並べる。
    // 指定しないとDBが返す順番が毎回同じとは限らず、日付ごとにまとめて表示したときに
    // 記録をまたいだ種目の順番が入れ替わって見えることがあった。
    // 1つの記録の中の種目は、保存時のorder_index順（TrainingDateGroupで並べ替え）
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .returns<TrainingSession[]>();

  // 画面には日本語の固定文だけを出し、Supabaseの英語のエラー内容はサーバーログにだけ残す
  if (error) {
    console.error("トレーニング記録の取得に失敗しました：", error.message);
  }

  // 種目名の横に表示する部位（ジム共通の種目一覧gym_exercise_catalogに登録されている部位）。
  // 過去の記録にも付けるため、非表示（削除）にした種目も含める。トレーナー・会員とも読める。
  // 読み込みに失敗した場合は部位ラベルを出さないだけで、記録の表示には影響させない
  const { data: catalogRows, error: catalogError } = await supabase
    .from(GYM_EXERCISE_CATALOG_TABLE)
    .select("exercise_name, body_part");

  if (catalogError) {
    console.error("種目の部位の取得に失敗しました：", catalogError.message);
  }
  const bodyPartsByExerciseName = buildBodyPartsByExerciseName(
    catalogRows ?? []
  );

  // 自重のセットの計算説明に使う体重の測定値（新しい順）。会員本人も自分の分は読める。
  // 読み込みに失敗した場合は換算重量だけを出し、記録の表示には影響させない
  const { data: bodyWeightRows, error: bodyWeightError } = await supabase
    .from("body_measurements")
    .select("measurement_date, weight")
    .eq("member_id", id)
    .not("weight", "is", null)
    .order("measurement_date", { ascending: false })
    .order("created_at", { ascending: false })
    .returns<{ measurement_date: string; weight: number }[]>();

  if (bodyWeightError) {
    console.error("体重の測定値の取得に失敗しました：", bodyWeightError.message);
  }

  // 記録ごとのスタッフ専用メモは、トレーナーの場合だけ取得する。
  // 会員の閲覧時は問い合わせ自体を行わない（training_session_staff_notesのRLSも
  // トレーナー専用のため、会員からは元々取得できない）。
  // 読み込み失敗時はnullにして、画面側で空欄のまま上書き保存されないようにする。
  let staffNotesBySessionId: Record<string, string | null> | null = {};
  if (canManage) {
    const { data: staffNoteRows, error: staffNotesError } = await supabase
      .from("training_session_staff_notes")
      .select("session_id, notes, training_sessions!inner(member_id)")
      .eq("training_sessions.member_id", id)
      .returns<{ session_id: string; notes: string | null }[]>();

    if (staffNotesError) {
      console.error(
        "スタッフ専用メモの取得に失敗しました：",
        staffNotesError.message
      );
      staffNotesBySessionId = null;
    } else {
      for (const row of staffNoteRows ?? []) {
        staffNotesBySessionId[row.session_id] = row.notes;
      }
    }
  }

  return (
    <main className="min-h-screen bg-[#f2efe9] px-4 py-6 font-sans sm:px-5 sm:py-10">
      <div className="mx-auto max-w-3xl rounded-2xl bg-white p-5 shadow-[0_4px_20px_rgba(0,0,0,0.08)] sm:p-6">
        <a
          href={`/members/${id}`}
          className="inline-block text-sm text-[#2563eb] no-underline hover:underline"
        >
          ← 会員詳細へ戻る
        </a>
        {canManage && <BackToMemberListLink />}

        <h1 className="mt-3 text-xl font-extrabold text-gray-900 sm:text-2xl">
          トレーニング記録
        </h1>
        <p className="mt-2 text-xs text-gray-500 sm:text-sm">
          {canManage
            ? "この会員のトレーニング記録を管理します（1日に複数種目・種目ごとに複数セットを記録できます）。"
            : "これまでのトレーニング内容を確認できます。記録の登録・編集はトレーナーが行います。"}
        </p>

        {canManage && (
          <a
            href={`/members/${id}/training-sessions/new`}
            className="mt-4 inline-flex h-11 items-center justify-center rounded-xl border border-[#2563eb] px-5 text-sm font-bold text-[#2563eb] no-underline transition-colors hover:bg-[#eaf1ff]"
          >
            ＋ 新しいトレーニングを記録
          </a>
        )}

        <div className="mt-3">
          {/* トレーナー用は読みやすい黒文字（iPadで古いCSSが残っても効くようインラインで指定）。
              会員用の「以前の記録を見る」は従来どおりの薄い文字のまま */}
          <a
            href={`/members/${id}/training`}
            className={`text-xs no-underline hover:underline sm:text-sm ${
              canManage ? "" : "text-gray-500"
            }`}
            style={canManage ? { color: "#111827" } : undefined}
          >
            {canManage ? "過去の記録（従来形式）を見る" : "以前の記録を見る"}
          </a>
        </div>

        {canManage && (
          <div className="mt-1.5">
            <a
              href={`/members/${id}/exercise-catalog`}
              className="text-xs no-underline hover:underline sm:text-sm"
              style={{ color: "#111827" }}
            >
              種目一覧を管理する
            </a>
          </div>
        )}

        <div className="mt-5">
          {error && (
            <p className="rounded-xl bg-red-50 p-5 text-sm text-red-700">
              記録を読み込めませんでした。時間をおいて再度お試しください。
            </p>
          )}

          {!error && sessions && sessions.length === 0 && (
            <p className="rounded-xl bg-gray-50 p-5 text-sm text-gray-500">
              まだトレーニング記録はありません。
            </p>
          )}

          {!error &&
            groupSessionsByDate(sessions ?? []).map((group) => (
              <TrainingDateGroup
                key={group.date}
                date={group.date}
                sessions={group.sessions}
                memberId={id}
                canManage={canManage}
                staffNotesBySessionId={staffNotesBySessionId}
                bodyPartsByExerciseName={bodyPartsByExerciseName}
                bodyWeightHistory={bodyWeightRows ?? []}
              />
            ))}
        </div>
      </div>
    </main>
  );
}
