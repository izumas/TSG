"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import { validateNewPassword } from "@/lib/auth/passwordPolicy";
import { normalizeMemberLoginId } from "@/lib/auth/memberLoginId";

export type ChangePasswordState = { error?: string; success?: boolean } | null;

// ログイン中の本人が自分のパスワードを変更する（会員・トレーナー共通。PROJECT_STATUS.md 45章）
// - 今のパスワードで本人確認してから変更する
// - 変更後は、この端末以外のログインをすべて終了する（この端末はログインしたまま）
export async function changeOwnPassword(
  _prevState: ChangePasswordState,
  formData: FormData
): Promise<ChangePasswordState> {
  const currentPassword = String(formData.get("currentPassword") ?? "");
  const password = String(formData.get("password") ?? "");
  const passwordConfirm = String(formData.get("passwordConfirm") ?? "");

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.email) {
    return { error: "ログインし直してから、もう一度お試しください。" };
  }

  if (!currentPassword) {
    return { error: "現在のパスワードを入力してください。" };
  }

  // 会員の場合は、会員番号と同じパスワードを禁止する
  let memberLoginId: string | null = null;
  const profile = await getCurrentProfile();
  if (profile?.role === "member" && profile.memberId) {
    const { data: member } = await supabase
      .from("members")
      .select("member_number")
      .eq("id", profile.memberId)
      .maybeSingle();
    memberLoginId = member ? normalizeMemberLoginId(member.member_number) : null;
  }

  const passwordError = validateNewPassword(password, passwordConfirm, memberLoginId);
  if (passwordError) {
    return { error: passwordError };
  }

  if (password === currentPassword) {
    return { error: "現在と同じパスワードには変更できません。" };
  }

  // 本人確認：ログイン中のアカウントのメールアドレスと、今のパスワードで照合する
  // （メールアドレスはサーバー側のログイン情報から取り、画面からは受け取らない）
  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: currentPassword,
  });
  if (verifyError) {
    return { error: "現在のパスワードが正しくありません。" };
  }

  const { error: updateError } = await supabase.auth.updateUser({ password });
  if (updateError) {
    console.error("[changeOwnPassword] updateUser", updateError.message);
    return {
      error:
        "パスワードを変更できませんでした。別のパスワードを入力するか、時間をおいて再度お試しください。",
    };
  }

  // この端末以外のログインを終了する
  const { error: signOutError } = await supabase.auth.signOut({ scope: "others" });
  if (signOutError) {
    console.error("[changeOwnPassword] signOut others", signOutError.message);
  }

  return { success: true };
}
