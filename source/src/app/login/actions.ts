"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  isMemberLoginEmail,
  resolveLoginIdentifier,
} from "@/lib/auth/memberLoginId";

const MEMBER_RESET_GUIDANCE =
  "会員の方は、トレーナーにパスワードの再設定をご依頼ください。";

export type LoginState = {
  error?: string;
} | null;

export async function login(
  _prevState: LoginState,
  formData: FormData
): Promise<LoginState> {
  const loginIdentifier = String(formData.get("loginId") ?? "");
  const password = String(formData.get("password") ?? "");

  if (!loginIdentifier.trim() || !password) {
    return { error: "会員番号（またはメールアドレス）とパスワードを入力してください。" };
  }

  // 会員番号はログイン専用の架空メールアドレスに変換し、メールアドレスはそのまま使う
  // （PROJECT_STATUS.md 45章。メールアドレスでの従来のログインもそのまま使える）
  const resolved = resolveLoginIdentifier(loginIdentifier);
  const loginFailedMessage =
    "会員番号（メールアドレス）またはパスワードが正しくありません。";

  if (resolved.kind === "invalid") {
    return { error: loginFailedMessage };
  }

  const supabase = await createSupabaseServerClient();

  const { error } = await supabase.auth.signInWithPassword({
    email: resolved.email,
    password,
  });

  if (error) {
    // 会員番号が存在するかどうかは分からないよう、どの失敗でも同じ文にする
    return { error: loginFailedMessage };
  }

  redirect("/");
}

export async function logout() {
  const supabase = await createSupabaseServerClient();
  // 操作した端末だけログアウトする（同じアカウントの他の端末はログインしたまま）
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}

export type UpdatePasswordState = {
  error?: string;
  success?: boolean;
} | null;

export async function updatePassword(
  _prevState: UpdatePasswordState,
  formData: FormData
): Promise<UpdatePasswordState> {
  const password = String(formData.get("password") ?? "");
  const passwordConfirm = String(formData.get("passwordConfirm") ?? "");

  if (!password || !passwordConfirm) {
    return { error: "新しいパスワードを入力してください。" };
  }

  if (password.length < 6) {
    return { error: "パスワードは6文字以上で入力してください。" };
  }

  if (password !== passwordConfirm) {
    return { error: "新しいパスワードと確認用パスワードが一致しません。" };
  }

  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      error:
        "パスワード再設定リンクの有効期限が切れているか、無効です。もう一度パスワード再設定メールをお送りください。",
    };
  }

  const { error } = await supabase.auth.updateUser({ password });

  if (error) {
    return {
      error:
        "パスワードを変更できませんでした。別のパスワードを入力するか、時間をおいて再度お試しください。",
    };
  }

  await supabase.auth.signOut();

  return { success: true };
}

export type RequestResetState = {
  error?: string;
  success?: boolean;
  email?: string;
  // 確認コード入力画面の「コードを再送する」から送信し、Supabaseへの送信が成功した場合だけtrue
  resent?: boolean;
} | null;

export async function requestPasswordReset(
  _prevState: RequestResetState,
  formData: FormData
): Promise<RequestResetState> {
  const email = String(formData.get("email") ?? "").trim();
  const isResend = formData.get("resend") === "1";

  if (!email) {
    return { error: "メールアドレスを入力してください。" };
  }

  // 会員番号や会員用の架空メールアドレスにはメールを送らない（届かないため）
  if (!email.includes("@") || isMemberLoginEmail(email)) {
    return { error: MEMBER_RESET_GUIDANCE };
  }

  const supabase = await createSupabaseServerClient();

  // メールアドレスの存在有無を漏らさないため、エラーの場合も成功と同じ扱いにする
  const { error } = await supabase.auth.resetPasswordForEmail(email);

  return { success: true, email, resent: isResend && !error };
}

export type VerifyResetState = {
  error?: string;
  success?: boolean;
} | null;

export async function verifyResetCode(
  _prevState: VerifyResetState,
  formData: FormData
): Promise<VerifyResetState> {
  const email = String(formData.get("email") ?? "").trim();
  const code = String(formData.get("code") ?? "").trim();

  if (!email || !code) {
    return { error: "メールアドレスと確認コードを入力してください。" };
  }

  if (isMemberLoginEmail(email)) {
    return { error: MEMBER_RESET_GUIDANCE };
  }

  const supabase = await createSupabaseServerClient();

  const { error } = await supabase.auth.verifyOtp({
    email,
    token: code,
    type: "recovery",
  });

  if (error) {
    return {
      error: "確認コードが正しくないか、有効期限が切れています。",
    };
  }

  return { success: true };
}
