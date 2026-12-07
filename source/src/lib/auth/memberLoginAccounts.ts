import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import {
  isMemberLoginEmail,
  memberLoginEmail,
  normalizeMemberLoginId,
} from "@/lib/auth/memberLoginId";
import { validateNewPassword } from "@/lib/auth/passwordPolicy";

// トレーナー専用：会員のログインアカウント管理（PROJECT_STATUS.md 45章）
//
// 安全のための決まり
// - すべての処理の最初に、ログイン中の利用者がトレーナーかどうかをサーバー側で確認する
//   （画面を隠すだけでは足りない。サーバーの処理は画面を通さず直接呼び出せるため）
// - 操作対象は会員ID（members.id）だけで受け取り、ログイン用のメールアドレスは
//   DBの会員番号からサーバー側で作る。ブラウザから送られたメールアドレスやアカウントIDは使わない
// - 操作できるのは profiles.role = 'member' のアカウントだけ（トレーナーのアカウントには触れない）
// - 画面へ返すのは表示に必要な最小限の情報だけ（本物のメールアドレスやアカウントIDは返さない）

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MemberLoginStatus =
  | { kind: "unavailable" } // 管理者用の鍵が未設定
  | { kind: "error" }
  | { kind: "none"; loginId: string | null } // アカウントなし（loginId が null なら会員番号が使えない）
  | { kind: "ready"; loginId: string; lastSignInAt: string | null } // 会員番号でログインできる
  | { kind: "legacy"; loginId: string | null; lastSignInAt: string | null } // 本物のメールのまま（移行前）
  | { kind: "mismatch"; loginId: string | null; lastSignInAt: string | null } // 架空メールが今の会員番号と合わない
  | { kind: "multiple" }; // 1人の会員に複数のアカウント

export type AccountActionResult = { error?: string; success?: boolean } | null;

async function isTrainer(): Promise<boolean> {
  const profile = await getCurrentProfile();
  return profile?.role === "trainer";
}

type AdminClient = NonNullable<ReturnType<typeof createSupabaseAdminClient>>;

async function getMemberNumber(
  admin: AdminClient,
  memberId: string
): Promise<string | null> {
  const { data, error } = await admin
    .from("members")
    .select("member_number")
    .eq("id", memberId)
    .maybeSingle();
  if (error) {
    console.error("[memberLoginAccounts] members", error.message);
    return null;
  }
  return data?.member_number ?? null;
}

// その会員に紐付いたログインアカウント（profiles.role = 'member'）のIDの一覧
async function getMemberAccountIds(
  admin: AdminClient,
  memberId: string
): Promise<string[] | null> {
  const { data, error } = await admin
    .from("profiles")
    .select("id")
    .eq("member_id", memberId)
    .eq("role", "member");
  if (error) {
    console.error("[memberLoginAccounts] profiles", error.message);
    return null;
  }
  return (data ?? []).map((row) => row.id as string);
}

export async function getMemberLoginStatus(
  memberId: string
): Promise<MemberLoginStatus> {
  if (!(await isTrainer()) || !UUID_PATTERN.test(memberId)) {
    return { kind: "error" };
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return { kind: "unavailable" };
  }

  const memberNumber = await getMemberNumber(admin, memberId);
  if (memberNumber === null) {
    return { kind: "error" };
  }
  const loginId = normalizeMemberLoginId(memberNumber);

  const accountIds = await getMemberAccountIds(admin, memberId);
  if (accountIds === null) {
    return { kind: "error" };
  }
  if (accountIds.length === 0) {
    return { kind: "none", loginId };
  }
  if (accountIds.length > 1) {
    return { kind: "multiple" };
  }

  const { data, error } = await admin.auth.admin.getUserById(accountIds[0]);
  if (error || !data.user) {
    console.error("[memberLoginAccounts] getUserById", error?.message);
    return { kind: "error" };
  }

  const email = (data.user.email ?? "").toLowerCase();
  const lastSignInAt = data.user.last_sign_in_at ?? null;
  const expectedEmail = memberLoginEmail(memberNumber);

  if (expectedEmail && email === expectedEmail) {
    return { kind: "ready", loginId: loginId as string, lastSignInAt };
  }
  if (isMemberLoginEmail(email)) {
    return { kind: "mismatch", loginId, lastSignInAt };
  }
  return { kind: "legacy", loginId, lastSignInAt };
}

// 会員番号でログインできるアカウントを新しく作る（アカウントの無い会員だけ）
export async function createMemberLoginAccount(
  memberId: string,
  password: string,
  passwordConfirm: string
): Promise<AccountActionResult> {
  if (!(await isTrainer()) || !UUID_PATTERN.test(memberId)) {
    return { error: "この操作はトレーナーだけが行えます。" };
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return { error: "ログイン管理の準備ができていません（管理者用の設定が未登録です）。" };
  }

  const memberNumber = await getMemberNumber(admin, memberId);
  if (memberNumber === null) {
    return { error: "会員情報を読み込めませんでした。" };
  }

  const loginId = normalizeMemberLoginId(memberNumber);
  const email = memberLoginEmail(memberNumber);
  if (!loginId || !email) {
    return {
      error:
        "この会員番号はログインIDに使えません（英数字・ハイフン・アンダースコアのみ、32文字まで）。",
    };
  }

  const passwordError = validateNewPassword(password, passwordConfirm, loginId);
  if (passwordError) {
    return { error: passwordError };
  }

  const accountIds = await getMemberAccountIds(admin, memberId);
  if (accountIds === null) {
    return { error: "ログインアカウントの状態を確認できませんでした。" };
  }
  if (accountIds.length > 0) {
    return { error: "この会員には、すでにログインアカウントがあります。" };
  }

  // メール確認は済んだ扱いにする（架空メールにはメールを送らない）
  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

  if (createError || !created.user) {
    console.error("[memberLoginAccounts] createUser", createError?.message);
    return {
      error:
        createError?.code === "email_exists"
          ? "このログインIDは、すでに別のアカウントで使われています。"
          : "ログインアカウントを作成できませんでした。",
    };
  }

  const { error: profileError } = await admin.from("profiles").insert({
    id: created.user.id,
    role: "member",
    member_id: memberId,
  });

  if (profileError) {
    console.error("[memberLoginAccounts] profiles insert", profileError.message);
    // 権限の紐付けができなかったアカウントは残さない（今作ったアカウントだけを消す）
    await admin.auth.admin.deleteUser(created.user.id);
    return { error: "ログインアカウントを作成できませんでした。" };
  }

  return { success: true };
}

// 会員のパスワードをトレーナーが再設定する（本人確認はトレーナーが対面で行う）
export async function resetMemberPassword(
  memberId: string,
  password: string,
  passwordConfirm: string
): Promise<AccountActionResult> {
  if (!(await isTrainer()) || !UUID_PATTERN.test(memberId)) {
    return { error: "この操作はトレーナーだけが行えます。" };
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return { error: "ログイン管理の準備ができていません（管理者用の設定が未登録です）。" };
  }

  const memberNumber = await getMemberNumber(admin, memberId);
  if (memberNumber === null) {
    return { error: "会員情報を読み込めませんでした。" };
  }

  const passwordError = validateNewPassword(
    password,
    passwordConfirm,
    normalizeMemberLoginId(memberNumber)
  );
  if (passwordError) {
    return { error: passwordError };
  }

  const accountIds = await getMemberAccountIds(admin, memberId);
  if (accountIds === null) {
    return { error: "ログインアカウントの状態を確認できませんでした。" };
  }
  if (accountIds.length !== 1) {
    return {
      error:
        accountIds.length === 0
          ? "この会員にはログインアカウントがありません。"
          : "この会員に複数のログインアカウントがあるため、再設定できません。",
    };
  }

  const { error } = await admin.auth.admin.updateUserById(accountIds[0], {
    password,
  });

  if (error) {
    console.error("[memberLoginAccounts] updateUserById", error.message);
    return { error: "パスワードを再設定できませんでした。" };
  }

  return { success: true };
}
