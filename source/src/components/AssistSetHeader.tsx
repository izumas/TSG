// アシストチンニングのセット入力を、iPadの縦向きでも1行に収めるための幅（px）。
// 合計は652px（22 + 126 + 126 + 104 + 218 + 36 + 間隔4×5）で、
// いちばん狭いiPad mini縦向きの種目カードの中身（約658px）に収まる。ほかの種目では使わない
export const ASSIST_SET_LAYOUT = {
  gap: 4,
  numberWidth: 22,
  stackGroupWidth: 126,
  weightGroupWidth: 126,
  repsGroupWidth: 104,
  memoGroupWidth: 218,
  numberInputWidth: 66,
  repsInputWidth: 48,
  // 備考の10文字（16px×10）が切れずに見える幅
  memoInputWidth: 180,
  inputPadding: "0 4px",
} as const;

// 入力欄・単位・↓を1まとまりにする枠の幅と間隔。列がそろうよう、どのセットでも同じ幅にする
export function assistGroupStyle(width: number) {
  return { width: `${width}px`, gap: "2px" };
}

const labelStyle = { fontSize: "12px", color: "#555", fontWeight: "bold" } as const;

// セットの行の上に1回だけ出す項目名。行の中に文字を入れないことで、入力欄を1行に収める
export default function AssistSetHeader() {
  const layout = ASSIST_SET_LAYOUT;

  return (
    <div
      aria-hidden="true"
      style={{ display: "flex", gap: `${layout.gap}px`, marginTop: "4px" }}
    >
      <span style={{ width: `${layout.numberWidth}px` }} />
      <span style={{ ...labelStyle, width: `${layout.stackGroupWidth}px` }}>
        スタック重量
      </span>
      <span style={{ ...labelStyle, width: `${layout.weightGroupWidth}px` }}>
        重量（自動計算）
      </span>
      <span style={{ ...labelStyle, width: `${layout.repsGroupWidth}px` }}>
        回数
      </span>
      <span style={{ ...labelStyle, width: `${layout.memoGroupWidth}px` }}>
        備考
      </span>
    </div>
  );
}
