// ひらがなを全角カタカナに変換する（略名の入力用・PROJECT_STATUS.md 78章）。
// カタカナ・英数字・記号など、ひらがな以外の文字はそのまま残す
// ※ テスト（node --test）から直接読み込めるよう、他のファイルを import しない
export function hiraganaToKatakana(text: string): string {
  // ぁ(U+3041)〜ゖ(U+3096)、ゝ・ゞ(U+309D・U+309E) は、カタカナと文字コードが 0x60 ずれている
  return text.replace(/[ぁ-ゖゝゞ]/g, (char) =>
    String.fromCharCode(char.charCodeAt(0) + 0x60)
  );
}
