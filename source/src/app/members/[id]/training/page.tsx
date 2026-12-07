import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import BackToMemberListLink from "@/components/BackToMemberListLink";
import TrainingRecordItem from "./TrainingRecordItem";

export default async function TrainingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const profile = await getCurrentProfile();
  const canManage = profile?.role === "trainer";

  const { data: records, error } = await supabase
    .from("training_records")
    .select("*")
    .eq("member_id", id)
    .order("training_date", { ascending: false });

  // 画面には日本語の固定文だけを出し、Supabaseの英語のエラー内容はサーバーログにだけ残す
  if (error) {
    console.error("トレーニング記録（従来形式）の取得に失敗しました：", error.message);
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        padding: "40px 20px",
        background: "#f2efe9",
      }}
    >
      <div
        style={{
          maxWidth: "800px",
          margin: "0 auto",
          background: "white",
          padding: "30px",
          borderRadius: "12px",
        }}
      >
        <a href={`/members/${id}`}>← 会員詳細へ戻る</a>
        {canManage && <BackToMemberListLink />}

        <h1 style={{ marginTop: "30px" }}>トレーニング記録</h1>
        <p>
          {canManage
            ? "この会員のトレーニング記録を管理します。"
            : "これまでのトレーニング内容を確認できます。記録の登録・編集はトレーナーが行います。"}
        </p>

        {canManage && (
          <a
            href={`/members/${id}/training/new`}
            style={{
              display: "inline-block",
              marginTop: "20px",
              padding: "12px 20px",
              fontSize: "16px",
              borderRadius: "8px",
              border: "1px solid #ddd",
              textDecoration: "none",
              color: "black",
            }}
          >
            ＋ 新しいトレーニング記録
          </a>
        )}

        <div style={{ marginTop: "30px" }}>
          {error && (
            <p style={{ color: "red" }}>
              記録を読み込めませんでした。時間をおいて再度お試しください。
            </p>
          )}

          {!error && records && records.length === 0 && (
            <p>まだトレーニング記録はありません。</p>
          )}

          {!error &&
            records?.map((record) => (
              <TrainingRecordItem
                key={record.id}
                record={record}
                memberId={id}
                canManage={canManage}
              />
            ))}
        </div>
      </div>
    </main>
  );
}