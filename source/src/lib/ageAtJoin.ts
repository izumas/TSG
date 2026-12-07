// 入会時年齢（members.age_at_join）の入力チェック。
// 生年月日は保存しない方針のため、年齢は入会時点の値を手入力で保存する。
// DB側のCHECK制約（members_age_at_join_check：0〜120）と同じ範囲で確認する。
export function parseAgeAtJoin(
  input: string
): { value: number; error: null } | { value: null; error: string } {
  const trimmed = input.trim();
  if (!trimmed) {
    return { value: null, error: "入会時年齢を入力してください。" };
  }

  const age = Number(trimmed);
  if (!Number.isInteger(age) || age < 0 || age > 120) {
    return {
      value: null,
      error: "入会時年齢は0〜120の整数で入力してください。",
    };
  }

  return { value: age, error: null };
}
