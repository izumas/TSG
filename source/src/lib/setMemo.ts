// トレーニング記録のセットごとの自由入力メモ（training_sets.memo）。
// 会員にも表示される内容のため、会員と共有してよいことだけを書く運用とする。

// 入力できる最大文字数（日本語で約10文字）
export const SET_MEMO_MAX_LENGTH = 10;

// 最大文字数を超えているか（前後の空白を除き、文字単位で数える。DBのchar_lengthと同じ数え方）。
// 入力欄のmaxLengthに加え、iPadの日本語入力（変換中）や下書きの復元で上限を超えた場合に、
// 保存前に知らせるために使う（黙って切り捨てない）
export function isSetMemoTooLong(memo: string): boolean {
  return Array.from(memo.trim()).length > SET_MEMO_MAX_LENGTH;
}

// 保存する値に整える：前後の空白を除き、空欄ならnull（未入力として保存）。
// 新しく入力・変更したメモは保存前にisSetMemoTooLongで止めるため、通常ここで切り捨ては起きない
// （念のための最終的な上限）。10文字の制限より前に保存された長いメモを変更せずに
// 保存し直す場合は、この関数を通さずに元の値のまま保存する（日付まとめ編集画面）
export function toSetMemoValue(memo: string): string | null {
  const trimmed = memo.trim();
  if (!trimmed) {
    return null;
  }
  return Array.from(trimmed).slice(0, SET_MEMO_MAX_LENGTH).join("");
}
