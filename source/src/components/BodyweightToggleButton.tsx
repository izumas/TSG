// 重量を「自重」と数値入力で切り替えるボタン。隣の入力欄・↓ボタンと同じ高さにそろえる
export default function BodyweightToggleButton({
  selected,
  onClick,
  setNumber,
}: {
  // 今そのセットが「自重」か
  selected: boolean;
  onClick: () => void;
  setNumber: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-label={
        selected
          ? `${setNumber}セット目の重量を数値入力に戻す`
          : `${setNumber}セット目の重量を自重にする`
      }
      style={{
        width: "44px",
        minWidth: "44px",
        height: "36px",
        padding: 0,
        fontSize: "13px",
        lineHeight: 1,
        borderRadius: "8px",
        border: "1px solid #ddd",
        background: "white",
        color: selected ? "#555" : "#3730a3",
        cursor: "pointer",
      }}
    >
      {selected ? "数値" : "自重"}
    </button>
  );
}
