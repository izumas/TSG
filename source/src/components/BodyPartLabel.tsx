// 種目名の左側に付ける、鍛える部位のラベル（例：［胸］ベンチプレス）。
// 部位が無い（未設定）場合は何も表示しない。見た目が崩れないよう、インラインスタイルで指定する
export default function BodyPartLabel({ parts }: { parts: string[] }) {
  if (parts.length === 0) {
    return null;
  }

  return (
    <span
      style={{
        display: "inline-block",
        marginRight: "8px",
        padding: "2px 10px",
        borderRadius: "9999px",
        border: "1px solid #a5b4fc",
        backgroundColor: "#eef2ff",
        color: "#3730a3",
        fontSize: "14px",
        fontWeight: "bold",
        lineHeight: 1.6,
        verticalAlign: "middle",
        whiteSpace: "nowrap",
      }}
    >
      {parts.join("・")}
    </span>
  );
}
