import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import BackToMemberListLink from "@/components/BackToMemberListLink";
import ExerciseCatalogManager from "./ExerciseCatalogManager";

export default async function ExerciseCatalogPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const profile = await getCurrentProfile();
  if (profile?.role !== "trainer") {
    redirect(`/members/${id}/training-sessions`);
  }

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
          boxShadow: "0 4px 20px rgba(0,0,0,0.08)",
        }}
      >
        <a
          href={`/members/${id}/training-sessions`}
          style={{ textDecoration: "none" }}
        >
          ← トレーニング記録へ戻る
        </a>
        {/* この画面はトレーナー専用（上でリダイレクト済み） */}
        <BackToMemberListLink />

        <h1 style={{ marginTop: "24px" }}>種目一覧の管理（ジム共通）</h1>
        <p style={{ color: "#666" }}>
          部位ごとの種目一覧と表示順を管理します。ここで追加・並べ替え・削除した内容は、
          すべての会員のトレーニング記録画面の種目候補に共通で反映されます。
        </p>

        <ExerciseCatalogManager />
      </div>
    </main>
  );
}
