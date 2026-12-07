// トレーニング記録のセット入力で、直前のセットの「重量」「回数」「メモ」のうち1項目だけを
// このセットにコピーする小さな下向き矢印ボタン。
// 1セット目（コピー元が無い）では、ボタンの代わりに同じ幅の見えない空きを置き、
// どのセットでも入力欄の位置がそろうようにする。
export default function CopyFromPreviousSetButton({
  visible,
  onClick,
  label,
  height,
}: {
  // falseのとき（1セット目）はボタンを出さない
  visible: boolean;
  onClick: () => void;
  // 読み上げ用の説明（例：「2セット目に前のセットの重量をコピー」）
  label: string;
  // 隣の入力欄と同じ高さにそろえる
  height: string;
}) {
  const size = { width: "36px", minWidth: "36px", height } as const;

  if (!visible) {
    return <span aria-hidden="true" style={{ ...size, display: "inline-block" }} />;
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      style={{
        ...size,
        padding: 0,
        fontSize: "16px",
        lineHeight: 1,
        borderRadius: "8px",
        border: "1px solid #c7d2fe",
        background: "#eef2ff",
        color: "#3730a3",
        cursor: "pointer",
      }}
    >
      ↓
    </button>
  );
}
