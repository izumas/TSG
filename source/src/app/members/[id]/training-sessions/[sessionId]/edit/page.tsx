import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";

// 記録単体の編集画面。同じ日付の記録をまとめて1つの画面で編集する（並び順もそこで保存する）ため、
// 編集する画面が2つに分かれて並び順の情報が食い違わないよう、その記録の日付の
// 日付まとめ編集画面（date/[date]/edit）へ移動させる。この画面はどこからもリンクされていない
export default async function EditTrainingSessionPage({
  params,
}: {
  params: Promise<{ id: string; sessionId: string }>;
}) {
  const { id, sessionId } = await params;

  const profile = await getCurrentProfile();
  if (profile?.role !== "trainer") {
    redirect(`/members/${id}/training-sessions`);
  }

  const supabase = await createSupabaseServerClient();

  const { data: session, error } = await supabase
    .from("training_sessions")
    .select("training_date")
    .eq("id", sessionId)
    .eq("member_id", id)
    .maybeSingle();

  if (error || !session) {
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

  redirect(
    `/members/${id}/training-sessions/date/${encodeURIComponent(
      session.training_date
    )}/edit`
  );
}
