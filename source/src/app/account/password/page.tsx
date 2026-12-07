import Link from "next/link";
import ChangePasswordForm from "./ChangePasswordForm";

// ログイン中の本人がパスワードを変更する画面（会員・トレーナー共通）
// ログインしていない場合は src/proxy.ts がログイン画面へ移す
export default function ChangePasswordPage() {
  return (
    <main className="min-h-screen bg-[#f2efe9] px-4 py-6 font-sans sm:px-5 sm:py-10">
      <div className="mx-auto max-w-md rounded-2xl bg-white p-5 shadow-[0_4px_20px_rgba(0,0,0,0.08)] sm:p-6">
        {/* 会員は「/」から自分のページへ自動で移る */}
        <Link
          href="/"
          className="inline-block text-sm text-[#2563eb] no-underline hover:underline"
        >
          ← トップへ戻る
        </Link>

        <h1 className="mt-2 text-xl font-extrabold text-[#7a2330]">
          パスワード変更
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          変更すると、この端末以外でのログインは終了します。
        </p>

        <ChangePasswordForm />
      </div>
    </main>
  );
}
