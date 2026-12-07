import Link from "next/link";

// 会員一覧（/）へ直接戻るリンク（ブラウザ履歴の「戻る」は使わない）。
// トレーナー専用の部品のため、呼び出し側で
// ・会員も開くページでは既存のcanManage（トレーナー判定）がtrueの場合だけ描画する
// ・トレーナー専用ページ（会員はpage.tsxでリダイレクト済み）ではそのまま描画する
// 既存の「会員詳細へ戻る」等のリンクの直後に置く想定。
export default function BackToMemberListLink() {
  return (
    <Link
      href="/"
      className="ml-4 inline-block text-sm text-[#2563eb] no-underline hover:underline"
    >
      ← 会員一覧へ戻る
    </Link>
  );
}
