import "server-only";
import { createClient } from "@supabase/supabase-js";

// Supabaseの管理者用クライアント（PROJECT_STATUS.md 45章）
// - 管理者用の鍵（service role key）はRLSを無視できる強い鍵のため、サーバー側だけで使う。
//   "server-only" により、ブラウザ向けのコードから読み込むとビルドエラーになる
// - 環境変数名に NEXT_PUBLIC_ を付けないため、鍵の値がブラウザに送られることはない
// - 使ってよいのは、トレーナー確認済みの処理だけ：
//   src/lib/auth/memberLoginAccounts.ts（ログイン管理）、
//   src/lib/members/deleteMemberAsTrainer.ts（会員の完全削除。ログイン権限の確認とアカウントの削除だけ）
// - 鍵が設定されていなければ null を返す（呼び出し側で「準備中」と表示する）

export function createSupabaseAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return null;
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
