// 会員番号ログイン用の変換処理（PROJECT_STATUS.md 44章・45章）
// 会員は会員番号とパスワードだけでログインする。Supabase Auth はメールアドレスを
// 必須とするため、会員番号から「ログイン専用の架空メールアドレス」を作って使う。
//
// - ドメインの .invalid は実在しないことが規格（RFC 2606・6761）で決まっており、
//   他人の本物のメールアドレスと重なることも、メールが誰かに届くこともない
// - 会員番号は前後の空白を除き、全角→半角（NFKC）、大文字→小文字にそろえる
// - 使える文字は英数字・ハイフン・アンダースコアのみ（メールアドレスとして安全な範囲）
// ※ テスト（node --test）から直接読み込めるよう、他のファイルを import しない

export const MEMBER_LOGIN_EMAIL_DOMAIN = "member.tsmilegym.invalid";

const MEMBER_LOGIN_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;

// 会員番号を、ログインIDとして比較・変換できる形にそろえる。使えない文字があれば null
export function normalizeMemberLoginId(input: string): string | null {
  const normalized = input.normalize("NFKC").trim().toLowerCase();
  return MEMBER_LOGIN_ID_PATTERN.test(normalized) ? normalized : null;
}

// 会員番号から、Supabase Auth に登録する架空メールアドレスを作る
export function memberLoginEmail(memberNumber: string): string | null {
  const loginId = normalizeMemberLoginId(memberNumber);
  return loginId ? `${loginId}@${MEMBER_LOGIN_EMAIL_DOMAIN}` : null;
}

// 架空メールアドレス（会員用）かどうか
export function isMemberLoginEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(`@${MEMBER_LOGIN_EMAIL_DOMAIN}`);
}

export type ResolvedLogin =
  | { kind: "trainer"; email: string }
  | { kind: "member"; email: string }
  | { kind: "invalid" };

// ログイン画面の入力欄（会員番号またはメールアドレス）を、ログインに使うメールアドレスに変換する
// - 「@」を含む → トレーナーのメールアドレスとしてそのまま使う
// - 含まない → 会員番号として架空メールアドレスに変換する
// 会員が架空メールアドレスを直接入力した場合も、会員として扱う
export function resolveLoginIdentifier(input: string): ResolvedLogin {
  const value = input.normalize("NFKC").trim();
  if (!value) {
    return { kind: "invalid" };
  }

  if (value.includes("@")) {
    const email = value.toLowerCase();
    return isMemberLoginEmail(email)
      ? { kind: "member", email }
      : { kind: "trainer", email };
  }

  const email = memberLoginEmail(value);
  return email ? { kind: "member", email } : { kind: "invalid" };
}
