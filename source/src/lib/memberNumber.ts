// 会員番号の自動発番（新規会員登録で使う・PROJECT_STATUS.md 73章）
// 形式「YYMMDD-NN」：YYMMDD は入会日、NN は同じ入会日の会員の01からの連番。
// 会員番号は表示・管理用。内部ID（members.id）と関連記録の紐づけには使わない。
// 重複はDBの一意制約（members.member_number の UNIQUE）でも防いでいる
// ※ テスト（node --test）から直接読み込めるよう、他のファイルを import しない

// "2024-03-15" → "240315"。日付の形が正しくなければ null
export function memberNumberPrefix(joinedDate: string): string | null {
  const match = /^(\d{2})(\d{2})-(\d{2})-(\d{2})$/.exec(joinedDate);
  if (!match) {
    return null;
  }
  return `${match[2]}${match[3]}${match[4]}`;
}

// 同じ入会日のすでにある会員番号から、次の番号を作る（欠番は埋めず、いちばん大きい番号の次）。
// 100人目以降は3けたになる
export function nextMemberNumber(prefix: string, existingNumbers: string[]): string {
  const pattern = new RegExp(`^${prefix}-(\\d+)$`);
  let max = 0;
  for (const number of existingNumbers) {
    const match = pattern.exec(number.trim());
    if (match) {
      max = Math.max(max, Number(match[1]));
    }
  }
  return `${prefix}-${String(max + 1).padStart(2, "0")}`;
}

// Supabase のエラーが「一意制約の違反（同じ会員番号がすでにある）」か
export function isDuplicateMemberNumberError(
  error: { code?: string } | null | undefined
): boolean {
  return error?.code === "23505";
}

// 会員番号の表示フォント（入力欄・会員一覧・会員詳細で共通・74章）。数字の幅がそろう等幅フォント。
// 数字はアプリ共通の --font-digits（等幅フォントと同じ幅）で、英字・記号は等幅フォントで表示する。
// Consolas はWindows用のため、iPad/iPhoneのSafariでは ui-monospace（SF Mono）・Menlo を使う
export const MEMBER_NUMBER_FONT_STYLE = {
  fontFamily:
    'var(--font-digits), Consolas, ui-monospace, "SF Mono", Menlo, Monaco, "Courier New", monospace',
  fontVariantNumeric: "tabular-nums",
} as const;

export const DUPLICATE_MEMBER_NUMBER_MESSAGE =
  "この会員番号はすでに使われています。別の会員番号を入力してください。";
