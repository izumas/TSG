// 会員のパスワードの決まり（PROJECT_STATUS.md 45章）
// - 8文字以上（必須）、12文字以上を推奨
// - 72文字まで（Supabase Auth が使う bcrypt は73文字目以降を無視するため）
// - 会員番号と同じパスワードは不可（会員番号は推測しやすいため）
// ※ テスト（node --test）から直接読み込めるよう、他のファイルを import しない
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_RECOMMENDED_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 72;

export const PASSWORD_RULE_TEXT = `${PASSWORD_MIN_LENGTH}文字以上（${PASSWORD_RECOMMENDED_LENGTH}文字以上を推奨）`;

// 問題があれば利用者向けのエラー文、問題なければ null
// memberLoginId には normalizeMemberLoginId() でそろえた会員番号を渡す（会員以外は省略）
export function validateNewPassword(
  password: string,
  passwordConfirm: string,
  memberLoginId?: string | null
): string | null {
  if (!password || !passwordConfirm) {
    return "新しいパスワードを入力してください。";
  }

  if (password !== passwordConfirm) {
    return "新しいパスワードと確認用パスワードが一致しません。";
  }

  if (password.length < PASSWORD_MIN_LENGTH) {
    return `パスワードは${PASSWORD_MIN_LENGTH}文字以上で入力してください。`;
  }

  if (password.length > PASSWORD_MAX_LENGTH) {
    return `パスワードは${PASSWORD_MAX_LENGTH}文字以内で入力してください。`;
  }

  if (memberLoginId) {
    const normalizedPassword = password.normalize("NFKC").trim().toLowerCase();
    if (normalizedPassword === memberLoginId) {
      return "会員番号と同じパスワードは使えません。";
    }
  }

  return null;
}
