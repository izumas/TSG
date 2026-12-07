"use client";

import { AssistBodyWeightSource } from "@/lib/assistChinning";
import { AssistColumnsStatus, BodyWeightLookup } from "@/lib/useAssistChinning";

function sourceCaption(
  source: AssistBodyWeightSource,
  lookup: BodyWeightLookup
): string {
  if (source === "saved") {
    return "保存時の体重（測定値が変わっても変わりません）";
  }
  if (source === "manual") {
    return "入力した体重";
  }
  switch (lookup.status) {
    case "loading":
      return "測定値を確認しています...";
    case "found":
      return `${lookup.date}の測定値`;
    case "none":
      return "この日以前の測定値がありません。体重を入力してください。";
    case "failed":
      return "測定値を読み込めませんでした。体重を入力してください。";
  }
}

// アシストチンニングの体重欄（種目カードの中、セットの上に1つ）。
// 測定値を表示し、測定値が無いときや実測と違うときは書き換えられる
export default function AssistBodyWeightField({
  columnsStatus,
  value,
  source,
  lookup,
  stackExceedsBodyWeight,
  onChange,
}: {
  columnsStatus: AssistColumnsStatus;
  value: string;
  source: AssistBodyWeightSource;
  lookup: BodyWeightLookup;
  stackExceedsBodyWeight: boolean;
  onChange: (value: string) => void;
}) {
  if (columnsStatus === "checking") {
    return null;
  }

  if (columnsStatus !== "ready") {
    return (
      <p style={{ margin: "6px 0 0", fontSize: "13px", color: "#92400e" }}>
        {columnsStatus === "missing"
          ? "スタック重量の入力は、データベースの更新（SQLの実行）の後に使えます。"
          : "スタック重量の準備を確認できませんでした。画面を再読み込みしてください。"}
      </p>
    );
  }

  return (
    <div style={{ marginTop: "6px", marginBottom: "6px" }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "6px",
        }}
      >
        <label
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "4px",
            fontSize: "14px",
            fontWeight: "bold",
            color: "#555",
          }}
        >
          体重
          <input
            type="number"
            step="any"
            min="0"
            inputMode="decimal"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            style={{
              width: "76px",
              height: "36px",
              padding: "0 8px",
              fontSize: "16px",
              borderRadius: "8px",
              border: "1px solid #ddd",
              boxSizing: "border-box",
            }}
          />
          <span style={{ fontWeight: "normal" }}>kg</span>
        </label>
        <span style={{ fontSize: "13px", color: "#555" }}>
          {sourceCaption(source, lookup)}
        </span>
      </div>
      <div style={{ marginTop: "2px", fontSize: "12px", color: "#666" }}>
        重量 ＝ 体重 − スタック重量（自動で計算します）
      </div>
      {stackExceedsBodyWeight && (
        <div
          role="alert"
          style={{ marginTop: "2px", fontSize: "13px", color: "#b00020" }}
        >
          スタック重量が体重を超えているセットがあります。
        </div>
      )}
    </div>
  );
}
