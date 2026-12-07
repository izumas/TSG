import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import {
  deleteMemberCompletely,
  type MemberDeletionResult,
} from "@/lib/members/memberDeletion";

// トレーナー専用：会員と関連記録の完全削除（PROJECT_STATUS.md 59章）
// - 最初に、ログイン中の利用者がトレーナーかどうかをサーバー側で確認する
//   （画面を隠すだけでは足りない。サーバーの処理は画面を通さず直接呼び出せるため）
// - データベースの削除は、ログイン中のトレーナーの権限で行う（RLSでも二重に確かめられる）
// - 管理者用の鍵は、ログイン権限の確認とログインアカウントの削除だけに使う
// - 通常の退会（記録を残す）とは別の機能。退会は編集画面の「状態＝退会」で行う
export async function deleteMemberAsTrainer(
  memberId: string
): Promise<MemberDeletionResult> {
  const profile = await getCurrentProfile();
  if (profile?.role !== "trainer") {
    return { ok: false, error: "この操作はトレーナーだけが行えます。" };
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return {
      ok: false,
      error: "削除の準備ができていません（管理者用の設定がありません）。",
    };
  }

  const db = await createSupabaseServerClient();
  return deleteMemberCompletely({ db, admin }, memberId);
}
