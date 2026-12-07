"use client";

import { WARMUP_ITEMS } from "@/lib/warmup";

// 「ウォームアップ」専用の入力欄（124章）。5種目を縦に5行で並べ、回数だけを入力する。
// 重量・自重ボタン・セット追加は出さない。reps[i] が WARMUP_ITEMS[i] の回数
export default function WarmupRepsFields({
  reps,
  onChange,
}: {
  reps: string[];
  onChange: (index: number, value: string) => void;
}) {
  return (
    <div style={{ marginTop: "6px", display: "grid", gap: "6px" }}>
      {WARMUP_ITEMS.map((item, index) => (
        <label
          key={item.name}
          style={{ display: "flex", alignItems: "center", gap: "8px" }}
        >
          <span
            style={{
              minWidth: "6.5em",
              fontSize: "16px",
              fontWeight: "bold",
              color: "#111827",
            }}
          >
            {item.name}
          </span>
          <input
            type="number"
            inputMode="numeric"
            min="0"
            step="1"
            value={reps[index] ?? ""}
            onChange={(e) => onChange(index, e.target.value)}
            aria-label={`${item.name}の回数`}
            style={{
              width: "72px",
              height: "40px",
              padding: "0 8px",
              fontSize: "16px",
              color: "black",
              borderRadius: "8px",
              border: "1px solid #ddd",
              backgroundColor: "white",
              boxSizing: "border-box",
            }}
          />
          <span style={{ fontSize: "14px", color: "#555" }}>回</span>
        </label>
      ))}
    </div>
  );
}
