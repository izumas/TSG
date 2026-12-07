// トレーニング記録の入力フォーム用：入力欄でEnter（キーボードの改行・「完了」など）を押しても、
// 記録全体を保存（フォームの送信）しないようにする。保存は「保存」ボタンを押したときだけ。
// フォームの onKeyDown に渡す。カーソルはどこへも移さない（入力欄の移動はタップで行う）。
// ・日本語の変換を確定するEnter（Safariでは keyCode 229）は、変換の確定だけに使わせる
// ・ほかの部品がすでに処理したEnter（種目名の追加欄など）には触れない
// ・複数行の欄（textarea）とボタンは対象外（改行の入力・ボタンの操作はそのまま）
export function preventEnterSubmit(e: {
  key: string;
  keyCode: number;
  defaultPrevented: boolean;
  target: unknown;
  nativeEvent: { isComposing?: boolean };
  preventDefault: () => void;
}) {
  if (e.key !== "Enter" || e.defaultPrevented) {
    return;
  }
  if (e.nativeEvent.isComposing || e.keyCode === 229) {
    return;
  }
  const target = e.target as { tagName?: string; type?: string; blur?: () => void } | null;
  if (!target || target.tagName !== "INPUT") {
    return;
  }
  if (["submit", "button", "reset", "checkbox", "radio"].includes(target.type ?? "")) {
    return;
  }
  e.preventDefault();
  // キーボードを閉じる（次の欄へは移らない）
  target.blur?.();
}
