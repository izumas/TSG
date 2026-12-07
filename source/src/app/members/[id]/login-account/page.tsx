import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import { getMemberLoginStatus } from "@/lib/auth/memberLoginAccounts";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createAccountAction, resetPasswordAction } from "./actions";
import PasswordForm from "./PasswordForm";

// トレーナー専用：会員のログイン管理（PROJECT_STATUS.md 45章）
// 会員本人は自分の会員ページ配下にも入れるため、ここでトレーナー以外を追い返す。
// サーバー側の処理（actions.ts → memberLoginAccounts.ts）でも毎回トレーナーかを確認している。
export default async function MemberLoginAccountPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const profile = await getCurrentProfile();

  if (profile?.role !== "trainer") {
    redirect("/");
  }

  const supabase = await createSupabaseServerClient();
  const { data: member } = await supabase
    .from("members")
    .select("name, member_number")
    .eq("id", id)
    .maybeSingle();

  const status = await getMemberLoginStatus(id);

  const formatDateTime = (value: string | null) =>
    value
      ? new Date(value).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })
      : "まだログインしていません";

  return (
    <main className="min-h-screen bg-[#f2efe9] px-4 py-6 font-sans sm:px-5 sm:py-10">
      <div className="mx-auto max-w-xl rounded-2xl bg-white p-5 shadow-[0_4px_20px_rgba(0,0,0,0.08)] sm:p-6">
        <Link
          href={`/members/${id}`}
          className="inline-block text-sm text-[#2563eb] no-underline hover:underline"
        >
          ← 会員詳細へ戻る
        </Link>

        <h1 className="mt-2 text-xl font-extrabold text-[#7a2330]">
          ログイン管理
        </h1>
        {member && (
          <p className="mt-1 text-sm text-gray-600">
            {member.name}（会員番号：{member.member_number}）
          </p>
        )}

        <section className="mt-5 rounded-xl border border-gray-200 p-4">
          {status.kind === "unavailable" && (
            <p className="text-sm text-gray-700">
              ログイン管理はまだ使えません（管理者用の設定が未登録です）。
            </p>
          )}

          {status.kind === "error" && (
            <p className="text-sm text-red-700">
              ログインアカウントの状態を読み込めませんでした。
            </p>
          )}

          {status.kind === "multiple" && (
            <p className="text-sm text-red-700">
              この会員に複数のログインアカウントが紐付いています。操作を止めています。
            </p>
          )}

          {status.kind === "none" && (
            <>
              <h2 className="text-base font-bold text-gray-900">
                ログインアカウントはまだありません
              </h2>
              {status.loginId ? (
                <>
                  <p className="mt-1 text-sm text-gray-600">
                    作成すると、会員は会員番号「{member?.member_number}」と、ここで決めたパスワードでログインできます。
                  </p>
                  <PasswordForm
                    action={createAccountAction.bind(null, id)}
                    submitLabel="ログインアカウントを作成"
                    pendingLabel="作成中…"
                    successMessage="ログインアカウントを作成しました。"
                  />
                </>
              ) : (
                <p className="mt-1 text-sm text-red-700">
                  この会員番号はログインIDに使えません（英数字・ハイフン・アンダースコアのみ、32文字まで）。
                </p>
              )}
            </>
          )}

          {(status.kind === "ready" ||
            status.kind === "legacy" ||
            status.kind === "mismatch") && (
            <>
              <h2 className="text-base font-bold text-gray-900">
                ログインアカウント
              </h2>
              <dl className="mt-2 grid gap-1 text-sm text-gray-700">
                <div>
                  <dt className="inline font-bold">ログイン方法：</dt>
                  <dd className="inline">
                    {status.kind === "ready" &&
                      `会員番号（${member?.member_number}）とパスワード`}
                    {status.kind === "legacy" &&
                      "メールアドレスとパスワード（会員番号ログインへの切り替え前）"}
                    {status.kind === "mismatch" &&
                      "ログインIDが今の会員番号と合っていません（会員番号が変更された可能性があります）"}
                  </dd>
                </div>
                <div>
                  <dt className="inline font-bold">最後のログイン：</dt>
                  <dd className="inline">{formatDateTime(status.lastSignInAt)}</dd>
                </div>
              </dl>

              <h3 className="mt-5 text-sm font-bold text-gray-900">
                パスワードの再設定
              </h3>
              <p className="mt-1 text-xs text-gray-600">
                会員本人であることを対面で確認してから行ってください。新しいパスワードは口頭で伝え、メモやメッセージに残さないでください。会員には、ログイン後に「パスワード変更」で自分のパスワードに変えてもらってください。
              </p>
              <PasswordForm
                action={resetPasswordAction.bind(null, id)}
                submitLabel="パスワードを再設定"
                pendingLabel="再設定中…"
                successMessage="パスワードを再設定しました。"
              />
            </>
          )}
        </section>
      </div>
    </main>
  );
}
