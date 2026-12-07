"use client";

// 文字入力での検索は行わず、部位ごとの登録種目一覧をそのままクリックで選ぶ方式にする。
export default function ExerciseNameField({
  value,
  onChange,
  suggestions,
  compact = false,
  emptyMessage = "この部位にはまだ種目が登録されていません。",
}: {
  value: string;
  onChange: (value: string) => void;
  suggestions: string[];
  // trueのとき、種目ボタン・文字・余白を小さくする（日付まとめ編集画面用）
  compact?: boolean;
  // 候補が無いときの案内文
  emptyMessage?: string;
}) {
  return (
    <div>
      <div style={{ marginTop: compact ? "2px" : "6px", fontSize: compact ? "14px" : "16px" }}>
        選択中の種目：
        <strong style={{ color: value ? "#2563eb" : "#6b7280" }}>
          {value || "（未選択）"}
        </strong>
      </div>

      {suggestions.length === 0 ? (
        <p
          style={{
            color: "#666",
            marginTop: compact ? "4px" : "8px",
            fontSize: compact ? "13px" : undefined,
          }}
        >
          {emptyMessage}
        </p>
      ) : (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: compact ? "6px" : "12px",
            marginTop: compact ? "6px" : "12px",
          }}
        >
          {suggestions.map((name) => {
            const selected = name === value;

            return (
              <button
                key={name}
                type="button"
                onClick={() => onChange(name)}
                aria-pressed={selected}
                style={{
                  padding: compact ? "6px 12px" : "16px 22px",
                  fontSize: compact ? "15px" : "16px",
                  minHeight: compact ? "38px" : "52px",
                  minWidth: compact ? undefined : "88px",
                  borderRadius: compact ? "8px" : "12px",
                  border: selected ? "2px solid #1d4ed8" : "1px solid #ddd",
                  backgroundColor: selected ? "#2563eb" : "white",
                  color: selected ? "white" : "black",
                  fontWeight: selected ? "bold" : "normal",
                  boxShadow: selected
                    ? "0 2px 8px rgba(37, 99, 235, 0.4)"
                    : "none",
                  cursor: "pointer",
                }}
              >
                {selected ? `✓ ${name}` : name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
